// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A printer for tests, behind a recording SDK: a file tree held in memory that answers the shell
// commands the steps send and reads the tar archive the way the printer's own tar does. Every call the
// client makes on the SDK is logged in order, so a test can hold a step's command sequence against the
// one 0.7.7 sent, and can also see what landed, whatever way it got there.
import type { AdapterLogLevel, AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { adapterPackageFiles, daemonPackageFiles } from './fake-packages'
import type { PackageRelease } from './fake-packages'
import { pipInstall, quotedPaths, recordCheckOf, remakeVenv, removeTree, sha256Hex, venvProbeAnswer } from './fake-venv'
import type { FakeVenvHost } from './fake-venv'

const TAR_BLOCK = 512
const PRINTER_IP = '192.0.2.7'

export type PrinterCallKind = 'exec' | 'execWithInput' | 'read' | 'write' | 'waitBack'

// One call the client made on sdk.printer: the command it ran, or the path it read or wrote.
export interface PrinterCall {
  kind: PrinterCallKind
  target: string
}

export interface FakePrinter extends FakeVenvHost {
  sdk: AdapterSdk
  // Every call on sdk.printer, in order.
  calls: PrinterCall[]
  // The commands run, with or without input.
  commands: string[]
  // The payload paths each tar archive carried, one list per archive.
  streams: string[][]
  // The paths written one file at a time, outside any archive.
  uploads: string[]
  progress: [string, number | undefined][]
  logLines: [AdapterLogLevel, string][]
  // The connection drops at the next command matching this, and stays down until a test brings it back.
  cutPoint: RegExp | null
  connectionLost: boolean
  // The next command matching this fails on the printer, while the connection stays up.
  failingCommand: RegExp | null
  // The packages the app hands the sandbox, read at each call so a test can release a new one.
  adapterRelease: PackageRelease
  daemonRelease: PackageRelease
  // The app refuses to open either package, as it does for one whose signature fails.
  packagesRefused: boolean
}

function tarField(header: Buffer, offset: number, size: number): string {
  return header.subarray(offset, offset + size).toString('utf-8').replace(/\0.*$/s, '')
}

function tarEntries(archive: Buffer, offset: number): [string, Buffer][] {
  const header = archive.subarray(offset, offset + TAR_BLOCK)
  if (header.length < TAR_BLOCK || header.every((headerByte) => headerByte === 0)) return []
  const prefix = tarField(header, 345, 155)
  const name = tarField(header, 0, 100)
  const size = parseInt(tarField(header, 124, 12), 8)
  const fileBytes = archive.subarray(offset + TAR_BLOCK, offset + TAR_BLOCK + size)
  const nextOffset = offset + TAR_BLOCK + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK

  return [[prefix ? `${prefix}/${name}` : name, fileBytes], ...tarEntries(archive, nextOffset)]
}

function hashListOf(files: Map<string, Buffer>, command: string): string {
  const [remoteBase, ...ownedEntries] = quotedPaths(command.replace(/ ! -path .*$/, ''))
  const ownedPrefixes = ownedEntries.map((entry) => `${remoteBase}/${entry}`)
  const ownedFiles = [...files].filter(([filePath]) => ownedPrefixes.some((owned) => filePath === owned || filePath.startsWith(`${owned}/`)))

  return ownedFiles
    .filter(([filePath]) => !filePath.includes('/__pycache__/'))
    .map(([filePath, fileBytes]) => `${sha256Hex(fileBytes)}  ${filePath.slice(remoteBase.length + 1)}\n`)
    .join('')
}

// `rm -rf /some/dir` from the daemon step, `rm -f 'a' 'b'` from the package sync.
function removedPathsOf(command: string): string[] {
  const quoted = quotedPaths(command)
  if (quoted.length > 0) return quoted

  return command.split(' ').slice(2)
}

// `test -f <path> && echo yes || echo no`, and `cp <from> <to>` for a single file.
function fileCheckOrCopy(files: Map<string, Buffer>, command: string): string {
  const fileCheck = /^test -f (\S+) /.exec(command)
  if (fileCheck) return files.has(fileCheck[1]) ? 'yes' : 'no'
  const copy = /^cp (\S+) (\S+)$/.exec(command)
  const copiedBytes = copy ? files.get(copy[1]) : undefined
  if (copy && copiedBytes) files.set(copy[2], Buffer.from(copiedBytes))

  return ''
}

function removePaths(printer: FakePrinter, command: string): void {
  removedPathsOf(command).forEach((removedPath) => {
    removeTree(printer.files, removedPath)
    removeTree(printer.venvPackages, removedPath)
  })
}

function answer(printer: FakePrinter, command: string): string {
  const { files } = printer
  const venvRemade = /^rm -rf (\S+) && python3 -m venv \1$/.exec(command)
  if (venvRemade) return remakeVenv(printer, venvRemade[1])
  if (command.includes('sha256sum')) return hashListOf(files, command)
  if (/^(test -f|cp) /.test(command)) return fileCheckOrCopy(files, command)
  if (/\/bin\/python3 -I -c .* && echo yes \|\| echo no$/.test(command)) return venvProbeAnswer(printer)
  if (command.includes(' -I -c ')) return recordCheckOf(printer, command)
  if (command.includes('/bin/pip install ')) pipInstall(printer, command)
  if (command.startsWith('rm -')) removePaths(printer, command)

  return ''
}

function droppedPathsOf(command: string): string[] {
  const droppedRemoval = /&& rm -f ((?:'[^']*' ?)+)&&/.exec(command)?.[1] ?? ''

  return quotedPaths(droppedRemoval)
}

// The apply command clears what a full send replaces, copies the staged files into the base, then
// removes what an update dropped.
function applyArchive(printer: FakePrinter, command: string, archive: Uint8Array): string {
  const remoteBase = /cp -a '[^']*'\/\. '([^']*)'\//.exec(command)?.[1] ?? ''
  const cleared = [...command.matchAll(/rm -rf '([^']*)'/g)].map((match) => match[1]).filter((clearedPath) => !clearedPath.endsWith('/.incoming'))
  cleared.forEach((clearedPath) => removeTree(printer.files, clearedPath))
  const landed = tarEntries(Buffer.from(archive), 0)
  landed.forEach(([payloadPath, fileBytes]) => printer.files.set(`${remoteBase}/${payloadPath}`, Buffer.from(fileBytes)))
  droppedPathsOf(command).forEach((droppedPath) => printer.files.delete(droppedPath))
  printer.streams.push(landed.map(([payloadPath]) => payloadPath))

  return ''
}

function record(printer: FakePrinter, kind: PrinterCallKind, target: string): void {
  if (printer.connectionLost) throw new Error('connection lost')
  printer.calls.push({ kind, target })
}

function receive(printer: FakePrinter, kind: PrinterCallKind, command: string): void {
  record(printer, kind, command)
  printer.commands.push(command)
  if (printer.failingCommand?.test(command)) {
    printer.failingCommand = null
    throw new Error('command failed')
  }
  if (!printer.cutPoint?.test(command)) return
  printer.cutPoint = null
  printer.connectionLost = true
  throw new Error('connection lost')
}

function readPrinterFile(printer: FakePrinter, remotePath: string): string {
  record(printer, 'read', remotePath)
  const fileBytes = printer.files.get(remotePath)
  if (!fileBytes) throw new Error(`No such file: ${remotePath}`)

  return fileBytes.toString('utf-8')
}

function writePrinterFile(printer: FakePrinter, remotePath: string, content: string | Uint8Array): void {
  record(printer, 'write', remotePath)
  printer.uploads.push(remotePath)
  printer.files.set(remotePath, Buffer.from(content))
}

function packageFile(printer: FakePrinter, packageFiles: Map<string, string>, packagePath: string): Uint8Array {
  if (printer.packagesRefused) throw new Error('package refused')
  const content = packageFiles.get(packagePath)
  if (content === undefined) throw new Error(`No such package file: ${packagePath}`)

  return new TextEncoder().encode(content)
}

function packageListing(printer: FakePrinter, packageDirectory: string): string[] {
  if (printer.packagesRefused) throw new Error('package refused')

  return [...adapterPackageFiles(printer.adapterRelease).keys()].filter((packagePath) => packagePath.startsWith(`${packageDirectory}/`)).sort()
}

function recordingSdk(printer: FakePrinter): AdapterSdk {
  return {
    printer: {
      exec: async (command) => {
        receive(printer, 'exec', command)

        return answer(printer, command)
      },
      execWithInput: async (command, input) => {
        receive(printer, 'execWithInput', command)

        return applyArchive(printer, command, input)
      },
      read: async (remotePath) => readPrinterFile(printer, remotePath),
      write: async (remotePath, content) => writePrinterFile(printer, remotePath, content),
      waitBack: async () => {
        record(printer, 'waitBack', '')

        return { ip: PRINTER_IP }
      },
    },
    package: {
      read: async (packagePath) => packageFile(printer, adapterPackageFiles(printer.adapterRelease), packagePath),
      list: async (packageDirectory) => packageListing(printer, packageDirectory),
    },
    daemonPackage: { read: async (packagePath) => packageFile(printer, daemonPackageFiles(printer.daemonRelease), packagePath) },
    progress: async (hint, stepFraction) => { printer.progress.push([hint, stepFraction]) },
    log: async (level, text) => { printer.logLines.push([level, text]) },
  }
}

export function fakePrinter(startingFiles: Record<string, string> = {}): FakePrinter {
  const printer: FakePrinter = {
    sdk: {} as AdapterSdk,
    files: new Map(Object.entries(startingFiles).map(([filePath, content]) => [filePath, Buffer.from(content)])),
    calls: [],
    commands: [],
    streams: [],
    uploads: [],
    progress: [],
    logLines: [],
    cutPoint: null,
    connectionLost: false,
    failingCommand: null,
    adapterRelease: {},
    daemonRelease: {},
    packagesRefused: false,
    venvPackages: new Map(),
    venvPythonBroken: false,
    venvCheckCrashes: false,
  }
  printer.sdk = recordingSdk(printer)

  return printer
}

// Forgets what the printer was sent so far, for a test that looks only at what comes next.
export function forgetSentSoFar(printer: FakePrinter): void {
  printer.calls.length = 0
  printer.commands.length = 0
  printer.streams.length = 0
  printer.uploads.length = 0
  printer.progress.length = 0
  printer.logLines.length = 0
}

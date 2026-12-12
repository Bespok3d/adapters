// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Putting a package's payload on the printer. Every file this adapter deploys goes through here, so
// what lands on the printer is exactly what the signature covered, and an install only ever removes
// the entries the package itself owns. The files travel in one tar archive into the printer's own tar:
// one transfer however many files, where one transfer per file cost over a minute.
import type { AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { parseHashList, payloadChanges, remoteHashCommand, topLevelEntries } from './payload-hashes'
import type { HashesByPath } from './payload-hashes'
import { TAR_END, joinedBytes, tarFileEntry } from './payload-tar'
import { shellArguments } from './shell-arguments'
import { shellQuote } from './shell-quote'
import { spanFraction } from './step-progress'
import type { ProgressSpan } from './step-progress'

// The files one package puts on the printer, by the payload path they land at under the base.
export interface PayloadSource {
  payloadPaths: readonly string[]
  // The sha256 the signed manifest lists for each payload path.
  payloadHashes: HashesByPath
  readPayload: (payloadPath: string) => Promise<Uint8Array>
}

export interface PayloadSync {
  sdk: AdapterSdk
  remoteBase: string
  // Packages that share the base, sent together in the one stream.
  sources: readonly PayloadSource[]
  // An update compares hashes and sends what differs; without it every file is sent.
  sendChangedFilesOnly?: boolean
  progressLabel: string
  // The slice of the step's bar this upload owns, when the step does more than this one upload.
  progressSpan?: ProgressSpan
}

interface PayloadFile {
  payloadPath: string
  fileBytes: Uint8Array
}

async function sourceFiles(source: PayloadSource): Promise<PayloadFile[]> {
  return Promise.all(source.payloadPaths.map(async (payloadPath) => ({
    payloadPath,
    fileBytes: await source.readPayload(payloadPath),
  })))
}

async function payloadFiles(sources: readonly PayloadSource[]): Promise<PayloadFile[]> {
  return (await Promise.all(sources.map(sourceFiles))).flat()
}

// A file the manifest lists no hash for matches nothing the printer holds, so an update always sends it.
const UNLISTED_HASH = ''

function sourceHashes(source: PayloadSource): [string, string][] {
  return source.payloadPaths.map((payloadPath): [string, string] => [payloadPath, source.payloadHashes.get(payloadPath) ?? UNLISTED_HASH])
}

function packageHashes(sources: readonly PayloadSource[]): HashesByPath {
  return new Map(sources.flatMap(sourceHashes))
}

function ownedEntries(files: readonly PayloadFile[]): string[] {
  return topLevelEntries(files.map((file) => file.payloadPath))
}

// What an apply removes around the copy. A full send clears every entry the packages own just before it,
// so a file a package dropped goes with them; an update removes the files the package dropped just after it.
interface TreeCleanup {
  entriesToClear: readonly string[]
  droppedPaths: readonly string[]
}

function fullSendCleanup(files: readonly PayloadFile[]): TreeCleanup {
  return { entriesToClear: ownedEntries(files), droppedPaths: [] }
}

function droppedRemovalCommand(sync: PayloadSync, droppedPaths: readonly string[]): string {
  return `rm -f ${shellArguments(droppedPaths.map((droppedPath) => `${sync.remoteBase}/${droppedPath}`))}`
}

function droppedRemoval(sync: PayloadSync, droppedPaths: readonly string[]): string {
  if (droppedPaths.length === 0) return ''

  return `${droppedRemovalCommand(sync, droppedPaths)} && `
}

// The stream lands in a staging directory first and reaches the live tree only once every file arrived,
// so a stream cut by the network leaves the daemon that was there whole. HUP is ignored so a connection
// lost after that point cannot stop the copy or the removal half way: a file the update replaced with
// another of a new name never stays beside it, where the venv refresh would swap between the two.
function applyCommand(sync: PayloadSync, fileCount: number, cleanup: TreeCleanup): string {
  const base = shellQuote(sync.remoteBase)
  const staging = shellQuote(`${sync.remoteBase}/.incoming`)
  const clearOwned = cleanup.entriesToClear.map((entry) => `rm -rf ${shellQuote(`${sync.remoteBase}/${entry}`)} && `).join('')

  return `trap '' HUP; rm -rf ${staging} && mkdir -p ${staging} && tar xf - -C ${staging} && ` +
    `test "$(find ${staging} -type f | wc -l)" -eq ${fileCount} && ` +
    `${clearOwned}cp -a ${staging}/. ${base}/ && ${droppedRemoval(sync, cleanup.droppedPaths)}rm -rf ${staging}`
}

// The printer link takes the archive whole and reports no progress of its own, so the bar walks the
// files of the built archive just before the one transfer, which then runs on the last step.
async function packingProgress(sync: PayloadSync, fileCount: number, packedCount: number): Promise<void> {
  if (packedCount >= fileCount) return
  await sync.sdk.progress(`${sync.progressLabel} ${packedCount + 1}/${fileCount}`, spanFraction(sync.progressSpan, (packedCount + 1) / fileCount))

  return packingProgress(sync, fileCount, packedCount + 1)
}

async function sendFiles(sync: PayloadSync, files: readonly PayloadFile[], cleanup: TreeCleanup): Promise<void> {
  const sentAt = Math.floor(Date.now() / 1000)
  const archive = joinedBytes([...files.map((file) => tarFileEntry(file.payloadPath, file.fileBytes, sentAt)), TAR_END])
  await packingProgress(sync, files.length, 0)
  await sync.sdk.printer.execWithInput(applyCommand(sync, files.length, cleanup), archive)
}

async function removeDropped(sync: PayloadSync, droppedPaths: readonly string[]): Promise<void> {
  if (droppedPaths.length === 0) return

  await sync.sdk.printer.exec(droppedRemovalCommand(sync, droppedPaths))
}

// With nothing to send, the dropped files go on their own: a cut then leaves only files the printer
// already held, and running the update again removes them.
async function sendChangedFiles(sync: PayloadSync, changedFiles: readonly PayloadFile[], droppedPaths: readonly string[]): Promise<void> {
  if (changedFiles.length > 0) return sendFiles(sync, changedFiles, { entriesToClear: [], droppedPaths })

  await sync.sdk.progress('The printer already has these files', spanFraction(sync.progressSpan, 1))
  await removeDropped(sync, droppedPaths)
}

async function sendChanges(sync: PayloadSync, files: readonly PayloadFile[]): Promise<void> {
  await sync.sdk.progress('Comparing files with the printer…', spanFraction(sync.progressSpan, 0))
  const printerHashes = parseHashList(await sync.sdk.printer.exec(remoteHashCommand(sync.remoteBase, ownedEntries(files))))
  const changes = payloadChanges(packageHashes(sync.sources), printerHashes)
  await sendChangedFiles(sync, files.filter((file) => changes.changed.includes(file.payloadPath)), changes.dropped)
}

// A hash list or an update stream that fails is not trusted to say what the printer holds, so the
// update falls back to sending everything.
async function sendChangesOrEverything(sync: PayloadSync, files: readonly PayloadFile[]): Promise<void> {
  try {
    await sendChanges(sync, files)
  } catch (updateFailure) {
    await sync.sdk.progress(`Update stream failed (${String(updateFailure)}); sending every file…`, spanFraction(sync.progressSpan, 0))
    await sendFiles(sync, files, fullSendCleanup(files))
  }
}

export async function syncPayload(sync: PayloadSync): Promise<void> {
  const files = await payloadFiles(sync.sources)
  if (sync.sendChangedFilesOnly) return sendChangesOrEverything(sync, files)

  return sendFiles(sync, files, fullSendCleanup(files))
}

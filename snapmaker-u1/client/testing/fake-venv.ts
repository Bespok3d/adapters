// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The fake printer's venv: the shell commands the venv refresh sends, answered the way the printer's
// python and pip answer them.
import { createHash } from 'node:crypto'
import { posix } from 'node:path'

import type { DistributionState } from '../venv-record'

const QUOTED_PATH = /'([^']*)'/g
const VENV_SITE_PACKAGES = 'lib/python3.11/site-packages'
// The pip that python3 -m venv puts in every venv it makes.
const BUNDLED_PIP_DIST_INFO = 'pip-24.0.dist-info'

export interface VenvPackage {
  state: DistributionState
  recordFingerprint: string
}

// The part of the fake printer the venv commands read and change.
export interface FakeVenvHost {
  files: Map<string, Buffer>
  // The packages pip put in the venv, by dist-info dir: what a check against their RECORD finds, and which
  // wheel they came from, here the sha256 of that wheel file.
  venvPackages: Map<string, VenvPackage>
  // The venv's python no longer runs, until the venv is made again.
  venvPythonBroken: boolean
  // The venv's python passes the probe but crashes inside the check, until the venv is made again.
  venvCheckCrashes: boolean
}

export function quotedPaths(command: string): string[] {
  return [...command.matchAll(QUOTED_PATH)].map((match) => match[1])
}

export function removeTree(entries: Map<string, unknown>, removedPath: string): void {
  [...entries.keys()]
    .filter((entryPath) => entryPath === removedPath || entryPath.startsWith(`${removedPath}/`))
    .forEach((entryPath) => entries.delete(entryPath))
}

export function sha256Hex(fileBytes: Uint8Array): string {
  return createHash('sha256').update(fileBytes).digest('hex')
}

function projectDistInfos(venvPackages: Map<string, VenvPackage>, projectName: string): string[] {
  return [...venvPackages.keys()].filter((distInfoPath) => posix.basename(distInfoPath).startsWith(`${projectName}-`))
}

// pip as it really behaves: a plain install skips a version already there, whole or not, and replacing
// a version starts by uninstalling it, which fails on a package whose RECORD is gone.
function pipInstallWheel(host: FakeVenvHost, venvDir: string, forced: boolean, wheelPath: string): void {
  const wheelBytes = host.files.get(wheelPath)
  if (!wheelBytes) throw new Error(`pip: no such wheel ${wheelPath}`)
  const [projectName, version] = posix.basename(wheelPath).split('-')
  const distInfoPath = `${venvDir}/${VENV_SITE_PACKAGES}/${projectName}-${version}.dist-info`
  if (!forced && host.venvPackages.has(distInfoPath)) return
  const replaced = projectDistInfos(host.venvPackages, projectName)
  if (replaced.some((replacedPath) => host.venvPackages.get(replacedPath)?.state === 'unrecorded')) throw new Error('pip: cannot uninstall, no RECORD file')
  replaced.forEach((replacedPath) => host.venvPackages.delete(replacedPath))
  host.venvPackages.set(distInfoPath, { state: 'intact', recordFingerprint: sha256Hex(wheelBytes) })
}

// pip matches project names as PEP 503 does: case aside, and any run of "-", "_" or "." as one separator.
function wheelProjectName(wheelPath: string): string {
  return posix.basename(wheelPath).split('-')[0].toLowerCase().replace(/[-_.]+/g, '_')
}

// pip refuses a run that names two versions of one project, before it installs anything.
export function pipInstall(host: FakeVenvHost, command: string): void {
  const venvDir = command.split('/bin/pip ')[0]
  const forced = command.includes(' --force-reinstall ')
  const wheelPaths = quotedPaths(command)
  if (new Set(wheelPaths.map(wheelProjectName)).size < wheelPaths.length) throw new Error('pip: two versions of one package in one run')
  wheelPaths.forEach((wheelPath) => pipInstallWheel(host, venvDir, forced, wheelPath))
}

function installedLine([distInfoPath, venvPackage]: [string, VenvPackage]): string {
  const fingerprint = venvPackage.state === 'unrecorded' ? '-' : venvPackage.recordFingerprint

  return `installed\t${venvPackage.state}\t${fingerprint}\t${distInfoPath}\n`
}

function wheelLine(files: Map<string, Buffer>, wheelPath: string): string {
  const wheelBytes = files.get(wheelPath)

  return `wheel\t${wheelBytes ? sha256Hex(wheelBytes) : '-'}\t${wheelPath}\n`
}

// The probe runs the venv's python and the venv's pip, and pip starts while its dist-info is there,
// whole or not.
export function venvProbeAnswer(host: FakeVenvHost): string {
  const venvRuns = !host.venvPythonBroken && projectDistInfos(host.venvPackages, 'pip').length > 0

  return venvRuns ? 'yes' : 'no'
}

// A check whose python crashes fails the command, so the shell's fallback echo answers, when it has one.
function crashedCheck(command: string): string {
  const fallbackEcho = / \|\| echo (\S+)$/.exec(command)
  if (!fallbackEcho) throw new Error('command failed')

  return fallbackEcho[1]
}

// The check is quoted as the venv's python, the script, then the wheel paths.
export function recordCheckOf(host: FakeVenvHost, command: string): string {
  if (host.venvPythonBroken || host.venvCheckCrashes) return crashedCheck(command)
  const wheelPaths = quotedPaths(command).slice(2)

  return [...[...host.venvPackages].map(installedLine), ...wheelPaths.map((wheelPath) => wheelLine(host.files, wheelPath))].join('')
}

export function remakeVenv(host: FakeVenvHost, venvDir: string): string {
  removeTree(host.files, venvDir)
  removeTree(host.venvPackages, venvDir)
  host.venvPackages.set(`${venvDir}/${VENV_SITE_PACKAGES}/${BUNDLED_PIP_DIST_INFO}`, { state: 'intact', recordFingerprint: sha256Hex(Buffer.from(BUNDLED_PIP_DIST_INFO)) })
  host.venvPythonBroken = false
  host.venvCheckCrashes = false

  return ''
}

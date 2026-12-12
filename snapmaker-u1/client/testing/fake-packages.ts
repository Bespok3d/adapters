// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The adapter package and the daemon package, as tests see them: a handful of paths whose bytes name
// the package they came from, so a file on the fake printer proves which package put it there. The
// paths are laid out as the app hands them to the sandbox: the jinni under files/jinni/ of the adapter
// package, the daemon under files/ of the daemon package, each package's manifest at its root.
import { DAEMON_PACKAGE } from '../packages'
import { sha256Hex } from './fake-venv'

export const ADAPTER_PACKAGE = 'snapmaker-u1'

export const DAEMON_PAYLOAD = [
  'daemon.py',
  'version.py',
  'api/routes.py',
  'core/state.py',
  'core/legacy.py',
  'wheels/fastapi-0.115.0-py3-none-any.whl',
  's10bespok3d-daemon',
  'S99bespok3d',
]

export const JINNI_PAYLOAD = ['bespok3d_jinni.py', 'jinni/board.py', 'paths.json', 'version.json']

const PACKAGE_MANIFEST = 'manifest.json'
const CLIENT_BUNDLE = 'files/client.js'
const CLIENT_CONTENT = 'the client'
const JINNI_DIR = 'files/jinni/'
const DAEMON_DIR = 'files/'

export function packagedContent(packageName: string, payloadPath: string): string {
  return `from ${packageName}: ${payloadPath}`
}

// A release is the shipped payload with some files edited (`edited`), some left out (`dropped`), and
// some new ones (`added`), packed with its own fingerprint (`fingerprint`), its manifest listing some
// files without their sha256 (`unhashed`).
export interface PackageRelease {
  edited?: Record<string, string>
  dropped?: readonly string[]
  added?: Record<string, string>
  fingerprint?: string
  unhashed?: readonly string[]
}

// One file as a signed manifest lists it.
interface ManifestFile {
  path: string
  sha256?: string
}

// Where a package keeps its payload, and the payload it ships before any release edits it.
interface PayloadLayout {
  packageName: string
  payloadDir: string
  shippedPayload: readonly string[]
}

const JINNI_LAYOUT: PayloadLayout = { packageName: ADAPTER_PACKAGE, payloadDir: JINNI_DIR, shippedPayload: JINNI_PAYLOAD }
const DAEMON_LAYOUT: PayloadLayout = { packageName: DAEMON_PACKAGE, payloadDir: DAEMON_DIR, shippedPayload: DAEMON_PAYLOAD }

function releasedPaths(shippedPayload: readonly string[], release: PackageRelease): string[] {
  const shippedPaths = shippedPayload.filter((payloadPath) => !release.dropped?.includes(payloadPath))

  return [...shippedPaths, ...Object.keys(release.added ?? {})]
}

function releasedContent(packageName: string, release: PackageRelease, payloadPath: string): string {
  return release.edited?.[payloadPath] ?? release.added?.[payloadPath] ?? packagedContent(packageName, payloadPath)
}

function shippedFingerprint(packageName: string, release: PackageRelease): string {
  return release.fingerprint ?? `${packageName} as shipped`
}

function payloadManifestFile(layout: PayloadLayout, release: PackageRelease, payloadPath: string): ManifestFile {
  const path = `${layout.payloadDir}${payloadPath}`
  if (release.unhashed?.includes(payloadPath)) return { path }

  return { path, sha256: sha256Hex(Buffer.from(releasedContent(layout.packageName, release, payloadPath))) }
}

function payloadManifestFiles(layout: PayloadLayout, release: PackageRelease): ManifestFile[] {
  return releasedPaths(layout.shippedPayload, release).map((payloadPath) => payloadManifestFile(layout, release, payloadPath))
}

// The signed manifest of the adapter package: the fingerprint it was packed with, and every file it
// carries with its sha256.
export function adapterManifest(release: PackageRelease = {}): string {
  const clientFile = { path: CLIENT_BUNDLE, sha256: sha256Hex(Buffer.from(CLIENT_CONTENT)) }
  const files = [clientFile, ...payloadManifestFiles(JINNI_LAYOUT, release)]

  return JSON.stringify({ name: ADAPTER_PACKAGE, fingerprint: shippedFingerprint(ADAPTER_PACKAGE, release), files })
}

// The signed manifest of the daemon package, which lists every file the package carries with its sha256.
export function daemonManifest(release: PackageRelease = {}): string {
  const files = payloadManifestFiles(DAEMON_LAYOUT, release)

  return JSON.stringify({ name: DAEMON_PACKAGE, fingerprint: shippedFingerprint(DAEMON_PACKAGE, release), files })
}

// Every file of the adapter package, by its package path.
export function adapterPackageFiles(release: PackageRelease): Map<string, string> {
  const jinniFiles = releasedPaths(JINNI_PAYLOAD, release)
    .map((payloadPath): [string, string] => [`${JINNI_DIR}${payloadPath}`, releasedContent(ADAPTER_PACKAGE, release, payloadPath)])

  return new Map([[PACKAGE_MANIFEST, adapterManifest(release)], [CLIENT_BUNDLE, CLIENT_CONTENT], ...jinniFiles])
}

// Every file of the daemon package, by its package path.
export function daemonPackageFiles(release: PackageRelease): Map<string, string> {
  const daemonFiles = releasedPaths(DAEMON_PAYLOAD, release)
    .map((payloadPath): [string, string] => [`${DAEMON_DIR}${payloadPath}`, releasedContent(DAEMON_PACKAGE, release, payloadPath)])

  return new Map([[PACKAGE_MANIFEST, daemonManifest(release)], ...daemonFiles])
}

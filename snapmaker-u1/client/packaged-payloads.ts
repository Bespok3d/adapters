// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The two payloads this adapter installs on a printer, read out of the packages the app hands the
// sandbox: the jinni out of this adapter's own package, the daemon out of the daemon package the app
// ships. The app checked both packages before the client runs, so what is read here is what the
// signature covered.
import type { AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import type { KeptManifest } from './machinery-manifests'
import type { PayloadSource } from './package-deploy'
import { ADAPTER_JINNI_PACKAGE, DAEMON_PACKAGE } from './packages'
import type { HashesByPath } from './payload-hashes'

const PACKAGE_MANIFEST = 'manifest.json'
const DAEMON_PAYLOAD_DIR = 'files/'
// The jinni sits one level down in the adapter package, beside the client; its payload paths below
// that dir are the ones the jinni package had, so the printer layout does not move.
const JINNI_PACKAGE_DIR = 'files/jinni'
const JINNI_PAYLOAD_DIR = `${JINNI_PACKAGE_DIR}/`

export interface PackagedPayload {
  source: PayloadSource
  manifest: KeptManifest
}

// One file of a package as its signed manifest lists it.
interface ManifestFile {
  path: string
  sha256?: string
}

function manifestFiles(manifestBytes: Uint8Array): readonly ManifestFile[] {
  return JSON.parse(new TextDecoder().decode(manifestBytes)).files
}

function payloadPathsUnder(payloadDir: string, packagePaths: readonly string[]): string[] {
  return packagePaths.filter((packagePath) => packagePath.startsWith(payloadDir)).map((packagePath) => packagePath.slice(payloadDir.length))
}

function hashedFileUnder(payloadDir: string, manifestFile: ManifestFile): manifestFile is Required<ManifestFile> {
  return manifestFile.path.startsWith(payloadDir) && manifestFile.sha256 !== undefined
}

// The sandbox page is not a secure context, so it has no web crypto to hash the files itself: the
// sha256 the signed manifest lists for each file stands for its bytes.
function payloadHashesUnder(payloadDir: string, manifestBytes: Uint8Array): HashesByPath {
  const hashedFiles = manifestFiles(manifestBytes).filter((manifestFile) => hashedFileUnder(payloadDir, manifestFile))

  return new Map(hashedFiles.map((hashedFile): [string, string] => [hashedFile.path.slice(payloadDir.length), hashedFile.sha256]))
}

export async function openJinniPayload(sdk: AdapterSdk): Promise<PackagedPayload> {
  const packagePaths = await sdk.package.list(JINNI_PACKAGE_DIR)
  const manifestBytes = await sdk.package.read(PACKAGE_MANIFEST)

  return {
    source: {
      payloadPaths: payloadPathsUnder(JINNI_PAYLOAD_DIR, packagePaths),
      payloadHashes: payloadHashesUnder(JINNI_PAYLOAD_DIR, manifestBytes),
      readPayload: (payloadPath) => sdk.package.read(`${JINNI_PAYLOAD_DIR}${payloadPath}`),
    },
    manifest: { packageName: ADAPTER_JINNI_PACKAGE, manifestBytes },
  }
}

export async function openDaemonPayload(sdk: AdapterSdk): Promise<PackagedPayload> {
  const manifestBytes = await sdk.daemonPackage.read(PACKAGE_MANIFEST)
  const packagePaths = manifestFiles(manifestBytes).map((manifestFile) => manifestFile.path)

  return {
    source: {
      payloadPaths: payloadPathsUnder(DAEMON_PAYLOAD_DIR, packagePaths),
      payloadHashes: payloadHashesUnder(DAEMON_PAYLOAD_DIR, manifestBytes),
      readPayload: (payloadPath) => sdk.daemonPackage.read(`${DAEMON_PAYLOAD_DIR}${payloadPath}`),
    },
    manifest: { packageName: DAEMON_PACKAGE, manifestBytes },
  }
}

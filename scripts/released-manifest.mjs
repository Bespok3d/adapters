// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The manifest an adapter's release ships: its manifest.json with the adapter facts its
// client/metadata.ts declares merged over it, the declared facts winning. The release stages exactly
// this and the pull-request check judges exactly this, so the two cannot describe different adapters.
//
// The metadata module is run, not parsed: bundled by the adapter's own esbuild, imported, and its
// declared value read. Nothing here imports a package the release does not install.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const METADATA_ENTRY = 'client/metadata.ts'
const PACKAGE_MANIFEST = 'manifest.json'
const METADATA_EXPORT = 'ADAPTER_MANIFEST_METADATA'

export function releasedManifest(packageManifest, declaredMetadata) {
  return { ...packageManifest, ...JSON.parse(JSON.stringify(declaredMetadata)) }
}

async function bundleMetadata(adapterDir, bundleDir) {
  const esbuild = createRequire(join(adapterDir, 'package.json'))('esbuild')
  const outfile = join(bundleDir, 'metadata.mjs')

  await esbuild.build({
    entryPoints: [join(adapterDir, METADATA_ENTRY)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    tsconfig: join(adapterDir, 'tsconfig.json'),
    logLevel: 'warning',
    outfile,
  })

  return outfile
}

async function declaredMetadata(adapterDir) {
  const bundleDir = mkdtempSync(join(tmpdir(), 'adapter-metadata-'))

  try {
    const metadataModule = await import(pathToFileURL(await bundleMetadata(adapterDir, bundleDir)).href)

    return metadataModule[METADATA_EXPORT]
  } finally {
    rmSync(bundleDir, { recursive: true, force: true })
  }
}

export async function adapterReleasedManifest(adapterDir) {
  if (!existsSync(join(adapterDir, PACKAGE_MANIFEST))) return { problem: `has no ${PACKAGE_MANIFEST}` }
  if (!existsSync(join(adapterDir, METADATA_ENTRY))) return { problem: `has no ${METADATA_ENTRY}` }
  const metadata = await declaredMetadata(adapterDir)
  if (metadata === undefined) return { problem: `exports no ${METADATA_EXPORT} from ${METADATA_ENTRY}` }
  const packageManifest = JSON.parse(readFileSync(join(adapterDir, PACKAGE_MANIFEST), 'utf-8'))

  return { manifest: releasedManifest(packageManifest, metadata) }
}

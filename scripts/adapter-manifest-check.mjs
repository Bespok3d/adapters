// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Checks one adapter's manifest by the app's rules before any release is built:
//   node scripts/adapter-manifest-check.mjs <adapter-dir>
// The metadata module is run, not parsed, as the release does: bundled by the adapter's own esbuild,
// imported, and its declared value merged over manifest.json. Exits 1 naming the problem.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { adapterManifestProblem } from './adapter-manifest.mjs'

const METADATA_ENTRY = 'client/metadata.ts'
const METADATA_EXPORT = 'ADAPTER_MANIFEST_METADATA'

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

async function manifestProblem(adapterDir) {
  if (!existsSync(join(adapterDir, METADATA_ENTRY))) return `has no ${METADATA_ENTRY}`
  const metadata = await declaredMetadata(adapterDir)
  if (metadata === undefined) return `exports no ${METADATA_EXPORT} from ${METADATA_ENTRY}`
  const packageManifest = JSON.parse(readFileSync(join(adapterDir, 'manifest.json'), 'utf-8'))

  return adapterManifestProblem(packageManifest, metadata)
}

if (process.argv[2] === undefined) {
  console.error('Usage: node scripts/adapter-manifest-check.mjs <adapter-dir>')
  process.exit(2)
}
const adapterDir = resolve(process.argv[2])
const problem = await manifestProblem(adapterDir)

if (problem !== undefined) {
  console.error(`The adapter ${basename(adapterDir)} ${problem}.`)
  process.exit(1)
}
console.log(`The adapter ${basename(adapterDir)} has a manifest the app accepts.`)

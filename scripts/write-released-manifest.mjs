// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Writes the manifest an adapter's release ships, the one the pull-request check judges:
//   node scripts/write-released-manifest.mjs <adapter-dir> <out-file>
// Exits 1 naming the problem when the adapter has no manifest or declares no facts to merge.
import { writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'

import { adapterReleasedManifest } from './released-manifest.mjs'

if (process.argv[3] === undefined) {
  console.error('Usage: node scripts/write-released-manifest.mjs <adapter-dir> <out-file>')
  process.exit(2)
}
const adapterDir = resolve(process.argv[2])
const released = await adapterReleasedManifest(adapterDir)

if ('problem' in released) {
  console.error(`The adapter ${basename(adapterDir)} ${released.problem}.`)
  process.exit(1)
}
writeFileSync(process.argv[3], `${JSON.stringify(released.manifest, null, 2)}\n`)

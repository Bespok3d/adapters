// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Checks one adapter's manifest by the app's rules before any release is built:
//   node scripts/adapter-manifest-check.mjs <adapter-dir>
// It judges the very manifest the release stages, built by released-manifest.mjs. Exits 1 naming the
// problem.
import { basename, resolve } from 'node:path'

import { adapterManifestProblem } from './adapter-manifest.mjs'
import { adapterReleasedManifest } from './released-manifest.mjs'

async function manifestProblem(adapterDir) {
  const released = await adapterReleasedManifest(adapterDir)
  if ('problem' in released) return released.problem

  return adapterManifestProblem(released.manifest)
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

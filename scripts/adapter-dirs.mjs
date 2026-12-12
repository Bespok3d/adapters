// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Lists the repo's adapters, one directory per line:
//   node scripts/adapter-dirs.mjs <repo-root>
// An adapter is a top-level directory with a manifest.json that git tracks or would track, so one not
// staged yet still counts. A checkout fetched into the tree (CI fetches the daemon here, and it has a
// manifest.json) is its own git repository, which git never lists, so it is never taken for one.
import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ADAPTER_MANIFESTS = ':(glob)*/manifest.json'

export function adapterDirs(repoRoot) {
  const listing = execFileSync(
    'git',
    ['-C', repoRoot, 'ls-files', '--cached', '--others', '--exclude-standard', ADAPTER_MANIFESTS],
    { encoding: 'utf-8' },
  )

  return listing.split('\n').filter(Boolean).map(dirname).sort()
}

function printAdapterDirs(repoRoot) {
  const adapters = adapterDirs(repoRoot)

  if (adapters.length === 0) {
    console.error('No adapter found: no top-level directory has a manifest.json.')
    process.exit(1)
  }
  console.log(adapters.join('\n'))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  printAdapterDirs(resolve(process.argv[2] ?? '.'))
}

// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// The package build calls this directory's esbuild, and vite (under vitest) names the esbuild releases
// it supports as a peer range. A pin outside that range leaves the tree with an esbuild vite does not
// support, so npm's own range check over the installed tree must find no problem and one single release.
const ADAPTER_PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url))
const NPM_LISTING_TIMEOUT_MS = 30_000

interface InstalledPackage {
  version?: string
  dependencies?: Record<string, InstalledPackage>
}

interface InstalledTree extends InstalledPackage {
  problems?: string[]
}

function pinnedEsbuildRelease(): string {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf-8'))

  return manifest.devDependencies.esbuild
}

function installedEsbuildTree(): InstalledTree {
  const listing = spawnSync('npm', ['ls', 'esbuild', '--all', '--json'], {
    cwd: ADAPTER_PACKAGE_DIR,
    encoding: 'utf-8',
  })
  if (listing.error) throw new Error(`npm ls could not run: ${listing.error.message}`)

  return JSON.parse(listing.stdout)
}

function esbuildReleases(installedPackage: InstalledPackage): string[] {
  const dependencies = Object.entries(installedPackage.dependencies ?? {})
  const ownRelease = dependencies.flatMap(([name, dependency]) =>
    name === 'esbuild' && dependency.version ? [dependency.version] : [],
  )
  const nestedReleases = dependencies.flatMap(([, dependency]) => esbuildReleases(dependency))

  return [...ownRelease, ...nestedReleases]
}

describe('the esbuild pin', () => {
  it(
    'is one esbuild release that every package asking for esbuild accepts',
    () => {
      const installedTree = installedEsbuildTree()

      expect(installedTree.problems).toBeUndefined()
      expect([...new Set(esbuildReleases(installedTree))]).toEqual([pinnedEsbuildRelease()])
    },
    NPM_LISTING_TIMEOUT_MS,
  )
})

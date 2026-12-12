// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// npm runs a dependency's install script that package.json `allowScripts` does not name with only a
// notice, and skips one set to false. Every folder this repo installs (its root and each adapter's
// client toolchain) therefore decides on each such dependency by name (a version pin goes stale on the
// next bump), and its .npmrc makes npm stop the install on any script nobody has decided on. npm never asks allowScripts about the project itself,
// so its own lockfile entry is left out even when it has a postinstall.
// The npm floor in engines only warns on its own, so .npmrc also sets engine-strict: an older npm
// ignores allowScripts, and would run every script.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { adapterDirs } from './adapter-dirs.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const NODE_MODULES_SEGMENT = 'node_modules/'
// npm 11.16 first read allowScripts. 11.17 and 11.18 made prune, dedupe, link and bundled
// dependencies obey it too, so an older npm can still run a script the list never allowed.
const NPM_FLOOR = '>=11.18.0'

function installedFolders() {
  const folders = ['.', ...adapterDirs(REPO_ROOT)]
  return folders.filter((folder) => existsSync(join(REPO_ROOT, folder, 'package-lock.json')))
}

function readJson(folder, fileName) {
  return JSON.parse(readFileSync(join(REPO_ROOT, folder, fileName), 'utf8'))
}

function packageNameFromLockPath(lockPath) {
  return lockPath.slice(lockPath.lastIndexOf(NODE_MODULES_SEGMENT) + NODE_MODULES_SEGMENT.length)
}

function packagesWithInstallScripts(folder) {
  const lockedPackages = Object.entries(readJson(folder, 'package-lock.json').packages)
  const lockedDependencies = lockedPackages.filter(([lockPath]) => lockPath.includes(NODE_MODULES_SEGMENT))
  const scriptedPackages = lockedDependencies.filter(([, lockedPackage]) => lockedPackage.hasInstallScript)
  return [...new Set(scriptedPackages.map(([lockPath]) => packageNameFromLockPath(lockPath)))]
}

function describeInstallScripts(folder) {
  describe(`install scripts in ${folder}`, () => {
    const allowScripts = readJson(folder, 'package.json').allowScripts ?? {}

    it('stops the install on a script nobody allowed or denied', () => {
      const npmSettings = readFileSync(join(REPO_ROOT, folder, '.npmrc'), 'utf8')
      assert.match(npmSettings, /^strict-allow-scripts=true$/m)
    })

    it('requires an npm that enforces the list', () => {
      assert.equal(readJson(folder, 'package.json').engines?.npm, NPM_FLOOR)
    })

    it('refuses to install with an npm below that floor', () => {
      const npmSettings = readFileSync(join(REPO_ROOT, folder, '.npmrc'), 'utf8')
      assert.match(npmSettings, /^engine-strict=true$/m)
    })

    it('decides each entry with a plain yes or no, which is all npm takes as a decision', () => {
      const undecidedEntries = Object.entries(allowScripts).filter(([, decision]) => typeof decision !== 'boolean')
      assert.deepEqual(undecidedEntries, [])
    })

    it('names packages, never versions', () => {
      const versionPinnedEntries = Object.keys(allowScripts).filter((entry) => entry.lastIndexOf('@') > 0)
      assert.deepEqual(versionPinnedEntries, [])
    })

    it('allows or denies every locked dependency with an install script', () => {
      const undecidedPackages = packagesWithInstallScripts(folder).filter((name) => !(name in allowScripts))
      assert.deepEqual(undecidedPackages, [])
    })
  })
}

installedFolders().forEach(describeInstallScripts)

// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

import { adapterDirs } from './adapter-dirs.mjs'

const repoRoot = mkdtempSync(join(tmpdir(), 'adapter-dirs-'))

function writeManifest(manifestDir) {
  mkdirSync(join(repoRoot, manifestDir), { recursive: true })
  writeFileSync(join(repoRoot, manifestDir, 'manifest.json'), '{}')
}

function git(...gitArgs) {
  execFileSync('git', ['-C', repoRoot, ...gitArgs])
}

git('init', '-q')
writeManifest('tracked-printer')
git('add', 'tracked-printer')
writeManifest('new-printer')
writeManifest('ignored-printer')
writeFileSync(join(repoRoot, '.gitignore'), 'ignored-printer/\n')
writeManifest('daemon')
execFileSync('git', ['-C', join(repoRoot, 'daemon'), 'init', '-q'])
writeManifest('tracked-printer/nested')

after(() => rmSync(repoRoot, { recursive: true, force: true }))

describe('the adapters of the repo', () => {
  it('are the top-level directories with a manifest.json, staged or not', () => {
    assert.deepEqual(adapterDirs(repoRoot), ['new-printer', 'tracked-printer'])
  })
})

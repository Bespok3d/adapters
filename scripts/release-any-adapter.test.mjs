// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The release wiring releases whichever adapter its tag names, not one adapter written into it. This
// runs the real tag guard and the real stage script against a repo holding one made-up adapter,
// demo-v2-printer, so wiring that only knows the adapters of today fails here. Nothing is published.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, describe, it } from 'node:test'

import { adapterDirs } from './adapter-dirs.mjs'

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const RELEASE_SCRIPTS = ['tag_version_guard.sh', 'stage-package.sh', 'write-released-manifest.mjs', 'released-manifest.mjs']
const WORKFLOWS = ['release.yml', 'pr-build.yml', 'pr-gate.yml']
const DEMO_ADAPTER = 'demo-v2-printer'
const DEMO_VERSION = '0.1.0-pre'
const MISNAMED_ADAPTER = 'misnamed-printer'
const NO_JINNI_ADAPTER = 'no-jinni-printer'
const UNDERSCORE_ADAPTER = '_underscore-printer'
const fixtureRoot = mkdtempSync(join(tmpdir(), 'release-any-adapter-'))
const demoDir = join(fixtureRoot, DEMO_ADAPTER)

function writeFixtureFile(relativePath, content) {
  mkdirSync(dirname(join(fixtureRoot, relativePath)), { recursive: true })
  writeFileSync(join(fixtureRoot, relativePath), content)
}

function writeManifest(adapterFolder, manifestName) {
  writeFixtureFile(
    `${adapterFolder}/manifest.json`,
    JSON.stringify({ name: manifestName, version: DEMO_VERSION, changelog: 'doc/CHANGELOG.md' }),
  )
}

// The fixture adapter borrows the client toolchain an adapter of this repo has installed, so the
// test needs no download of its own.
function linkInstalledToolchain() {
  const toolchainOwner = adapterDirs(REPO_ROOT)[0]

  symlinkSync(join(REPO_ROOT, toolchainOwner, 'node_modules'), join(demoDir, 'node_modules'), 'dir')
}

function buildFixtureRepo() {
  RELEASE_SCRIPTS.forEach(function copyReleaseScript(script) {
    cpSync(join(REPO_ROOT, 'scripts', script), join(fixtureRoot, 'scripts', script))
  })
  writeFixtureFile('klipper-jinni/jinni/__init__.py', '')
  writeManifest(DEMO_ADAPTER, DEMO_ADAPTER)
  writeManifest(MISNAMED_ADAPTER, 'another-name')
  writeManifest(NO_JINNI_ADAPTER, NO_JINNI_ADAPTER)
  writeManifest(UNDERSCORE_ADAPTER, UNDERSCORE_ADAPTER)
  writeFixtureFile(`${DEMO_ADAPTER}/tsconfig.json`, '{ "compilerOptions": { "target": "ES2022" } }')
  writeFixtureFile(`${DEMO_ADAPTER}/client/${DEMO_ADAPTER}.ts`, "export const DEMO_CLIENT = 'demo'\n")
  writeFixtureFile(`${DEMO_ADAPTER}/client/metadata.ts`, "export const ADAPTER_MANIFEST_METADATA = { client: 'files/client.js' }\n")
  writeFixtureFile(`${DEMO_ADAPTER}/jinni/bespok3d_jinni.py`, '')
  writeFixtureFile(`${DEMO_ADAPTER}/jinni/tests/test_demo.py`, '')
  writeFixtureFile(`${DEMO_ADAPTER}/doc/CHANGELOG.md`, '# Changelog\n')
  linkInstalledToolchain()
}

function runFixtureScript(script, scriptArgs) {
  return spawnSync('sh', [join(fixtureRoot, 'scripts', script), ...scriptArgs], { cwd: fixtureRoot, encoding: 'utf-8' })
}

function readWorkflow(workflow) {
  return readFileSync(join(REPO_ROOT, '.github', 'workflows', workflow), 'utf-8')
}

function stagedPath(relativePath) {
  return join(fixtureRoot, 'dist', 'package', DEMO_ADAPTER, relativePath)
}

buildFixtureRepo()

after(() => rmSync(fixtureRoot, { recursive: true, force: true }))

describe('the release tag guard', () => {
  it('releases the adapter folder the tag names, even one whose name holds -v2', () => {
    const guarded = runFixtureScript('tag_version_guard.sh', [`${DEMO_ADAPTER}-v${DEMO_VERSION}`])

    assert.equal(guarded.status, 0, guarded.stderr)
    assert.equal(guarded.stdout, `RELEASE_ADAPTER=${DEMO_ADAPTER}\n`)
  })

  it('refuses a tag whose version the adapter does not declare', () => {
    assert.notEqual(runFixtureScript('tag_version_guard.sh', [`${DEMO_ADAPTER}-v9.9.9`]).status, 0)
  })

  it('refuses a tag naming a folder that holds no adapter', () => {
    assert.notEqual(runFixtureScript('tag_version_guard.sh', [`klipper-jinni-v${DEMO_VERSION}`]).status, 0)
  })

  it('refuses a tag naming a path outside the adapter folders', () => {
    assert.notEqual(runFixtureScript('tag_version_guard.sh', [`../${DEMO_ADAPTER}-v${DEMO_VERSION}`]).status, 0)
  })

  it('refuses a tag whose adapter name does not start with a letter or digit', () => {
    assert.notEqual(runFixtureScript('tag_version_guard.sh', [`${UNDERSCORE_ADAPTER}-v${DEMO_VERSION}`]).status, 0)
  })

  it('refuses a branch', () => {
    assert.notEqual(runFixtureScript('tag_version_guard.sh', ['dev']).status, 0)
  })

  it('refuses an adapter whose manifest name is not its folder name', () => {
    assert.notEqual(runFixtureScript('tag_version_guard.sh', [`${MISNAMED_ADAPTER}-v${DEMO_VERSION}`]).status, 0)
  })
})

describe('the stage script', () => {
  it('stages the adapter it is named, with both jinni halves, its client, manifest and changelog', () => {
    const staged = runFixtureScript('stage-package.sh', [DEMO_ADAPTER])

    assert.equal(staged.status, 0, staged.stderr)
    assert.equal(JSON.parse(readFileSync(stagedPath('manifest.json'), 'utf-8')).client, 'files/client.js')
    assert.ok(existsSync(stagedPath('files/client.js')))
    assert.ok(existsSync(stagedPath('files/jinni/bespok3d_jinni.py')))
    assert.ok(existsSync(stagedPath('files/jinni/jinni/__init__.py')))
    assert.ok(existsSync(stagedPath('doc/CHANGELOG.md')))
    assert.ok(!existsSync(stagedPath('files/jinni/tests')), 'tests must never reach a printer')
  })

  it('refuses an adapter whose manifest name is not its folder name', () => {
    const staged = runFixtureScript('stage-package.sh', [MISNAMED_ADAPTER])

    assert.notEqual(staged.status, 0)
    assert.match(staged.stderr, /names another adapter/)
  })

  it('refuses an adapter with no printer half', () => {
    const staged = runFixtureScript('stage-package.sh', [NO_JINNI_ADAPTER])

    assert.notEqual(staged.status, 0)
    assert.match(staged.stderr, /no printer half/)
  })

  it('refuses to stage when no adapter is named', () => {
    assert.notEqual(runFixtureScript('stage-package.sh', []).status, 0)
  })
})

describe('the release workflows', () => {
  it('name no adapter of this repo, so a new adapter releases with no change to them', () => {
    const workflowText = WORKFLOWS.map(readWorkflow).join('\n')

    assert.deepEqual(adapterDirs(REPO_ROOT).filter((adapter) => workflowText.includes(adapter)), [])
  })
})

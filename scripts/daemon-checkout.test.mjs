// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, describe, it } from 'node:test'

const checkoutScript = join(dirname(fileURLToPath(import.meta.url)), 'daemon-checkout.sh')
const pinnedCommit = readFileSync(checkoutScript, 'utf8').match(/^DAEMON_COMMIT="([0-9a-f]{40})"$/m)[1]
const scratchDir = mkdtempSync(join(tmpdir(), 'daemon-checkout-'))

const fakeGitDir = join(scratchDir, 'fake-git')

after(() => rmSync(scratchDir, { recursive: true, force: true }))

// Stands in for git, so the fetch path runs with no network: "checkout" leaves the daemon's startup
// script in the fetch folder. FAKE_GIT_FAILS makes every call fail; FAKE_RIVAL_DAEMON plays a gate
// running beside this one that puts the same commit in place while this fetch is under way.
const FAKE_GIT = `#!/bin/bash
[ -n "\${FAKE_GIT_FAILS:-}" ] && exit 1
[ "$3" = checkout ] || exit 0
touch "$2/s10bespok3d-daemon"
[ -z "\${FAKE_RIVAL_DAEMON:-}" ] || mkdir -p "$FAKE_RIVAL_DAEMON"
`
mkdirSync(fakeGitDir)
writeFileSync(join(fakeGitDir, 'git'), FAKE_GIT, { mode: 0o755 })

function freshCache(cacheName) {
  const cacheHome = join(scratchDir, cacheName)
  return { cacheHome, daemonDir: join(cacheHome, 'bespok3d', `daemon-${pinnedCommit}`) }
}

function runFetch(cacheHome, environment = {}) {
  return runCheckout({ XDG_CACHE_HOME: cacheHome, PATH: `${fakeGitDir}:/usr/bin:/bin`, ...environment })
}

function runCheckout(environment) {
  const baseEnvironment = { ...process.env }
  delete baseEnvironment.B3D_DAEMON_DIR
  return spawnSync('/bin/bash', [checkoutScript], {
    encoding: 'utf8',
    env: { ...baseEnvironment, ...environment },
  })
}

describe('the daemon the adapter gates check against', () => {
  it('is the folder B3D_DAEMON_DIR names, when it is an absolute path to a folder', () => {
    const checkout = runCheckout({ B3D_DAEMON_DIR: scratchDir })
    assert.equal(checkout.status, 0)
    assert.equal(checkout.stdout, `${scratchDir}\n`)
  })

  it('is refused when B3D_DAEMON_DIR is a relative path', () => {
    const checkout = runCheckout({ B3D_DAEMON_DIR: 'daemon' })
    assert.equal(checkout.status, 1)
    assert.equal(checkout.stdout, '')
    assert.match(checkout.stderr, /must be an absolute path/)
  })

  it('is refused when B3D_DAEMON_DIR names no folder', () => {
    const checkout = runCheckout({ B3D_DAEMON_DIR: join(scratchDir, 'no-such-daemon') })
    assert.equal(checkout.status, 1)
    assert.equal(checkout.stdout, '')
    assert.match(checkout.stderr, /names no folder/)
  })

  it('is the cached copy of the pinned commit, with no fetch, once it is cached', () => {
    const cacheHome = join(scratchDir, 'cache')
    const cachedDaemon = join(cacheHome, 'bespok3d', `daemon-${pinnedCommit}`)
    mkdirSync(cachedDaemon, { recursive: true })
    const checkout = runCheckout({ XDG_CACHE_HOME: cacheHome, PATH: '/nonexistent' })
    assert.equal(checkout.status, 0)
    assert.equal(checkout.stdout, `${cachedDaemon}\n`)
  })

  it('is fetched whole into the cache, with no fetch folder left behind', () => {
    const { cacheHome, daemonDir } = freshCache('fetch')
    const checkout = runFetch(cacheHome)
    assert.equal(checkout.status, 0)
    assert.equal(checkout.stdout, `${daemonDir}\n`)
    assert.ok(existsSync(join(daemonDir, 's10bespok3d-daemon')))
    assert.deepEqual(readdirSync(join(cacheHome, 'bespok3d')), [`daemon-${pinnedCommit}`])
  })

  it('is the copy a gate beside it put in place first, with this fetch cleaned up', () => {
    const { cacheHome, daemonDir } = freshCache('rival')
    const checkout = runFetch(cacheHome, { FAKE_RIVAL_DAEMON: daemonDir })
    assert.equal(checkout.status, 0)
    assert.equal(checkout.stdout, `${daemonDir}\n`)
    assert.deepEqual(readdirSync(daemonDir), [])
    assert.deepEqual(readdirSync(join(cacheHome, 'bespok3d')), [`daemon-${pinnedCommit}`])
  })

  it('is refused, leaving nothing in the cache, when the fetch fails', () => {
    const { cacheHome } = freshCache('offline')
    const checkout = runFetch(cacheHome, { FAKE_GIT_FAILS: '1' })
    assert.equal(checkout.status, 1)
    assert.equal(checkout.stdout, '')
    assert.match(checkout.stderr, /Cannot fetch the daemon/)
    assert.deepEqual(readdirSync(join(cacheHome, 'bespok3d')), [])
  })
})

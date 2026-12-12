// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { adapterManifestProblem } from './adapter-manifest.mjs'
import { releasedManifest } from './released-manifest.mjs'

const STEP_IDS = ['preflight', 'verify', 'remove-boot-hook', 'start-daemon', 'remove-files', 'power-cycle']

function packageManifest() {
  return { name: 'acme-printer', kind: 'adapter', version: '1.0.0', files: [] }
}

function declaredMetadata() {
  return {
    sdk_version: 1,
    client: 'files/client.js',
    adapter: {
      vendor: 'Acme',
      description: 'An Acme printer',
      restart_seconds: 42,
      defaults: { ssh_user: 'root', ssh_port: 22, ssh_password_hint: 'acme', runtime_user: 'lava' },
      env_vars: [{ name: 'BESPOK3D', value: '/opt/acme/b3d', description: 'Workspace root' }],
      jinni_package: 'bespok3d-jinni-acme',
      jinni_version: '0.4.0',
      workspace_root: '/opt/acme/b3d',
      daemon_log: '/opt/acme/b3d/logs/daemon.log',
      steps: STEP_IDS.map((stepId) => ({ id: stepId, label: `Label ${stepId}`, detail: `Detail ${stepId}` })),
      enroll_steps: ['preflight', 'verify'],
      lifecycle: { deactivate: ['remove-boot-hook'], reactivate: ['start-daemon'], remove: ['remove-files'], reboot: ['power-cycle'] },
    },
  }
}

describe('the released adapter manifest', () => {
  it('is the package manifest with the declared facts over it', () => {
    const released = releasedManifest({ ...packageManifest(), client: 'stale.js' }, declaredMetadata())

    assert.equal(released.name, 'acme-printer')
    assert.equal(released.client, 'files/client.js')
  })

  it('keeps a package fact the declared facts leave undefined, as the JSON the release writes does', () => {
    const released = releasedManifest(packageManifest(), { ...declaredMetadata(), name: undefined })

    assert.equal(released.name, 'acme-printer')
  })

  it('passes when the declared facts are complete', () => {
    assert.equal(adapterManifestProblem(releasedManifest(packageManifest(), declaredMetadata())), undefined)
  })

  it('names the problem when the package is not an adapter', () => {
    const plugin = { ...packageManifest(), kind: 'plugin' }

    assert.equal(adapterManifestProblem(releasedManifest(plugin, declaredMetadata())), 'package is not an adapter')
  })

  it('names a lifecycle step the client does not serve', () => {
    const metadata = declaredMetadata()
    const lifecycle = { ...metadata.adapter.lifecycle, reboot: ['power-cycle', 'reflash'] }
    const unserved = { ...metadata, adapter: { ...metadata.adapter, lifecycle } }

    assert.equal(adapterManifestProblem(releasedManifest(packageManifest(), unserved)), 'names a step reflash its client does not serve')
  })
})

const WRITE_RELEASED_MANIFEST = fileURLToPath(new URL('./write-released-manifest.mjs', import.meta.url))

function adapterWithoutManifest() {
  const adapterDir = mkdtempSync(join(tmpdir(), 'adapter-without-manifest-'))

  mkdirSync(join(adapterDir, 'client'))
  writeFileSync(join(adapterDir, 'client', 'metadata.ts'), 'export const ADAPTER_MANIFEST_METADATA = {}\n')

  return adapterDir
}

describe('releasing an adapter with no manifest.json', () => {
  it('stops with one line naming the missing file', () => {
    const adapterDir = adapterWithoutManifest()

    try {
      const release = spawnSync(process.execPath, [WRITE_RELEASED_MANIFEST, adapterDir, join(adapterDir, 'out.json')], {
        encoding: 'utf-8',
      })

      assert.equal(release.status, 1)
      assert.match(release.stderr, /^The adapter adapter-without-manifest-\w+ has no manifest\.json\.\n$/)
    } finally {
      rmSync(adapterDir, { recursive: true, force: true })
    }
  })
})

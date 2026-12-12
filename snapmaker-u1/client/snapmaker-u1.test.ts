// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import type { AdapterPrinter } from '@bespok3d/contract/adapter-sdk'

import { SNAPMAKER_U1_STEPS } from './adapter-client'
import { ENROLL_STEPS, OP_STEPS } from './enroll-steps'
import { ENV_VARS } from './env-vars'
import { verifyEnrolled, writeLayerActive } from './overlay'
import { isPrinting } from './print-state'
import { patchNginx, patchS90lmd } from './stock-patches'
import { JINNI_VERSION } from './version'

// A printer whose exec is answered by command substring. The sentinel '__throw__' makes exec reject,
// the way a non-zero `test` exit does on the real device.
function answeringPrinter(reply: (command: string) => string): AdapterPrinter {
  return {
    exec: (command: string) => {
      const out = reply(command)

      return out === '__throw__' ? Promise.reject(new Error('non-zero exit')) : Promise.resolve(out)
    },
  } as unknown as AdapterPrinter
}

function jsonBeside(relativePath: string): Record<string, string> {
  return JSON.parse(readFileSync(new URL(relativePath, import.meta.url), 'utf-8'))
}

const PATHS_JSON = jsonBeside('../jinni/paths.json')

const VERSION_JSON = jsonBeside('../jinni/version.json')

// The repo checks against one pinned daemon commit, which scripts/daemon-checkout.sh fetches and names
// in B3D_DAEMON_DIR. A daemon beside the repo may be any commit, so it is never guessed. The jinni tests
// find it the same way.
// Read inside the tests that need it, so a missing daemon fails only those and every other test runs.
function daemonFile(fileName: string): string {
  const daemonDir = process.env.B3D_DAEMON_DIR
  if (!daemonDir || !isAbsolute(daemonDir)) {
    throw new Error(
      'B3D_DAEMON_DIR names no daemon by an absolute path: the pinned daemon could not be fetched (see ' +
        'the message from scripts/daemon-checkout.sh above), or set B3D_DAEMON_DIR to a daemon checkout.',
    )
  }

  return readFileSync(join(daemonDir, fileName), 'utf-8')
}

function daemonStartupScript(): string {
  return daemonFile('s10bespok3d-daemon')
}

const SAMPLE_NGINX = ['server {', '    listen 80;', '    location / { }', '}'].join('\n')

const SAMPLE_INIT_SCRIPT = ['#!/bin/sh', '', 'start-stop-daemon -S -b -x /usr/bin/lmd'].join('\n')

function startBranchOf(script: string): string {
  const startBlockMatch = script.match(/start\)([\s\S]*?);;/)
  expect(startBlockMatch, 'start) branch must exist').toBeTruthy()

  return startBlockMatch![1]
}

describe('writeLayerActive (the /oem/.debug overlay flag)', () => {
  it('is true when /oem/.debug is present', async () => {
    expect(await writeLayerActive(answeringPrinter(() => 'yes\n'))).toBe(true)
  })

  it('is false when /oem/.debug is absent (the post-OTA state)', async () => {
    expect(await writeLayerActive(answeringPrinter(() => 'no\n'))).toBe(false)
  })
})

describe('verifyEnrolled (set up AND will persist: repair vs recover discriminator)', () => {
  it('is false when the write layer was reset, even though the workspace survives the OTA', async () => {
    expect(await verifyEnrolled(answeringPrinter((command) => (command.includes('.debug') ? 'no' : '')))).toBe(false)
  })

  it('is true when the write layer is intact and the workspace exists (a repairable daemon glitch)', async () => {
    expect(await verifyEnrolled(answeringPrinter((command) => (command.includes('.debug') ? 'yes' : '')))).toBe(true)
  })

  it('is false when the write layer is intact but the workspace is missing', async () => {
    expect(await verifyEnrolled(answeringPrinter((command) => (command.includes('.debug') ? 'yes' : '__throw__')))).toBe(false)
  })
})

describe('patchNginx', () => {
  it('inserts the bespok3d locations include before the closing brace', () => {
    const result = patchNginx(SAMPLE_NGINX)
    expect(result).toContain('include /userdata/bespok3d/etc/nginx/locations/*.conf')
    expect(result.trimEnd()).toMatch(/\}$/)
  })

  it('is idempotent: already-patched content is returned unchanged', () => {
    const patched = patchNginx(SAMPLE_NGINX)
    expect(patchNginx(patched)).toBe(patched)
  })

  it('throws when the config does not end with a closing brace', () => {
    expect(() => patchNginx('server {\n  listen 80;\n')).toThrow('Unexpected nginx config format')
  })
})

describe('patchS90lmd', () => {
  it('inserts the bespok3d hook on the line immediately after the shebang', () => {
    const lines = patchS90lmd(SAMPLE_INIT_SCRIPT).split('\n')
    expect(lines[0]).toBe('#!/bin/sh')
    expect(lines[1]).toContain('S99bespok3d')
  })

  it('is idempotent: already-patched content is returned unchanged', () => {
    const patched = patchS90lmd(SAMPLE_INIT_SCRIPT)
    expect(patchS90lmd(patched)).toBe(patched)
  })

  it('throws when the script does not begin with a shebang', () => {
    expect(() => patchS90lmd('no shebang here')).toThrow('Unexpected S90lmd format')
  })
})

describe('s10bespok3d-daemon startup script', () => {
  it('points DAEMON_DIR at var/lib/daemon and never the legacy var/lib/demon', () => {
    expect(daemonStartupScript()).toContain('DAEMON_DIR=/userdata/bespok3d/var/lib/daemon')
    expect(daemonStartupScript()).not.toContain('var/lib/demon')
  })

  it('frees port 4269 in the start branch so an orphaned daemon cannot block the bind', () => {
    expect(daemonStartupScript()).toContain('free_port')
    expect(daemonStartupScript()).toMatch(/start\)[\s\S]*free_port/)
  })

  it('defines rotate_log and calls it before nohup in the start branch', () => {
    expect(daemonStartupScript()).toContain('rotate_log()')
    const startBlock = startBranchOf(daemonStartupScript())
    const rotateIndex = startBlock.indexOf('rotate_log')
    const nohupIndex = startBlock.indexOf('nohup')
    expect(rotateIndex).toBeGreaterThanOrEqual(0)
    expect(nohupIndex).toBeGreaterThanOrEqual(0)
    expect(rotateIndex).toBeLessThan(nohupIndex)
  })

  it('rotates unconditionally on every start so retries do not accumulate tracebacks', () => {
    expect(daemonStartupScript()).not.toContain('LOG_MAX_BYTES')
    expect(daemonStartupScript()).not.toContain('rotate_log_if_too_big')
    const rotateBody = daemonStartupScript().match(/rotate_log\(\)\s*{([\s\S]*?)}/)
    expect(rotateBody, 'rotate_log body must exist').toBeTruthy()
    expect(rotateBody![1]).not.toMatch(/wc -c|LOG_MAX_BYTES|-le|-gt/)
  })

  it('rotates by renaming to .prev so the verify step shows only this attempt log', () => {
    expect(daemonStartupScript()).toMatch(/mv "\$LOG_FILE" "\$LOG_FILE\.prev"/)
    expect(daemonStartupScript()).not.toMatch(/\$LOG_FILE\.1/)
  })
})

describe('isPrinting (preflight print-state parse)', () => {
  function stats(state: string): string {
    return JSON.stringify({ result: { status: { print_stats: { state } } } })
  }

  it('treats printing and paused as busy', () => {
    expect(isPrinting(stats('printing'))).toBe(true)
    expect(isPrinting(stats('paused'))).toBe(true)
  })

  it('treats standby/complete/error as idle', () => {
    expect(isPrinting(stats('standby'))).toBe(false)
    expect(isPrinting(stats('complete'))).toBe(false)
  })

  it('treats unparseable or empty Moonraker output as idle (allow)', () => {
    expect(isPrinting('')).toBe(false)
    expect(isPrinting('not json')).toBe(false)
  })
})

describe('adapter env vars', () => {
  function valueOf(name: string): string | undefined {
    return ENV_VARS.find((envVar) => envVar.name === name)?.value
  }

  it('sources path values from the shared paths.json, never a second hardcoded copy', () => {
    expect(valueOf('KLIPPER_SRC')).toBe(PATHS_JSON.KLIPPER_SRC)
    expect(valueOf('RUNTIME_USER')).toBe(PATHS_JSON.RUNTIME_USER)
    expect(valueOf('BESPOK3D')).toBe(PATHS_JSON.BESPOK3D)
    expect(valueOf('MOONRAKER_COMPONENTS')).toBe(PATHS_JSON.MOONRAKER_COMPONENTS)
  })
})

describe('adapter jinni version', () => {
  it('sources the jinni version from the shared version.json, never a second hardcoded copy', () => {
    expect(JINNI_VERSION).toBe(VERSION_JSON.jinni_version)
  })
})

describe('adapter step order', () => {
  // The boot dispatcher is copied from the daemon in place, so it can only be installed after it.
  it('installs the boot dispatcher after the daemon', () => {
    const stepIds = ENROLL_STEPS.map((step) => step.id)

    expect(stepIds.indexOf('deploy-s99')).toBeGreaterThan(stepIds.indexOf('deploy-daemon'))
  })

  it('offers the app a venv refresh for a daemon it keeps', () => {
    expect(OP_STEPS.map((step) => step.id)).toContain('refresh-daemon-venv')
  })

  it('serves every step under a distinct id, so the app can never run the wrong one', () => {
    const stepIds = SNAPMAKER_U1_STEPS.map((step) => step.id)

    expect(new Set(stepIds).size).toBe(stepIds.length)
  })
})

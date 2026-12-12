// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The checks the app runs before a daemon repair, with the commands and the refusal the 0.7.7 app
// used for them.
import { describe, expect, it } from 'vitest'

import type { AdapterClientStep, AdapterLogLevel, AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { DAEMON_CHECK_STEPS, daemonDiagnosisCommand } from './daemon-checks'
import { fakePrinter } from './testing/fake-printer'
import { stepContext } from './testing/step-context'

const DIAGNOSIS_COMMAND_077 =
  'out=""; ' +
  `[ -d '/userdata/bespok3d'/var/lib/demon ] && out="$out stale-demon-dir"; ` +
  `[ -f '/userdata/bespok3d'/var/lib/daemon/daemon.py ] || out="$out missing-daemon.py"; ` +
  `grep -q 'var/lib/demon' '/userdata/bespok3d'/etc/init.d/autostart/s10bespok3d-daemon 2>/dev/null && out="$out wrong-autostart-path"; ` +
  `netstat -ltnp 2>/dev/null | grep -q ':4269 ' && out="$out port-4269-occupied"; ` +
  '[ -z "$out" ] && out=" no-issues-detected"; ' +
  'echo "Diagnosis:$out"'

const WRITE_LAYER_CHECK = 'test -f /oem/.debug && echo yes || echo no'

const RESET_WRITE_LAYER_REFUSAL =
  "This printer's write layer was reset, which happens after a firmware update, so a daemon repair will not stick. Run full recovery to rebuild it."

function checkStep(stepId: string): AdapterClientStep {
  const step = DAEMON_CHECK_STEPS.find((candidate) => candidate.id === stepId)
  if (!step) throw new Error(`snapmaker-u1 has no ${stepId} step`)

  return step
}

// A printer that answers the diagnosis with what a daemon left in a stale directory reports.
function diagnosedSdk(logLines: [AdapterLogLevel, string][]): AdapterSdk {
  return {
    printer: { exec: async () => 'Diagnosis: stale-demon-dir\n' },
    log: async (level: AdapterLogLevel, text: string) => { logLines.push([level, text]) },
  } as unknown as AdapterSdk
}

describe('verify-enrolled', () => {
  it('passes a printer whose write layer and workspace are both in place', async () => {
    const printer = fakePrinter({ '/oem/.debug': '' })

    await checkStep('verify-enrolled').run(printer.sdk, stepContext())
    expect(printer.commands).toEqual([WRITE_LAYER_CHECK, 'test -d /userdata/bespok3d'])
  })

  it('refuses a printer whose write layer a firmware update reset', async () => {
    const printer = fakePrinter()

    await expect(checkStep('verify-enrolled').run(printer.sdk, stepContext())).rejects.toThrow(RESET_WRITE_LAYER_REFUSAL)
    expect(printer.commands).toEqual([WRITE_LAYER_CHECK])
  })

  it('refuses a printer whose workspace is gone', async () => {
    const printer = fakePrinter({ '/oem/.debug': '' })
    printer.failingCommand = /^test -d /

    await expect(checkStep('verify-enrolled').run(printer.sdk, stepContext())).rejects.toThrow(RESET_WRITE_LAYER_REFUSAL)
  })
})

describe('diagnose-daemon', () => {
  it('runs the diagnosis 0.7.7 ran', async () => {
    const printer = fakePrinter()

    expect(daemonDiagnosisCommand()).toBe(DIAGNOSIS_COMMAND_077)
    await checkStep('diagnose-daemon').run(printer.sdk, stepContext())
    expect(printer.commands).toEqual([DIAGNOSIS_COMMAND_077])
  })

  it('logs the one diagnosis line the printer answered', async () => {
    const logLines: [AdapterLogLevel, string][] = []

    await checkStep('diagnose-daemon').run(diagnosedSdk(logLines), stepContext())
    expect(logLines).toEqual([['info', 'Diagnosis: stale-demon-dir']])
  })
})

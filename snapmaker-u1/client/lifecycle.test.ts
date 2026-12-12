// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The lifecycle half the adapter owns: what deactivating, reactivating, removing and power cycling
// send the printer. The expected commands are the ones the 0.7.7 app sent from its own printer ops.
import { describe, expect, it } from 'vitest'

import type { AdapterClientStep } from '@bespok3d/contract/adapter-sdk'

import { SNAPMAKER_U1_STEPS } from './adapter-client'
import { ENROLL_STEPS } from './enroll-steps'
import { bespok3dRemovalCommand, LIFECYCLE } from './lifecycle'
import { fakePrinter } from './testing/fake-printer'
import type { FakePrinter, PrinterCall } from './testing/fake-printer'
import { calls077Of } from './testing/recorded-077'
import { stepContext } from './testing/step-context'

const STOCK_S90LMD = ['#!/bin/sh', '', 'start-stop-daemon -S -b -x /usr/bin/lmd'].join('\n')

const REMOVAL_COMMAND_077 =
  "sed -i '/S99bespok3d/d' /etc/init.d/S90lmd" +
  " && sed -i '/bespok3d\\/etc\\/nginx\\/locations/d' /etc/nginx/sites-enabled/fluidd" +
  ' && rm -f /etc/init.d/S99bespok3d' +
  ' && rm -f /etc/udev/rules.d/70-wlan0-mac.rules' +
  ' ; rm -f /var/db/dhcpcd ; mkdir -p /var/db/dhcpcd' +
  ' ; rm -rf /userdata/bespok3d' +
  ' ; rm -f /oem/.debug'

function lifecycleStep(stepId: string): AdapterClientStep {
  const step = SNAPMAKER_U1_STEPS.find((candidate) => candidate.id === stepId)
  if (!step) throw new Error(`snapmaker-u1 has no ${stepId} step`)

  return step
}

async function callsOfStep(printer: FakePrinter, stepId: string): Promise<PrinterCall[]> {
  await lifecycleStep(stepId).run(printer.sdk, stepContext())

  return printer.calls
}

function execs(...commands: string[]): PrinterCall[] {
  return commands.map((command) => ({ kind: 'exec', target: command }))
}

// The app composes each printer op from the daemon-side work it owns plus these lists, so the ids are
// the contract: a rename here silently drops a step out of an op the user is watching run.
describe('the lifecycle lists the app builds its printer ops from', () => {
  it('names the steps of each op, in order', () => {
    expect(LIFECYCLE).toEqual({
      deactivate: ['remove-boot-hook'],
      reactivate: ['remove-marker', 'restore-includes', 'restore-boot-hook', 'start-daemon'],
      remove: ['remove-files'],
      reboot: ['power-cycle'],
    })
  })

  it('serves every step a lifecycle list names', () => {
    const lifecycleIds = Object.values(LIFECYCLE).flat()

    expect(lifecycleIds.filter((stepId) => !SNAPMAKER_U1_STEPS.some((step) => step.id === stepId))).toEqual([])
  })

  it('starts the daemon on reactivation with the enroll step itself, so the two can never drift apart', () => {
    expect(lifecycleStep('start-daemon')).toBe(ENROLL_STEPS.find((step) => step.id === 'start-daemon'))
  })
})

describe('what each lifecycle step sends the printer', () => {
  it('remove-boot-hook takes S99bespok3d out of the firmware boot script', async () => {
    expect(await callsOfStep(fakePrinter(), 'remove-boot-hook')).toEqual(execs("sed -i '/S99bespok3d/d' /etc/init.d/S90lmd"))
  })

  it('remove-marker clears the deactivated flag', async () => {
    expect(await callsOfStep(fakePrinter(), 'remove-marker')).toEqual(execs('rm -f /userdata/bespok3d/etc/deactivated'))
  })

  // Enrollment's own include step ends with the same five writes reactivation repeats.
  it('restore-includes writes the five include lines enrollment writes', async () => {
    expect(await callsOfStep(fakePrinter(), 'restore-includes')).toEqual(calls077Of('stock-integration').slice(-5))
  })

  it('restore-boot-hook patches a stock boot script the way enrollment does', async () => {
    const printer = fakePrinter({ '/etc/init.d/S90lmd': STOCK_S90LMD })

    expect(await callsOfStep(printer, 'restore-boot-hook')).toEqual(calls077Of('stock-integration').slice(0, 2))
  })

  it('restore-boot-hook leaves a boot script that already has the hook alone', async () => {
    const printer = fakePrinter({ '/etc/init.d/S90lmd': STOCK_S90LMD })
    await lifecycleStep('restore-boot-hook').run(printer.sdk, stepContext())
    printer.calls.length = 0

    expect(await callsOfStep(printer, 'restore-boot-hook')).toEqual([{ kind: 'read', target: '/etc/init.d/S90lmd' }])
  })

  it('remove-files sends the one removal command 0.7.7 sent', async () => {
    expect(bespok3dRemovalCommand()).toBe(REMOVAL_COMMAND_077)
    expect(await callsOfStep(fakePrinter(), 'remove-files')).toEqual(execs(REMOVAL_COMMAND_077))
  })

  it('power-cycle asks for a reboot and leaves the waiting to the app', async () => {
    expect(await callsOfStep(fakePrinter(), 'power-cycle')).toEqual(execs('reboot'))
  })

  it('power-cycle takes the link dropping as the printer going down, not as a failure', async () => {
    const printer = fakePrinter()
    printer.cutPoint = /^reboot$/

    await expect(lifecycleStep('power-cycle').run(printer.sdk, stepContext())).resolves.toBeUndefined()
  })
})

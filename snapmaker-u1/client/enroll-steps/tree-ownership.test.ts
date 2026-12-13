// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'

import { stepDeployS99 } from './stock-integration'
import { stepCreateWorkspace } from './workspace'
import { fakePrinter } from '../testing/fake-printer'
import { stepContext } from '../testing/step-context'

const DISPATCHER_WITH_HEAL = ['#!/bin/sh', 'case "$1" in', '    heal)       heal ;;', 'esac'].join('\n')
const KLIPPER_LOG_FOLDER = '/userdata/bespok3d/var/logs'

// A re-enrollment after a firmware update finds a tree an older enrollment gave to the Klipper user;
// a link left there would carry root's first write out of the tree.
describe('the tree goes back to root before the enrollment writes into it', () => {
  it('runs the packaged dispatcher hand-back from its bytes, before anything else', async () => {
    var printer = fakePrinter()
    printer.daemonRelease = { edited: { S99bespok3d: DISPATCHER_WITH_HEAL } }

    await stepCreateWorkspace(printer.sdk)

    expect(printer.calls[0]).toEqual({ kind: 'execWithInput', target: 'sh -s heal' })
    expect(printer.uploads).toEqual([])
  })

  it('asks no hand-back of a packaged dispatcher that has none', async () => {
    var printer = fakePrinter()

    await stepCreateWorkspace(printer.sdk)

    expect(printer.calls.map((call) => call.kind)).toEqual(['exec'])
  })

  it('never changes the mode of a link left in the tree', async () => {
    var printer = fakePrinter()

    await stepCreateWorkspace(printer.sdk)

    expect(printer.commands[0]).toContain('[ -L "$folder" ] || chmod 755 "$folder"')
    expect(printer.commands[0]).not.toContain('chmod -R')
  })
})

// A printer enrolled before has no folder for the Klipper extras' logs, and once the tree is root's
// the Klipper user can no longer make one.
describe('the Klipper log folder', () => {
  it('is made for the Klipper user after the tree goes back to root', async () => {
    var printer = fakePrinter()

    await stepDeployS99(printer.sdk, stepContext())

    const handBack = printer.commands.findIndex((command) => command.includes(' heal; fi'))
    const logFolder = printer.commands.indexOf(`mkdir -p ${KLIPPER_LOG_FOLDER} && chown -h lava:lava ${KLIPPER_LOG_FOLDER}`)
    expect(handBack).toBeGreaterThanOrEqual(0)
    expect(logFolder).toBeGreaterThan(handBack)
  })
})

// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The printer must receive, call for call, what the 0.7.7 client sent it: the sandbox changes how the
// client reaches the printer, never what the printer is told. The expected calls are a recording of
// the 0.7.7 client itself, so a drift here is a change in what reaches the printer.
import { describe, expect, it } from 'vitest'

import type { AdapterSdk, AdapterStepContext } from '@bespok3d/contract/adapter-sdk'

import { stepEnrollDaemonKey, stepGenerateDaemonCert } from './enroll-steps/app-link'
import { stepDeployDaemon, stepRefreshDaemonVenv } from './enroll-steps/daemon-install'
import { stepStartDaemon, stepVerify } from './enroll-steps/final-checks'
import { stepPreflight } from './enroll-steps/preflight'
import { stepDeployS99, stepKlipperIncludes, stepPatchNginx, stepPatchS90lmd, stepStableNetwork } from './enroll-steps/stock-integration'
import { stepCreateWorkspace } from './enroll-steps/workspace'
import { stepFixWifiPersistence, stepRebootAndReconnect, stepUnlockOverlay } from './enroll-steps/write-layer'
import { uploadAdapterJinni } from './jinni-deploy'
import { BESPOK3D, DAEMON_BASE, SYSTEM_VERSION_FILE } from './paths'
import { printStateCommand } from './print-state'
import { fakePrinter, forgetSentSoFar } from './testing/fake-printer'
import type { PrinterCall } from './testing/fake-printer'
import { calls077Of } from './testing/recorded-077'
import type { Recorded077Scenario } from './testing/recorded-077'
import { stepContext } from './testing/step-context'

type StepRun = (sdk: AdapterSdk) => Promise<unknown>

interface Scenario {
  name: Recorded077Scenario
  startingFiles?: Record<string, string>
  setup?: StepRun
  run: StepRun
  // What the port changed on purpose, applied to the 0.7.7 calls; every one is a reported deviation.
  deliberateChange?: (calls077: PrinterCall[]) => PrinterCall[]
}

const STOCK_FILES = {
  '/etc/init.d/S90lmd': ['#!/bin/sh', '', 'start-stop-daemon -S -b -x /usr/bin/lmd'].join('\n'),
  '/etc/nginx/sites-enabled/fluidd': ['server {', '    listen 80;', '    location / { }', '}'].join('\n'),
}

const LINKED_COMPUTER = { clientFingerprint: 'FP-1', daemonToken: 'token-1', clientLabel: 'Studio Mac', clientPublicKey: 'PUBLIC KEY' }

// 0.7.7 asked Moonraker over HTTP from the app; the sandbox has no network, so the printer asks itself.
function printStateAskedOnPrinter(calls077: PrinterCall[]): PrinterCall[] {
  return [calls077[0], { kind: 'exec', target: printStateCommand() }, ...calls077.slice(1)]
}

// 0.7.7 sent `hostname` to remember the printer and polled for it after the reboot; the app now waits.
function rebootWaitedForByApp(calls077: PrinterCall[]): PrinterCall[] {
  return [...calls077.filter((call) => call.target !== 'hostname'), { kind: 'waitBack', target: '' }]
}

// 0.7.7 handed the whole tree to the Klipper user, so it could swap what root runs or point a pidfile
// at a system file; root now keeps the tree, and every folder of it stays readable by all. A link the
// old owner left at the version file is dropped, and a link in the tree is never followed.
const WORKSPACE_FOLDERS = [
  '', '/bin', '/sbin', '/etc', '/etc/daemon', '/etc/init.d', '/etc/init.d/autostart', '/etc/nginx',
  '/etc/nginx/locations', '/home', '/root', '/run', '/usr', '/usr/local', '/usr/local/plugins', '/var',
  '/var/db', '/var/lib', '/var/log',
]

function treeKeptByRoot(command077: string): string {
  const folders = WORKSPACE_FOLDERS.map((folder) => `${BESPOK3D}${folder}`).join(' ')
  const keptReadable = `for folder in ${folders}; do [ -L "$folder" ] || chmod 755 "$folder"; done`
  const linkDropped = `([ ! -L ${SYSTEM_VERSION_FILE} ] || rm -f ${SYSTEM_VERSION_FILE}) &&\n    ([ -f ${SYSTEM_VERSION_FILE} ] ||`

  return command077
    .replace(`([ -f ${SYSTEM_VERSION_FILE} ] ||`, linkDropped)
    .replace(/chmod \+t[\s\S]*$/, keptReadable)
}

function workspaceKeptByRoot(calls077: PrinterCall[]): PrinterCall[] {
  return calls077.map((call) => ({ ...call, target: treeKeptByRoot(call.target) }))
}

// A tree 0.7.7 gave away goes back to root as soon as the dispatcher that can do it is in place; then
// the one folder the Klipper extras write to is made for the Klipper user.
function treeHandedBackToRoot(calls077: PrinterCall[]): PrinterCall[] {
  const healTree = "if grep -q 'heal)' /etc/init.d/S99bespok3d; then /etc/init.d/S99bespok3d heal; fi"
  const klipperLogFolder = `mkdir -p ${BESPOK3D}/var/logs && chown -h lava:lava ${BESPOK3D}/var/logs`

  return [...calls077, { kind: 'exec', target: healTree }, { kind: 'exec', target: klipperLogFolder }]
}

async function deployDaemon(sdk: AdapterSdk): Promise<void> {
  await stepDeployDaemon(sdk, stepContext())
}

async function writeLayerThenReboot(sdk: AdapterSdk): Promise<void> {
  const unlockPatch = await stepUnlockOverlay(sdk)
  await stepFixWifiPersistence(sdk)
  await stepRebootAndReconnect(sdk, stepContext(unlockPatch))
}

async function activeWriteLayerKept(sdk: AdapterSdk): Promise<void> {
  const unlockPatch = await stepUnlockOverlay(sdk)
  await stepRebootAndReconnect(sdk, stepContext(unlockPatch))
}

async function stockIntegration(sdk: AdapterSdk): Promise<void> {
  await stepPatchS90lmd(sdk)
  await stepStableNetwork(sdk)
  await stepPatchNginx(sdk)
  await stepKlipperIncludes(sdk, stepContext())
}

async function bootAndWebPatches(sdk: AdapterSdk): Promise<void> {
  await stepPatchS90lmd(sdk)
  await stepPatchNginx(sdk)
}

async function finalChecks(sdk: AdapterSdk): Promise<void> {
  await stepStartDaemon(sdk)
  await stepVerify(sdk)
}

function withContext(run: (sdk: AdapterSdk, ctx: AdapterStepContext) => Promise<unknown>, extra: Partial<AdapterStepContext> = {}): StepRun {
  return (sdk) => run(sdk, stepContext(extra))
}

const SCENARIOS: Scenario[] = [
  { name: 'preflight', run: stepPreflight, deliberateChange: printStateAskedOnPrinter },
  { name: 'write-layer', run: writeLayerThenReboot, deliberateChange: rebootWaitedForByApp },
  { name: 'write-layer-already-active', startingFiles: { '/oem/.debug': '' }, run: activeWriteLayerKept },
  { name: 'workspace', run: stepCreateWorkspace, deliberateChange: workspaceKeptByRoot },
  { name: 'stock-integration', startingFiles: STOCK_FILES, run: stockIntegration },
  { name: 'stock-integration-patched', startingFiles: STOCK_FILES, setup: bootAndWebPatches, run: bootAndWebPatches },
  { name: 'deploy-s99-from-package', run: withContext(stepDeployS99), deliberateChange: treeHandedBackToRoot },
  { name: 'deploy-s99-from-daemon', startingFiles: { [`${DAEMON_BASE}/S99bespok3d`]: 'dispatcher' }, run: withContext(stepDeployS99), deliberateChange: treeHandedBackToRoot },
  { name: 'deploy-daemon-full', run: deployDaemon },
  { name: 'deploy-daemon-changed-only', setup: deployDaemon, run: withContext(stepDeployDaemon, { sendChangedFilesOnly: true }) },
  { name: 'refresh-daemon-venv', setup: deployDaemon, run: stepRefreshDaemonVenv },
  { name: 'deploy-jinni', setup: deployDaemon, run: withContext(uploadAdapterJinni) },
  { name: 'generate-daemon-cert-kept', startingFiles: { [`${BESPOK3D}/etc/daemon/server.crt`]: 'CERT' }, run: stepGenerateDaemonCert },
  { name: 'enroll-daemon-key-first', run: withContext(stepEnrollDaemonKey, LINKED_COMPUTER) },
  { name: 'enroll-daemon-key-no-identity', run: withContext(stepEnrollDaemonKey, { daemonToken: 'token-1' }) },
  { name: 'final-checks', run: finalChecks },
]

async function callsOf(scenario: Scenario): Promise<PrinterCall[]> {
  const printer = fakePrinter(scenario.startingFiles)
  await scenario.setup?.(printer.sdk)
  forgetSentSoFar(printer)
  await scenario.run(printer.sdk)

  return printer.calls
}

describe('what each step sends the printer, against what 0.7.7 sent', () => {
  it.each(SCENARIOS)('$name', async (scenario) => {
    const expected077 = calls077Of(scenario.name)
    const expected = scenario.deliberateChange ? scenario.deliberateChange(expected077) : expected077

    expect(await callsOf(scenario)).toEqual(expected)
  })

  // The fake printer runs no openssl, so the new certificate is never there to read back: 0.7.7 failed
  // on that same read, after the same calls.
  it('generate-daemon-cert-new', async () => {
    const printer = fakePrinter()

    await expect(stepGenerateDaemonCert(printer.sdk)).rejects.toThrow('server.crt')
    expect(printer.calls).toEqual(calls077Of('generate-daemon-cert-new'))
  })
})

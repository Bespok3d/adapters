// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'

import { stepDeployDaemon } from './daemon-install'
import { ADAPTER_PACKAGE, adapterManifest, DAEMON_PAYLOAD, daemonManifest, JINNI_PAYLOAD, packagedContent } from '../testing/fake-packages'
import { fakePrinter } from '../testing/fake-printer'
import { stepContext } from '../testing/step-context'
import { DAEMON_PACKAGE, ADAPTER_JINNI_PACKAGE } from '../packages'
import { BESPOK3D, DAEMON_BASE } from '../paths'

const AUTOSTART_SCRIPT = 's10bespok3d-daemon'
const DAEMON_RUNTIME = DAEMON_PAYLOAD.filter((payloadPath) => payloadPath !== AUTOSTART_SCRIPT)

const fullSend = stepContext()

describe('stepDeployDaemon', () => {
  // The whole point of the stage: a package whose signature does not check out must not put a byte on
  // the printer. Not "the error was raised": that nothing was uploaded and no command was run.
  it('leaves the printer untouched when the package is refused', async () => {
    const printer = fakePrinter()
    printer.packagesRefused = true

    await expect(stepDeployDaemon(printer.sdk, fullSend)).rejects.toThrow('package refused')

    expect(printer.files.size).toBe(0)
    expect(printer.commands).toEqual([])
  })

  // The boot dispatcher stays beside the daemon, for the step that installs it to copy; the daemon's
  // own autostart script goes to the autostart directory alone.
  it('places the daemon runtime and its boot dispatcher from the package, and its autostart script outside the runtime tree', async () => {
    const printer = fakePrinter()

    await stepDeployDaemon(printer.sdk, fullSend)

    DAEMON_RUNTIME.forEach((payloadPath) => {
      expect(printer.files.get(`${DAEMON_BASE}/${payloadPath}`)?.toString()).toBe(packagedContent(DAEMON_PACKAGE, payloadPath))
    })
    expect(printer.files.get(`${BESPOK3D}/etc/init.d/autostart/${AUTOSTART_SCRIPT}`)?.toString())
      .toBe(packagedContent(DAEMON_PACKAGE, AUTOSTART_SCRIPT))
    expect([...printer.files.keys()].filter((filePath) => filePath.includes('S99bespok3d'))).toEqual([`${DAEMON_BASE}/S99bespok3d`])
    expect(printer.files.has(`${DAEMON_BASE}/${AUTOSTART_SCRIPT}`)).toBe(false)
  })

  // The jinni travels in this adapter's own signed package, and the files placed on the printer are its
  // payload, never a copy read out of the adapter checkout the app was built from.
  it('places the jinni from the adapter package alone', async () => {
    const printer = fakePrinter()

    await stepDeployDaemon(printer.sdk, fullSend)

    JINNI_PAYLOAD.forEach((payloadPath) => {
      expect(printer.files.get(`${DAEMON_BASE}/${payloadPath}`)?.toString()).toBe(packagedContent(ADAPTER_PACKAGE, payloadPath))
    })
  })

  // Enrollment and repair send everything, so a printer whose files were damaged in place is put right
  // even where its hashes would never be asked.
  it('sends every daemon and jinni file in one stream when it is not an update', async () => {
    const printer = fakePrinter()

    await stepDeployDaemon(printer.sdk, fullSend)
    await stepDeployDaemon(printer.sdk, fullSend)

    expect(printer.streams).toHaveLength(2)
    expect(printer.streams[1].sort()).toEqual([...DAEMON_RUNTIME, ...JINNI_PAYLOAD].sort())
    expect(printer.commands.filter((command) => command.includes('sha256sum'))).toEqual([])
  })
})

// The step is minutes long and sends over a hundred files. A bar that cannot move while the file
// count beside it climbs reads as a hung app, so the upload reports how far through it is, and owns a
// slice of the bar so the reported number only ever climbs.
describe('stepDeployDaemon progress', () => {
  it('advances a file at a time through the upload and never reports backwards', async () => {
    const printer = fakePrinter()

    await stepDeployDaemon(printer.sdk, fullSend)

    const reports = printer.progress
    const uploadFractions = reports.filter(([hint]) => hint.startsWith('Uploading daemon files…')).map(([, fraction]) => fraction ?? -1)
    expect(uploadFractions).toHaveLength(DAEMON_RUNTIME.length + JINNI_PAYLOAD.length)
    expect(uploadFractions[uploadFractions.length - 1]).toBeCloseTo(0.88)
    const allFractions = reports.map(([, fraction]) => fraction).filter((fraction) => fraction !== undefined)
    expect(allFractions).toEqual([...allFractions].sort((earlier, later) => earlier - later))
  })
})

describe('stepDeployDaemon over an already enrolled printer', () => {
  // Installing over an existing tree clears what the two packages own and nothing else, so a printer
  // that is already enrolled keeps its certificate, its token, its daemon data and its installed
  // plugins through a reinstall, while a file the package no longer carries goes.
  it("preserves the printer's own files and drops the package's stale ones", async () => {
    const printerOwned = {
      [`${BESPOK3D}/etc/token`]: 'token',
      [`${BESPOK3D}/var/lib/plugins/camera/manifest.json`]: '{}',
      [`${DAEMON_BASE}/data/state.json`]: '{}',
    }
    const printer = fakePrinter({
      ...printerOwned,
      [`${DAEMON_BASE}/api/retired_route.py`]: 'old',
      [`${BESPOK3D}/var/lib/demon/daemon.py`]: 'misspelled',
    })

    await stepDeployDaemon(printer.sdk, fullSend)

    Object.keys(printerOwned).forEach((printerOwnedPath) => expect(printer.files.has(printerOwnedPath)).toBe(true))
    expect(printer.files.has(`${DAEMON_BASE}/api/retired_route.py`)).toBe(false)
    expect(printer.files.has(`${BESPOK3D}/var/lib/demon/daemon.py`)).toBe(false)
  })

  it('installs the wheels the package carries, offline, from files already on the printer', async () => {
    const printer = fakePrinter()

    await stepDeployDaemon(printer.sdk, fullSend)

    const installCommand = printer.commands.find((command) => command.includes('pip install'))
    expect(installCommand).toBe(
      `${BESPOK3D}/venv/bin/pip install --no-index --no-deps --force-reinstall '${DAEMON_BASE}/wheels/fastapi-0.115.0-py3-none-any.whl'`,
    )
  })
})

// The daemon reports the fingerprint each machinery package carried from these files, so the app can
// offer a daemon or a jinni rebuilt at the same version. The paths are spelled out: they are where the
// daemon reads them.
describe('stepDeployDaemon keeping the signed manifests', () => {
  const DAEMON_MANIFEST = `${DAEMON_BASE}/manifests/${DAEMON_PACKAGE}.json`
  const JINNI_MANIFEST = `${DAEMON_BASE}/manifests/${ADAPTER_JINNI_PACKAGE}.json`

  it('keeps the signed manifest of the daemon and of the jinni, byte for byte, with the mode of the payload', async () => {
    const printer = fakePrinter()

    await stepDeployDaemon(printer.sdk, fullSend)

    expect(printer.files.get(DAEMON_MANIFEST)?.toString()).toBe(daemonManifest())
    expect(printer.files.get(JINNI_MANIFEST)?.toString()).toBe(adapterManifest())
    expect(printer.commands).toContain(`chmod 644 '${DAEMON_MANIFEST}' '${JINNI_MANIFEST}'`)
  })

  // A full send clears every entry the packages own, and the manifests must not be among them.
  it('keeps them through a second full send', async () => {
    const printer = fakePrinter()
    await stepDeployDaemon(printer.sdk, fullSend)
    printer.cutPoint = /^mkdir -p '[^']*\/manifests'$/

    await expect(stepDeployDaemon(printer.sdk, fullSend)).rejects.toThrow('connection lost')

    expect(printer.files.get(DAEMON_MANIFEST)?.toString()).toBe(daemonManifest())
    expect(printer.files.get(JINNI_MANIFEST)?.toString()).toBe(adapterManifest())
  })
})

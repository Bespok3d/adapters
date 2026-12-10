// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, it, expect, vi } from 'vitest'

import { syncPayload } from './package-deploy'
import { openDaemonPayload, openJinniPayload } from './packaged-payloads'
import { DAEMON_PACKAGE } from './packages'
import { DAEMON_BASE } from './paths'
import { ADAPTER_PACKAGE, DAEMON_PAYLOAD, JINNI_PAYLOAD, packagedContent } from './testing/fake-packages'
import { fakePrinter, forgetSentSoFar } from './testing/fake-printer'
import type { FakePrinter } from './testing/fake-printer'
import { sha256Hex } from './testing/fake-venv'

async function syncDaemon(printer: FakePrinter, sendChangedFilesOnly: boolean): Promise<void> {
  const daemonPayload = await openDaemonPayload(printer.sdk)
  await syncPayload({ sdk: printer.sdk, remoteBase: DAEMON_BASE, sources: [daemonPayload.source], sendChangedFilesOnly, progressLabel: 'Sending' })
}

async function printerWithDaemon(): Promise<FakePrinter> {
  const printer = fakePrinter()
  await syncDaemon(printer, false)
  forgetSentSoFar(printer)

  return printer
}

function shippedHashes(packageName: string, payloadPaths: readonly string[]): Map<string, string> {
  return new Map(payloadPaths.map((payloadPath): [string, string] => [payloadPath, sha256Hex(Buffer.from(packagedContent(packageName, payloadPath)))]))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('syncPayload as an update', () => {
  // The sandbox page is not a secure context, so its crypto has no subtle digest.
  it('sends only the changed file on a page with no crypto.subtle', async () => {
    vi.stubGlobal('crypto', {})
    const printer = await printerWithDaemon()
    printer.daemonRelease = { edited: { 'core/state.py': 'state, edited' } }

    await syncDaemon(printer, true)

    expect(printer.streams).toEqual([['core/state.py']])
    expect(printer.files.get(`${DAEMON_BASE}/core/state.py`)?.toString()).toBe('state, edited')
  })

  it('sends a file the manifest lists no hash for, though the printer holds the same bytes', async () => {
    const printer = await printerWithDaemon()
    printer.daemonRelease = { unhashed: ['core/state.py'] }

    await syncDaemon(printer, true)

    expect(printer.streams).toEqual([['core/state.py']])
  })
})

describe('the payload hashes', () => {
  it('are the sha256 the signed manifest lists, for the payload files only', async () => {
    const printer = fakePrinter()

    const jinniHashes = (await openJinniPayload(printer.sdk)).source.payloadHashes
    const daemonHashes = (await openDaemonPayload(printer.sdk)).source.payloadHashes

    expect(jinniHashes).toEqual(shippedHashes(ADAPTER_PACKAGE, JINNI_PAYLOAD))
    expect(daemonHashes).toEqual(shippedHashes(DAEMON_PACKAGE, DAEMON_PAYLOAD))
  })
})

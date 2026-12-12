// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterSdk, AdapterStepContext, AdapterStepPatch } from '@bespok3d/contract/adapter-sdk'

import { OVERLAY_DEBUG_FLAG, writeLayerActive } from '../overlay'
import {
  WIFI_CREDENTIAL_SOURCES,
  WIFI_LIVE_CONFIG,
  WIFI_PERSISTENT_CONFIG,
  WIFI_SCREEN_COPY,
  screenWifiRestoreCommand,
  wifiPersistenceCommand,
} from '../wifi-persistence'

// Opening the printer's write layer. Stock U1 firmware runs its system on an overlayfs whose upper
// layer the boot wipes unless /oem/.debug is present, so every later step here would be lost on
// reboot without this. Once the flag is set that layer is kept, so the screen's saved Wi-Fi goes into
// /etc first and the kept layer starts with a Wi-Fi config that connects.

export async function stepUnlockOverlay(sdk: AdapterSdk): Promise<AdapterStepPatch> {
  const overlayWasActive = await writeLayerActive(sdk.printer)
  await sdk.printer.exec(`${screenWifiRestoreCommand(WIFI_LIVE_CONFIG, WIFI_SCREEN_COPY)} && touch ${OVERLAY_DEBUG_FLAG}`)

  return { overlayWasActive }
}

export async function stepFixWifiPersistence(sdk: AdapterSdk): Promise<void> {
  await sdk.printer.exec(wifiPersistenceCommand(WIFI_LIVE_CONFIG, WIFI_PERSISTENT_CONFIG, WIFI_CREDENTIAL_SOURCES))
}

export async function stepRebootAndReconnect(sdk: AdapterSdk, ctx: AdapterStepContext): Promise<void> {
  if (ctx.overlayWasActive) {
    await sdk.progress('Overlay already active; skipping reboot')

    return
  }
  await rebootPrinter(sdk)
  await sdk.progress('Waiting for printer to reboot...')
  await sdk.printer.waitBack()
}

// The printer drops the link the moment it starts going down, so the exec never returns cleanly: that
// dropped connection IS the reboot happening, not a failure to report to the user.
export async function rebootPrinter(sdk: AdapterSdk): Promise<void> {
  try {
    await sdk.printer.exec('reboot')
  } catch {
    return
  }
}

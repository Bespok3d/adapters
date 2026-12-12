// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterSdk, AdapterStepContext } from '@bespok3d/contract/adapter-sdk'

import { keepSignedManifests } from './machinery-manifests'
import { syncPayload } from './package-deploy'
import { openJinniPayload } from './packaged-payloads'
import { DAEMON_BASE } from './paths'

// Deploying the jinni onto the printer, out of this adapter's own package, so a jinni moves with the
// adapter that drives it. Since the ADR-0037 split the jinni has two halves, and the package carries
// both: the SHARED klipper jinni runtime (the `jinni` package) and this DEVICE adapter's jinni
// (`bespok3d_jinni`). The daemon spawns `python -m jinni` and the device jinni imports
// `from jinni import ...`, so both co-locate next to the daemon under DAEMON_BASE, which is the
// layout the package already has. The daemon step sends it in the daemon's own stream; the
// standalone jinni-update op sends it alone.
export async function uploadAdapterJinni(sdk: AdapterSdk, ctx: AdapterStepContext): Promise<void> {
  const jinniPayload = await openJinniPayload(sdk)
  await syncPayload({
    sdk,
    remoteBase: DAEMON_BASE,
    sources: [jinniPayload.source],
    sendChangedFilesOnly: ctx.sendChangedFilesOnly,
    progressLabel: 'Uploading jinni…',
  })
  await keepSignedManifests(sdk.printer, [jinniPayload.manifest])
}

// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterClientStep, AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { stepPatchS90lmd } from './enroll-steps/stock-integration'
import { rebootPrinter } from './enroll-steps/write-layer'
import { writeBespok3dIncludes } from './klipper-includes'
import { BESPOK3D } from './paths'

// What switching bespok3d off, back on, removing it, and power cycling do to a U1's own filesystem.
// The app owns the daemon side of each operation (stopping the plugins, tearing them down, the waits)
// and asks the adapter for this half: which boot script carries the hook, which files a removal has to
// put back, and what a reboot is spelled as are device knowledge, and belong with the device.

// The SSH-side reversal of enrollment for a clean removal. Kept as one named, testable string because a
// regression here strands the printer: the dhcpcd state dir must be RECREATED (a dangling symlink leaves
// it with no lease and no network on the next boot), and /oem/.debug must be REMOVED (re-locking the
// overlay so the next boot resets the write layer to stock).
export function bespok3dRemovalCommand(): string {
  return (
    `sed -i '/S99bespok3d/d' /etc/init.d/S90lmd` +
    ` && sed -i '/bespok3d\\/etc\\/nginx\\/locations/d' /etc/nginx/sites-enabled/fluidd` +
    ` && rm -f /etc/init.d/S99bespok3d` +
    ` && rm -f /etc/udev/rules.d/70-wlan0-mac.rules` +
    ` ; rm -f /var/db/dhcpcd ; mkdir -p /var/db/dhcpcd` +
    ` ; rm -rf /userdata/bespok3d` +
    ` ; rm -f /oem/.debug`
  )
}

async function removeBootHook(sdk: AdapterSdk): Promise<void> {
  await sdk.printer.exec("sed -i '/S99bespok3d/d' /etc/init.d/S90lmd")
}

async function removeDeactivatedMarker(sdk: AdapterSdk): Promise<void> {
  await sdk.printer.exec(`rm -f ${BESPOK3D}/etc/deactivated`)
}

async function removeBespok3d(sdk: AdapterSdk): Promise<void> {
  await sdk.printer.exec(bespok3dRemovalCommand())
}

export const LIFECYCLE_STEPS: AdapterClientStep[] = [
  {
    id: 'remove-boot-hook',
    label: 'Removing boot hook',
    detail: 'Removes the S99bespok3d call from the firmware boot script',
    run: (sdk) => removeBootHook(sdk),
  },
  {
    id: 'remove-marker',
    label: 'Removing deactivated marker',
    detail: 'Clears the deactivated flag from the printer workspace',
    run: (sdk) => removeDeactivatedMarker(sdk),
  },
  {
    id: 'restore-includes',
    label: 'Restoring plugin includes',
    detail: 'Re-adds Klipper and Moonraker include lines above the SAVE_CONFIG boundary',
    run: (sdk) => writeBespok3dIncludes(sdk.printer),
  },
  {
    id: 'restore-boot-hook',
    label: 'Restoring boot hook',
    detail: 'Re-patches S90lmd to invoke S99bespok3d at boot',
    run: (sdk) => stepPatchS90lmd(sdk),
  },
  {
    id: 'remove-files',
    label: 'Removing bespok3d from the printer',
    detail: 'Removes all bespok3d files and system configuration changes',
    run: (sdk) => removeBespok3d(sdk),
  },
  {
    id: 'power-cycle',
    label: 'Rebooting your printer',
    detail: 'Asks the printer to power cycle',
    run: (sdk) => rebootPrinter(sdk),
  },
]

// Switching bespok3d back on starts the daemon the way enrollment does, through the SAME enroll step
// rather than a second copy of the command, so the two can never drift apart.
export const LIFECYCLE = {
  deactivate: ['remove-boot-hook'],
  reactivate: ['remove-marker', 'restore-includes', 'restore-boot-hook', 'start-daemon'],
  remove: ['remove-files'],
  reboot: ['power-cycle'],
}

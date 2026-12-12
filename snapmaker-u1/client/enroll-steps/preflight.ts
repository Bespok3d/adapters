// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { isPrinting, printStateCommand } from '../print-state'

// Refuse before touching the printer, on two grounds. The firmware sniff is a filesystem check
// because firmware identity is this adapter's concern: Bespok3d's U1 adapter targets the stock
// firmware (the Extended firmware ships /usr/local/bin/extended-config.py and conflicts). The
// mid-print check asks Moonraker on the printer itself, because enrolling restarts services + reboots
// and must not run mid-print.
export async function stepPreflight(sdk: AdapterSdk): Promise<void> {
  const firmware = (await sdk.printer.exec('[ -e /usr/local/bin/extended-config.py ] && echo extended || echo stock')).trim()
  if (firmware === 'extended') {
    throw new Error('This printer runs the Extended firmware, which Bespok3d is not compatible with. Please revert to the stock Snapmaker firmware, then enroll.')
  }
  if (isPrinting(await sdk.printer.exec(printStateCommand()))) {
    throw new Error('The printer is printing or paused. Enrolling restarts services and reboots the printer, so wait for the print to finish, then enroll.')
  }
}

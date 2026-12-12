// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterClientStep, AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { verifyEnrolled } from './overlay'
import { BESPOK3D } from './paths'
import { shellQuote } from './shell-quote'

// The port the daemon listens on, fixed by the daemon itself.
const DAEMON_PORT = 4269

// One line naming what is wrong with a daemon that will not start, logged before a repair redeploys
// it. Every check is a U1 fact: where the daemon lives, the legacy `demon` spelling a past deploy left
// behind, and the busybox netstat that reports the listening port.
export function daemonDiagnosisCommand(): string {
  const quotedBespok3dRoot = shellQuote(BESPOK3D)

  return (
    `out=""; ` +
    `[ -d ${quotedBespok3dRoot}/var/lib/demon ] && out="$out stale-demon-dir"; ` +
    `[ -f ${quotedBespok3dRoot}/var/lib/daemon/daemon.py ] || out="$out missing-daemon.py"; ` +
    `grep -q 'var/lib/demon' ${quotedBespok3dRoot}/etc/init.d/autostart/s10bespok3d-daemon 2>/dev/null && out="$out wrong-autostart-path"; ` +
    `netstat -ltnp 2>/dev/null | grep -q ':${DAEMON_PORT} ' && out="$out port-${DAEMON_PORT}-occupied"; ` +
    `[ -z "$out" ] && out=" no-issues-detected"; ` +
    `echo "Diagnosis:$out"`
  )
}

async function refuseResetWriteLayer(sdk: AdapterSdk): Promise<void> {
  if (await verifyEnrolled(sdk.printer)) return
  throw new Error('This printer\'s write layer was reset, which happens after a firmware update, so a daemon repair will not stick. Run full recovery to rebuild it.')
}

async function logDaemonDiagnosis(sdk: AdapterSdk): Promise<void> {
  const diagnosis = await sdk.printer.exec(daemonDiagnosisCommand())
  await sdk.log('info', diagnosis.trim())
}

// The checks the app runs before it repairs a daemon: whether a repair can stick at all, and what is
// wrong with the daemon it is about to redeploy.
export const DAEMON_CHECK_STEPS: AdapterClientStep[] = [
  {
    id: 'verify-enrolled',
    label: 'Checking the write layer',
    detail:
      'A firmware update resets the printer overlay; when that happens a daemon repair would not survive a reboot, so the printer needs full recovery instead',
    run: (sdk) => refuseResetWriteLayer(sdk),
  },
  {
    id: 'diagnose-daemon',
    label: 'Diagnosing the daemon',
    detail: 'Checks for a stale demon directory, a wrong autostart path, a missing daemon, or an occupied port',
    run: (sdk) => logDaemonDiagnosis(sdk),
  },
]

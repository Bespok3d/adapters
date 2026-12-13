// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { BESPOK3D } from '../paths'

// Root runs the scripts in the bespok3d tree and writes its pidfiles, so the tree is root's. An older
// enrollment gave the whole tree to the Klipper user; the boot dispatcher hands it back. A dispatcher
// older than that hand-back has no `heal` action, so it is asked only when it carries one.

export const BOOT_DISPATCHER = 'S99bespok3d'
export const INSTALLED_DISPATCHER = `/etc/init.d/${BOOT_DISPATCHER}`
const HEAL_ACTION = 'heal)'
const KLIPPER_LOG_FOLDER = `${BESPOK3D}/var/logs`

// Before the enrollment writes anything as root into a tree the Klipper user may still own: a link
// left there would carry root's write out of the tree. The packaged dispatcher runs from its own
// bytes, so nothing is written to run it.
export async function healTreeBeforeWriting(sdk: AdapterSdk): Promise<void> {
  const packagedDispatcher = await sdk.daemonPackage.read(`files/${BOOT_DISPATCHER}`)
  if (!new TextDecoder().decode(packagedDispatcher).includes(HEAL_ACTION)) return
  await sdk.printer.execWithInput('sh -s heal', packagedDispatcher)
}

// The installed dispatcher hands the tree back now, not at the next boot: a recovery after a firmware
// update starts the daemon without a reboot.
export function healTreeCommand(): string {
  return `if grep -q '${HEAL_ACTION}' ${INSTALLED_DISPATCHER}; then ${INSTALLED_DISPATCHER} heal; fi`
}

// The one folder of the tree the Klipper user keeps: its extras write their logs there. Made after the
// hand-back, since a printer enrolled before it has none and the Klipper user can no longer make it.
export function klipperLogFolderCommand(runtimeUser: string): string {
  return `mkdir -p ${KLIPPER_LOG_FOLDER} && chown -h ${runtimeUser}:${runtimeUser} ${KLIPPER_LOG_FOLDER}`
}

// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterPrinter, AdapterSdk, AdapterStepContext } from '@bespok3d/contract/adapter-sdk'

import { BESPOK3D, DAEMON_BASE, PRINTER_DATA } from '../paths'
import { patchNginx, patchS90lmd } from '../stock-patches'
import { writeBespok3dIncludes } from '../klipper-includes'
import { BOOT_DISPATCHER, INSTALLED_DISPATCHER, healTreeCommand, klipperLogFolderCommand } from './tree-ownership'

// Where bespok3d meets the stock Snapmaker system: its boot sequence, its web server and its Klipper
// and Moonraker configs. Every edit here is minimal and additive, so a printer keeps working exactly
// as it did before, and every one is idempotent, so a re-enroll never doubles it up.

// The daemon step leaves the dispatcher beside the daemon it installs, and a daemon the app keeps
// because it is newer has its own copy there.
const DAEMON_DISPATCHER = `${DAEMON_BASE}/${BOOT_DISPATCHER}`

async function daemonCarriesDispatcher(printer: AdapterPrinter): Promise<boolean> {
  return (await printer.exec(`test -f ${DAEMON_DISPATCHER} && echo yes || echo no`)).trim() === 'yes'
}

async function writePackagedDispatcher(sdk: AdapterSdk): Promise<void> {
  await sdk.printer.write(INSTALLED_DISPATCHER, await sdk.daemonPackage.read(`files/${BOOT_DISPATCHER}`))
}

// The printer boots with the dispatcher of the daemon it runs. The package's copy is written only when
// the daemon there was installed before the dispatcher travelled with it.
export async function stepDeployS99(sdk: AdapterSdk, ctx: AdapterStepContext): Promise<void> {
  if (await daemonCarriesDispatcher(sdk.printer)) await sdk.printer.exec(`cp ${DAEMON_DISPATCHER} ${INSTALLED_DISPATCHER}`)
  else await writePackagedDispatcher(sdk)
  await sdk.printer.exec(`chmod 755 ${INSTALLED_DISPATCHER}`)
  await sdk.printer.exec(healTreeCommand())
  await sdk.printer.exec(klipperLogFolderCommand(ctx.runtimeUser))
}

export async function stepPatchS90lmd(sdk: AdapterSdk): Promise<void> {
  const content = await sdk.printer.read('/etc/init.d/S90lmd')
  const patched = patchS90lmd(content)
  if (patched === content) return
  await sdk.printer.write('/etc/init.d/S90lmd', patched)
}

export async function stepStableNetwork(sdk: AdapterSdk): Promise<void> {
  await sdk.printer.exec(`rm -rf /oem/dhcpcd`)
  await sdk.printer.exec(
    `
    if [ ! -L /var/db/dhcpcd ]; then
      mkdir -p ${BESPOK3D}/var/db/dhcpcd
      [ -d /var/db/dhcpcd ] && cp -a /var/db/dhcpcd/. ${BESPOK3D}/var/db/dhcpcd/ 2>/dev/null || true
      rm -rf /var/db/dhcpcd
      ln -sf ${BESPOK3D}/var/db/dhcpcd /var/db/dhcpcd
    fi
  `.trim()
  )
  await sdk.printer.exec(
    `
    MAC=$(cat /sys/class/net/wlan0/address 2>/dev/null)
    if [ -n "$MAC" ]; then
      mkdir -p /etc/udev/rules.d
      printf 'SUBSYSTEM=="net", ACTION=="add", KERNEL=="wlan0", RUN+="/sbin/ip link set wlan0 address %s"\\n' "$MAC" \
        > /etc/udev/rules.d/70-wlan0-mac.rules
    fi
  `.trim()
  )
}

export async function stepPatchNginx(sdk: AdapterSdk): Promise<void> {
  const content = await sdk.printer.read('/etc/nginx/sites-enabled/fluidd')
  const patched = patchNginx(content)
  if (patched === content) return
  await sdk.printer.write('/etc/nginx/sites-enabled/fluidd', patched)
}

// The screen's "Advanced mode" marker. While it exists the firmware's boot (S48setup-lava-env) keeps
// the live configs as they are instead of putting its own copies back, so our include lines and the
// user's calibration both survive a reboot.
const ADVANCED_MODE_MARKER = `${PRINTER_DATA}/.fluidd`

export async function stepKlipperIncludes(sdk: AdapterSdk, ctx: AdapterStepContext): Promise<void> {
  await sdk.printer.exec(
    `
    mkdir -p ${PRINTER_DATA}/config/bespok3d/klipper \
              ${PRINTER_DATA}/config/bespok3d/moonraker \
              ${PRINTER_DATA}/config/bespok3d/data &&
    touch ${PRINTER_DATA}/config/bespok3d/klipper/main.cfg \
          ${PRINTER_DATA}/config/bespok3d/moonraker/main.cfg &&
    chown -R ${ctx.runtimeUser}:${ctx.runtimeUser} ${PRINTER_DATA}/config/bespok3d &&
    chmod -R 755 ${PRINTER_DATA}/config/bespok3d &&
    touch ${ADVANCED_MODE_MARKER} &&
    chown ${ctx.runtimeUser}:${ctx.runtimeUser} ${ADVANCED_MODE_MARKER}
  `.trim()
  )
  await writeBespok3dIncludes(sdk.printer)
}

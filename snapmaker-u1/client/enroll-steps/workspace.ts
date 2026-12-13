// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { BESPOK3D, BESPOK3D_SYSTEM_VERSION, SYSTEM_VERSION_FILE } from '../paths'
import { healTreeBeforeWriting } from './tree-ownership'

// Every folder of the tree, parents included: root keeps each one, readable by all, since the Klipper
// user reads its config from here. A link left in the tree is never followed.
const WORKSPACE_FOLDERS = [
  '', '/bin', '/sbin', '/etc', '/etc/daemon', '/etc/init.d', '/etc/init.d/autostart', '/etc/nginx',
  '/etc/nginx/locations', '/home', '/root', '/run', '/usr', '/usr/local', '/usr/local/plugins', '/var',
  '/var/db', '/var/lib', '/var/log',
].map((folder) => `${BESPOK3D}${folder}`)

// The on-printer bespok3d tree: the one directory every later step and every plugin writes into. It
// lives under /userdata, which survives a firmware update, and it carries its own layout version so
// a future release can migrate an older tree instead of guessing at its shape.
export async function stepCreateWorkspace(sdk: AdapterSdk): Promise<void> {
  await healTreeBeforeWriting(sdk)
  await sdk.printer.exec(
    `
    mkdir -p ${BESPOK3D}/bin \
              ${BESPOK3D}/sbin \
              ${BESPOK3D}/etc/daemon \
              ${BESPOK3D}/etc/init.d/autostart \
              ${BESPOK3D}/etc/nginx/locations \
              ${BESPOK3D}/home \
              ${BESPOK3D}/root \
              ${BESPOK3D}/run \
              ${BESPOK3D}/usr/local/plugins \
              ${BESPOK3D}/var/db \
              ${BESPOK3D}/var/lib \
              ${BESPOK3D}/var/log &&
    ([ ! -L ${SYSTEM_VERSION_FILE} ] || rm -f ${SYSTEM_VERSION_FILE}) &&
    ([ -f ${SYSTEM_VERSION_FILE} ] || printf '%s\n' '${BESPOK3D_SYSTEM_VERSION}' > ${SYSTEM_VERSION_FILE}) &&
    for folder in ${WORKSPACE_FOLDERS.join(' ')}; do [ -L "$folder" ] || chmod 755 "$folder"; done
  `.trim()
  )
}

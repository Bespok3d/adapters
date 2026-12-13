// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the app knows about this adapter before it runs any of it: the picker entry, how a discovered
// printer is matched to it, and the adapter facts the app shows and plans with. The build writes this
// into the package manifest, so the steps the app shows and plans with are the steps the client serves.
import { ADAPTER_SDK_VERSION } from '@bespok3d/contract/adapter-sdk'
import type { AdapterClientStep } from '@bespok3d/contract/adapter-sdk'

import { SNAPMAKER_U1_STEPS } from './adapter-client'
import { ENROLL_STEPS } from './enroll-steps'
import { ENV_VARS } from './env-vars'
import { SNAPMAKER_U1_ICON } from './icon'
import { LIFECYCLE } from './lifecycle'
import { ADAPTER_JINNI_PACKAGE } from './packages'
import { BESPOK3D } from './paths'
import { JINNI_VERSION } from './version'

const CLIENT_BUNDLE = 'files/client.js'
const VENDOR = 'Snapmaker'

function stepIds(steps: readonly AdapterClientStep[]): string[] {
  return steps.map((step) => step.id)
}

function stepEntry({ id, label, detail }: AdapterClientStep): { id: string; label: string; detail: string } {
  return { id, label, detail }
}

const ADAPTER_FACTS = {
  vendor: VENDOR,
  description:
    'Stock firmware adapter for the Snapmaker U1. Connects via SSH as root and installs bespok3d on top of the OEM system without modifying firmware.',
  icon: SNAPMAKER_U1_ICON,
  // A stock U1 makes new SSH keys after every boot, one per key type, the first time a connection asks
  // for that type. Setup makes it keep its write layer, where the key already shown at the first
  // connection lives, so that key stays until something drops the write layer again: a firmware
  // update, a factory reset or a removal of Bespok3d.
  ssh_host_key_check: 'pin-at-enrollment',
  // A U1 is back and answering about three quarters of a minute after it is told to restart.
  restart_seconds: 42,
  defaults: { ssh_user: 'root', ssh_port: 22, ssh_password_hint: 'snapmaker', runtime_user: 'lava' },
  env_vars: ENV_VARS,
  jinni_package: ADAPTER_JINNI_PACKAGE,
  jinni_version: JINNI_VERSION,
  workspace_root: BESPOK3D,
  daemon_log: `${BESPOK3D}/var/log/daemon.log`,
  steps: SNAPMAKER_U1_STEPS.map(stepEntry),
  enroll_steps: stepIds(ENROLL_STEPS),
  lifecycle: LIFECYCLE,
}

// The manifest keys this adapter owns; the package's own manifest.json carries the rest. The
// discovery rules offer this adapter for a device whose vendor or model names the maker.
export const ADAPTER_MANIFEST_METADATA = {
  sdk_version: ADAPTER_SDK_VERSION,
  client: CLIENT_BUNDLE,
  picker: { label: 'Snapmaker U1', maker: VENDOR },
  discovery: [{ vendor: 'snapmaker' }, { model: 'snapmaker' }],
  adapter: ADAPTER_FACTS,
}

// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ADAPTER_SDK_VERSION } from '@bespok3d/contract/adapter-sdk'
import type { AdapterClient, AdapterClientStep } from '@bespok3d/contract/adapter-sdk'

import { DAEMON_CHECK_STEPS } from './daemon-checks'
import { ENROLL_STEPS, OP_STEPS } from './enroll-steps'
import { LIFECYCLE_STEPS } from './lifecycle'

// Every step this client serves, in the order the manifest lists them: enrollment, maintenance, the
// lifecycle halves and the checks the app runs before a daemon repair.
export const SNAPMAKER_U1_STEPS: readonly AdapterClientStep[] = [...ENROLL_STEPS, ...OP_STEPS, ...LIFECYCLE_STEPS, ...DAEMON_CHECK_STEPS]

export const SNAPMAKER_U1_CLIENT: AdapterClient = {
  sdkVersion: ADAPTER_SDK_VERSION,
  steps: SNAPMAKER_U1_STEPS,
}

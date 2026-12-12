// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The context the app hands a step, for a printer enrolled with the U1's own runtime user.
import type { AdapterStepContext } from '@bespok3d/contract/adapter-sdk'

export function stepContext(extra: Partial<AdapterStepContext> = {}): AdapterStepContext {
  return { printerId: 'u1-under-test', ip: '192.0.2.7', runtimeUser: 'lava', ...extra }
}

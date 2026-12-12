// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The printer calls the 0.7.7 client made, read in the SDK's terms, for the tests that hold a step to
// what reached the printer before the sandbox.
import recorded077 from './sequences-0.7.7.json'
import type { PrinterCall, PrinterCallKind } from './fake-printer'

export type Recorded077Scenario = keyof typeof recorded077.scenarios

const SDK_KIND_OF_077_METHOD: Record<string, PrinterCallKind> = {
  exec: 'exec',
  execWithInput: 'execWithInput',
  getContent: 'read',
  putContent: 'write',
  putBytes: 'write',
}

export function calls077Of(scenario: Recorded077Scenario): PrinterCall[] {
  return recorded077.scenarios[scenario].map((call) => ({ kind: SDK_KIND_OF_077_METHOD[call.kind], target: call.target }))
}

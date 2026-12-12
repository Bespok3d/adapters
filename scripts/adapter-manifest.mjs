// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The manifest an adapter's release ships (see released-manifest.mjs), judged by the rules the app
// refuses an adapter by.
import { checkAdapterManifest } from '@bespok3d/contract/adapter-sdk'

export function adapterManifestProblem(released) {
  const check = checkAdapterManifest(released)

  return 'problem' in check ? check.problem : undefined
}

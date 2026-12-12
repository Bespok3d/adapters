// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The manifest an adapter's release ships, judged by the rules the app refuses an adapter by. The
// adapter's manifest.json carries the package facts and its client/metadata.ts declares the adapter
// facts; the release writes the declared facts out as JSON and merges the two, the declared facts
// winning, and so does this.
import { checkAdapterManifest } from '@bespok3d/contract/adapter-sdk'

export function releasedManifest(packageManifest, declaredMetadata) {
  return { ...packageManifest, ...JSON.parse(JSON.stringify(declaredMetadata)) }
}

export function adapterManifestProblem(packageManifest, declaredMetadata) {
  const check = checkAdapterManifest(releasedManifest(packageManifest, declaredMetadata))

  return 'problem' in check ? check.problem : undefined
}

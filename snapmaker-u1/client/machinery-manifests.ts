// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterPrinter } from '@bespok3d/contract/adapter-sdk'

import { DAEMON_BASE } from './paths'
import { shellArguments } from './shell-arguments'

// The printer keeps the signed manifest of each machinery package it runs, one file named after the
// package, so the daemon can report the fingerprint each one carried and the app can offer any build
// that differs. The directory is outside every package's payload on purpose: a full send
// clears the entries a package owns, and a manifest kept among them would go with them.
const MANIFEST_DIR = `${DAEMON_BASE}/manifests`

// The mode the payload's own files land with.
const MANIFEST_MODE = '644'

// One package's manifest as its package carries it, kept under the name the daemon reads it by.
export interface KeptManifest {
  packageName: string
  manifestBytes: Uint8Array
}

function manifestPathOf(packageName: string): string {
  return `${MANIFEST_DIR}/${packageName}.json`
}

// Called once the package's payload is in place, so a run cut short leaves the fingerprint of the
// package installed before it, and the app offers the same update again.
export async function keepSignedManifests(printer: AdapterPrinter, keptManifests: readonly KeptManifest[]): Promise<void> {
  const manifestPaths = keptManifests.map((keptManifest) => manifestPathOf(keptManifest.packageName))
  await printer.exec(`mkdir -p ${shellArguments([MANIFEST_DIR])}`)
  await Promise.all(keptManifests.map((keptManifest) => printer.write(manifestPathOf(keptManifest.packageName), keptManifest.manifestBytes)))
  await printer.exec(`chmod ${MANIFEST_MODE} ${shellArguments(manifestPaths)}`)
}

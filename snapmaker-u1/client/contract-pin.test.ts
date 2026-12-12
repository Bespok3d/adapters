// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// The repo gate and this client each pin the shared contract. Two pins that drift apart would let the
// gate check one release while the client ships against another.
const CONTRACT_PACKAGE = '@bespok3d/contract'
const EXACT_VERSION = /^\d+\.\d+\.\d+$/

function contractPin(manifestPath: string): string | undefined {
  const manifest = JSON.parse(readFileSync(new URL(manifestPath, import.meta.url), 'utf-8'))

  return manifest.devDependencies?.[CONTRACT_PACKAGE]
}

describe('the shared contract pin', () => {
  it('is one exact release for the repo gate and the client', () => {
    const clientPin = contractPin('../package.json')

    expect(clientPin).toMatch(EXACT_VERSION)
    expect(contractPin('../../package.json')).toBe(clientPin)
  })
})

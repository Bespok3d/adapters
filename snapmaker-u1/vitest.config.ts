// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The client is written against the adapter SDK, which lives in the shared library beside this repo
// in the workspace, the same place this adapter's gate takes its tooling from.
const ADAPTER_SDK = fileURLToPath(new URL('../../lib_bespok3d/ts/adapter-sdk/index.ts', import.meta.url))

export default defineConfig({
  resolve: { alias: { '@adapter-sdk': ADAPTER_SDK } },
  test: {
    environment: 'node',
    include: ['client/**/*.test.ts'],
  },
})

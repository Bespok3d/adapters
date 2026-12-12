// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createRequire } from 'module'
import { resolve } from 'path'

// This repo installs no app dependencies: the client's tests run on the app's node toolchain,
// invoked from the adapter gate. So this config imports nothing from vitest (it would not resolve
// from here) and exports the plain object vitest accepts. `@adapter-sdk` is the app's adapter loader,
// the one interface the client is written against, so it resolves into the app repo the same way
// eslint.config.mjs re-exports the app's lint rules.
const APP_REPO = resolve(__dirname, '../../Bespok3d-desktop')

export default {
  define: { __B3D_CHANNEL__: '"live"' },
  resolve: {
    alias: {
      '@adapter-sdk': resolve(APP_REPO, 'src/main/adapter-loader/index.ts'),
      // App files pulled in through the SDK import the shared contract package. A bare import from a
      // file inside the app repo resolves against the app's node_modules, not this repo's, so it is
      // pointed at the copy this repo's package.json pins.
      '@bespok3d/contract': createRequire(__filename).resolve('@bespok3d/contract'),
      // This repo installs no electron, so a client file and an app file resolve bare 'electron'
      // to two different ids and a test's electron mock reaches only one of them. Pinned here, both
      // sides resolve to the same module and one mock covers the whole graph.
      electron: resolve(APP_REPO, 'node_modules/electron'),
    },
  },
  test: {
    environment: 'node',
    include: ['client/**/*.test.ts'],
    // @electron-toolkit/utils reaches for electron's window machinery at import time. Left external it
    // loads natively, outside the module graph, so a test's electron mock never reaches it and the
    // import fails before a single test runs.
    server: { deps: { inline: ['@electron-toolkit/utils'] } },
  },
}

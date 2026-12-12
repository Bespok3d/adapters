// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// check-adapter-clients.sh type-checks each client by running its typecheck script. That script must
// name its compiler by its package's path: the 6.0 compatibility package typescript-eslint needs pulls
// in TypeScript 6.0, whose tsc competes with TypeScript 7's for node_modules/.bin/tsc, and a call
// through that link (a bare `tsc`, `npx tsc`, `.bin/tsc`) quietly type-checks with whichever one won.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'
import { adapterDirs } from './adapter-dirs.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const TSC_NOT_CALLED_BY_ITS_PACKAGE_PATH = /(?<!node_modules\/(@[^/\s]+\/)?[^/\s.][^/\s]*\/bin\/)\btsc\b/

function adapterClients() {
  return adapterDirs(REPO_ROOT).filter((adapter) => existsSync(join(REPO_ROOT, adapter, 'package.json')))
}

function typecheckScript(adapter) {
  const clientPackage = JSON.parse(readFileSync(join(REPO_ROOT, adapter, 'package.json'), 'utf8'))
  return clientPackage.scripts?.typecheck
}

function describeTypecheck(adapter) {
  describe(`the ${adapter} client's typecheck script`, () => {
    it('exists, because the client gate runs it', () => {
      assert.equal(typeof typecheckScript(adapter), 'string')
    })

    it('calls tsc by its package path, never through the node_modules/.bin link two packages compete for', () => {
      assert.doesNotMatch(typecheckScript(adapter) ?? '', TSC_NOT_CALLED_BY_ITS_PACKAGE_PATH)
    })
  })
}

adapterClients().forEach(describeTypecheck)

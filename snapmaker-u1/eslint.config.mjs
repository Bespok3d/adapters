// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The client lints by the same functional-core rules as the app (no let, no loops, function
// declarations, max-depth, short functions): one copy, shipped in @bespok3d/tooling, which the repo
// root installs. The app's React rules are left out: the client has no components.
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import prettierConfig from 'eslint-config-prettier'
import { functionalCoreRules } from '@bespok3d/tooling/eslint-functional-core.mjs'

export default tseslint.config(js.configs.recommended, tseslint.configs.recommended, prettierConfig, {
  files: ['**/*.ts'],
  rules: { ...functionalCoreRules },
})

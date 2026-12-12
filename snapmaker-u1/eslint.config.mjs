// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The client lints by the same rules as the app (no let, no loops, function declarations, max-depth,
// short functions), copied here so this repo gates without the app checked out. The app's React rules
// are left out: the client has no components.
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import prettierConfig from 'eslint-config-prettier'

const IMPERATIVE_LOOP_MESSAGE =
  'No imperative loop: use map/reduce/forEach, a stream/async-iterator for large data, or bounded recursion.'

export default tseslint.config(
  js.configs.recommended,
  tseslint.configs.recommended,
  prettierConfig,
  {
    files: ['**/*.ts'],
    rules: {
      'func-style': ['error', 'declaration'],
      'no-restricted-syntax': [
        'error',
        { selector: "VariableDeclaration[kind='let']", message: 'Use const for immutable bindings, var for mutable.' },
        { selector: 'ForStatement', message: IMPERATIVE_LOOP_MESSAGE },
        { selector: 'ForInStatement', message: IMPERATIVE_LOOP_MESSAGE },
        { selector: 'ForOfStatement', message: IMPERATIVE_LOOP_MESSAGE },
        { selector: 'WhileStatement', message: IMPERATIVE_LOOP_MESSAGE },
        { selector: 'DoWhileStatement', message: IMPERATIVE_LOOP_MESSAGE },
        {
          selector:
            "CallExpression[callee.property.name='catch'] > ArrowFunctionExpression[body.type='BlockStatement'][body.body.length=0]",
          message: 'No silent catch: surface the error or log it.',
        },
        {
          // async .map is left out on purpose: Promise.all(items.map(async ...)) is the concurrent-data idiom.
          selector: 'CallExpression[callee.property.name=/^(forEach|reduce|reduceRight)$/] > :function[async=true]',
          message: 'Async forEach/reduce is orchestration disguised as a data combinator. Use a recursive helper.',
        },
        {
          selector: 'ExpressionStatement > CallExpression[callee.property.name=/^(map|filter)$/]',
          message: 'map/filter result is unused; use forEach for side effects.',
        },
      ],
      'vars-on-top': 'error',
      'no-var': 'off',
      'id-length': ['error', { min: 2, exceptions: ['_', 't', 'x', 'y', 'z'] }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      'no-nested-ternary': 'error',
      'max-depth': ['error', { max: 2 }],
      'max-lines-per-function': ['error', { max: 40, skipBlankLines: true, skipComments: true }],
      'padding-line-between-statements': ['error', { blankLine: 'always', prev: '*', next: 'return' }],
    },
  },
)

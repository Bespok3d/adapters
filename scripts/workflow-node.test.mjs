// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Every workflow job that sets up Node sets up the same one, with the same action. A job left on an
// older Node or an older setup-node builds and releases with a toolchain the gate never ran.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const WORKFLOW_DIR = join(dirname(dirname(fileURLToPath(import.meta.url))), '.github', 'workflows')
const CURRENT_NODE = '26'
const SETUP_NODE_STEP = /uses: (actions\/setup-node@\S+)(?: #[^\n]*)?\s+with:\s+node-version: '([^']*)'/g

function setupNodeSteps(workflowFile) {
  const workflowText = readFileSync(join(WORKFLOW_DIR, workflowFile), 'utf8')
  return [...workflowText.matchAll(SETUP_NODE_STEP)].map(function describeStep([, action, nodeVersion]) {
    return { workflowFile, action, nodeVersion }
  })
}

function everySetupNodeStep() {
  return readdirSync(WORKFLOW_DIR).filter((workflowFile) => workflowFile.endsWith('.yml')).flatMap(setupNodeSteps)
}

describe('Node in the workflows', () => {
  const steps = everySetupNodeStep()

  it('finds the setup-node steps it checks', () => {
    assert.ok(steps.length > 0)
  })

  it('sets up the current Node LTS in every job', () => {
    assert.deepEqual(steps.filter((step) => step.nodeVersion !== CURRENT_NODE), [])
  })

  it('uses one setup-node version in every job', () => {
    assert.deepEqual([...new Set(steps.map((step) => step.action))], [steps[0].action])
  })
})

// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The manifest keys the build writes from the client: the app runs steps by id and shows the labels
// it reads from adapter.steps, so a step the manifest does not name is one the app can neither label
// nor plan.
import { describe, expect, it } from 'vitest'

import { ADAPTER_SDK_VERSION } from '@bespok3d/contract/adapter-sdk'

import { SNAPMAKER_U1_STEPS } from './adapter-client'
import { LIFECYCLE } from './lifecycle'
import { ADAPTER_MANIFEST_METADATA } from './metadata'

const SERVED_STEP_IDS = SNAPMAKER_U1_STEPS.map((step) => step.id)

describe('the adapter manifest metadata', () => {
  it('speaks the SDK version the client is built against and names the packed client', () => {
    expect(ADAPTER_MANIFEST_METADATA.sdk_version).toBe(ADAPTER_SDK_VERSION)
    expect(ADAPTER_MANIFEST_METADATA.client).toBe('files/client.js')
  })

  it('serves each step id once', () => {
    expect(new Set(SERVED_STEP_IDS).size).toBe(SERVED_STEP_IDS.length)
  })

  it('labels every step the client serves, and only those', () => {
    expect(ADAPTER_MANIFEST_METADATA.adapter.steps.map((step) => step.id)).toEqual(SERVED_STEP_IDS)
  })

  it('names each step with the label the client serves, never a blank one', () => {
    const shownLabels = ADAPTER_MANIFEST_METADATA.adapter.steps.map((step) => step.label)

    expect(shownLabels).toEqual(SNAPMAKER_U1_STEPS.map((step) => step.label))
    expect(shownLabels.filter((label) => label.trim() === '')).toEqual([])
  })

  it('carries the step labels once, in adapter.steps, and no step_labels copy the app never reads', () => {
    expect(ADAPTER_MANIFEST_METADATA).not.toHaveProperty('step_labels')
  })

  it('plans enrollment and the lifecycle only with steps the client serves', () => {
    const plannedIds = [...ADAPTER_MANIFEST_METADATA.adapter.enroll_steps, ...Object.values(LIFECYCLE).flat()]

    expect(plannedIds.filter((stepId) => !SERVED_STEP_IDS.includes(stepId))).toEqual([])
  })

  it('asks the app to keep the SSH key the printer shows at setup and to refuse another one later', () => {
    expect(ADAPTER_MANIFEST_METADATA.adapter.ssh_host_key_check).toBe('pin-at-enrollment')
  })

  it('survives the trip through JSON the build gives it', () => {
    expect(JSON.parse(JSON.stringify(ADAPTER_MANIFEST_METADATA))).toEqual(ADAPTER_MANIFEST_METADATA)
  })
})

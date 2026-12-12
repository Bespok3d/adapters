// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The manifest keys the build writes from the client: the app runs steps by id and shows the labels
// it reads here, so a step the manifest does not name is one the app can neither label nor plan.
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
    expect(Object.keys(ADAPTER_MANIFEST_METADATA.step_labels)).toEqual(SERVED_STEP_IDS)
    expect(ADAPTER_MANIFEST_METADATA.adapter.steps.map((step) => step.id)).toEqual(SERVED_STEP_IDS)
  })

  it('plans enrollment and the lifecycle only with steps the client serves', () => {
    const plannedIds = [...ADAPTER_MANIFEST_METADATA.adapter.enroll_steps, ...Object.values(LIFECYCLE).flat()]

    expect(plannedIds.filter((stepId) => !SERVED_STEP_IDS.includes(stepId))).toEqual([])
  })

  it('survives the trip through JSON the build gives it', () => {
    expect(JSON.parse(JSON.stringify(ADAPTER_MANIFEST_METADATA))).toEqual(ADAPTER_MANIFEST_METADATA)
  })
})

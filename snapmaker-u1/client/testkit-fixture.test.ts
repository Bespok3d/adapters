// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The app's testkit stands this adapter's fake device up from testkit/fixture.json, swapping each
// placeholder ($BESPOK3D, ...) in its device paths for the path jinni/paths.json declares. A
// placeholder paths.json does not declare reaches the fake device as literal text, so the device would
// be built at a path the real printer never has. The app tests its loader on a made-up adapter; this
// adapter's own fixture is checked here, where it lives.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

interface TestkitFixture {
  daemonVenvDir?: string
  skeleton: { dirs: string[]; files: { path: string }[] }
  postEnroll: { dirs: string[]; files: string[] }
}

const PLACEHOLDER = /\$[A-Za-z_][A-Za-z0-9_]*/g

function jsonBeside<Parsed>(relativePath: string): Parsed {
  return JSON.parse(readFileSync(new URL(relativePath, import.meta.url), 'utf-8')) as Parsed
}

const DEVICE_PATHS = jsonBeside<Record<string, string>>('../jinni/paths.json')

const FIXTURE = jsonBeside<TestkitFixture>('../testkit/fixture.json')

function fixtureDevicePaths(fixture: TestkitFixture): string[] {
  return [
    ...(fixture.daemonVenvDir ? [fixture.daemonVenvDir] : []),
    ...fixture.skeleton.dirs,
    ...fixture.skeleton.files.map((skeletonFile) => skeletonFile.path),
    ...fixture.postEnroll.dirs,
    ...fixture.postEnroll.files,
  ]
}

// Each placeholder is read whole, in any letter case, so $BESPOK3D_NOT_A_PATH and $BESPOK3Dbin are
// caught even though $BESPOK3D is declared: the loader swaps names as prefixes and would quietly turn
// them into /userdata/bespok3d_NOT_A_PATH and /userdata/bespok3dbin.
function undeclaredPlaceholders(fixturePath: string): string[] {
  const placeholders = fixturePath.match(PLACEHOLDER) ?? []

  return placeholders.filter((placeholder) => !Object.hasOwn(DEVICE_PATHS, placeholder.slice(1)))
}

describe('the testkit fixture', () => {
  it('names only device paths that jinni/paths.json declares', () => {
    expect(fixtureDevicePaths(FIXTURE).flatMap(undeclaredPlaceholders)).toEqual([])
  })

  it('uses device paths at all, so the check above has something to check', () => {
    expect(fixtureDevicePaths(FIXTURE).some((fixturePath) => fixturePath.match(PLACEHOLDER))).toBe(true)
  })

  it('catches a placeholder paths.json does not declare', () => {
    expect(undeclaredPlaceholders('$BESPOK3D_NOT_A_PATH/etc')).toEqual(['$BESPOK3D_NOT_A_PATH'])
    expect(undeclaredPlaceholders('$BESPOK3Dbin/x')).toEqual(['$BESPOK3Dbin'])
    expect(undeclaredPlaceholders('$Bespok3d/bin')).toEqual(['$Bespok3d'])
    expect(undeclaredPlaceholders('$constructor/bin')).toEqual(['$constructor'])
  })
})

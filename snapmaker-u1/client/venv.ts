// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterPrinter, AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { shellArguments } from './shell-arguments'
import { shellQuote } from './shell-quote'
import { parseRecordCheck, pipIsWhole, recordCheckCommand, venvRepair } from './venv-record'
import type { RecordCheck, VenvRepair } from './venv-record'

import { BESPOK3D, DAEMON_BASE } from './paths'

const VENV = `${BESPOK3D}/venv`
const PIP_INSTALL_FROM_FILES = `${VENV}/bin/pip install --no-index --no-deps`
const RUNS_AS_VENV = 'import sys; sys.exit(sys.prefix == sys.base_prefix)'
const VENV_PROBE = `${VENV}/bin/python3 -I -c ${shellQuote(RUNS_AS_VENV)} 2>/dev/null && ${VENV}/bin/pip --version >/dev/null 2>&1 && echo yes || echo no`
const VENV_CHECK_CRASHED = 'venv-check-crashed'

// An earlier release kept the list of the wheels pip last installed in this file. Nothing reads it now,
// so every update and every venv refresh removes it, whether or not the printer holds a wheel.
const LEGACY_WHEEL_MARKER = `${VENV}/.bespok3d-wheels`

// The daemon must never pip into the system, Klipper, or Moonraker interpreters. A prior enroll may
// have leaked daemon deps into the overlay's system site-packages; strip them so only the venv carries
// them. pgpy stays in this list although the daemon no longer ships it: an enroll from an older app
// left a copy behind, and this is what removes it.
export async function cleanSystemPython(printer: AdapterPrinter): Promise<void> {
  const pkgs = [
    'fastapi', 'uvicorn', 'pydantic', 'pydantic_core', 'uvloop', 'httptools',
    'websockets', 'watchfiles', 'multipart', 'dotenv', 'pgpy', 'annotated_types',
    'starlette', 'click', 'typing_inspection', 'annotated_doc',
  ].join(' ')
  await printer.exec(
    `cd /oem/overlay/upper/usr/lib/python3.11/site-packages 2>/dev/null &&` +
    ` for p in ${pkgs}; do rm -rf "$p" "$p"-*.dist-info 2>/dev/null; done;` +
    ` rm -f typing_extensions.py typing_extensions.pyc; rm -rf __pycache__ 2>/dev/null; true`
  )
}

async function remakeVenv(sdk: AdapterSdk): Promise<void> {
  await sdk.progress('Creating Python virtual environment…')
  await sdk.printer.exec(`rm -rf ${VENV} && python3 -m venv ${VENV}`)
}

export async function removeLegacyWheelMarker(printer: AdapterPrinter): Promise<void> {
  await printer.exec(`rm -f ${LEGACY_WHEEL_MARKER}`)
}

// The venv counts only when its own python runs, and runs as the venv, and its pip runs: a venv that lost
// pyvenv.cfg runs as the system python, and pip would install the daemon packages there, and a venv made
// in a run cut short can hold a python and no pip.
async function venvRuns(printer: AdapterPrinter): Promise<boolean> {
  return (await printer.exec(VENV_PROBE)).trim() === 'yes'
}

// A python that passes the probe can still crash inside the check, on a library module it lost or that
// changed. The crash is told apart at the shell, while a lost connection still fails the run as before.
async function crashedOrVenvCheck(printer: AdapterPrinter, remoteWheelPaths: readonly string[]): Promise<RecordCheck | null> {
  const checkOutput = await printer.exec(`${recordCheckCommand(VENV, remoteWheelPaths)} || echo ${VENV_CHECK_CRASHED}`)

  return checkOutput.trim().endsWith(VENV_CHECK_CRASHED) ? null : parseRecordCheck(checkOutput)
}

// pip installs every other package, so a venv is trusted only when it runs, its check runs, and its own
// pip is whole.
async function trustedVenvCheck(printer: AdapterPrinter, remoteWheelPaths: readonly string[]): Promise<RecordCheck | null> {
  if (!(await venvRuns(printer))) return null
  const venvCheck = await crashedOrVenvCheck(printer, remoteWheelPaths)

  return venvCheck !== null && pipIsWhole(venvCheck) ? venvCheck : null
}

// The one place the venv is judged fit to keep. One that is not is made again from nothing, as
// python3 -m venv keeps a python link it finds even when that link points nowhere, and gets every wheel.
// The new venv is not checked again, so a venv that stays broken fails at pip instead of looping.
async function plannedRepair(sdk: AdapterSdk, remoteWheelPaths: readonly string[]): Promise<VenvRepair> {
  const venvCheck = await trustedVenvCheck(sdk.printer, remoteWheelPaths)
  if (venvCheck !== null) return venvRepair(remoteWheelPaths, venvCheck)
  await remakeVenv(sdk)

  return { wheelPaths: [...remoteWheelPaths], unrecordedDistInfos: [] }
}

// The daemon's dependencies come out of the daemon's own package, as wheel FILES already sitting on the
// printer: --no-index keeps pip off the network, --no-deps stops it resolving anything, and naming the
// files rather than the packages leaves its resolver nothing to backtrack over. So a printer that answers
// on port 22 and nothing else installs exactly like one with a way out to the internet.
// The venv is judged by its files on every run, with no memory of an earlier one, so a run cut short is
// finished by the next: each payload wheel whose package is missing, has lost or changed a file, or was
// installed from other bytes is installed again, and no other. --force-reinstall, because plain pip skips
// a version that is already there, whole or not.
export async function syncVenvDeps(sdk: AdapterSdk, wheelPaths: readonly string[]): Promise<void> {
  const remoteWheelPaths = wheelPaths.map((wheelPath) => `${DAEMON_BASE}/${wheelPath}`)
  const repair = await plannedRepair(sdk, remoteWheelPaths)
  if (repair.wheelPaths.length === 0) return
  await sdk.progress('Installing daemon packages into venv; this may take a minute…')
  if (repair.unrecordedDistInfos.length > 0) await sdk.printer.exec(`rm -rf ${shellArguments(repair.unrecordedDistInfos)}`)
  await sdk.printer.exec(`${PIP_INSTALL_FROM_FILES} --force-reinstall ${shellArguments(repair.wheelPaths)}`)
}

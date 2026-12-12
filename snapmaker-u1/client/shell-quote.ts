// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Single-quote a value for safe use inside a POSIX shell command (`exec` runs through a shell on the
// printer). Use this for ANY path or value interpolated into an `exec` string that is not a fixed
// literal, so a stray quote, space, or `;` cannot break out of the command. Character for character
// the app's own quoting, so every command reaches the printer as it did before the sandbox.
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

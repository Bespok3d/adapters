// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { shellArguments } from './shell-arguments'
import { shellQuote } from './shell-quote'

const MOONRAKER_PORT = 7125

// The direct API port first, then the nginx-proxied path: a Moonraker bound to localhost is still
// reachable through the web server.
const PRINT_STATE_URLS = [
  `http://127.0.0.1:${MOONRAKER_PORT}/printer/objects/query?print_stats`,
  'http://127.0.0.1/printer/objects/query?print_stats',
]

// Printed by the printer's own Python: the first answer Moonraker gives, or nothing at all.
const PRINT_STATE_SCRIPT = [
  'import sys, urllib.request',
  'for url in sys.argv[1:]:',
  '    try:',
  '        print(urllib.request.urlopen(url, timeout=3).read().decode())',
  '        break',
  '    except Exception:',
  '        pass',
].join('\n')

export function isPrinting(printStatsJson: string): boolean {
  try {
    const state = JSON.parse(printStatsJson)?.result?.status?.print_stats?.state

    return state === 'printing' || state === 'paused'
  } catch {
    return false
  }
}

// The adapter runs sandboxed with no network of its own, so the printer asks its own Moonraker over
// loopback. No answer on either path prints nothing, which reads as idle (allow), matching the daemon
// guard.
export function printStateCommand(): string {
  return `python3 -c ${shellQuote(PRINT_STATE_SCRIPT)} ${shellArguments(PRINT_STATE_URLS)} 2>/dev/null || true`
}

#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Holds every adapter's client to what the app needs before it will run it: the client type-checks,
# lints by the shared functional-core rules, passes its own tests, and its manifest passes the app's
# adapter rules (from @bespok3d/contract). It checks every adapter scripts/adapter-dirs.mjs finds, so
# an adapter added by a pull request is checked with no change here.
#
# Each adapter carries its client toolchain in its own package.json (typescript, eslint, vitest,
# esbuild), with tsconfig.json, tsconfig.test.json and eslint.config.mjs beside it, and declares its
# adapter facts in client/metadata.ts.
#
#   scripts/check-adapter-clients.sh             the toolchains are already installed
#   scripts/check-adapter-clients.sh --install   runs npm ci in each adapter first, as CI does
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# The shared gate helpers ship as the npm package @bespok3d/tooling, pinned in this repo's
# package.json. This is the only line that knows where they are.
B3D_TOOLING="${B3D_TOOLING:-$(cd "$REPO_ROOT" && npx --no-install b3d-tooling-path || true)}"
if [ ! -f "$B3D_TOOLING/gate-lib.sh" ]; then
  echo "The shared gate helpers are missing or out of date: @bespok3d/tooling is not installed as pinned." >&2
  echo "Run this once from the repo root, then try again:" >&2
  echo "  npm ci" >&2
  exit 1
fi
# shellcheck source=/dev/null
. "$B3D_TOOLING/gate-lib.sh"

# The snapmaker-u1 client tests read the daemon's startup script, from the daemon commit the repo pins.
# A failed fetch leaves it unset, so only those tests fail, naming the cause, and every other check runs.
if B3D_DAEMON_DIR="$("$REPO_ROOT/scripts/daemon-checkout.sh")"; then
  export B3D_DAEMON_DIR
else
  unset B3D_DAEMON_DIR
fi

INSTALL=false
[ "${1:-}" = "--install" ] && INSTALL=true

in_dir() {
  local dir="$1"
  shift
  ( cd "$dir" && "$@" )
}

toolchain_installed() {
  [ -d "$1/node_modules/.bin" ] && return 0
  echo "The client toolchain is not installed: run 'npm ci --prefix $(basename "$1")'."
  return 1
}

check_adapter_client() {
  local adapter_dir="$1"
  local node_bin="$adapter_dir/node_modules/.bin"

  echo ""
  echo "$(basename "$adapter_dir") client"
  if [ "$INSTALL" = true ]; then
    run_check "npm ci" npm ci --prefix "$adapter_dir"
  fi
  if ! toolchain_installed "$adapter_dir" > /dev/null; then
    run_check "toolchain" toolchain_installed "$adapter_dir"
    return
  fi
  run_check "tsc"          "$node_bin/tsc" -p "$adapter_dir/tsconfig.json"
  run_check "tsc (tests)"  "$node_bin/tsc" -p "$adapter_dir/tsconfig.test.json"
  run_check "eslint"       in_dir "$adapter_dir" "$node_bin/eslint" client
  run_check "vitest"       in_dir "$adapter_dir" "$node_bin/vitest" run
  run_check "manifest"     node "$REPO_ROOT/scripts/adapter-manifest-check.mjs" "$adapter_dir"
}

run_check "repo script tests"    node --test "$REPO_ROOT"/scripts/*.test.mjs

if ! adapters="$(node "$REPO_ROOT/scripts/adapter-dirs.mjs" "$REPO_ROOT")"; then
  echo "Cannot list the adapters." >&2
  exit 1
fi
while IFS= read -r adapter; do
  check_adapter_client "$REPO_ROOT/$adapter"
done <<< "$adapters"

gate_summary

#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Holds every adapter's client to what the app needs before it will run it: the client type-checks,
# lints by the shared functional-core rules, passes its own tests, and its manifest passes the app's
# adapter rules (from @bespok3d/contract). It checks every adapter scripts/adapter-dirs.mjs finds, so
# an adapter added by a pull request is checked with no change here.
#
# Each adapter carries its client toolchain in its own package.json (typescript, eslint, vitest,
# esbuild) with a typecheck script that runs its compiler on tsconfig.json and tsconfig.test.json,
# keeps eslint.config.mjs beside them, and declares its adapter facts in client/metadata.ts. The
# adapter picks its compiler in that script because node_modules/.bin/tsc is not always the one it
# means: the 6.0 compatibility package typescript-eslint needs pulls in TypeScript 6.0, whose tsc
# competes with TypeScript 7's for that one link.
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
  run_check "typecheck"    npm run --prefix "$adapter_dir" typecheck
  run_check "eslint"       in_dir "$adapter_dir" "$node_bin/eslint" client
  run_check "vitest"       in_dir "$adapter_dir" "$node_bin/vitest" run
  run_check "manifest"     node "$REPO_ROOT/scripts/adapter-manifest-check.mjs" "$adapter_dir"
}

if ! adapters="$(node "$REPO_ROOT/scripts/adapter-dirs.mjs" "$REPO_ROOT")"; then
  echo "Cannot list the adapters." >&2
  exit 1
fi
while IFS= read -r adapter; do
  check_adapter_client "$REPO_ROOT/$adapter"
done <<< "$adapters"

# After the adapters, because the release wiring tests stage a made-up adapter with the client
# toolchain an adapter of this repo has installed.
echo ""
run_check "repo script tests"    node --test "$REPO_ROOT"/scripts/*.test.mjs

gate_summary

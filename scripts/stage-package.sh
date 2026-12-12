#!/bin/sh
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Lay each named adapter out as a b3-builder repo-unit source dir: one named package dir per adapter
# under dist/package/, holding manifest.json at its root, the payload under files/ and the docs under
# doc/. b3-builder's packPlugin only reads files/ and doc/ out of a package source dir; a payload
# staged flat at the root is packed as if it did not exist.
#
#   sh scripts/stage-package.sh <adapter-folder>...
#
# The release stages the one adapter its tag names; the pull-request build stages every adapter.
#
# The named dir is what makes the release happen: b3-builder's Action releases by walking the
# immediate subdirs of the source dir for a manifest.json. A package staged flat at dist/package/ packs
# and signs, then releases nothing at all and the run only fails a step later, with no release to
# attach the index atom to.
#
# One adapter package carries both halves:
#   files/client.js      the client, bundled for the app's sandbox (one browser script, no imports),
#                        from the adapter's client/<adapter-folder>.ts
#   files/jinni/         the printer half, laid out as on the printer: the adapter's device files at
#                        its root, the shared klipper runtime as the jinni/ package beside them,
#                        because the device half does `from jinni import KlipperPrinterJinni`
# The client reads the printer half back out of its own package (files/jinni/...) when it deploys it.
#
# The manifest is the adapter's manifest.json plus the adapter facts the client declares in
# client/metadata.ts, so the step lists the app shows come from the same code that runs the steps.
# scripts/released-manifest.mjs builds it, for this script and for the pull-request check alike.
#
# tests/ and __pycache__ are never copied, from either source tree, at the copy: stronger than
# excluding them at pack time.
#
# Requires: jq, node, and each adapter's client toolchain (npm ci --prefix <adapter-folder>).
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"
SHARED_JINNI_DIR="$REPO_DIR/klipper-jinni/jinni"
STAGE_ROOT="$REPO_DIR/dist/package"

fail() {
    echo "ERROR: $*" >&2
    exit 1
}

# The shared klipper jinni runtime, recursively, excluding __pycache__.
stage_shared_jinni() {
    shared_root="$1"
    ( cd "$SHARED_JINNI_DIR" && find . -type f -name '*.py' ! -path '*/__pycache__/*' ) \
      | while read -r rel; do
          mkdir -p "$shared_root/$(dirname "$rel")"
          cp -p "$SHARED_JINNI_DIR/$rel" "$shared_root/$rel"
        done
}

# The top-level files of a source dir only, so tests/ and the tool caches stay behind.
copy_top_level_files() {
    source_dir="$1"
    target_dir="$2"
    ( cd "$source_dir" && find . -maxdepth 1 -type f ! -name '.DS_Store' ) \
      | while read -r rel; do
          cp -p "$source_dir/$rel" "$target_dir/$rel"
        done
}

stage_adapter() {
    adapter="$1"
    adapter_dir="$REPO_DIR/$adapter"
    manifest="$adapter_dir/manifest.json"
    esbuild="$adapter_dir/node_modules/.bin/esbuild"
    client_entry="$adapter_dir/client/$adapter.ts"

    [ -f "$manifest" ] || fail "$adapter/manifest.json not found: '$adapter' is not an adapter folder."
    [ "$(jq -r '.name' "$manifest")" = "$adapter" ] ||
        fail "$adapter/manifest.json names another adapter: the folder and the manifest name must be the same."
    [ -d "$adapter_dir/jinni" ] || fail "$adapter/jinni not found: a package without it has no printer half."
    [ -d "$adapter_dir/doc" ] || fail "$adapter/doc not found: the release needs the changelog in it."
    [ -f "$client_entry" ] || fail "$adapter/client/$adapter.ts not found: the client entry is named after its folder."
    [ -x "$esbuild" ] || fail "esbuild not found: run 'npm ci --prefix $adapter'."

    stage_dir="$STAGE_ROOT/$adapter"
    jinni_root="$stage_dir/files/jinni"

    mkdir -p "$jinni_root/jinni" "$stage_dir/doc"

    "$esbuild" "$client_entry" --bundle --format=iife --platform=browser \
      --target=es2022 --tsconfig="$adapter_dir/tsconfig.json" --log-level=warning \
      --outfile="$stage_dir/files/client.js"

    # The same released manifest the pull-request check judges, so the two describe one adapter.
    node "$SCRIPT_DIR/write-released-manifest.mjs" "$adapter_dir" "$stage_dir/manifest.json"

    stage_shared_jinni "$jinni_root/jinni"
    copy_top_level_files "$adapter_dir/jinni" "$jinni_root"

    # The release attaches the changelog the manifest names and the README, read from the staged dir;
    # without the changelog the release stops before anything is built.
    copy_top_level_files "$adapter_dir/doc" "$stage_dir/doc"
    changelog="$(jq -r '.changelog' "$manifest")"
    [ -f "$stage_dir/$changelog" ] || fail "the changelog $changelog of $adapter was not staged."

    echo "Staged: $stage_dir"
}

command -v jq >/dev/null 2>&1 || fail "'jq' is required."
command -v node >/dev/null 2>&1 || fail "'node' is required."
[ "$#" -gt 0 ] || fail "name the adapter folder(s) to stage: sh scripts/stage-package.sh <adapter-folder>..."

rm -rf "$STAGE_ROOT"
for adapter in "$@"; do
    stage_adapter "$adapter"
done

#!/bin/sh
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Lay the snapmaker-u1 adapter out as a b3-builder repo-unit source dir: one named package dir under
# dist/package/, holding manifest.json at its root, the payload under files/ and the docs under doc/.
# b3-builder's packPlugin only reads files/ and doc/ out of a package source dir; a payload staged
# flat at the root is packed as if it did not exist.
#
# The named dir is what makes the release happen: b3-builder's Action releases by walking the
# immediate subdirs of the source dir for a manifest.json. A package staged flat at dist/package/ packs
# and signs, then releases nothing at all and the run only fails a step later, with no release to
# attach the index atom to.
#
# One adapter package carries both halves:
#   files/client.js      the client, bundled for the app's sandbox (one browser script, no imports)
#   files/jinni/         the printer half, laid out as on the printer: the u1 device files at its
#                        root, the shared klipper runtime as the jinni/ package beside them, because
#                        the u1 half does `from jinni import KlipperPrinterJinni`
# The client reads the printer half back out of its own package (files/jinni/...) when it deploys it.
#
# The manifest is snapmaker-u1/manifest.json plus the adapter facts the client declares in
# client/metadata.ts, so the step lists the app shows come from the same code that runs the steps.
#
# tests/ and __pycache__ are never copied, from either source tree, at the copy: stronger than
# excluding them at pack time.
#
# Requires: jq, node, and the client's toolchain (npm ci --prefix snapmaker-u1).
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"
ADAPTER_DIR="$REPO_DIR/snapmaker-u1"
U1_JINNI_DIR="$ADAPTER_DIR/jinni"
SHARED_JINNI_DIR="$REPO_DIR/klipper-jinni/jinni"
MANIFEST="$ADAPTER_DIR/manifest.json"
ESBUILD="$ADAPTER_DIR/node_modules/.bin/esbuild"

command -v jq >/dev/null 2>&1 || { echo "ERROR: 'jq' is required." >&2; exit 1; }
command -v node >/dev/null 2>&1 || { echo "ERROR: 'node' is required." >&2; exit 1; }
[ -x "$ESBUILD" ] || { echo "ERROR: esbuild not found: run 'npm ci --prefix snapmaker-u1'." >&2; exit 1; }
[ -f "$MANIFEST" ] || { echo "ERROR: $MANIFEST not found." >&2; exit 1; }

package_name="$(jq -r '.name' "$MANIFEST")"
stage_dir="$REPO_DIR/dist/package/$package_name"
files_root="$stage_dir/files"
jinni_root="$files_root/jinni"
shared_root="$jinni_root/jinni"
build_dir="$(mktemp -d)"
trap 'rm -rf "$build_dir"' EXIT

rm -rf "$REPO_DIR/dist/package"
mkdir -p "$shared_root"

"$ESBUILD" "$ADAPTER_DIR/client/snapmaker-u1.ts" --bundle --format=iife --platform=browser \
  --target=es2022 --tsconfig="$ADAPTER_DIR/tsconfig.json" --log-level=warning \
  --outfile="$files_root/client.js"

# The metadata module is run, not parsed: bundled for node, imported, and its value printed as JSON.
"$ESBUILD" "$ADAPTER_DIR/client/metadata.ts" --bundle --format=esm --platform=node \
  --target=es2022 --tsconfig="$ADAPTER_DIR/tsconfig.json" --log-level=warning \
  --outfile="$build_dir/metadata.mjs"
node --input-type=module -e '
import { pathToFileURL } from "node:url"
const metadataModule = await import(pathToFileURL(process.argv[1]).href)
process.stdout.write(JSON.stringify(metadataModule.ADAPTER_MANIFEST_METADATA))
' "$build_dir/metadata.mjs" > "$build_dir/metadata.json"
jq -s '.[0] + .[1]' "$MANIFEST" "$build_dir/metadata.json" > "$stage_dir/manifest.json"

# The shared klipper jinni runtime, recursively, excluding __pycache__.
( cd "$SHARED_JINNI_DIR" && find . -type f -name '*.py' ! -path '*/__pycache__/*' ) \
  | while read -r rel; do
      mkdir -p "$shared_root/$(dirname "$rel")"
      cp -p "$SHARED_JINNI_DIR/$rel" "$shared_root/$rel"
    done

# The u1 device files, top level only: everything in snapmaker-u1/jinni/ except tests/ and the
# tool caches.
( cd "$U1_JINNI_DIR" && find . -maxdepth 1 -type f ! -name '.DS_Store' ) \
  | while read -r rel; do
      cp -p "$U1_JINNI_DIR/$rel" "$jinni_root/$rel"
    done

# The release attaches the changelog the manifest names and the README, read from the staged dir;
# without the changelog the release stops before anything is built.
mkdir -p "$stage_dir/doc"
( cd "$ADAPTER_DIR/doc" && find . -maxdepth 1 -type f ! -name '.DS_Store' ) \
  | while read -r rel; do
      cp -p "$ADAPTER_DIR/doc/$rel" "$stage_dir/doc/$rel"
    done
changelog="$(jq -r '.changelog' "$MANIFEST")"
[ -f "$stage_dir/$changelog" ] || { echo "ERROR: the changelog $changelog was not staged." >&2; exit 1; }

echo "Staged: $stage_dir"

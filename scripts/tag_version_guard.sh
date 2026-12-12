#!/bin/sh
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: GPL-3.0-only
# Guard: a release tag `<adapter>-v<version>` must name an adapter folder of this repo and carry the
# exact version that adapter's manifest declares.
#
#   sh scripts/tag_version_guard.sh <tag>
#
# The release workflow fires on the tag, but the package, the GitHub release and the index atom the
# app reads are all stamped from manifest.json. A tag whose number disagrees therefore publishes a
# package the tag lies about, and the disagreement is invisible afterwards. Refuse the run instead.
#
# Refusing a ref that is not a release tag at all is the same guard from the other side: that is what
# a Run workflow click against a branch looks like, and a branch must never publish.
#
# The adapter is the tag up to its last `-v<digit>`, so a folder whose own name holds `-v2` still
# resolves. Its manifest name must be the folder name: the build names the package after the manifest
# and the tag after the folder, and the two must agree for the release to find its package.
#
# On success stdout carries one line, RELEASE_ADAPTER=<adapter>, which the release workflow appends to
# $GITHUB_ENV so every later step builds that adapter. Everything else goes to stderr.
set -eu

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

refuse() {
    echo "$*" >&2
    exit 1
}

ref_name="${1:-}"

case "$ref_name" in
    *-v[0-9]*) ;;
    *) refuse "'$ref_name' is not an <adapter>-v<version> tag: a release is published by a version" \
              "tag and by nothing else" ;;
esac

adapter="${ref_name%-v[0-9]*}"
claimed_version="${ref_name#"$adapter"-v}"

case "$adapter" in
    ''|[!A-Za-z0-9]*|*[!A-Za-z0-9._-]*) refuse "tag '$ref_name' names '$adapter', which is not an adapter folder name" ;;
esac

manifest="$adapter/manifest.json"
[ -f "$REPO_DIR/$manifest" ] || refuse "tag '$ref_name' names the adapter '$adapter', but $manifest does not exist"

declared_name="$(jq -r '.name' "$REPO_DIR/$manifest")"
declared_version="$(jq -r '.version' "$REPO_DIR/$manifest")"

[ "$declared_name" = "$adapter" ] ||
    refuse "$manifest is named '$declared_name', not '$adapter': the adapter folder and its manifest" \
           "name must be the same for the release to find the package"

[ "$claimed_version" = "$declared_version" ] ||
    refuse "tag '$ref_name' claims $claimed_version but $manifest declares $declared_version:" \
           "the package would be published as $declared_version"

echo "tag '$ref_name' releases the adapter $adapter at the version it declares: $declared_version" >&2
echo "RELEASE_ADAPTER=$adapter"

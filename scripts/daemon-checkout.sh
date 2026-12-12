#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Prints the folder of the daemon source the adapters are checked against. The jinnis speak the
# daemon's `protocol` package, the klipper jinni's together tests drive the daemon's `core`, and the
# snapmaker-u1 client tests read the daemon's startup script. None of that ships as a package, so the
# gates check against the daemon at the one commit named here, on a developer machine and in CI alike.
# This is the only place that names it: move it to check the adapters against a newer daemon.
#
#   scripts/daemon-checkout.sh   fetches that commit once into the user cache, then prints its folder
#
# B3D_DAEMON_DIR, when set, wins, so a developer can check the adapters against a daemon they are
# changing. It must be an absolute path to a folder: each gate reads it from a folder of its own, so a
# relative one would name a different place in each. Exits non-zero, with the reason on stderr, when
# the daemon cannot be had.
set -euo pipefail

DAEMON_REPOSITORY="https://github.com/Bespok3d/daemon.git"
DAEMON_COMMIT="d1e03ec385787fdc8432fd704ae77627381d1cd3"

if [ -n "${B3D_DAEMON_DIR:-}" ]; then
    case "$B3D_DAEMON_DIR" in
        /*) ;;
        *)
            echo "B3D_DAEMON_DIR must be an absolute path, not $B3D_DAEMON_DIR." >&2
            exit 1
            ;;
    esac
    if [ ! -d "$B3D_DAEMON_DIR" ]; then
        echo "B3D_DAEMON_DIR names no folder: $B3D_DAEMON_DIR." >&2
        exit 1
    fi
    echo "$B3D_DAEMON_DIR"
    exit 0
fi

DAEMON_CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/bespok3d"
DAEMON_DIR="$DAEMON_CACHE/daemon-$DAEMON_COMMIT"

if [ -d "$DAEMON_DIR" ]; then
    echo "$DAEMON_DIR"
    exit 0
fi

mkdir -p "$DAEMON_CACHE"
# The fetch lands in a folder of its own and is moved into place whole, so a fetch cut short never
# leaves a half daemon where the next run would take it for a complete one.
FETCH_DIR="$(mktemp -d "$DAEMON_CACHE/.daemon-fetch.XXXXXX")"
# A gate running beside this one may put the same commit in place between the check and the move
# below; the move then lands this fetch inside theirs, so the second path is cleaned up too.
trap 'rm -rf "$FETCH_DIR" "$DAEMON_DIR/${FETCH_DIR##*/}"' EXIT

if ! {
    git -C "$FETCH_DIR" init -q &&
        git -C "$FETCH_DIR" fetch -q --depth 1 "$DAEMON_REPOSITORY" "$DAEMON_COMMIT" &&
        git -C "$FETCH_DIR" checkout -q FETCH_HEAD
} >&2; then
    echo "Cannot fetch the daemon at $DAEMON_COMMIT from $DAEMON_REPOSITORY." >&2
    echo "Connect to the internet, or point B3D_DAEMON_DIR at a daemon checkout, then try again." >&2
    exit 1
fi

# A gate running beside this one may have put the same commit in place meanwhile: theirs is as good.
if [ ! -d "$DAEMON_DIR" ]; then
    mv "$FETCH_DIR" "$DAEMON_DIR"
fi
echo "$DAEMON_DIR"

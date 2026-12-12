# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
import os
import sys
from collections.abc import Mapping
from pathlib import Path

# The klipper jinni is its own app: the `jinni` package lives here. It speaks the daemon's
# `protocol` package (the one thing the two apps share); the together tests also drive the daemon's
# `core` seam over the socket. Both come from the daemon commit the repo pins, which
# scripts/daemon-checkout.sh fetches and names in B3D_DAEMON_DIR. A daemon that happens to sit
# beside the repo is not that commit, so it is never guessed.
KLIPPER_JINNI_DIR = Path(__file__).resolve().parent.parent

DAEMON_DIR_MISSING = (
    "B3D_DAEMON_DIR names no daemon folder by an absolute path. Run the tests through "
    "scripts/check.sh, or from klipper-jinni/ run: "
    'export B3D_DAEMON_DIR="$(../scripts/daemon-checkout.sh)"'
)


def daemon_dir_from(environment: Mapping[str, str]) -> Path:
    """Where the pinned daemon source sits for this run; stops with the fix when none is named."""
    daemon_dir = Path(environment.get("B3D_DAEMON_DIR") or "")
    if not daemon_dir.is_absolute() or not daemon_dir.is_dir():
        raise RuntimeError(DAEMON_DIR_MISSING)
    return daemon_dir.resolve()


DAEMON_DIR = daemon_dir_from(os.environ)

sys.path.insert(0, str(DAEMON_DIR))
sys.path.insert(0, str(KLIPPER_JINNI_DIR))

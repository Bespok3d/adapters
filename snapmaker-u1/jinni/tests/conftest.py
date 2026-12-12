# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
import os
import sys
from collections.abc import Mapping
from pathlib import Path

import pytest

JINNI_DIR = Path(__file__).resolve().parent.parent  # this adapter's device jinni (bespok3d_jinni)
ADAPTERS_DIR = JINNI_DIR.parent.parent  # the org's adapters/ tree
# The device jinni extends the shared klipper jinni runtime (the `jinni` package, in the sibling
# klipper-jinni app) and speaks the daemon's `protocol` package. Two separate apps; resolve both.
KLIPPER_JINNI_DIR = ADAPTERS_DIR / "klipper-jinni"


DAEMON_DIR_MISSING = (
    "B3D_DAEMON_DIR names no daemon folder by an absolute path. Run the tests through "
    "scripts/check.sh, or from snapmaker-u1/ run: "
    'export B3D_DAEMON_DIR="$(../scripts/daemon-checkout.sh)"'
)


def daemon_dir_from(environment: Mapping[str, str]) -> Path:
    """Where the daemon source holding the `protocol` package sits for this run.

    The repo checks its adapters against one pinned daemon commit, which scripts/daemon-checkout.sh
    fetches and names in B3D_DAEMON_DIR. A daemon that happens to sit beside the repo is not that
    commit, so it is never guessed.
    """
    daemon_dir = Path(environment.get("B3D_DAEMON_DIR") or "")
    if not daemon_dir.is_absolute() or not daemon_dir.is_dir():
        raise RuntimeError(DAEMON_DIR_MISSING)
    return daemon_dir.resolve()


DAEMON_DIR = daemon_dir_from(os.environ)

sys.path.insert(0, str(DAEMON_DIR))
sys.path.insert(0, str(KLIPPER_JINNI_DIR))
sys.path.insert(0, str(JINNI_DIR))


@pytest.fixture
def stuck_latch(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    """The stuck-screen latch moved into the test's own folder, so no test writes to /run."""
    latch = tmp_path / "bespok3d-screen-stuck"
    monkeypatch.setattr("screen_stuck.STUCK_LATCH", latch)
    return latch

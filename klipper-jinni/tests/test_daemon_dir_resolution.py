# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The klipper jinni's tests import the daemon's `protocol` package, so they must find the daemon.

The repo checks against one pinned daemon commit and names where it landed in B3D_DAEMON_DIR. A
daemon beside the repo may be any commit, so the tests take only the named folder and stop with the
fix when there is none.
"""
from pathlib import Path

import pytest

from tests.conftest import daemon_dir_from


def test_daemon_dir_is_the_one_the_gate_named(tmp_path: Path) -> None:
    fetched_into = tmp_path / "daemon-0123abc"
    fetched_into.mkdir()

    assert daemon_dir_from({"B3D_DAEMON_DIR": str(fetched_into)}) == fetched_into.resolve()


@pytest.mark.parametrize(
    "environment",
    [
        {},
        {"B3D_DAEMON_DIR": ""},
        {"B3D_DAEMON_DIR": "daemon"},
        {"B3D_DAEMON_DIR": "/no/such/daemon"},
    ],
)
def test_no_daemon_folder_named_stops_with_the_fix(environment: dict[str, str]) -> None:
    with pytest.raises(RuntimeError, match="daemon-checkout.sh"):
        daemon_dir_from(environment)

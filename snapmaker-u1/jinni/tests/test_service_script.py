# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The rendered U1 service script, run for real with stand-in start-stop-daemon and chown: a service
declared with a runas class starts as its user and owns its log; a root service starts as before."""
import os
import shutil
import subprocess
from pathlib import Path

import pytest
from bespok3d_jinni import SnapmakerU1Jinni

_STAND_IN = '#!/bin/sh\nfor word in "$@"; do echo "$word"; done > "{record}"\n'
# The printer runs the script under BusyBox ash; dash is the closest POSIX shell a dev box has.
_SHELLS = [shell for shell in ("/bin/sh", "/bin/dash") if shutil.which(shell)]


def _start(tmp_path: Path, service: dict[str, object],
           shell: str = "/bin/sh") -> tuple[list[str], list[str]]:
    """Run the rendered script's `start`; the words start-stop-daemon and chown were given."""
    stand_ins = tmp_path / "bin"
    stand_ins.mkdir()
    for tool in ("start-stop-daemon", "chown"):
        stand_in = stand_ins / tool
        stand_in.write_text(_STAND_IN.format(record=tmp_path / f"{tool}.words"))
        stand_in.chmod(0o755)
    (tmp_path / "var" / "log").mkdir(parents=True, exist_ok=True)
    script = tmp_path / "service"
    rendered = SnapmakerU1Jinni().render_service_script(service, {"BESPOK3D": str(tmp_path)})
    script.write_text(rendered)
    environment = {**os.environ, "PATH": f"{stand_ins}:{os.environ['PATH']}"}
    subprocess.run([shell, str(script), "start"], env=environment, check=True,
                   capture_output=True)
    return _words(tmp_path / "start-stop-daemon.words"), _words(tmp_path / "chown.words")


def _words(record: Path) -> list[str]:
    return record.read_text().splitlines() if record.exists() else []


@pytest.mark.parametrize("shell", _SHELLS)
def test_a_klipper_service_starts_as_lava_and_owns_its_log(tmp_path: Path, shell: str) -> None:
    service = {"name": "helper", "command": "/bin/helper", "runas": "klipper"}
    daemon_words, chown_words = _start(tmp_path, service, shell)
    assert daemon_words[daemon_words.index("-c") + 1] == "lava"
    log = tmp_path / "var" / "log" / "helper.log"
    assert chown_words == ["-h", "lava", str(log)]
    assert log.exists()


def test_a_link_planted_as_the_log_is_replaced_never_followed(tmp_path: Path) -> None:
    root_file = tmp_path / "root-owned-file"
    root_file.write_text("untouched")
    (tmp_path / "var" / "log").mkdir(parents=True)
    log = tmp_path / "var" / "log" / "helper.log"
    log.symlink_to(root_file)
    _start(tmp_path, {"name": "helper", "command": "/bin/helper", "runas": "klipper"})
    assert not log.is_symlink()
    assert root_file.read_text() == "untouched"


def test_a_root_service_starts_as_root_with_no_user_switch(tmp_path: Path) -> None:
    daemon_words, chown_words = _start(tmp_path, {"name": "helper", "command": "/bin/helper"})
    assert "-c" not in daemon_words[:daemon_words.index("--")]
    assert chown_words == []


def test_a_class_the_u1_does_not_map_is_refused() -> None:
    service = {"name": "helper", "command": "/bin/helper", "runas": "admin"}
    with pytest.raises(ValueError, match="cannot run a service as"):
        SnapmakerU1Jinni().render_service_script(service, {"BESPOK3D": "/userdata/bespok3d"})

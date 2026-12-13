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

_STAND_IN = (
    '#!/bin/sh\nfor word in "$@"; do echo "$word"; done > "{record}"\n'
    'for word in "$@"; do case "$word" in\n'
    '  *.pid) [ ! -L "$word" ] || echo "$word" >> "{record}.linked";;\n'
    'esac; done\n'
    'printf "%s\\n" "HOME=$HOME" "USER=$USER" "LOGNAME=$LOGNAME" > "{record}.environment"\n'
)
# The printer's /etc/passwd, cut to the users these tests run services as.
_PASSWD = (
    "root:x:0:0:root:/root:/bin/sh\n"
    "lava:x:1000:1000:lava:/home/lava:/bin/sh\n"
    "nobody:x:65534:65534:nobody:/nonexistent:/bin/false\n"
)
# The printer runs the script under BusyBox ash; dash is the closest POSIX shell a dev box has.
_SHELLS = [shell for shell in ("/bin/sh", "/bin/dash") if shutil.which(shell)]


def _start(tmp_path: Path, service: dict[str, object], shell: str = "/bin/sh",
           passwd_lines: str = _PASSWD, action: str = "start") -> tuple[list[str], list[str]]:
    """Run the rendered script's `action`; the words start-stop-daemon and chown were given."""
    stand_ins = tmp_path / "bin"
    stand_ins.mkdir()
    for tool in ("start-stop-daemon", "chown"):
        stand_in = stand_ins / tool
        stand_in.write_text(_STAND_IN.format(record=tmp_path / f"{tool}.words"))
        stand_in.chmod(0o755)
    (tmp_path / "var" / "log").mkdir(parents=True, exist_ok=True)
    passwd = tmp_path / "passwd"
    passwd.write_text(passwd_lines)
    script = tmp_path / "service"
    rendered = SnapmakerU1Jinni().render_service_script(service, {"BESPOK3D": str(tmp_path)})
    script.write_text(rendered.replace("/etc/passwd", str(passwd)))
    environment = {**os.environ, "PATH": f"{stand_ins}:{os.environ['PATH']}",
                   "HOME": "/root", "USER": "root", "LOGNAME": "root"}
    subprocess.run([shell, str(script), action], env=environment, check=True,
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


def _pidfile_linked_to(tmp_path: Path, target: Path) -> Path:
    (tmp_path / "run").mkdir()
    pidfile = tmp_path / "run" / "helper.pid"
    pidfile.symlink_to(target)
    return pidfile


@pytest.mark.parametrize("shell", _SHELLS)
def test_a_link_planted_as_the_pidfile_is_removed_never_followed(tmp_path: Path,
                                                                 shell: str) -> None:
    root_file = tmp_path / "root-owned-file"
    root_file.write_text("untouched")
    pidfile = _pidfile_linked_to(tmp_path, root_file)
    _start(tmp_path, {"name": "helper", "command": "/bin/helper"}, shell)
    assert not pidfile.is_symlink()
    assert root_file.read_text() == "untouched"


@pytest.mark.parametrize("shell", _SHELLS)
def test_a_linked_pidfile_naming_a_live_process_never_stops_the_start(tmp_path: Path,
                                                                     shell: str) -> None:
    live_process = tmp_path / "live-process.pid"
    live_process.write_text(str(os.getpid()))
    _pidfile_linked_to(tmp_path, live_process)
    daemon_words, _ = _start(tmp_path, {"name": "helper", "command": "/bin/helper"}, shell)
    assert "-S" in daemon_words


@pytest.mark.parametrize("shell", _SHELLS)
def test_a_stop_never_reads_the_process_to_kill_through_a_link(tmp_path: Path,
                                                              shell: str) -> None:
    live_process = tmp_path / "live-process.pid"
    live_process.write_text(str(os.getpid()))
    _pidfile_linked_to(tmp_path, live_process)
    _start(tmp_path, {"name": "helper", "command": "/bin/helper"}, shell, action="stop")
    assert not (tmp_path / "start-stop-daemon.words.linked").exists()


def test_a_root_service_starts_as_root_with_no_user_switch(tmp_path: Path) -> None:
    daemon_words, chown_words = _start(tmp_path, {"name": "helper", "command": "/bin/helper"})
    assert "-c" not in daemon_words[:daemon_words.index("--")]
    assert chown_words == []


def test_a_class_the_u1_does_not_map_is_refused() -> None:
    service = {"name": "helper", "command": "/bin/helper", "runas": "admin"}
    with pytest.raises(ValueError, match="cannot run a service as"):
        SnapmakerU1Jinni().render_service_script(service, {"BESPOK3D": "/userdata/bespok3d"})


@pytest.mark.parametrize("shell", _SHELLS)
@pytest.mark.parametrize(("runas", "user", "home"),
                         [("klipper", "lava", "/home/lava"), ("nobody", "nobody", "/nonexistent")])
def test_a_non_root_service_gets_the_home_and_names_of_its_user(
        tmp_path: Path, shell: str, runas: str, user: str, home: str) -> None:
    _start(tmp_path, {"name": "helper", "command": "/bin/helper", "runas": runas}, shell)
    assert _words(tmp_path / "start-stop-daemon.words.environment") == [
        f"HOME={home}", f"USER={user}", f"LOGNAME={user}",
    ]


def test_a_root_service_keeps_roots_environment(tmp_path: Path) -> None:
    _start(tmp_path, {"name": "helper", "command": "/bin/helper"})
    assert _words(tmp_path / "start-stop-daemon.words.environment") == [
        "HOME=/root", "USER=root", "LOGNAME=root",
    ]


def test_a_user_missing_from_the_printer_starts_nothing(tmp_path: Path) -> None:
    """Without its user's home the service would run with root's, so it does not start at all."""
    service = {"name": "helper", "command": "/bin/helper", "runas": "web"}
    daemon_words, _chown_words = _start(tmp_path, service)
    assert daemon_words == []


def test_a_user_on_the_last_line_without_a_newline_still_gets_its_home(tmp_path: Path) -> None:
    service = {"name": "helper", "command": "/bin/helper", "runas": "klipper"}
    last_line_without_newline = "lava:x:1000:1000:lava:/home/lava:/bin/sh"
    passwd_lines = f"root:x:0:0:root:/root:/bin/sh\n{last_line_without_newline}"
    _start(tmp_path, service, passwd_lines=passwd_lines)
    assert "HOME=/home/lava" in _words(tmp_path / "start-stop-daemon.words.environment")


def test_a_user_with_no_home_starts_nothing(tmp_path: Path) -> None:
    service = {"name": "helper", "command": "/bin/helper", "runas": "klipper"}
    no_home_field = "lava:x:1000:1000:lava::/bin/sh\n"
    daemon_words, _chown_words = _start(tmp_path, service, passwd_lines=no_home_field)
    assert daemon_words == []

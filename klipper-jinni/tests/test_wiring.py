# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The wiring facet (ADR-0037): the jinni symlinks placed files into the system, preserves any stock
original so teardown restores the firmware exactly, and records each reversion as data.

The daemon resolves where a file belongs; creating, backing up, and removing the device symlink is
the jinni's actuation. These guard the stock-original backup/restore contract and the declarative
reversion record the off-host escape hatch replays.
"""
import errno
import importlib.util
import json
import os
import py_compile
import stat
from pathlib import Path

import pytest

from jinni import folder_owner, stale_dentry
from jinni.wiring import Wiring


def _wire(plugin_dir: Path, source: Path, destination: Path) -> list:
    link = {"source": str(source), "destination": str(destination)}
    return Wiring().wire(str(plugin_dir), [link])


def test_wire_backs_up_a_stock_original_and_unwire_restores_it(tmp_path: Path) -> None:
    plugin_dir = tmp_path / "plugin"
    source = plugin_dir / "files" / "new.cfg"
    source.parent.mkdir(parents=True)
    source.write_text("plugin version\n")
    destination = tmp_path / "etc" / "thing.cfg"
    destination.parent.mkdir()
    destination.write_text("stock version\n")

    outcomes = _wire(plugin_dir, source, destination)

    assert outcomes[0].ok
    assert destination.is_symlink()
    assert destination.read_text() == "plugin version\n"

    Wiring().unwire(str(plugin_dir), [str(destination)])
    assert not destination.is_symlink()
    assert destination.read_text() == "stock version\n"


def test_wire_over_an_existing_symlink_does_not_capture_it_as_a_backup(tmp_path: Path) -> None:
    plugin_dir = tmp_path / "plugin"
    plugin_dir.mkdir()
    source = tmp_path / "source"
    source.write_text("ours\n")
    destination = tmp_path / "link"
    destination.symlink_to(tmp_path / "elsewhere")

    _wire(plugin_dir, source, destination)

    backup_dir = plugin_dir / "symlink_orig"
    assert not backup_dir.exists() or not any(backup_dir.iterdir())


def test_wire_records_a_replayable_reversion(tmp_path: Path) -> None:
    plugin_dir = tmp_path / "plugin"
    source = plugin_dir / "src.py"
    source.parent.mkdir(parents=True)
    source.write_text("x = 1\n")
    destination = tmp_path / "extras" / "src.py"

    _wire(plugin_dir, source, destination)

    record = json.loads((plugin_dir / "wiring.json").read_text())
    assert record["reversions"] == [{"action": "unlink", "path": str(destination)}]


def test_re_wiring_a_directory_does_not_create_a_nested_self_link(tmp_path: Path) -> None:
    """A directory placed by symlink (spoolman's spoolman_support_macros) must wire idempotently.
    The shell `ln -sf` an older install used dereferenced an existing directory symlink and wrote a
    self-link INSIDE the target (target/target -> target), a cycle Moonraker's file_manager tripped
    on ("Inotify watch already exists ... roots overlap"). Wiring clears the old symlink first, so a
    reinstall leaves exactly one link and the target stays clean."""
    plugin_dir = tmp_path / "plugin"
    macros = plugin_dir / "files" / "spoolman_support_macros"
    macros.mkdir(parents=True)
    (macros / "base_tools.cfg").write_text("x")
    destination = tmp_path / "config" / "bespok3d" / "klipper" / "spoolman_support_macros"

    _wire(plugin_dir, macros, destination)
    outcomes = _wire(plugin_dir, macros, destination)

    assert outcomes[0].ok
    assert destination.is_symlink()
    assert destination.resolve() == macros.resolve()
    assert [child.name for child in macros.iterdir()] == ["base_tools.cfg"]


def test_a_second_wire_accumulates_into_the_record(tmp_path: Path) -> None:
    plugin_dir = tmp_path / "plugin"
    plugin_dir.mkdir()
    first_src, second_src = tmp_path / "a", tmp_path / "b"
    first_src.write_text("a")
    second_src.write_text("b")
    first_dest, second_dest = tmp_path / "da", tmp_path / "db"

    _wire(plugin_dir, first_src, first_dest)
    _wire(plugin_dir, second_src, second_dest)

    record = json.loads((plugin_dir / "wiring.json").read_text())
    paths = {reversion["path"] for reversion in record["reversions"]}
    assert paths == {str(first_dest), str(second_dest)}


def _wedge_destination_once(monkeypatch, drops: list[str]) -> None:
    """Stand in for an orphaned overlay name: the first symlink attempt fails the way the kernel
    fails one (ESTALE), and it stops failing once the dentry cache has been dropped."""
    stock_symlink_to = Path.symlink_to

    def symlink_to(self: Path, target, target_is_directory: bool = False) -> None:  # noqa: ANN001
        if not drops:
            raise OSError(errno.ESTALE, "Stale file handle", str(self))
        stock_symlink_to(self, target, target_is_directory)

    monkeypatch.setattr(Path, "symlink_to", symlink_to)
    monkeypatch.setattr(stale_dentry, "drop_dentry_cache", lambda: drops.append("dropped"))


def test_wire_recovers_from_a_destination_wedged_by_a_stale_overlay_name(tmp_path: Path, monkeypatch) -> None:  # noqa: ANN001, E501
    plugin_dir = tmp_path / "plugin"
    source = plugin_dir / "files" / "apprise"
    source.parent.mkdir(parents=True)
    source.mkdir()
    destination = tmp_path / "site-packages" / "apprise"
    drops: list[str] = []
    _wedge_destination_once(monkeypatch, drops)

    outcomes = _wire(plugin_dir, source, destination)

    assert drops == ["dropped"]
    assert outcomes[0].ok, outcomes[0].output
    assert destination.is_symlink()


def test_wire_does_not_drop_the_dentry_cache_for_an_ordinary_failure(tmp_path: Path, monkeypatch) -> None:  # noqa: ANN001, E501
    plugin_dir = tmp_path / "plugin"
    plugin_dir.mkdir()
    source = tmp_path / "thing.cfg"
    source.write_text("x")
    drops: list[str] = []
    monkeypatch.setattr(stale_dentry, "drop_dentry_cache", lambda: drops.append("dropped"))

    def refuse(self: Path, target, target_is_directory: bool = False) -> None:  # noqa: ANN001
        raise OSError(errno.EACCES, "Permission denied", str(self))

    monkeypatch.setattr(Path, "symlink_to", refuse)

    outcomes = _wire(plugin_dir, source, tmp_path / "dest.cfg")

    assert drops == []
    assert not outcomes[0].ok


def _plugin_with_ui_module(tmp_path: Path) -> tuple[Path, Path]:
    plugin_dir = tmp_path / "plugin"
    source = plugin_dir / "files" / "ui.mjs"
    source.parent.mkdir(parents=True)
    source.write_text("export default {}\n")
    return plugin_dir, source


def _wire_under_private_umask(plugin_dir: Path, source: Path, destination: Path) -> list:
    """The jinni runs as root with a private umask: a plain mkdir there makes root-only folders."""
    private_umask = 0o077
    previous_umask = os.umask(private_umask)
    try:
        return _wire(plugin_dir, source, destination)
    finally:
        os.umask(previous_umask)


def test_wire_makes_missing_folders_with_the_owner_and_mode_of_their_parent(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Moonraker runs as lava and must still read a ui-module wired into a folder that did not exist
    yet. A test runs as one user, so the owner is checked on the chown calls, not on the folders."""
    readable_mode = 0o755
    owner_calls: list[tuple[str, int, int]] = []

    def record_owner(folder: Path, uid: int, gid: int) -> None:
        owner_calls.append((str(folder), uid, gid))

    monkeypatch.setattr(folder_owner.os, "chown", record_owner)
    plugin_dir, source = _plugin_with_ui_module(tmp_path)
    config_root = tmp_path / "moonraker"
    config_root.mkdir()
    config_root.chmod(readable_mode)
    destination = config_root / "ui-modules" / "nested" / "ui.mjs"

    outcomes = _wire_under_private_umask(plugin_dir, source, destination)

    assert outcomes[0].ok
    made_folders = [destination.parent.parent, destination.parent]
    made_modes = [stat.S_IMODE(made_folder.stat().st_mode) for made_folder in made_folders]
    assert made_modes == [readable_mode, readable_mode]
    root_status = config_root.stat()
    assert owner_calls == [
        (str(made_folder), root_status.st_uid, root_status.st_gid) for made_folder in made_folders
    ]


def test_wire_does_not_pass_a_writable_parent_on_to_the_folders_it_makes(tmp_path: Path) -> None:
    plugin_dir, source = _plugin_with_ui_module(tmp_path)
    shared_root = tmp_path / "shared"
    shared_root.mkdir()
    shared_root.chmod(0o1777)
    destination = shared_root / "ui-modules" / "ui.mjs"

    _wire(plugin_dir, source, destination)

    assert stat.S_IMODE(destination.parent.stat().st_mode) == 0o755


def test_wire_removes_a_made_folder_that_cannot_take_its_parent_owner(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    plugin_dir, source = _plugin_with_ui_module(tmp_path)
    destination = tmp_path / "moonraker" / "ui-modules" / "ui.mjs"

    def refuse_owner(folder: Path, uid: int, gid: int) -> None:
        raise PermissionError(errno.EPERM, "chown refused", str(folder))

    monkeypatch.setattr(folder_owner.os, "chown", refuse_owner)

    outcomes = _wire(plugin_dir, source, destination)

    assert not outcomes[0].ok
    assert not (tmp_path / "moonraker").exists()


def _wire_a_module_and_import_it(tmp_path: Path, stock_tree: Path) -> tuple[Path, Path]:
    """A plugin's Klipper extra placed by symlink, then imported once, the way Klipper loads it:
    the bytecode lands in the stock tree's own cache dir, beside the link."""
    plugin_dir = tmp_path / "plugin"
    source = plugin_dir / "files" / "print_hooks.py"
    source.parent.mkdir(parents=True)
    source.write_text("HOOKED = True\n")
    destination = stock_tree / "print_hooks.py"
    _wire(plugin_dir, source, destination)
    py_compile.compile(str(destination), cfile=importlib.util.cache_from_source(str(destination)))
    return plugin_dir, destination


def test_unwire_removes_the_bytecode_python_wrote_for_our_module(tmp_path: Path) -> None:
    """Uninstalling a plugin that symlinked a .py into the stock Klipper or Moonraker tree left its
    __pycache__ .pyc there (seen with pushraker on a U1, 2026-11-28)."""
    stock_tree = tmp_path / "klippy" / "extras"
    stock_tree.mkdir(parents=True)
    stock_bytecode = stock_tree / "__pycache__" / "heaters.cpython-311.pyc"
    plugin_dir, destination = _wire_a_module_and_import_it(tmp_path, stock_tree)
    stock_bytecode.write_bytes(b"stock")

    outcomes = Wiring().unwire(str(plugin_dir), [str(destination)])

    assert outcomes[0].ok, outcomes[0].output
    left_in_cache = [path.name for path in (stock_tree / "__pycache__").iterdir()]
    assert left_in_cache == [stock_bytecode.name]


def test_unwire_removes_a_cache_dir_only_our_bytecode_was_in(tmp_path: Path) -> None:
    stock_tree = tmp_path / "moonraker" / "components"
    stock_tree.mkdir(parents=True)
    plugin_dir, destination = _wire_a_module_and_import_it(tmp_path, stock_tree)

    Wiring().unwire(str(plugin_dir), [str(destination)])

    assert list(stock_tree.iterdir()) == []


def test_unwire_leaves_the_cache_alone_when_a_stock_original_comes_back(tmp_path: Path) -> None:
    stock_tree = tmp_path / "klippy" / "extras"
    stock_tree.mkdir(parents=True)
    (stock_tree / "print_hooks.py").write_text("STOCK = True\n")
    plugin_dir, destination = _wire_a_module_and_import_it(tmp_path, stock_tree)

    Wiring().unwire(str(plugin_dir), [str(destination)])

    assert destination.read_text() == "STOCK = True\n"
    assert Path(importlib.util.cache_from_source(str(destination))).exists()

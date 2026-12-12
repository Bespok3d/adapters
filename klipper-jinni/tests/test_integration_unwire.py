# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The bespok3d-into-klipper integration unwire (ADR-0037): remove the include lines from the
printer's own config, prune the bespok3d include dirs, and self-heal dead include links.

Enrollment writes the includes client-side and the daemon never edits the device config, so removing
them is the jinni's. These guard the include removal, the user-file-preserving config-dir prune that
teardown relies on, and the dead-link self-heal that gets a service back up after a stale uninstall.
"""
from pathlib import Path

from jinni.klipper import KLIPPER_PATH_KEYS, KlipperPrinterJinni


class _Jinni(KlipperPrinterJinni):
    def __init__(self, paths: dict[str, str]) -> None:
        self._paths = {key: f"/dev/null/{key}" for key in KLIPPER_PATH_KEYS} | paths

    def device_paths(self) -> dict[str, str]:
        return self._paths


def test_remove_bespok3d_includes_drops_only_our_lines(tmp_path: Path) -> None:
    printer_cfg = tmp_path / "printer.cfg"
    moonraker_cfg = tmp_path / "moonraker.conf"
    printer_cfg.write_text("[include bespok3d/klipper/main.cfg]\n[printer]\nfoo: 1\n")
    moonraker_cfg.write_text("[include bespok3d/moonraker/main.cfg]\n[server]\n")
    jinni = _Jinni({"PRINTER_CFG": str(printer_cfg), "MOONRAKER_CFG": str(moonraker_cfg)})

    jinni.remove_bespok3d_includes()

    assert "bespok3d/klipper" not in printer_cfg.read_text()
    assert "[printer]" in printer_cfg.read_text()
    assert "foo: 1" in printer_cfg.read_text()
    assert "bespok3d/moonraker" not in moonraker_cfg.read_text()


def test_prune_config_dir_preserves_user_files_but_takes_back_links(tmp_path: Path) -> None:
    klipper = tmp_path / "config" / "bespok3d" / "klipper"
    klipper.mkdir(parents=True)
    target = tmp_path / "userdata" / "spoolman.cfg"
    target.parent.mkdir(parents=True)
    target.write_text("generated")
    (klipper / "spoolman.cfg").symlink_to(target)
    (klipper / "my-overrides.cfg").write_text("user stuff")

    _Jinni({"BESPOK3D_KLIPPER": str(klipper)}).prune_bespok3d_config_dir()

    assert not (klipper / "spoolman.cfg").is_symlink()
    assert (klipper / "my-overrides.cfg").read_text() == "user stuff"
    assert (tmp_path / "config" / "bespok3d").is_dir()


def test_prune_config_dir_removes_dir_when_only_our_links(tmp_path: Path) -> None:
    klipper = tmp_path / "config" / "bespok3d" / "klipper"
    klipper.mkdir(parents=True)
    target = tmp_path / "userdata" / "rfid.cfg"
    target.parent.mkdir(parents=True)
    target.write_text("x")
    (klipper / "rfid.cfg").symlink_to(target)

    _Jinni({"BESPOK3D_KLIPPER": str(klipper)}).prune_bespok3d_config_dir()

    assert not (tmp_path / "config" / "bespok3d").exists()



def _enrolled_config_dir(tmp_path: Path) -> tuple[_Jinni, Path]:
    """The config dir as enrollment leaves it, with one plugin's link and its data in it."""
    config_dir = tmp_path / "config" / "bespok3d"
    for include_dir in ("klipper", "moonraker"):
        (config_dir / include_dir).mkdir(parents=True)
        (config_dir / include_dir / "main.cfg").touch()
    plugin_cfg = tmp_path / "userdata" / "rfid.cfg"
    plugin_cfg.parent.mkdir(parents=True)
    plugin_cfg.write_text("[bespok3d_rfid]\n")
    (config_dir / "klipper" / "rfid.cfg").symlink_to(plugin_cfg)
    (config_dir / "data").mkdir()
    (config_dir / "data" / "rfid_data.json").write_text("{}")
    jinni = _Jinni({"BESPOK3D_KLIPPER": str(config_dir / "klipper"),
                    "BESPOK3D_MOONRAKER": str(config_dir / "moonraker")})
    return jinni, config_dir


def test_prune_takes_back_the_empty_placeholders_enrollment_made(tmp_path: Path) -> None:
    """The empty main.cfg in each include dir is ours, not the user's: removal used to leave both
    behind (Formnext teardown, 2026-11-10), and plugin data still stays."""
    jinni, config_dir = _enrolled_config_dir(tmp_path)

    jinni.prune_bespok3d_config_dir()

    assert sorted(path.name for path in config_dir.iterdir()) == ["data"]
    assert (config_dir / "data" / "rfid_data.json").read_text() == "{}"


def test_prune_keeps_a_main_cfg_somebody_wrote_in(tmp_path: Path) -> None:
    jinni, config_dir = _enrolled_config_dir(tmp_path)
    (config_dir / "klipper" / "main.cfg").write_text("[gcode_macro MINE]\n")

    jinni.prune_bespok3d_config_dir()

    assert (config_dir / "klipper" / "main.cfg").read_text() == "[gcode_macro MINE]\n"
    assert not (config_dir / "moonraker").exists()


def test_removing_the_config_dir_takes_data_and_user_files_too(tmp_path: Path) -> None:
    """The user's choice to remove settings and data: nothing of the dir stays, and a file a link
    in it pointed at is left alone."""
    jinni, config_dir = _enrolled_config_dir(tmp_path)
    (config_dir / "klipper" / "my-overrides.cfg").write_text("user stuff")

    jinni.remove_bespok3d_config_dir()

    assert not config_dir.exists()
    assert (tmp_path / "userdata" / "rfid.cfg").read_text() == "[bespok3d_rfid]\n"


def test_removing_the_config_dir_leaves_a_dir_of_another_name_alone(tmp_path: Path) -> None:
    include_dir = tmp_path / "config" / "elsewhere" / "klipper"
    include_dir.mkdir(parents=True)
    (include_dir / "printer-own.cfg").write_text("keep")

    _Jinni({"BESPOK3D_KLIPPER": str(include_dir)}).remove_bespok3d_config_dir()

    assert (include_dir / "printer-own.cfg").read_text() == "keep"

def test_prune_dead_config_links_removes_only_broken_links(tmp_path: Path) -> None:
    config_dir = tmp_path / "moonraker"
    config_dir.mkdir()
    real_target = tmp_path / "real.cfg"
    real_target.write_text("[spoolman]\n")
    (config_dir / "live.cfg").symlink_to(real_target)
    dead_link = config_dir / "gone.cfg"
    dead_link.symlink_to(tmp_path / "missing.cfg")
    jinni = _Jinni({"BESPOK3D_KLIPPER": str(tmp_path / "empty"),
                    "BESPOK3D_MOONRAKER": str(config_dir)})

    removed = jinni.prune_dead_config_links()

    assert removed == [str(dead_link)]
    assert not dead_link.is_symlink()
    assert (config_dir / "live.cfg").is_symlink()


def test_restore_includes_puts_our_lines_above_the_save_config_block(tmp_path: Path) -> None:
    printer_cfg = tmp_path / "printer.cfg"
    moonraker_cfg = tmp_path / "moonraker.conf"
    printer_cfg.write_text(
        "[printer]\nfoo: 1\n#*# <---------------------- SAVE_CONFIG\n#*# [bed_mesh]\n"
    )
    moonraker_cfg.write_text("[server]\n")
    jinni = _Jinni({"PRINTER_CFG": str(printer_cfg), "MOONRAKER_CFG": str(moonraker_cfg)})

    jinni.restore_bespok3d_includes()

    restored = printer_cfg.read_text()
    assert "[include bespok3d/klipper/*.cfg]" in restored
    assert restored.index("bespok3d/klipper") < restored.index("SAVE_CONFIG")
    assert "[include bespok3d/moonraker/*.cfg]" in moonraker_cfg.read_text()


def test_restore_includes_is_idempotent(tmp_path: Path) -> None:
    printer_cfg = tmp_path / "printer.cfg"
    moonraker_cfg = tmp_path / "moonraker.conf"
    printer_cfg.write_text("[include bespok3d/klipper/*.cfg]\n[printer]\n")
    moonraker_cfg.write_text("[include bespok3d/moonraker/*.cfg]\n[server]\n")
    jinni = _Jinni({"PRINTER_CFG": str(printer_cfg), "MOONRAKER_CFG": str(moonraker_cfg)})

    jinni.restore_bespok3d_includes()
    jinni.restore_bespok3d_includes()

    assert printer_cfg.read_text().count("bespok3d/klipper") == 1
    assert moonraker_cfg.read_text().count("bespok3d/moonraker") == 1


def test_switching_off_and_back_on_never_grows_the_config(tmp_path: Path) -> None:
    """Switching bespok3d off and on again leaves the printer's config byte for byte as it was.

    The blank line above the include used to be added rather than written, so every round trip
    left one more empty line behind and the include drifted down the file.
    """
    printer_cfg = tmp_path / "printer.cfg"
    moonraker_cfg = tmp_path / "moonraker.conf"
    printer_cfg.write_text(
        "[printer]\nfoo: 1\n\n#*# <---------------------- SAVE_CONFIG\n#*# [bed_mesh]\n"
    )
    moonraker_cfg.write_text("[server]\n")
    jinni = _Jinni({"PRINTER_CFG": str(printer_cfg), "MOONRAKER_CFG": str(moonraker_cfg)})

    jinni.restore_bespok3d_includes()
    after_first_switch_on = (printer_cfg.read_text(), moonraker_cfg.read_text())
    jinni.remove_bespok3d_includes()
    jinni.restore_bespok3d_includes()
    jinni.remove_bespok3d_includes()
    jinni.restore_bespok3d_includes()

    assert (printer_cfg.read_text(), moonraker_cfg.read_text()) == after_first_switch_on
    assert "\n\n\n" not in printer_cfg.read_text()
    assert "\n\n\n" not in moonraker_cfg.read_text()


_STOCK_PRINTER_CFG = (
    "[printer]\nfoo: 1\n\n#*# <---------------------- SAVE_CONFIG\n#*# [bed_mesh]\n"
)
_STOCK_MOONRAKER_CONF = "[server]\nport: 7125\n"


def test_switching_off_gives_the_stock_configs_back_byte_for_byte(tmp_path: Path) -> None:
    """Taking the include out takes the blank line written above it too.

    Removal used to drop only the include, so a printer switched off or stripped of Bespok3d kept
    one empty line above SAVE_CONFIG in printer.cfg and one at the end of moonraker.conf.
    """
    printer_cfg = tmp_path / "printer.cfg"
    moonraker_cfg = tmp_path / "moonraker.conf"
    printer_cfg.write_text(_STOCK_PRINTER_CFG)
    moonraker_cfg.write_text(_STOCK_MOONRAKER_CONF)
    jinni = _Jinni({"PRINTER_CFG": str(printer_cfg), "MOONRAKER_CFG": str(moonraker_cfg)})
    jinni.restore_bespok3d_includes()

    jinni.remove_bespok3d_includes()

    assert printer_cfg.read_text() == _STOCK_PRINTER_CFG
    assert moonraker_cfg.read_text() == _STOCK_MOONRAKER_CONF


def test_removal_keeps_a_config_line_written_right_above_the_include(tmp_path: Path) -> None:
    """Only an empty line goes with the include: a setting the user put directly above it stays."""
    printer_cfg = tmp_path / "printer.cfg"
    printer_cfg.write_text("[printer]\nfoo: 1\n[include bespok3d/klipper/*.cfg]\n[extra]\n")
    jinni = _Jinni({"PRINTER_CFG": str(printer_cfg)})

    jinni.remove_bespok3d_includes()

    assert printer_cfg.read_text() == "[printer]\nfoo: 1\n[extra]\n"


def test_removal_drops_only_the_one_blank_line_above_the_include(tmp_path: Path) -> None:
    """A wider gap the user left above the include loses one line, the one the writer adds."""
    printer_cfg = tmp_path / "printer.cfg"
    printer_cfg.write_text("[printer]\n\n\n[include bespok3d/klipper/*.cfg]\n[extra]\n")
    jinni = _Jinni({"PRINTER_CFG": str(printer_cfg)})

    jinni.remove_bespok3d_includes()

    assert printer_cfg.read_text() == "[printer]\n\n[extra]\n"

class _JinniWithFirmwareCopies(_Jinni):
    """A device whose firmware puts its own copy of each config back over the live one on boot."""

    def __init__(self, paths: dict[str, str], firmware_copies: dict[str, Path]) -> None:
        super().__init__(paths)
        self._firmware_copies = firmware_copies

    def config_copies(self, path_key: str) -> list[Path]:
        return [*super().config_copies(path_key), self._firmware_copies[path_key]]


def _live_and_firmware_configs(tmp_path: Path) -> tuple[_JinniWithFirmwareCopies, list[Path]]:
    live = tmp_path / "live"
    origin = tmp_path / "origin"
    live.mkdir()
    origin.mkdir()
    for config_dir in (live, origin):
        (config_dir / "printer.cfg").write_text(
            "[printer]\n#*# <---------------------- SAVE_CONFIG\n#*# [bed_mesh]\n"
        )
        (config_dir / "moonraker.conf").write_text("[server]\n")
    jinni = _JinniWithFirmwareCopies(
        {"PRINTER_CFG": str(live / "printer.cfg"), "MOONRAKER_CFG": str(live / "moonraker.conf")},
        {"PRINTER_CFG": origin / "printer.cfg", "MOONRAKER_CFG": origin / "moonraker.conf"},
    )
    every_config = [config_dir / name for config_dir in (live, origin)
                    for name in ("printer.cfg", "moonraker.conf")]
    return jinni, every_config


def test_restore_includes_writes_the_firmware_copy_too(tmp_path: Path) -> None:
    """A firmware that puts its copy back over the live config on boot undoes a live-only line."""
    jinni, every_config = _live_and_firmware_configs(tmp_path)

    jinni.restore_bespok3d_includes()

    assert [cfg.name for cfg in every_config if "[include bespok3d/" not in cfg.read_text()] == []


def test_remove_includes_takes_the_line_out_of_the_firmware_copy_too(tmp_path: Path) -> None:
    """Switched off means gone: a line left in the copy comes back into the live config on boot."""
    jinni, every_config = _live_and_firmware_configs(tmp_path)
    jinni.restore_bespok3d_includes()

    jinni.remove_bespok3d_includes()

    assert [cfg.name for cfg in every_config if "bespok3d" in cfg.read_text()] == []


def test_status_reports_a_config_whose_firmware_copy_lacks_the_line(tmp_path: Path) -> None:
    """Live lines alone are not a wired printer: the next boot puts the copy without them back."""
    jinni, every_config = _live_and_firmware_configs(tmp_path)
    jinni.restore_bespok3d_includes()
    origin_printer_cfg = every_config[2]
    origin_printer_cfg.write_text("[printer]\n")

    assert jinni.bespok3d_include_status() == {"printer.cfg": False, "moonraker.conf": True}


def test_a_device_without_firmware_copies_wires_only_the_live_configs(tmp_path: Path) -> None:
    printer_cfg = tmp_path / "printer.cfg"
    moonraker_cfg = tmp_path / "moonraker.conf"
    printer_cfg.write_text("[printer]\n")
    moonraker_cfg.write_text("[server]\n")
    jinni = _Jinni({"PRINTER_CFG": str(printer_cfg), "MOONRAKER_CFG": str(moonraker_cfg)})

    jinni.restore_bespok3d_includes()

    assert jinni.config_copies("PRINTER_CFG") == [printer_cfg]
    assert jinni.bespok3d_include_status() == {"printer.cfg": True, "moonraker.conf": True}

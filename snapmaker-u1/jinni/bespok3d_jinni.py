# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Snapmaker U1 Jinni: the daemon-side half of the U1 adapter.

Shipped with the adapter and installed next to the daemon, which loads it via `make_jinni()`. It is
a klipper printer, so it extends `KlipperPrinterJinni` (the klipper path contract + facts) and
overrides only the genuinely U1-specific facts and service vocabulary. The logic-bearing concerns it
would otherwise mix in live in their own modules next to this one: wifi self-heal (wifi_watchdog),
the boot check of the screen's Wi-Fi (screen_wifi), service-script rendering (service_scripts), the
users behind the runas classes (runas_users), and failure diagnosis (device_health). This class
is the composition root: it declares the device's facts and wires those concerns to the contract
methods. Boot scripts keep the base SysV answer.
"""
import json
import subprocess
from collections.abc import Coroutine
from pathlib import Path
from typing import Any

import board
import firmware_config_origin
import kernel_facts
import mainboard_configs
import module_scripts
import screen_stuck
import service_scripts
from device_health import diagnose_broker
from runas_users import U1_FIXED_USERS
from screen_wifi import screen_wifi_check
from wifi_watchdog import wifi_watchdog

from jinni import KlipperPrinterJinni
from jinni.include_lines import WIRED_CONFIGS, has_include_line
from protocol import ControlScript, DeviceHealth

# The single source of truth for the U1 path variables. Read here at runtime AND by the app-side
# client at enrollment; it deploys to the device with the rest of this jinni dir.
_PATHS_FILE = Path(__file__).resolve().parent / "paths.json"
# Likewise the single source of truth for this jinni's version: read here at runtime AND by the
# app-side client, so the device half and the app can never report different versions.
_VERSION_FILE = Path(__file__).resolve().parent / "version.json"
_DEVICE_FACT_TIMEOUT_S = 3


# The U1's core-service restart commands, keyed by the generic hook a manifest declares. These are
# the device facts the daemon must not name itself; it asks the jinni via restart_command().
_RESTART_COMMANDS = {
    "klipper": "/etc/init.d/S60klipper restart",
    "moonraker": "/etc/init.d/S61moonraker restart",
    "web": "/usr/sbin/nginx -s reload",
    "lmd": "$BESPOK3D/etc/init.d/lmdctl restart",
}


class SnapmakerU1Jinni(KlipperPrinterJinni):
    id = "snapmaker-u1"

    def device_paths(self) -> dict[str, str]:
        paths: dict[str, str] = json.loads(_PATHS_FILE.read_text())
        return paths

    def config_copies(self, path_key: str) -> list[Path]:
        live_keys = [path_key,
                     *mainboard_configs.other_mainboard_config_keys(self.paths(), path_key)]
        return [copy for live_key in live_keys for copy in self._live_and_origin_copies(live_key)]

    def _live_and_origin_copies(self, live_key: str) -> list[Path]:
        return [*super().config_copies(live_key),
                *firmware_config_origin.origin_copies(self.paths(), live_key)]

    def bespok3d_include_status(self) -> dict[str, bool]:
        return {wired.device_name: all(has_include_line(copy, wired.pattern)
                                       for copy in self._copies_the_printer_loads(wired.path_key))
                for wired in WIRED_CONFIGS}

    def _copies_the_printer_loads(self, path_key: str) -> list[Path]:
        return firmware_config_origin.copies_the_printer_loads(self.paths(),
                                                               self.config_copies(path_key))

    def hardware(self) -> list[str]:
        return ["camera-mipi", "rfid-spi", "npu-rknn"]

    def arch(self) -> str:
        return "aarch64"

    def board_class(self) -> str:
        return board.board_class()

    def kernel_release(self) -> str:
        return kernel_facts.running_release()

    def kernel_vermagic(self) -> str:
        return kernel_facts.running_vermagic()

    def firmware_version(self) -> str:
        try:
            result = subprocess.run(
                ["cat", "/etc/FULLVERSION"],
                capture_output=True, text=True, timeout=_DEVICE_FACT_TIMEOUT_S, check=False,
            )
            raw = result.stdout.strip()
            return raw.split("_")[0] if raw else "unknown"
        except Exception:
            return "unknown"

    def version(self) -> str:
        data: dict[str, str] = json.loads(_VERSION_FILE.read_text())
        return data["jinni_version"]

    def capability_flags(self) -> set[str]:
        mechanisms = {"overlay", "managed-service", "lmd-control", "kernel-modules", "ui-modules"}
        return mechanisms | super().capability_flags()

    def runas_users(self) -> dict[str, str]:
        return {**super().runas_users(), **U1_FIXED_USERS}

    def restart_command(self, hook: str) -> str | None:
        return _RESTART_COMMANDS.get(hook)

    def deferred_service_markers(self) -> tuple[str, ...]:
        return ("init.d", "nginx")

    def display_service_tokens(self) -> tuple[str, ...]:
        return ("lmdctl",)

    def health(self) -> DeviceHealth:
        return diagnose_broker(super().health(), self.port_listening)

    def render_service_script(self, service: dict[str, Any], paths: dict[str, str]) -> str:
        return service_scripts.render_service_script(service, paths, self.service_user(service))

    def render_module_script(self, kmodule: dict[str, Any], paths: dict[str, str]) -> str:
        return module_scripts.render_module_script(kmodule, paths)

    def startup_control_scripts(self, paths: dict[str, str]) -> list[ControlScript]:
        return service_scripts.startup_control_scripts(paths)

    def reboot_required(self) -> list[str]:
        return screen_stuck.reboot_tokens()

    def watch_line(self, line: str) -> str | None:
        return screen_stuck.watch_line(line)

    def background_tasks(self) -> list[Coroutine[Any, Any, None]]:
        return [wifi_watchdog(), screen_wifi_check(self.print_active)]


def make_jinni() -> SnapmakerU1Jinni:
    return SnapmakerU1Jinni()

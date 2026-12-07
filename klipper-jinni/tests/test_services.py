# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The services facet answers for SysV, and its answers carry the daemon's ordering intent.

The daemon names a tier and nothing else about the init system, so these four answers are the only
place a boot script's name, its registration path and the words that drive it are decided.
"""
from jinni import KLIPPER_PATH_KEYS, KlipperPrinterJinni
from jinni.services import Services

services = Services()


class _PlainKlipperJinni(KlipperPrinterJinni):
    def device_paths(self) -> dict[str, str]:
        return {key: f"/dev/null/{key}" for key in KLIPPER_PATH_KEYS}


def test_a_module_registers_ahead_of_a_service_whatever_they_are_called() -> None:
    """The boot runner starts the registration dir sorted ascending, so the ordering intent has to
    survive as a name: the worst case is a module whose name sorts after every service name."""
    module = services.service_status("zzz", "kernel-module")["script"]
    service = services.service_status("aaa", "service")["script"]
    assert module < service


def test_a_boot_script_is_written_where_it_is_registered_from() -> None:
    placement = services.service_status("zerotier", "service")
    registration = services.service_register("zerotier", "service")
    assert placement == {
        "script": "s65zerotier",
        "source": "etc/init.d/s65zerotier",
        "destination": "$BESPOK3D/etc/init.d/autostart/s65zerotier",
    }
    assert registration == {"from": placement["source"], "to": placement["destination"]}


def test_a_registered_script_is_driven_through_its_registration() -> None:
    """Driving the registration, not the file in the plugin, is what makes a deregistered script
    stay stopped: the path the daemon runs is the one it just removed."""
    assert services.service_control("tun", "kernel-module", "restart") == (
        "$BESPOK3D/etc/init.d/autostart/s05tun restart"
    )
    assert services.service_deregister("tun", "kernel-module") == {
        "stop": "$BESPOK3D/etc/init.d/autostart/s05tun stop",
        "registration": "$BESPOK3D/etc/init.d/autostart/s05tun",
    }


def test_a_jinni_that_declares_no_init_system_answers_sysv() -> None:
    placement = _PlainKlipperJinni().service_status("zerotier", "service")
    assert placement["destination"] == "$BESPOK3D/etc/init.d/autostart/s65zerotier"

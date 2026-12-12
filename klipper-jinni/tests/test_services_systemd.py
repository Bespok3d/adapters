# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The services facet answers for systemd, the second implementation of the same four questions
`test_services.py` proves for SysV.

The daemon still names only a tier; these four answers are the only place a boot entry's name, its
registration path and the words that drive it are decided.
"""
import pytest

from jinni import KLIPPER_PATH_KEYS, KlipperPrinterJinni
from jinni.services_systemd import SystemdServices

services = SystemdServices()


class _SystemdJinni(SystemdServices, KlipperPrinterJinni):
    def device_paths(self) -> dict[str, str]:
        return {key: f"/dev/null/{key}" for key in KLIPPER_PATH_KEYS}


def test_a_module_registers_ahead_of_a_service_structurally_not_by_name() -> None:
    """systemd loads every `modules-load.d` conf before starting any unit, so the daemon's ordering
    intent holds without a sortable name: the two tiers just need to land in the two different
    directories systemd itself orders."""
    module = services.service_status("zzz", "kernel-module")["destination"]
    service = services.service_status("aaa", "service")["destination"]
    assert module.startswith("/etc/modules-load.d/")
    assert service.startswith("/etc/systemd/system/")


def test_a_boot_entry_is_written_where_it_is_registered_from() -> None:
    placement = services.service_status("zerotier", "service")
    registration = services.service_register("zerotier", "service")
    assert placement == {
        "script": "bespok3d-zerotier.service",
        "source": "etc/systemd/system/bespok3d-zerotier.service",
        "destination": "/etc/systemd/system/bespok3d-zerotier.service",
    }
    assert registration == {"from": placement["source"], "to": placement["destination"]}


def test_a_kernel_module_entry_is_written_where_it_is_registered_from() -> None:
    placement = services.service_status("tun", "kernel-module")
    registration = services.service_register("tun", "kernel-module")
    assert placement == {
        "script": "bespok3d-tun.conf",
        "source": "etc/modules-load.d/bespok3d-tun.conf",
        "destination": "/etc/modules-load.d/bespok3d-tun.conf",
    }
    assert registration == {"from": placement["source"], "to": placement["destination"]}


def test_a_registered_service_is_driven_by_its_unit_name_not_its_file() -> None:
    """Driving the unit name, not the file this class writes it to, is what makes a deregistered
    service stay stopped: `systemctl` looks the name up fresh in its own search path."""
    assert services.service_control("zerotier", "service", "restart") == (
        "systemctl daemon-reload && systemctl restart bespok3d-zerotier.service"
    )
    assert services.service_deregister("zerotier", "service") == {
        "stop": "systemctl stop bespok3d-zerotier.service",
        "registration": "/etc/systemd/system/bespok3d-zerotier.service",
    }


def test_a_registered_kernel_module_is_driven_by_modprobe_not_its_conf() -> None:
    """A modules-load.d conf is passive: nothing rereads it on demand, so restarting or stopping a
    kernel-module entry goes straight through `modprobe`, in the same unload-then-load shape as the
    SysV loader's restart."""
    assert services.service_control("tun", "kernel-module", "restart") == (
        "modprobe -r tun ; modprobe tun"
    )
    assert services.service_deregister("tun", "kernel-module") == {
        "stop": "modprobe -r tun",
        "registration": "/etc/modules-load.d/bespok3d-tun.conf",
    }


def test_a_hyphenated_module_name_is_driven_by_its_in_kernel_name() -> None:
    """The kernel normalizes a hyphen to an underscore, so a module named with a hyphen has to be
    driven by the underscored name or modprobe will not find it loaded."""
    assert services.service_control("rt2800-usb", "kernel-module", "stop") == (
        "modprobe -r rt2800_usb"
    )


def test_a_rendered_unit_carries_its_name_command_and_log_path() -> None:
    unit = services.render_service_script(
        {"name": "zerotier", "command": "/bin/zerotier-one", "args": ["-d"]},
        {"BESPOK3D": "/userdata/bespok3d"},
    )
    assert "Description=bespok3d zerotier" in unit
    assert "ExecStart=/bin/zerotier-one -d" in unit
    assert "append:/userdata/bespok3d/var/log/zerotier.log" in unit


def test_a_rendered_module_conf_is_the_in_kernel_name_alone() -> None:
    conf = services.render_module_script({"name": "rt2800-usb"}, {"BESPOK3D": "/userdata/bespok3d"})
    assert conf == "rt2800_usb\n"


def test_the_daemons_own_boot_unit_reuses_the_service_template() -> None:
    """The daemon is not a special case: its unit is the generic template filled with its own
    venv-relative python and the systemd equivalent of the U1's S99bespok3d."""
    unit = services.render_daemon_unit({"BESPOK3D": "/userdata/bespok3d"})
    python = "/userdata/bespok3d/venv/bin/python3"
    entrypoint = "/userdata/bespok3d/var/lib/daemon/daemon.py"
    assert f"ExecStart={python} {entrypoint}" in unit
    assert "Description=bespok3d bespok3d-daemon" in unit


def test_a_systemd_jinni_answers_with_unit_paths_not_the_sysv_default() -> None:
    """A device jinni opts into systemd by putting the facet ahead of the klipper tier, whose base
    carries the SysV answer."""
    placement = _SystemdJinni().service_status("zerotier", "service")
    assert placement["destination"] == "/etc/systemd/system/bespok3d-zerotier.service"


def test_an_unknown_tier_is_refused_not_registered_as_a_service() -> None:
    with pytest.raises(KeyError):
        services.service_status("zerotier", "timer")

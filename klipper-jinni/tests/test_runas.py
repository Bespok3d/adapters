# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The runas facet: which real user runs a service declared with a runas class, and the capability
flags that tell the daemon which classes this jinni maps."""
import pytest

from jinni import KLIPPER_PATH_KEYS, KlipperPrinterJinni
from jinni.loader import GenericJinni
from jinni.runas import RUNAS_FLAG_PREFIX
from jinni.services_systemd import SystemdServices
from protocol import runas_flag

_KLIPPER_USER = "printer-user"


class _PrinterJinni(KlipperPrinterJinni):
    def device_paths(self) -> dict[str, str]:
        return {**{key: f"/dev/null/{key}" for key in KLIPPER_PATH_KEYS},
                "RUNTIME_USER": _KLIPPER_USER}


class _SystemdPrinterJinni(SystemdServices, _PrinterJinni):
    pass


class _ServicePrinterJinni(_PrinterJinni):
    def mechanism_flags(self) -> set[str]:
        return {"managed-service"}


def _service(runas: object = None) -> dict[str, object]:
    service: dict[str, object] = {"name": "helper", "command": "/bin/helper"}
    return service if runas is None else {**service, "runas": runas}


def test_a_generic_box_maps_no_class_and_advertises_no_runas_flag() -> None:
    assert GenericJinni().runas_users() == {}
    assert GenericJinni().runas_flags() == set()


def test_a_klipper_printer_runs_klipper_and_default_as_the_user_that_runs_klipper() -> None:
    assert _PrinterJinni().runas_users() == {"klipper": _KLIPPER_USER, "default": _KLIPPER_USER}
    assert _PrinterJinni().runas_flags() == {"runas:klipper", "runas:default"}


def test_a_klipper_printer_that_runs_no_service_advertises_no_runas_class() -> None:
    """The generic klipper printer cannot run a managed service, so a runas flag would promise the
    daemon a user no service ever starts as."""
    flags = _PrinterJinni().capability_flags()
    assert "managed-service" not in flags
    assert not {flag for flag in flags if flag.startswith(RUNAS_FLAG_PREFIX)}


def test_a_printer_that_runs_services_advertises_its_runas_classes_without_asking() -> None:
    """The base jinni adds them, so a device jinni cannot map a class and forget to tell the
    daemon, which would then refuse every service that declares it."""
    assert _ServicePrinterJinni().capability_flags() == {
        "managed-service", "runas:klipper", "runas:default",
    }


def test_the_flag_is_the_one_the_daemon_looks_for() -> None:
    """The jinni spells the flag itself so it runs next to an older daemon; it must stay the
    daemon's spelling or every non-root service is refused."""
    assert f"{RUNAS_FLAG_PREFIX}klipper" == runas_flag("klipper")


@pytest.mark.parametrize("runas", [None, "root"])
def test_no_runas_or_root_runs_as_root_on_any_box(runas: object) -> None:
    assert GenericJinni().service_user(_service(runas)) == "root"


def test_a_mapped_class_runs_as_its_user() -> None:
    assert _PrinterJinni().service_user(_service("klipper")) == _KLIPPER_USER


@pytest.mark.parametrize("runas", ["web", "lava", 7])
def test_a_class_the_box_does_not_map_is_refused_never_run_as_root(runas: object) -> None:
    with pytest.raises(ValueError, match="cannot run a service as"):
        _PrinterJinni().service_user(_service(runas))


def test_a_systemd_unit_runs_a_mapped_class_as_its_user() -> None:
    unit = _SystemdPrinterJinni().render_service_script(
        _service("klipper"), {"BESPOK3D": "/userdata/bespok3d"},
    )
    assert f"Type=simple\nUser={_KLIPPER_USER}\nExecStart=/bin/helper\n" in unit


def test_a_systemd_unit_for_a_root_service_names_no_user() -> None:
    unit = _SystemdPrinterJinni().render_service_script(
        _service(), {"BESPOK3D": "/userdata/bespok3d"},
    )
    assert "User=" not in unit
    assert "Type=simple\nExecStart=/bin/helper\n" in unit


def test_the_daemons_own_systemd_unit_stays_root() -> None:
    assert "User=" not in _SystemdPrinterJinni().render_daemon_unit({"BESPOK3D": "/userdata/b"})


def test_a_systemd_unit_refuses_a_class_the_box_does_not_map() -> None:
    with pytest.raises(ValueError, match="cannot run a service as"):
        SystemdServices().render_service_script(_service("klipper"), {"BESPOK3D": "/d"})

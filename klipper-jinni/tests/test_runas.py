# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The runas facet: which real user runs a service declared with a runas class, and the capability
flags that tell the daemon which classes this jinni maps."""
import pwd
from typing import Any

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


_LESSER_CLASSES = ["web", "service", "nobody", "unprivileged", "guest"]
_DEVICE_UIDS = {"root": 0, "admin": 0, "www-data": 33}


class _DeviceJinni(_ServicePrinterJinni):
    def __init__(self, device_users: dict[str, Any]) -> None:
        self._device_users = device_users

    def runas_users(self) -> dict[str, str]:
        return {**super().runas_users(), **self._device_users}


def _jinni_mapping(runas_class: str, user: object) -> _DeviceJinni:
    return _DeviceJinni({runas_class: user})


def _device_user(user_name: str) -> pwd.struct_passwd:
    uid = _DEVICE_UIDS[user_name]
    return pwd.struct_passwd((user_name, "x", uid, uid, "", "/", "/bin/sh"))


@pytest.fixture(autouse=True)
def _the_devices_users(monkeypatch: pytest.MonkeyPatch) -> None:
    """The jinni asks the device which number a user name has; the answer must not be the gate
    machine's."""
    monkeypatch.setattr(pwd, "getpwnam", _device_user)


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


@pytest.mark.parametrize("runas_class", _LESSER_CLASSES)
@pytest.mark.parametrize("root_user", ["root", "0", "00", "admin"])
def test_a_lesser_class_mapped_to_root_is_refused_and_not_advertised(
        runas_class: str, root_user: str) -> None:
    """The store calls a plugin root-run from its class alone, so a device jinni that puts root
    behind `web`, under its name, its number or a second name, would run a service as root with
    nobody told."""
    jinni = _jinni_mapping(runas_class, root_user)
    assert f"runas:{runas_class}" not in jinni.capability_flags()
    with pytest.raises(ValueError, match="less power than root"):
        jinni.service_user(_service(runas_class))


@pytest.mark.parametrize("not_a_plain_user", ["", " root", "root ", "root:root", "0:0",
                                              "root.root", "www-data:root", 0, None])
def test_a_lesser_class_mapped_to_anything_but_a_plain_user_is_refused(
        not_a_plain_user: object) -> None:
    """An empty user, a padded one or a `user:group` reaches the service script as root on some
    printers, so only a plain name or number counts as a user with less power."""
    jinni = _jinni_mapping("web", not_a_plain_user)
    assert "runas:web" not in jinni.capability_flags()
    with pytest.raises(ValueError, match="less power than root"):
        jinni.service_user(_service("web"))


@pytest.mark.parametrize("runas_class", ["klipper", "default"])
def test_the_klipper_classes_may_be_root(runas_class: str) -> None:
    """They follow whoever runs Klipper, and on some printers that is root."""
    jinni = _jinni_mapping(runas_class, "root")
    assert f"runas:{runas_class}" in jinni.capability_flags()
    assert jinni.service_user(_service(runas_class)) == "root"


@pytest.mark.parametrize("lesser_user", ["www-data", "1000", "a-user-the-device-lacks"])
def test_a_lesser_class_mapped_to_a_lesser_user_is_advertised_and_run(lesser_user: str) -> None:
    jinni = _jinni_mapping("web", lesser_user)
    assert "runas:web" in jinni.capability_flags()
    assert jinni.service_user(_service("web")) == lesser_user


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

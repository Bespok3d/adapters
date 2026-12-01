# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The services facet for a systemd box: where a boot entry is registered, and the words that drive
it. The second answer to the same four questions `jinni/services.py` answers for SysV (ADR-0037);
the daemon still names only a tier and nothing about the init system.

Ordering is structural here, not a name prefix: a `kernel-module` entry is a `modules-load.d` conf,
which systemd's own `systemd-modules-load.service` loads before any unit starts, so the daemon's
kernel-module-before-service intent holds without a sortable name. A `service` entry is a real unit,
registered by symlink into systemd's own search path so `systemctl` finds it by name; that name, not
the file this class writes it to, is what a control command runs against, matching the SysV answer's
own rule that a deregistered entry must stay stopped because the daemon drives the registration, not
the plugin's copy.

A `kernel-module` entry has no unit to drive, so `modprobe`/`modprobe -r` (the systemd-world's
depmod-aware `insmod`/`rmmod`) plays the SysV loader's unload-then-load restart directly; a
`service` entry is driven by `systemctl`, folding `daemon-reload` into its restart (the executor
runs a command through a real shell, confirmed by reading `jinni/actuation.py::_run_one`) since a
freshly registered unit is otherwise invisible to systemd until reloaded.
"""
from typing import Any

SERVICE_UNIT_DIR = "/etc/systemd/system"
MODULE_LOAD_DIR = "/etc/modules-load.d"

# Kept in code, not a sibling file: the adapter package ships only the jinni's `.py` files.
_SERVICE_UNIT_TEMPLATE = """\
[Unit]
Description=bespok3d __NAME__
After=network.target

[Service]
Type=simple
ExecStart=__EXEC__
Restart=on-failure
StandardOutput=append:__LOG__
StandardError=append:__LOG__

[Install]
WantedBy=multi-user.target
"""


def _in_kernel_name(name: str) -> str:
    """The name `modprobe` takes and `/proc/modules` shows: the kernel normalizes a hyphen to an
    underscore, so `foo-bar.ko` loads as `foo_bar`."""
    return name.replace("-", "_")


class SystemdServices:
    def service_status(self, name: str, tier: str) -> dict[str, str]:
        """Where the boot entry for one plugin entry lives before and after registration: the name
        it takes, the path it is written to inside the plugin, and the path that registers it."""
        if tier == "kernel-module":
            script = f"bespok3d-{name}.conf"
            return {
                "script": script,
                "source": f"etc/modules-load.d/{script}",
                "destination": f"{MODULE_LOAD_DIR}/{script}",
            }
        script = f"bespok3d-{name}.service"
        return {
            "script": script,
            "source": f"etc/systemd/system/{script}",
            "destination": f"{SERVICE_UNIT_DIR}/{script}",
        }

    def service_register(self, name: str, tier: str) -> dict[str, str]:
        """The link that makes the boot entry take effect, as a from/to the daemon hands to
        `wire`."""
        placement = self.service_status(name, tier)
        return {"from": placement["source"], "to": placement["destination"]}

    def service_deregister(self, name: str, tier: str) -> dict[str, str]:
        """Undoing a registration: the command that stops what is running now, and the registration
        to drop so it does not come back at boot."""
        return {
            "stop": self.service_control(name, tier, "stop"),
            "registration": self.service_status(name, tier)["destination"],
        }

    def service_control(self, name: str, tier: str, action: str) -> str:
        """The command that drives a registered boot entry: restart it, or stop it."""
        if tier == "kernel-module":
            module = _in_kernel_name(name)
            if action == "restart":
                return f"modprobe -r {module} ; modprobe {module}"
            return f"modprobe -r {module}"
        unit = self.service_status(name, "service")["script"]
        if action == "restart":
            return f"systemctl daemon-reload && systemctl restart {unit}"
        return f"systemctl stop {unit}"

    def render_service_script(self, service: dict[str, Any], paths: dict[str, str]) -> str:
        name = service["name"]
        data_root = paths["BESPOK3D"]
        exec_line = " ".join([service["command"], *service.get("args", [])]).strip()
        return (
            _SERVICE_UNIT_TEMPLATE
            .replace("__NAME__", name)
            .replace("__EXEC__", exec_line)
            .replace("__LOG__", f"{data_root}/var/log/{name}.log")
        )

    def render_module_script(self, kmodule: dict[str, Any], paths: dict[str, str]) -> str:
        return f"{_in_kernel_name(kmodule['name'])}\n"

    def render_daemon_unit(self, paths: dict[str, str]) -> str:
        """`bespok3d-daemon.service`, the systemd equivalent of the U1's `S99bespok3d`: the daemon
        is just another service entry, so this composes the same template rather than writing a
        second one."""
        data_root = paths["BESPOK3D"]
        return self.render_service_script(
            {
                "name": "bespok3d-daemon",
                "command": f"{data_root}/venv/bin/python3",
                "args": [f"{data_root}/var/lib/daemon/daemon.py"],
            },
            paths,
        )

# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The services facet: where a boot script is registered, and the words that drive it.

The daemon owns the ORDER a plugin's boot scripts start in (a kernel module is loaded before a
service that needs it) and nothing else about the init system. Which name expresses that order,
where the registration lives and how a script is started or stopped are device knowledge (ADR-0037),
so they live here. This tier answers for SysV, which is what every Klipper box in reach runs; a
systemd box answers the same four questions with a unit file and `systemctl` and the daemon does not
change a line.
"""

BOOT_SCRIPT_DIR = "etc/init.d"
REGISTRATION_DESTINATION = "$BESPOK3D/etc/init.d/autostart/{script}"

# S99bespok3d runs the registration directory sorted ascending, so the daemon's ordering intent
# survives as a file name: the lower prefix is started first.
TIER_PREFIXES = {"kernel-module": "s05", "service": "s65"}


class Services:
    def service_status(self, name: str, tier: str) -> dict[str, str]:
        """Where the boot script for one plugin entry lives before and after registration: the name
        it takes, the path it is written to inside the plugin, and the path that registers it."""
        script = f"{TIER_PREFIXES[tier]}{name}"
        return {
            "script": script,
            "source": f"{BOOT_SCRIPT_DIR}/{script}",
            "destination": REGISTRATION_DESTINATION.format(script=script),
        }

    def service_register(self, name: str, tier: str) -> dict[str, str]:
        """The link that makes the boot script run at boot, as a from/to the daemon hands to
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
        """The command that drives a registered boot script: restart it, or stop it."""
        return f"{self.service_status(name, tier)['destination']} {action}"

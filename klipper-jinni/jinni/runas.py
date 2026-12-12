# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The runas facet: which real user on this device runs a service declared as a given class.

A manifest's `install.service[].runas` names a CLASS (`klipper`, `web`, `nobody`, ...), never a
user, because the user behind a class is a device fact. The jinni maps each class it supports to a
real user; the daemon refuses a service whose class the printer does not advertise. No `runas`,
or `root`, runs as root and needs no flag. A generic box maps no class; a klipper printer maps
`klipper` and `default` to the user that runs Klipper (`RUNTIME_USER`); a device jinni adds the
classes its own users cover. Only a jinni that runs managed services advertises one `runas:<class>`
capability flag per mapped class, next to its `managed-service` flag: a printer that runs no service
would only promise a user it never starts anything as.
"""
from typing import Any

from .layout import Layout

# The daemon's `protocol.runas_flag` builds the same string. The jinni keeps the literal because it
# runs next to whatever daemon the printer has, and an older daemon ships no such function; the
# adapter's drift test holds the two equal.
RUNAS_FLAG_PREFIX = "runas:"
MANAGED_SERVICE_FLAG = "managed-service"
ROOT_CLASS = "root"
ROOT_USER = "root"


class Runas(Layout):
    def runas_users(self) -> dict[str, str]:
        """Class -> the real user on this device that runs a service declared with it."""
        return {}

    def runas_flags(self) -> set[str]:
        return {f"{RUNAS_FLAG_PREFIX}{runas_class}" for runas_class in self.runas_users()}

    def service_user(self, service: dict[str, Any]) -> str:
        """The real user a managed service runs as. Raises on a class this device does not map, so
        a service is never quietly run as root in its place."""
        declared = service.get("runas")
        if declared is None or declared == ROOT_CLASS:
            return ROOT_USER
        users = self.runas_users()
        if not isinstance(declared, str) or declared not in users:
            raise ValueError(f'this printer cannot run a service as the "{declared}" runas class')
        return users[declared]


class KlipperRunas(Runas):
    def runas_users(self) -> dict[str, str]:
        klipper_user = self.paths()["RUNTIME_USER"]
        return {**super().runas_users(), "klipper": klipper_user, "default": klipper_user}

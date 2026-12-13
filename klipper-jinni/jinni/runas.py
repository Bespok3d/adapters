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

Only `root`, `klipper` and `default` may end up as root: the first asks for it, the other two follow
whoever runs Klipper. Every other class promises a user with less power than root, and the store
tells people a plugin runs as root from the class alone. A device jinni must map each of them to a
plain user name or number that is not root. Any other mapping is refused: the class gets no flag and
no service runs with it.
"""
import pwd
import re
from typing import Any

from .layout import Layout

# The daemon's `protocol.runas_flag` builds the same string. The jinni keeps the literal because it
# runs next to whatever daemon the printer has, and an older daemon ships no such function; the
# adapter's drift test holds the two equal.
RUNAS_FLAG_PREFIX = "runas:"
MANAGED_SERVICE_FLAG = "managed-service"
ROOT_CLASS = "root"
KLIPPER_CLASS = "klipper"
DEFAULT_CLASS = "default"
ROOT_ALLOWED_CLASSES = frozenset({ROOT_CLASS, KLIPPER_CLASS, DEFAULT_CLASS})
ROOT_USER = "root"
ROOT_UID = 0
# No empty value, padding or `user:group`: the service scripts and systemd read several such
# spellings as root.
PLAIN_USER_RE = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_-]*")


class Runas(Layout):
    def runas_users(self) -> dict[str, str]:
        """Class -> the real user on this device that runs a service declared with it."""
        return {}

    def runas_flags(self) -> set[str]:
        return {
            f"{RUNAS_FLAG_PREFIX}{runas_class}"
            for runas_class, user in self.runas_users().items()
            if _may_run_as(runas_class, user)
        }

    def service_user(self, service: dict[str, Any]) -> str:
        """The real user a managed service runs as. Raises on a class this device does not map, or
        maps to root where the class promises less, so no service is quietly run as root."""
        declared = service.get("runas")
        if declared is None or declared == ROOT_CLASS:
            return ROOT_USER
        users = self.runas_users()
        if not isinstance(declared, str) or declared not in users:
            raise ValueError(f'this printer cannot run a service as the "{declared}" runas class')
        if not _may_run_as(declared, users[declared]):
            raise ValueError(
                f'this printer gives the "{declared}" runas class no user with less power than root'
            )
        return users[declared]


class KlipperRunas(Runas):
    def runas_users(self) -> dict[str, str]:
        klipper_user = self.paths()["RUNTIME_USER"]
        return {**super().runas_users(), KLIPPER_CLASS: klipper_user, DEFAULT_CLASS: klipper_user}


def _may_run_as(runas_class: str, user: object) -> bool:
    return runas_class in ROOT_ALLOWED_CLASSES or _is_lesser_user(user)


def _is_lesser_user(user: object) -> bool:
    if not isinstance(user, str) or not PLAIN_USER_RE.fullmatch(user):
        return False
    if user.isdecimal():
        return int(user) != ROOT_UID
    return user != ROOT_USER and _uid_of(user) != ROOT_UID


def _uid_of(user_name: str) -> int | None:
    """The number the device gives a user name, so a second name for root is still seen as root."""
    try:
        return pwd.getpwnam(user_name).pw_uid
    except KeyError:
        return None

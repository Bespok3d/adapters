# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The folders the jinni makes on the way to a wired destination, owned like the folder they sit in.

The jinni runs as root with a private umask, while the services that read the destinations do not:
Moonraker runs as lava, and a root-only folder hides every file in it (jinni/wiring.py).
"""
import os
import stat
from pathlib import Path

_READ_AND_ENTER_BITS = 0o755


def _missing_folders(folder: Path) -> list[Path]:
    """The folders on the way to `folder` that do not exist yet, outermost first."""
    return [ancestor for ancestor in reversed([folder, *folder.parents]) if not ancestor.exists()]


def _make_folder_like_its_parent(folder: Path) -> None:
    """A folder that cannot take its parent's owner and mode is removed again, so the next wiring
    still sees it missing instead of passing through a root-only folder. Only the read and enter
    bits are copied: a writable parent must not make the jinni's folders writable to everyone."""
    parent_status = folder.parent.stat()
    folder.mkdir()
    try:
        os.chown(folder, parent_status.st_uid, parent_status.st_gid)
        folder.chmod(stat.S_IMODE(parent_status.st_mode) & _READ_AND_ENTER_BITS)
    except OSError:
        folder.rmdir()
        raise


def make_folders_like_their_parent(folder: Path) -> None:
    """Make the missing folders on the way to `folder`, each owned like the folder it sits in."""
    for missing_folder in _missing_folders(folder):
        _make_folder_like_its_parent(missing_folder)

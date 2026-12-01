# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Taking back the bespok3d config dir in the printer's own config tree (ADR-0037).

Enrollment creates it with one include dir per service, each holding an empty `main.cfg` so the
include glob always matches, beside a data dir where plugins keep what they record. A removal takes
back our symlinks, our placeholders and the dirs that leaves empty, and keeps anything else: a user
may have put their own `.cfg` there, and plugin data outlives the plugin unless the user asks for it
to go too, which is what removing the whole dir is for.
"""
import shutil
from pathlib import Path

_PLACEHOLDER_NAME = "main.cfg"


def remove_placeholder(include_dir: Path) -> None:
    """Drop the empty `main.cfg` enrollment put in an include dir. One with anything in it is
    somebody's config, so it stays."""
    placeholder = include_dir / _PLACEHOLDER_NAME
    if placeholder.is_symlink() or not placeholder.is_file():
        return
    if placeholder.stat().st_size == 0:
        placeholder.unlink()


def prune_links_and_empty_dirs(root: Path) -> None:
    """Take back our symlinks and any directories left empty, keeping real files (a user may have
    dropped their own .cfg in the include dir). Never rmtree: only our links and empty dirs go."""
    if not root.is_dir():
        return
    for child in sorted(root.iterdir()):
        if child.is_symlink():
            child.unlink()
        elif child.is_dir():
            prune_links_and_empty_dirs(child)
    if not any(root.iterdir()):
        root.rmdir()


def remove_config_dir(config_dir: Path) -> None:
    """Take the whole dir away, plugin data and the user's own files included: the user chose to
    remove settings and data with Bespok3d."""
    if config_dir.is_dir():
        shutil.rmtree(config_dir)

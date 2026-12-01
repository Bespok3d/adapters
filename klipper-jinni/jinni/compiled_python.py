# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The bytecode Python leaves beside a module file bespok3d placed in someone else's tree.

The first import of a module writes `__pycache__/<module>.<interpreter tag>.pyc` next to it, and a
module placed by symlink is no exception: the bytecode lands in the stock Klipper, Moonraker or
site-packages tree, outside the plugin's own directory, so taking the plugin away left it there.
Python never loads bytecode whose source is gone, so it was harmless, but a stock tree should be
left as it shipped. A placed package directory needs none of this: its bytecode is written inside
the directory, which is the plugin's own.
"""
from pathlib import Path

_BYTECODE_DIR = "__pycache__"


def remove_compiled_module(module_path: Path) -> None:
    """Remove the bytecode of one placed module file, and its cache dir if nothing else is in it."""
    if module_path.suffix != ".py":
        return
    cache_dir = module_path.parent / _BYTECODE_DIR
    for compiled in cache_dir.glob(f"{module_path.stem}.*.pyc"):
        compiled.unlink()
    if cache_dir.is_dir() and not any(cache_dir.iterdir()):
        cache_dir.rmdir()

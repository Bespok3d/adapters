# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""scripts/tag_version_guard.sh lets a release run only on a tag carrying the manifest version.

A guard that lets a wrong tag through publishes a package whose tag and manifest disagree, and one
that lets a branch through publishes from a Run workflow click. This runs the real script against
the real manifest.
"""

import json
import subprocess
from pathlib import Path

ADAPTERS_ROOT = Path(__file__).resolve().parents[3]
GUARD = ADAPTERS_ROOT / "scripts" / "tag_version_guard.sh"
DECLARED_VERSION = json.loads((ADAPTERS_ROOT / "snapmaker-u1" / "manifest.json").read_text())[
    "version"
]


def _guard(ref_name: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["sh", str(GUARD), ref_name], check=False, cwd=ADAPTERS_ROOT, capture_output=True, text=True
    )


def test_a_tag_carrying_the_manifest_version_releases_this_adapter() -> None:
    guarded = _guard(f"snapmaker-u1-v{DECLARED_VERSION}")

    assert guarded.returncode == 0
    assert guarded.stdout == "RELEASE_ADAPTER=snapmaker-u1\n"


def test_a_tag_claiming_another_version_is_refused() -> None:
    assert _guard(f"snapmaker-u1-v{DECLARED_VERSION}.9").returncode != 0


def test_a_branch_is_refused() -> None:
    assert _guard("dev").returncode != 0

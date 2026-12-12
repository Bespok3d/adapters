# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""scripts/stage-package.sh composes one adapter package from three source trees.

A staged output that carries a test file or a cache directory ships that noise to a printer, a
staged output missing either jinni half is a jinni that cannot import itself, and one missing the
client or its manifest facts is an adapter the app cannot run. This runs the real script and
inspects its real output, not a description of what it should do.
"""

import json
import subprocess
from pathlib import Path

ADAPTER_DIR = Path(__file__).resolve().parents[2]
ADAPTERS_ROOT = ADAPTER_DIR.parent
STAGE_DIR = ADAPTERS_ROOT / "dist" / "package"
SOURCE_MANIFEST = json.loads((ADAPTER_DIR / "manifest.json").read_text())
PACKAGE_DIR = STAGE_DIR / SOURCE_MANIFEST["name"]
JUDGED_MANIFEST_SCRIPT = """
import { pathToFileURL } from "node:url"
const { adapterReleasedManifest } = await import(pathToFileURL(process.argv[1]).href)
const released = await adapterReleasedManifest(process.argv[2])
if ("problem" in released) {
  process.stderr.write(`The adapter ${released.problem}\n`)
  process.exit(1)
}
process.stdout.write(JSON.stringify(released.manifest))
"""


def _stage() -> None:
    subprocess.run(
        ["sh", str(ADAPTERS_ROOT / "scripts" / "stage-package.sh"), ADAPTER_DIR.name],
        cwd=ADAPTERS_ROOT,
        check=True,
        capture_output=True,
    )


def _staged_manifest() -> dict:
    return json.loads((PACKAGE_DIR / "manifest.json").read_text())


def test_staged_package_carries_no_tests_or_caches() -> None:
    _stage()
    staged = list(STAGE_DIR.rglob("*"))

    assert not any(p.name == "tests" for p in staged), "tests/ must never reach a printer"
    assert not any(
        p.name == "__pycache__" for p in staged
    ), "__pycache__ must never reach a printer"


def test_the_adapter_is_staged_as_a_named_dir_because_that_is_what_releases() -> None:
    _stage()

    assert (
        PACKAGE_DIR / "manifest.json"
    ).is_file(), "b3-builder releases by walking the named dirs under the source dir"


def test_staged_package_carries_both_jinni_halves_under_files_jinni() -> None:
    _stage()
    jinni_root = PACKAGE_DIR / "files" / "jinni"

    assert (
        jinni_root / "bespok3d_jinni.py"
    ).is_file(), "the u1 half must be staged under files/jinni/"
    assert (
        jinni_root / "jinni" / "__init__.py"
    ).is_file(), "the shared runtime must be staged under files/jinni/jinni/"


def test_staged_package_carries_the_client_bundle_its_manifest_names() -> None:
    _stage()
    manifest = _staged_manifest()

    assert manifest["client"] == "files/client.js"
    assert (PACKAGE_DIR / manifest["client"]).is_file(), "an adapter without its client cannot run"


def test_staged_manifest_is_the_source_manifest_plus_the_client_metadata() -> None:
    _stage()
    manifest = _staged_manifest()

    assert {key: manifest[key] for key in SOURCE_MANIFEST} == SOURCE_MANIFEST
    assert manifest["kind"] == "adapter"
    assert isinstance(manifest["sdk_version"], int)
    assert list(manifest["step_labels"]) == [step["id"] for step in manifest["adapter"]["steps"]]


def _manifest_the_pull_request_check_judges() -> dict:
    judged = subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            JUDGED_MANIFEST_SCRIPT,
            str(ADAPTERS_ROOT / "scripts" / "released-manifest.mjs"),
            str(ADAPTER_DIR),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(judged.stdout)


def test_the_release_ships_the_manifest_the_pull_request_check_judges() -> None:
    _stage()

    assert (
        _staged_manifest() == _manifest_the_pull_request_check_judges()
    ), "a release must ship the very manifest its pull request was checked on"


def test_the_changelog_the_manifest_names_is_staged_because_the_release_attaches_it() -> None:
    _stage()

    assert (
        PACKAGE_DIR / SOURCE_MANIFEST["changelog"]
    ).is_file(), "b3-builder stops a release with no changelog"
    assert (PACKAGE_DIR / "doc" / "README.md").is_file(), "the release attaches the README"

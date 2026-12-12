# Bespok3d adapters

[![licence](https://img.shields.io/badge/licence-AGPL--3.0-blue)](LICENSE)
[![release](https://img.shields.io/github/v/release/Bespok3d/adapters)](https://github.com/Bespok3d/adapters/releases)
![runtime](https://img.shields.io/badge/runtime-Python%20and%20TypeScript-informational)
![stock firmware](https://img.shields.io/badge/stock%20firmware-no%20flashing-brightgreen)

[Website](https://bespok3d.app/) · [Docs](https://bespok3d.app/docs/) · [Release announcements](https://bespok3d.app/docs/releases/)

Bespok3d is a printer-agnostic plugin manager for Klipper printers that runs on stock firmware, with
no custom-firmware flashing. An adapter is how Bespok3d learns to speak to one printer. It teaches the
desktop app how to discover and enroll that printer, and it carries the device knowledge the
on-printer daemon delegates to.

This repo holds the org's adapters as subdirectories, plus the shared jinni runtime they build on. The
shared gate helpers and detectors come from the npm package `@bespok3d/tooling`, pinned in
`package.json`.

**Adapting a printer we do not support yet? Start at [doc/overview.md](doc/overview.md).** The
documentation set covers what an adapter is, what each half does, how to build one start to finish
(including what to check on a printer nobody has adapted before), and how to publish it:
[doc/README.md](doc/README.md).

## What this repo ships

- **`snapmaker-u1/`**: the Snapmaker U1 adapter, in two halves.
  - A TypeScript **client** (`client/`): the app-side half. It discovers the printer, runs enrollment,
    deploys the daemon over SSH, seeds the access-control list, and drives device operations. It is
    written against `@bespok3d/contract/adapter-sdk`, the app's adapter loader surface, never against
    app internals.
  - A Python **jinni** (`jinni/`): the on-device half. It carries U1 device knowledge (board facts,
    kernel-module loading, device health, the `lmd` display control) and actuates on the printer what
    the daemon asks for.
- **`klipper-jinni/`**: the shared Klipper jinni runtime that device adapters extend. Generic Klipper
  knowledge lives here; one printer's quirks live in that printer's adapter. See its own
  [README](klipper-jinni/README.md).

## The boundary that must not blur

The daemon orchestrates and owns the filesystem and the wire protocol. A jinni actuates and owns
device knowledge. A concrete device fact (a Klipper init path, a board name, a kernel vermagic, an
`lmd` detail) belongs in a jinni, never in the daemon's generic core. When the daemon needs the
printer to do something device-specific, it delegates to the jinni rather than learning the device
fact itself.

On the app side, the client reaches the app only through `@bespok3d/contract/adapter-sdk`. That package is the app's
adapter loader surface; the client never imports app internals.

## Layout

```text
snapmaker-u1/            the Snapmaker U1 adapter
  client/               app-side TypeScript: discovery, enrollment, deploy, device ops
  jinni/                on-device Python: U1 board facts, module loading, health, lmd display
  testkit/              a fake U1 to test against, no hardware needed
  scripts/check.sh      this adapter's gate (the jinni)
klipper-jinni/          the shared Klipper jinni runtime device adapters extend
scripts/                the repo gate, and the client check every adapter shares
doc/                    how to write, test and publish an adapter
package.json            pins the shared gate helpers and the contract package; `npm ci` installs them
CLAUDE.md, AGENTS.md    the contract for anyone (or any AI tool) editing this repo
CONTRIBUTING.md         how to develop and submit a change
SECURITY.md             how to report a vulnerability
```

## Build and test

Run the whole gate from the repo root, or only the part you changed:

```sh
bash scripts/check.sh                  # everything below
bash scripts/check-adapter-clients.sh  # every adapter's client
bash snapmaker-u1/scripts/check.sh     # the Snapmaker U1 jinni
bash klipper-jinni/scripts/check.sh    # the shared Klipper jinni base
```

The client check runs on every top-level adapter folder with a `manifest.json`, so a new adapter is
checked with no gate edit. For each one it runs its `typecheck` script, eslint with the app's
functional-core rules (shipped in `@bespok3d/tooling`), vitest, and the app's manifest rules (shipped
in `@bespok3d/contract`) on the manifest the release build would make. An adapter's client carries its
own toolchain in its `package.json` (with a `typecheck` script that runs its compiler on both
tsconfigs), a `tsconfig.json`, a `tsconfig.test.json`, an `eslint.config.mjs`, and a
`client/metadata.ts` exporting `ADAPTER_MANIFEST_METADATA`.

The gates use the shared toolchain, so no daemon virtualenv build is needed. They do expect the
sibling repos checked out alongside this one in the same workspace, because both halves have a real
cross-repo dependency:

- The Python jinni speaks the daemon's `protocol` package, so the gate needs the `daemon` repo checked
  out next to `adapters/`.
- The TypeScript client is written against `@bespok3d/contract/adapter-sdk`, the app's adapter loader,
  installed by `npm ci` inside the adapter folder (or `check-adapter-clients.sh --install`).

The gate also needs the shared gate helpers installed. Run `npm ci` once from the repo root.

## Releasing

The jinni carries its version in `snapmaker-u1/jinni/version.json`; the client carries its own in its
entry module. Bump the version of the half you changed as part of the change. The build and signing of
any published artifact is done by CI, not by hand. Full detail in
[doc/publishing-an-adapter.md](doc/publishing-an-adapter.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [CLAUDE.md](CLAUDE.md) for the rules a
change here must follow (the daemon/jinni boundary, RULE ZERO on em-dash and en-dash, identifiers that
carry domain meaning, and the rest). To report a security issue, see [SECURITY.md](SECURITY.md).

## Licence

Copyright (C) 2026 unlucio and the Bespok3d contributors

This program is free software: you can redistribute it and/or modify it under the terms of the GNU
Affero General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero
General Public License for more details.

You should have received a copy of the GNU Affero General Public License along with this program. If
not, see <https://www.gnu.org/licenses/>. The full text is in [LICENSE](LICENSE).

Bespok3d is a project of the Bespok3d Organisation, which is not a legal entity. Copyright is held by
the individual authors named above.

## Questions and help

Talk about Bespok3d on the [Bespok3d Discord](https://discord.gg/ErHMzNCHrE).
Botspok3d is there: it knows all the docs, answers questions, helps sort issues and reports bugs.

## Support this project

Bespok3d is built and maintained in the open, on stock printer firmware. If it saved you an
afternoon, you can [buy me a coffee](https://buymeacoffee.com/unlucio).

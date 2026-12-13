# Anatomy of a client

The client is the half of your adapter that runs on the user's computer, inside the Bespok3d desktop
app. It has one big job and one small one.

The big job is enrollment: take a printer that has never heard of Bespok3d, reachable only over SSH,
and leave it running our daemon, without breaking anything the vendor put there. The small job is
staying available afterwards for the device operations the app offers, such as updating the printer
half.

This page assumes you have read [anatomy-of-an-adapter.md](anatomy-of-an-adapter.md).

## The client may import exactly one thing

```typescript
import { ADAPTER_SDK_VERSION, serveAdapter } from '@bespok3d/contract/adapter-sdk'
import type { AdapterClient, AdapterClientStep } from '@bespok3d/contract/adapter-sdk'
```

- **What it is.** `@bespok3d/contract/adapter-sdk` is the app's adapter surface: the function that
  serves your client to the app, the printer and package handles every step receives, and the types
  below. That package is the whole vocabulary available to you.
- **Why it is there.** It is a promise in both directions. You never break when the app is refactored,
  and the app never breaks because an adapter reached somewhere it should not have. An import of
  anything else is rejected in review.

If you need something the SDK does not offer, say so in an issue. The answer is either a new SDK
export or a different design, never a shortcut around it.

## `serveAdapter`: the steps, served once

The app runs your client in a sandbox. Your entry module calls `serveAdapter` at load with one object,
and from then on the client answers the steps the app asks for by id.

```typescript
const MY_PRINTER_CLIENT: AdapterClient = {
  sdkVersion: ADAPTER_SDK_VERSION,
  steps: [...ENROLL_STEPS, ...OP_STEPS, ...LIFECYCLE_STEPS, ...CHECK_STEPS],
}

serveAdapter(MY_PRINTER_CLIENT)
```

| Field | What it is | Notes |
| --- | --- | --- |
| `sdkVersion` | the SDK version the client was built against | always `ADAPTER_SDK_VERSION`, never typed |
| `steps` | every step the client can run | enrollment, the steps the app asks for by id, and the lifecycle steps, in one list |

## `metadata.ts`: what the app knows before it runs anything

`client/metadata.ts` exports `ADAPTER_MANIFEST_METADATA`. The release merges it over your
`manifest.json`, so the app reads these facts without running your code, and the step lists come from
the same steps the client serves.

| Field | What it is | Notes |
| --- | --- | --- |
| `sdk_version` | the SDK version | `ADAPTER_SDK_VERSION` |
| `client` | where the bundled client sits in the package | `files/client.js` |
| `picker` | the printer's label and maker | the app does not read it yet; the picker shows the `title` from `manifest.json` |
| `discovery` | the rules that tell the app a printer on the network is yours | how to write them: [publishing-an-adapter.md](publishing-an-adapter.md#discovery) |
| `adapter.vendor`, `adapter.description` | what the user reads | say what it supports and what it will not touch |
| `adapter.icon` | the printer's picture | a `data:` URL, because the app refuses remote images |
| `adapter.defaults` | SSH user, port, password hint, runtime user | the hint is shown to the user, so it must be the vendor's documented default |
| `adapter.ssh_host_key_check` | how the app makes sure the SSH server it reaches is your printer | optional. `pin-at-enrollment`: the app keeps the SSH key the printer shows at the first connection of its setup, wants that same key every time the setup reconnects, and later refuses a connection that shows another one before it sends a password. Name it only if your printer keeps that key across the setup's reboot and every boot after it. Leave the key out and the app checks nothing. A value the app does not know makes it refuse the whole adapter, and an app older than this key does not read it, so set `min_app_version` to one that does |
| `adapter.restart_seconds` | how long your printer takes to come back after it is told to restart | the app empties its waiting bar over this, so time your own printer instead of copying ours. The app has no number of its own, so a printer whose adapter it cannot read waits with no bar rather than a made-up one |
| `adapter.env_vars` | the path variables plugins may use | values come from `paths.json`, never a second copy |
| `adapter.jinni_package`, `adapter.jinni_version` | the printer half's package name and version | the version is read from `jinni/version.json`, never typed |
| `adapter.workspace_root`, `adapter.daemon_log` | where Bespok3d lives on the printer, and its daemon log | the workspace comes from `paths.json`; the log path is built from it |
| `adapter.steps` | each step's id, label and detail | built from the steps, never typed; the app shows these labels |
| `adapter.enroll_steps` | the ordered enrollment recipe, by id | see below |
| `adapter.lifecycle` | the step ids for switching Bespok3d off, back on, removing it, and rebooting | every id must be a step the client serves, or the check fails |

The package name, title and version stay in `manifest.json`. You bump the version there by hand.

## Enrollment steps: the recipe, and the one rule

A step is four things: a stable id, a label the user reads while it runs, a detail line explaining
what it is about to do, and the function that does it.

```typescript
{
  id: 'create-workspace',
  label: 'Create the Bespok3d workspace',
  detail: 'Makes the directory tree Bespok3d owns, on the part of the disk that survives a firmware update.',
  run: async (sdk, ctx) => { /* ... */ },
}
```

- **What it is.** The app runs your steps in order, in a list the user can watch, and stops on the
  first one that throws.
- **Why it is there.** Enrollment is the moment of highest risk in the whole product. Splitting it into
  named steps is what lets a failure name itself, lets the user retry from the step that failed rather
  than from the start, and lets us tell someone exactly what we did to their printer.

**Every step must be idempotent.** Running it twice on the same printer must leave the same result and
must not fail. This is not a style preference:

- A step that fails on a connection error is retried on a new SSH session, up to three attempts, with a
  growing delay, so a step cannot rely on state left in a shell.
- A user retrying enrollment from a failed step means every step before it has already run once.

Write each step as "make it so", never "do it". Check before you create, tolerate what is already
there, and do not error because the work was already done.

The label and detail are read by someone who has never heard of a jinni and is watching their printer
being changed. Say what happens to the printer, in ordinary words. No file names, no protocols, no
term you invented while writing it. One sentence per fact.

## Steps the app asks for by id

Some steps are not only part of your enrollment order: the app runs them by their exact id on a
printer that is already enrolled. `deploy-daemon`, `start-daemon` and `deploy-jinni` are required. The
app skips the other four when your client does not serve them.

| Step id | What the app uses it for |
| --- | --- |
| `deploy-daemon` | puts the daemon and the printer half on the printer |
| `start-daemon` | starts, or restarts, the daemon |
| `deploy-jinni` | puts only the printer half on the printer |
| `refresh-daemon-venv` | installs the packages of the daemon already on the printer |
| `deploy-s99` | installs the boot script that starts Bespok3d; leave it out if your printer starts Bespok3d some other way |
| `verify-enrolled` | answers whether the printer is still set up, before a daemon repair |
| `diagnose-daemon` | logs one line of what is wrong with the daemon, as `Diagnosis: <text>` |

**`deploy-jinni` matters most.** The printer half carries its own version, separate from the app and
the daemon, so when a newer one ships the app has to be able to put it on a printer that is already
enrolled without enrolling it again. An adapter without it ships a printer whose device half can never
be updated, and the only route left to the user is to enroll the whole thing from scratch. That step
replaces the printer half and nothing else. The daemon, its certificate and the installed plugins are
left exactly where they are.

These steps are written exactly like enroll steps and carry the same idempotence rule.

## `verify-enrolled`: two questions, not one

- **What it is.** A step that succeeds only when the printer is set up **and** that setup will survive
  a reboot. It throws when either answer is no.
- **Why it is there.** On a printer with a write layer, a firmware update can leave every one of our
  files in place while quietly making the machine unable to keep new ones. The user sees a working
  printer; the next reboot loses everything. So this step checks both our workspace and the write
  layer, and its failure is what makes the app offer a full recovery instead of a daemon repair.

If your printer has an ordinary writable filesystem, leave this step out: the app takes a client
without it as a printer with no write layer to lose.

## One worked example, in order

The reference adapter is for a Snapmaker U1, a printer picked because it is awkward in almost every
way a printer can be. Its fifteen steps are not a template. They are here so you can see the shape a
step takes and the order the groups fall into. Your printer will need some of these, will not need
others, and may well need one that is not here at all.

| Group | What it does | Why that printer needs it |
| --- | --- | --- |
| Look before touching | Refuses to start if the printer is mid print, or is not the model it claims to be | Enrollment changes the machine, and doing that under a running print ruins the print |
| Make writes stick | Unlocks the printer's write layer, puts the WiFi credentials somewhere that survives it, reboots and waits for the printer to come back | Until that layer is unlocked, everything written to this printer is gone at the next reboot, and unlocking it costs a reboot |
| Make the network dependable | Clears the stale network state that reboot left behind | Without it the printer never reappears and enrollment ends there |
| Build our home | Creates the one directory tree Bespok3d owns | It sits on the storage a vendor firmware update does not wipe |
| Get started at boot | Extends a start-up script the vendor already ships so that it also starts ours | This printer's boot sequence ignores any file added over SSH, so a new start-up script would simply never run |
| Join the stock system | Adds our own web and config entries to the ones already there | So a plugin can add a web address or a Klipper setting without anyone editing the user's own files |
| Install the daemon | Puts the daemon and the printer half on the machine, then gives them an identity of their own | Both arrive as signed packages, and the identity is what the app authenticates against from then on |
| Start and prove | Starts the daemon and asks the printer to confirm it is running | Never report success on something that was not observed working |

The last group is the shape that matters most. A step reports done when the printer proved it, not
when a command exited zero.

## The files, and what each one is allowed to know

The client is split by concern, one file per thing, none of them large.

| File | Its one job |
| --- | --- |
| `<adapter-id>.ts` | the entry: calls `serveAdapter` |
| `adapter-client.ts` | the client object: the SDK version and every step |
| `metadata.ts` | the facts the release writes into the manifest |
| `lifecycle.ts` | the steps for switching Bespok3d off, back on, removing it, and rebooting |
| `daemon-checks.ts` | the `verify-enrolled` and `diagnose-daemon` steps |
| `enroll-steps/` | one file per step, the ordered list, and the `deploy-jinni` and `refresh-daemon-venv` steps |
| `paths.ts` | reads `jinni/paths.json`, so no path is typed twice |
| `env-vars.ts` | the variable contract plugin authors write against |
| `version.ts` | reads `jinni/version.json` |
| `packages.ts` | the names of the packages this adapter installs |
| `package-deploy.ts` | puts a package's payload on the printer, and only what the package owns |
| `stock-patches.ts` | pure functions that patch vendor files, idempotent by construction |
| `print-state.ts` | is this printer printing right now |
| `overlay.ts` | this printer's write layer |
| `icon.ts` | the picture |

Keep files under roughly 150 lines. The gate holds that ceiling, and a file that grew past it is
almost always two concerns that were never separated.

## Rules the gate will hold you to

- No em-dash and no en-dash anywhere, including comments. Use a comma, a colon, or two sentences.
- Names say what a thing is in the domain. No `a`, `b`, `tmp`, `data`, no single letters.
- Nesting past one level is a smell. Return early, or extract a named function.
- Every behaviour gets a test next to it. A bug fix gets a test that fails on the old behaviour.
- Never build a shell command by pasting a value in. Quote every value with a helper in your own
  client, as the U1's `shell-quote.ts` does.

## How to test it without a printer

Write the fake device instead. `testkit/fixture.json` names your printer's facts and
`testkit/skeleton/` is a directory tree standing in for its filesystem, with paths written as the
variables from your `paths.json`. The runner is generic, so the whole enrollment and install path runs
against your description with no hardware attached.

That is the loop you develop in. The real printer is where you confirm it, not where you find out.

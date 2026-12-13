# Publishing an adapter

Your adapter becomes part of Bespok3d by being merged into this repo. There is no separate
registration, no account to create, and nothing to sign up for.

This page is what happens after the code works. Get there with
[adapter-zero-to-hero.md](adapter-zero-to-hero.md) first.

## The short version

1. Open a pull request against `dev`.
2. Sign off your commits.
3. The gate has to be green.
4. A maintainer reviews it, merges it, and tags a release.
5. CI builds and signs one package holding both halves and lists it for the app.
6. The app picks it up from the list. No app release is needed.

## What has to be in the pull request

| | |
| --- | --- |
| Both halves | `client/` and `jinni/`, complete |
| The fake printer | `testkit/fixture.json` and `testkit/skeleton/`, passing the generic runner |
| Tests | next to the code, in the same change |
| A green gate | `bash scripts/check.sh` from the repo root |
| The acceptance list | from the zero to hero page, ticked honestly |
| What you ran on hardware | which steps, on what printer, on which firmware version |

That last line matters more than it looks. An adapter reviewed as code but never run on the machine is
the one that breaks in someone's living room. Say plainly what you tested and what you did not. An
untested area named in the pull request is a normal thing to merge. An untested area presented as
tested is not.

## Signing off

Every commit carries a `Signed-off-by` line. It is your statement that you wrote the change, or
otherwise have the right to contribute it, under the Developer Certificate of Origin
(<https://developercertificate.org/>).

```sh
git commit -s -m "your message"
```

A pull request whose commits are not signed off cannot be merged.

## Licence

This repository is AGPL-3.0-or-later. Your contribution is under those same terms.

You keep the copyright in what you write. There is no copyright assignment and no contributor licence
agreement.

## What the maintainer does after merging

Both halves ship together, as one signed adapter package, and reach users without an app release.

### One signed package carries both halves

- **What it is.** A maintainer pushes a tag of the form `<your-printer>-v<version>`, where the version
  is the one in `<your-printer>/manifest.json`. CI refuses anything that is not a release tag or whose
  number disagrees with the manifest, runs the shared checks, stages the package, and hands it to the
  org's build action, which packs it, stamps the publisher, and signs it. The package holds your
  client, bundled for the app's sandbox, and your jinni, laid out as it sits on the printer. When the
  release is published, CI registers it in the official Bespok3d lists. A version without `-pre`
  goes to Live. A version ending in `-pre` goes to Staging, for an adapter that needs something Live
  does not support yet. It reaches Live when the Staging release goes live, as a release with a plain
  version.
- **Why it is there.** The app verifies the signature, and every file in the package, before it runs
  a line of it, on every load. That is what makes it safe to run an adapter written by someone the
  user has never met, and it is why signing is done by the build rather than on anyone's laptop.

Your `<your-printer>/manifest.json` carries a placeholder publisher in the source tree. Leave it. The
build stamps the real one, and a placeholder that reached a built package would be a defect.

### How it reaches users

- **A new adapter** shows up in the app by itself the next time the app reads the official list. No
  app release is needed.
- **A change to an adapter the user already has** is offered, not forced: an update when the list
  holds a newer version, a rollback when it holds an older one. The copy a printer runs changes only
  when the user presses the button, so a fix to your client or your jinni reaches users as soon as it
  is listed and they accept it.
- **A pulled version** is never offered. When the version a user holds is pulled, the offer to move
  says why, if you gave a reason. When the whole adapter leaves the list, the user is told, and a
  copy no printer uses and the app did not ship with is removed.
- **A newer app or adapter SDK.** An app only takes an adapter package built for an adapter SDK it
  supports, and for an app at least as new as the package's `min_app_version`. A user whose app is
  older keeps the copy they have until they update the app.

The app also ships with a copy of the adapters it bundles, and of the daemon, so a printer that
answers on SSH and nothing else can still be enrolled with no internet. That bundled copy is the
floor. The list never swaps a copy in use on its own; an app update can bring a newer bundled copy.

### Release wiring

The release workflow, the tag check and the build step work for every adapter in the repo, and none
of them names one. The tag picks the adapter. A new adapter needs no change to CI. On top of the
layout from the zero to hero page, it needs these three things, which every pull request checks when
it packs each adapter:

- The folder name and the `name` in `<your-printer>/manifest.json` are the same.
- The client starts at `<your-printer>/client/<your-printer>.ts`.
- The jinni tests sit in `<your-printer>/jinni/tests`.

To release, the maintainer pushes the tag `<your-printer>-v<version>`, with the version copied exactly
from the manifest, `-pre` included, for example `my-printer-v0.1.0-pre`. `-pre` means Staging. The check reads the adapter
from the tag, everything before the last `-v` and a digit, so a folder named `my-printer-v2` still works.
It refuses the tag when that folder has no manifest, when the manifest names another adapter, or when
the version disagrees with the manifest. Run by hand from the Actions tab, the same workflow takes the
tag as `prospective-tag`, the adapter as `selected-ids`, which must be the adapter the tag names, and
the commit to build as `expected-source-sha`.

Every pull request packs every adapter the same way, so a broken package shows up before the tag.

### Discovery

The app finds printers on the network and suggests an adapter for each one. It decides from the
`discovery` list in your `client/metadata.ts`, so a new or changed list reaches users with your
adapter release, and no app release is needed.

Each entry in the list is one rule. A rule names one or more of these fields, each with a word:

| Field | What the printer announces |
| --- | --- |
| `vendor` | its maker |
| `model` | its model name |
| `host` | its network name |
| `service` | the kind of service it offers, such as `_moonraker._tcp` |

A field matches when what the printer announces holds the word as a whole word. A word ends at a
space, a sign, a symbol shown as a word (`Ender™ 3` matches `ender`) or a spacing accent (`´`), or
where one common script meets another: `ender` matches `Ender-3` and `创想Ender-3`, never `extender`. A
sign inside your word must be the same sign the printer announces, so `ender-3` does not match `Ender
3`; only spaces stand in for each other. Chinese characters, Hiragana, Katakana and Hangul count as
one script, since Japanese and Korean mix them in one word, and the rarer scripts count as one script
among themselves. A digit, or a sign that reads as a letter or digit such as `ʼ`, `²` or `Ⅲ`, joins
the word it touches: a Latin one first, otherwise the script before it, or the one after it when
nothing comes before. So `a1` matches `拓竹A1打印机`, and `创想` does not match `²创想`. Letters and digits in
a row are one word, so `Ender3` needs the rule `ender3`, and names run together, such as
`vorontrident`, do not hold `voron`: write the rule for the whole name. The same goes for a word in a
script written without spaces: `创想` does not match `创想三维`. In a model or a host name, a revision (an
`r` and a number right after a word that ends in a digit) stays with that word, so `voron 2.4` matches
`Voron 2.4r2`. Any other ending makes another word: `ender 3` does not match `Ender 3V2`.

Text is compared as it reads on screen. Case is folded fully (`straße` matches `STRASSE`, `izmir`
matches `İZMİR`, a final `ς` matches `σ`), full-width letters and ligatures read as plain letters, and
an accent matches whether it was typed as one letter or as a letter and a mark. Two signs read
differently on purpose: a Roman numeral such as `Ⅲ` matches only the same numeral, never the letters
`iii`, and the micro sign `µ` reads as the Greek letter `μ`, so it ends a Latin word. Invisible
characters, such as a soft hyphen, are ignored, and any kind of space, the zero-width space of Thai
included, counts as a space. The `.local` ending of a host or a service is not part of it, so a host
rule `u1.local` asks for the word `u1`, and a host rule `local` does not claim every printer. The word
is plain text, never a pattern. A rule matches when all its fields match, and the adapter is offered
when any of its rules matches:

```ts
discovery: [{ vendor: 'snapmaker' }, { model: 'snapmaker' }],
```

When several adapters match, the app offers the one whose rule says more about the printer. The fields
a rule names decide first: a vendor, model or host word counts more than a service word, and more
fields count more than fewer. Between rules naming the same fields, the one whose words hold the
other's wins, so `voron 2.4r2` beats `voron 2.4`, which beats `voron`. On a tie, the adapter listed
first wins. So a rule that only names a service is fine for a generic adapter, and a printer's own
adapter still beats it.

A `discovery` that is not a list, a rule that is not an object, a rule with no field, a field not in
the table, a word that is not text, a word with no letter or digit, a word that opens on a combining
mark, a host word that is only `.local`, or a service word naming only `_tcp`, `_udp` or `local` makes
the list unreadable, and the app refuses the whole adapter. So do more than 64 rules, or a word longer
than 64 characters once its case is folded and its ligatures spelled out (`ß` counts as two), since
each would slow down every scan. A vendor, model, host or service longer than 255 characters, the most
a network name can be, matches no rule; an emoji or a rare character can count as two. A list you
leave out means no printer is ever matched to your adapter. Users can still choose it by hand in the
app's adapter picker.

## Versions

| What | Where its version lives | Who bumps it |
| --- | --- | --- |
| The adapter package | `version` in `<your-printer>/manifest.json` | you, in any change you want released |
| The jinni | `jinni/version.json` | you, when you change the jinni |

Every release is a new package version, whichever half changed. Bump the jinni version as well when
the jinni changed. There is no other place to update: the client reads the jinni version out of the
same file the jinni does.

## After it is in

Your adapter is now something strangers run on hardware you have never seen. What that asks of you:

- When a firmware update from your vendor breaks it, that is the thing to fix first.
- When a user reports something, the useful reply names their firmware version and yours.
- When a capability turns out not to work, unadvertising the flag is the correct fix and is better
  than a workaround.

## If you would rather not maintain it

Say so in the pull request. An adapter contributed and then handed over is genuinely useful and is
better than one that never lands. What is not useful is an adapter that looks maintained and is not,
because a user picking it has no way to tell the difference.

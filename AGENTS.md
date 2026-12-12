# AGENTS.md

This repo's contributor rules for AI assistants live in [CLAUDE.md](CLAUDE.md). They are tool-agnostic:
read that file and follow it, whatever assistant you are.

Short version: an adapter teaches Bespok3d to speak to one printer. The daemon orchestrates and owns the
filesystem and protocol; a jinni actuates and owns device knowledge, so keep a device fact in
the jinni, never in the daemon. The TypeScript client reaches the app only through `@bespok3d/contract/adapter-sdk`. Run
`bash scripts/check.sh` from the repo root (run `npm ci` once there first): it checks every adapter's
client and runs each adapter's own gate. Fix a real failure rather than mute it, and keep every identifier meaningful, nesting
shallow, and em-dashes out.

---
name: shim-rollout
description: Read when the shim is updated and how to roll it out.
---

# Shim rollout

|Symptom|Repo|
|---|---|
|`cursor/canvas` render/API|`cursor-canvas-web` `src/shim/`|
|check, generate, pack, skill|`open-canvas` `src/`|

**SDK + `/canvas` skill:** `npm run sync:sdk` (shim repo, needs Mac IDE tree) or `npm run patch:vendor-paths` (path rewrites + manifest hash only). Agents: `VENDOR=$(open-canvas vendor-path)`.

**Order:** shim `ci:local` → `.cursor/skills/shim-rollout/scripts/sync-local-shim.sh` → open-canvas `ci:local` → publish shim → open-canvas `^` shim version → publish open-canvas.

**Charts:** Bar/Line `height`; Pie `size` (shim maps to Recharts). Visual gaps vs the IDE: [shim-visual](../shim-visual/SKILL.md).

While synced, open-canvas types and tests pass against the unreleased shim but CI installs the published one; pre-push rechecks with the published shim (`npm ci`, `lint:full`, `npm test`, then resyncs). `SKIP_PUBLISHED_SHIM=1` when the push intentionally needs the unreleased shim.

**Scripts:** `sync-local-shim.sh`, `verify-showcase-visual.sh` (`.cache/showcase-charts-verify.jpg`).

**npm release (this repo):** `/release` (generic npm flow). **Before** the version commit: user publishes `@flesler/cursor-canvas-web` when this rollout applies; agent `npm update @flesler/cursor-canvas-web` in the same commit (a shim major needs `npm i @flesler/cursor-canvas-web@^<major>`, since `^` never crosses one). `npm run check:lock` must pass — never install a local `.tgz` or `file:` path.

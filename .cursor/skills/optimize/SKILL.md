---
name: optimize
description: Read when a spare-quota pass should shrink what agents read here.
---

# Optimize

One surface per session. The win is a later agent reading fewer bytes, or fixing a canvas from one `check` line. `AGENTS.md` decides what `check` may say.

## Bar

A finished canvas at export width (1280): `check` prints `OK` and nothing else. A problem line names the edit and the number (`fontSize ≥ 12.5`). Each outline `PAGE` is one story; heights stay within ~1.5×; the `PAGES` hint is the move. Markdown follows [md.md](../../../src/vendor/skill-bundle/references/md.md): the stand-in for the PNG. Open a PNG only for two series that look the same, overlap, or a picture the file cannot hold, and only `--page N` (a full-height image gets downscaled when read).

Warnings stay warnings (`OK · N warnings`). A hit on a canvas that already reads fine is a false positive in the check.

Skill and SDK: the next action is one sentence. Do not restate a flag the CLI prints, a prop in a `.d.ts`, or a fix the outline line already gives.

## Pick

| Surface | Edit |
| --- | --- |
| `example/*.canvas.tsx` | One story per page; `check` is `OK`; the markdown states the takeaway |
| `check` / `outline` copy | The line names the edit. Run it on the examples before shipping |
| `src/render/markdown.ts` | One holistic fix per bug; extend `test/golden/document.canvas.tsx` + `vitest -u`. No domain-specific category strings, dates, or figures from outside canvases |
| `src/vendor/skill-bundle/references/md.md` | Only what `check` / outline / `--help` do not say. Delete bullets that restate normal output |
| `src/vendor/skill-bundle/` (else) | Cut a sentence that repeats the CLI, a `.d.ts`, or outline stdout |
| SDK `.d.ts` | Open the `cursor/canvas types:` path from `open-canvas vendor-path`. A shim change belongs in `cursor-canvas-web`; stop and say so |

## Untracked canvases

`.cache/` is gitignored. When `.cache/optimize/sources.txt` exists, `.cursor/skills/optimize/scripts/sweep.sh` checks each path and prints `OK` or the check text. Read `.cache/optimize/README.md` before using it and before committing. A real bug becomes a check change or a neutral example in this repo. Reports stay in `.cache/optimize/`.

## Loop

1. Canvas in this repo: `.cursor/skills/optimize/scripts/probe.sh <file>` (`--png` when the question is layout). Other files: `wc -c` the file an agent opens. A pile of outside canvases: `sweep.sh`.
2. One edit. When `check` offers a single safe fix, `open-canvas fix <file>` before editing by hand.
3. Read `check` text as the agent would. Read the outline path from the probe when the page shape is the question; read the markdown path when a claim is. Look at the PNG the same way.
4. Skill or export copy: a deleted rule still lives in `AGENTS.md`, the CLI, or the `.d.ts`. If markdown or `outline --text` changed, review `test/golden/` after `vitest -u`.
5. Stop when the next agent can act without a second read. Report bytes before → after.

- NEVER restyle a canvas to hide a shim gap. [shim-visual](../shim-visual/SKILL.md)
- NEVER make a clean `check` print more than `OK`.
- NEVER paste SDK prop lists or `--help` into the skill.
- NEVER copy a path, title, headline, or figure from a canvas outside this repo into a tracked file.
- NEVER pass a relative `--out` for a canvas outside this repo. `check` resolves it next to that file.
- NEVER `git add -f` `.cache/`.
- NEVER tune the md exporter to one private canvas (guess index headers from category text, paste its labels into tests or docs, or ship a backlog in `docs/TODO.md` for work already merged).
- NEVER add exporter logic for a shape seen once. An `<svg>` can be anything. Ship a handler only when the same structure shows up across canvases. Count that in `.cache/optimize/inventory.md` first.
- NEVER fix agent md by editing canvases outside this repo when the bug is export logic — fix `markdown.ts` and pin a neutral pattern in golden instead.
- NEVER grow `references/md.md` with a catalog of merge rules, callout formatting, or link syntax the emitted file already shows.

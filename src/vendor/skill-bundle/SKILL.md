---
name: open-canvas
description: Read when generating canvas visuals from .canvas.tsx files.
---

# open-canvas

```bash
VENDOR=$(open-canvas vendor-path)
```

Types: [typing](references/typing.md) when authoring props. Beyond the SDK, import the library directly or eject a wrapper (`open-canvas source --eject LineChart`): [libraries](references/libraries.md), [recipes](references/recipes.md) for markers, bands, dual axes, dense bars, legends, interval cells, number and date formatting, long bar labels, close reference lines, and a recommended table row.

## Where open-canvas differs from the vendor reference

|Topic|open-canvas|
|---|---|
|Canvas file path|Any `*.canvas.tsx` — not only IDE `…/canvases/`|
|Data|Sibling `./data/*` (json, jsonl as an array of rows, yaml, tsv, csv, txt, md); optional `<stem>.canvas.data.json`|
|Check after each change|`open-canvas check <file>` — types, `LINT`, render problems and `TEXT CHANGES`; `--fast` for types and `LINT` only (`cursor/canvas` + bundled libraries — [libraries](references/libraries.md))|
|See the page|`open-canvas outline <file>` — what each PDF page holds, sizes, chart `DATA` and `⚠` under their blocks; `--text` for the visible text, `--grep <regex>` for matching lines (`p<page>:<line>`; grep's `-i -F -v -C`), `--links` for links|
|Export|`open-canvas generate <file>` → `./out`|

```bash
open-canvas check path/to/x.canvas.tsx           # full gate: problems only, then OK or N errors
open-canvas check --fast path/to/x.canvas.tsx    # types + LINT only
open-canvas fix path/to/x.canvas.tsx             # apply check's mechanical fixes in place, then recheck
open-canvas outline path/to/x.canvas.tsx         # blocks per page (--text: text per page; --grep <re>: matching lines; --links: links)
open-canvas generate path/to/x.canvas.tsx --check --formats html,png,pdf --theme light
```

|Flag|Default|
|---|---|
|`-o`, `--out`|`./out` beside the canvas|
|`-n`, `--name`|Output basename (stem or title slug)|
|`-f`, `--formats`|`html,png,pdf` (+ `jpg`, `cursor`, `md`)|
|`-t`, `--theme`|`light`|
|`--brand`|`cursor`|
|`-w`, `--width`|Viewport width (`1280`)|
|`-q`, `--quiet`|No stdout on success|
|`--state key=value`|Render a non-default `useCanvasState` (repeatable; also on `outline`, `check`)|
|`--page n`|Only PDF page `n` (also on `outline`, `check`); the way to view one page legibly. `generate --page n` writes `<name>-p<n>`; `--page all`: one such file per page|
|`--selector css`|Only matched nodes (repeatable, stacked; within `--page` if both)|

PDF breaks, `--min-height`, print-only UI: [pdf](references/pdf.md). Markdown of the page: [md](references/md.md).

`--page` and `--selector` work on every format; `--out`/`--name` route the file. `generate` prints browser console errors/warnings to stderr; `outline` also lists React warnings. `--render-options` Playwright JSON. `jpg`/`pdf` need not list `html`; `html` artifact kept only when `html` in `--formats`. Cursor IDE file: `--formats cursor` (inlines `./data/*`; `--inline-state` embeds `.canvas.data.json`).

## Check loop (before calling it done)

1. `open-canvas check x.canvas.tsx [--pre "<data script>"]` with your export flags (`--theme`, `--width`, `--min-height`) after every change, until it prints `OK`. It runs `--pre`, types and `LINT`, renders, and prints only problems and `TEXT CHANGES` (against `<out>/<stem>.check.txt`, saved each full run), then `E errors, W warnings`, or `OK` (`OK · W warnings` when only warnings remain; `--no-warns` hides them). Exit 1 on errors (types, `TEXT`, console errors). Warnings (`LINT`, `SMALL TEXT`, `DATA ⚠`, `SIZE ⚠`, `LINKS` that go nowhere, console warnings) exit 0: fix the real flaws they point at (theme or tone instead of a palette hex, no `%` in `PieChart` labels, flagged casts, data that looks wrong) and leave the rest. For an intentional hit put `// open-canvas-ignore` on the line above (`{/* open-canvas-ignore */}` in JSX). Check every changed line against prose that quotes it. Rerun once per tab/select value with `--state key=value`: exports render only the default state. `check --fast` is the quick types-only pass while editing.
2. When `check` reports errors or warnings, run `open-canvas fix x.canvas.tsx` with the same flags before editing by hand. It edits in place only what has one safe answer (value-label chart `height`, drops literal `valueSuffix` when y-axis ticks clip and the unit is already in a title/caption—or inserts a one-line `Text` when `Text` is imported—SDK horizontal `BarChart` `height` so every label shows, `withDots={false}` on Mantine charts, small SVG `fontSize`, unneeded JSON casts, `%` in `PieChart` labels), prints each edit as `file:line before → after`, and ends with a fresh check. Fix the rest by hand. `--stage` (git repo) stages the files first, so `git diff` shows only its edits; `--dry-run` lists them without writing.
3. When a problem needs context, `open-canvas outline x.canvas.tsx` shows the blocks at those positions with chart `DATA` and `⚠` inline; `outline --text` shows the visible text per page; `outline --grep <regex>` finds which page and line holds a phrase or number.
4. Look at each page: `open-canvas generate x.canvas.tsx -f png --page all -o /tmp/oc -n p` writes `p-p1.png`, `p-p2.png`, … (add `--state` for other states). A full-height PNG gets downscaled when read; one page stays legible. Default formats are `html,png,pdf`; use `-f pdf` (or only what you need) so `out/` does not keep an HTML you did not ask for. Vite still builds HTML briefly for PDF/PNG; it lives under `_build` and is deleted, not copied to `out/`, unless `html` is in `--formats`.
5. Move blocks with `<div style={{ breakBefore: 'page' }} />` until each `PAGE` in `outline` is one story of similar height, pick `--min-height` from its `PAGES` hint, then `generate` with the same flags.

Data-driven canvases (`./data/*` built by a script): pass the script as `check --pre` (or `generate --pre`) and rerun steps 1–4 after every data rebuild. On the run after a data file changes, `check` lists `PROSE NUMBERS`: numbers typed into the JSX text that may now be stale; read them from the data or recheck them. Targets and limits: [outline](references/outline.md).

## Data-heavy reports

- Import `./data/*.json` directly and index rows without casts: uniform rows (same length, same primitive per column) are typed as tuples, recursively. Cast only what JSON cannot prove (flat arrays, nullable or mixed columns, narrowing a string to a union).
- `check` lists chart `DATA ⚠` after every data rebuild; `outline` shows each chart's `DATA` line (SDK, ejected, `@mantine/charts` and `recharts` charts, each once) under its block. A `⚠` there means the props are wrong, not the layout; "series differ Nx in scale" means two units share one axis, so split or normalize.
- `check` ends with `TEXT CHANGES` against the previous full run (skipped under `--page`/`--selector`). Proofread numbers and claims with it instead of screenshots: the first run saves a baseline, then check every changed line after each data rebuild against prose that quotes it. Edited lines print once as `~` with changed words as `[old → new]`; when chart data changed but no text did, it says so: reread prose that describes the data. `outline --text` prints the whole text per page.
- `check` `SIZE ⚠`: the runtime alone is about 1 MB, so only the data share matters. If flagged, aggregate in the data script and import only what the canvas shows.
- Markers, uncertainty bands, dual axes, dense per-event bars, custom legends, interval cells, `pct`/`duration`/date formatters, long bar labels, close reference lines, and chart gotchas: [recipes](references/recipes.md). Those canvases export to web formats only; the recommended table row uses only the SDK.

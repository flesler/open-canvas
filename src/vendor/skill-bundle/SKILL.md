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
|Typecheck|`open-canvas verify <file>` (`cursor/canvas` + bundled libraries — [libraries](references/libraries.md))|
|See the page as text|`open-canvas outline <file>` — what each PDF page holds, sizes, text problems|
|Check after each change|`open-canvas check <file>` — verify + `outline --text`, only problems and text changes|
|Export|`open-canvas generate <file>` → `./out`|

```bash
open-canvas generate path/to/x.canvas.tsx --verify --formats html,png,pdf --theme light
open-canvas check path/to/x.canvas.tsx           # verify + outline: problems only
open-canvas verify path/to/x.canvas.tsx          # typecheck only
open-canvas outline path/to/x.canvas.tsx
```

|Flag|Default|
|---|---|
|`-o`, `--out`|`./out` beside the canvas|
|`-n`, `--name`|Output basename (stem or title slug)|
|`-f`, `--formats`|`html,png,pdf` (+ `jpg`, `cursor`)|
|`-t`, `--theme`|`light`|
|`--brand`|`cursor`|
|`-w`, `--width`|Viewport width (`1280`)|
|`-q`, `--quiet`|No stdout on success|
|`--state key=value`|Render a non-default `useCanvasState` (repeatable; also on `outline`, `check`)|
|`--page n`|Only PDF page `n` (also on `outline`, `check`); the way to view one page legibly. `generate --page all`: one `<name>-p<n>` file per page|
|`--selector css`|Only matched nodes (repeatable, stacked; within `--page` if both)|

PDF breaks, `--min-height`, print-only UI: [pdf](references/pdf.md).

`--page` and `--selector` work on every format; `--out`/`--name` route the file. `generate` prints browser console errors/warnings to stderr; `outline` also lists React warnings. `--render-options` Playwright JSON. `jpg`/`pdf` need not list `html`; `html` artifact kept only when `html` in `--formats`. Cursor IDE file: `--formats cursor` (inlines `./data/*`; `--inline-state` embeds `.canvas.data.json`).

## Verify loop (before calling it done)

1. `open-canvas check x.canvas.tsx [--pre "<data script>"]` with your export flags (`--theme`, `--width`, `--min-height`), after every change. It runs `--pre`, `verify` and `outline --text`, prints only problems and `TEXT CHANGES`, and ends with `OK` or `N problems (E errors, W warnings)`. Exit 1 on errors (types, `TEXT`, console errors); `LINT`, `DATA ⚠`, `SIZE ⚠` and console warnings exit 0, fix them anyway: theme or tone instead of hex/rgb/hsl, no `%` in `PieChart` labels, drop flagged casts. For an intentional hit put `// open-canvas-ignore` on the line above (`{/* open-canvas-ignore */}` in JSX). Check every changed line against prose that quotes it.
2. Rerun `check` once per tab/select value with `--state key=value`: exports render only the default state, so other states are otherwise never seen. `open-canvas outline x.canvas.tsx` shows the block layout when a problem needs it.
3. Look at each page: `open-canvas generate x.canvas.tsx -f png --page all -o /tmp/oc -n p` writes `p-p1.png`, `p-p2.png`, … (add `--state` for other states). A full-height PNG gets downscaled when read; one page stays legible.
4. Move blocks with `<div style={{ breakBefore: 'page' }} />` until each `PAGE` is one story of similar height, pick `--min-height` from the `PAGES` hint, then `generate` with the same flags.

Data-driven canvases (`./data/*` built by a script): pass the script as `check --pre` and rerun steps 1–3 after every data rebuild. Targets and limits: [outline](references/outline.md).

## Data-heavy reports

- Import `./data/*.json` directly and index rows without casts: uniform rows (same length, same primitive per column) are typed as tuples, recursively. Cast only what JSON cannot prove (flat arrays, nullable or mixed columns, narrowing a string to a union).
- Read `outline` `DATA` after every data rebuild before trusting a chart (SDK, ejected, `@mantine/charts` and `recharts` charts, each once). A `⚠` there means the props are wrong, not the layout; "series differ Nx in scale" means two units share one axis, so split or normalize.
- `outline --text` prints all visible text per page and starts with `TEXT CHANGES` against the previous run (no snapshot under `--page`/`--selector`). Proofread numbers and claims with it instead of screenshots: run once for a baseline, then after each data rebuild, and check every changed line against prose that quotes it.
- `outline` `SIZE`: the runtime alone is about 1 MB, so only the data share matters. If flagged, aggregate in the data script and import only what the canvas shows.
- Markers, uncertainty bands, dual axes, dense per-event bars, custom legends, interval cells, `pct`/`duration`/date formatters, long bar labels, close reference lines, and chart gotchas: [recipes](references/recipes.md). Those canvases export to web formats only; the recommended table row uses only the SDK.

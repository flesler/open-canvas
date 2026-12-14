---
name: open-canvas
description: Read when generating canvas visuals from .canvas.tsx files.
---

# open-canvas

```bash
VENDOR=$(open-canvas vendor-path)
```

Types: [typing](references/typing.md) when authoring props. Beyond the SDK, import the library directly or eject a wrapper (`open-canvas source --eject LineChart`): [libraries](references/libraries.md), [recipes](references/recipes.md) for markers, bands, dual axes, dense bars, legends, interval cells, number and date formatting, long bar labels, close reference lines, and a recommended table row.

## Check loop (before calling it done)

1. While editing, `open-canvas check --fast x.canvas.tsx` (types and `LINT`, about a second). Batch edits; do not render after each one.
2. When a draft is complete, `open-canvas fix x.canvas.tsx` with your export flags (`--theme`, `--width`, `--min-height`). It is the full `check` (types, `LINT`, render; prints only problems, then `OK`, `OK · W warnings`, or `E errors, W warnings`) plus in-place edits for problems with one safe answer, each printed as `file:line before → after`, then a fresh check. With nothing to edit it costs the same as `check`. Use `check` when files must not change; `fix --dry-run` lists the edits, `--stage` (git) stages first so `git diff` shows only its edits.
3. Errors (types, `TEXT`, console errors; exit 1) must go. Warnings exit 0: fix the real flaws, using the edit the message names, and leave the rest. For an intentional hit put `// open-canvas-ignore` on the line above (`{/* open-canvas-ignore */}` in JSX); above a multi-line object, array or statement it covers all of it (a JSX element's children stay checked). Repeat step 2 until it prints `OK`, or only warnings you chose to keep remain.
4. When a problem needs context, `outline x.canvas.tsx` shows the blocks at those positions with chart `DATA` and `⚠` inline; `--text` the visible text per page; `--grep <regex>` the page and line holding a phrase or number; `--inspect <css>` (repeatable) measures elements that look misaligned, instead of a measurement script.
5. `check` and exports render only the default state: rerun step 2 once per tab/select value with `--state key=value`.
6. Multi-page PDF: move blocks with `<div style={{ breakBefore: 'page' }} />` until each `PAGE` in `outline` is one story of similar height, pick `--min-height` from its `PAGES` hint. Then `generate` with the same flags (`-f pdf`, or only the formats you need, so `out/` keeps no HTML you did not ask for).
7. If you can view images, look once `fix` prints `OK` and page breaks are set, and again only after layout changes: `generate x.canvas.tsx -f png --page all -o /tmp/oc -n p` writes `p-p1.png`, `p-p2.png`, … (one page stays legible; a full-height PNG is downscaled when read). `--selector '<css>'` with `-n slice` crops one region, e.g. to embed in chat. Without vision, `check`, `outline` and `outline --text` are the review.

Data-driven canvases (`./data/*` built by a script): rebuild the data, then rerun from step 2. Targets and limits: [outline](references/outline.md).

## Data-heavy reports

- Import `./data/*.json` directly and index rows without casts: uniform rows (same length, same primitive per column) are typed as tuples, recursively. Cast only what JSON cannot prove (flat arrays, nullable or mixed columns, narrowing a string to a union).
- `check` lists chart `DATA ⚠` after every data rebuild; `outline` shows each chart's `DATA` line (SDK, ejected, `@mantine/charts` and `recharts` charts, each once) under its block. A `⚠` there means the props are wrong, not the layout; "series differ Nx in scale" means independent units share one axis (not stacked bars), so split or normalize; "duplicate categories" means the same axis label repeats and the series will draw wrong.
- `check` `SIZE ⚠`: the runtime alone is about 1 MB, so only the data share matters. If flagged, aggregate in the data script and import only what the canvas shows.
- Markers, uncertainty bands, dual axes, dense per-event bars, custom legends, interval cells, `pct`/`duration`/date formatters, long bar labels, close reference lines, and chart gotchas: [recipes](references/recipes.md). Those canvases export to web formats only; the recommended table row uses only the SDK.

## Design rules kept from the vendor reference

This skill replaces `$VENDOR/canvas/SKILL.md`; its file-path, import and single-file rules do not apply here. These do:

- Colors from `useHostTheme()` tokens only, no hex; accent used sparingly. No gradients, box shadows, rainbow coloring, or text larger than `H1`.
- Icons: `import { Clock } from 'lucide-react'` (Lucide; name it from memory, `open-canvas icon <words>` when unsure). Color with `useHostTheme()`; `--formats cursor` inlines them. [icons](references/icons.md)
- Label every plot: a title naming the metric, axis units, a legend for 2+ series, and the source and time range in a caption.
- No empty states: omit a section with no data rather than rendering a placeholder or an empty chart.
- No `fetch()` or network calls at render; data comes from imports.
- Prefer `cursor/canvas` components over hand-rolled markup, and mix open sections with cards.

## Where open-canvas differs from the vendor reference

|Topic|open-canvas|
|---|---|
|Canvas file path|Any `*.canvas.tsx` — not only IDE `…/canvases/`|
|Data|Any relative path (json, jsonl as an array of rows, yaml, tsv, csv, txt, md, svg — [svg](references/svg.md)), e.g. a shared `../assets/logo.svg?react` several canvases reuse; optional `<stem>.canvas.data.json`|
|Check|`open-canvas check <file>` — types, `LINT` and render problems; `--fast` for types and `LINT` only, while editing (`cursor/canvas` + bundled libraries — [libraries](references/libraries.md))|
|See the page|`open-canvas outline <file>` — what each PDF page holds, sizes, chart `DATA` and `⚠` under their blocks; `--text` for the visible text, `--grep <regex>` for matching lines (`p<page>:<line>`; grep's `-i -F -v -C`), `--links` for links|
|Export|`open-canvas generate <file>` → `./out`|

```bash
open-canvas check path/to/x.canvas.tsx           # full gate: problems only, then OK or N errors
open-canvas check --fast path/to/x.canvas.tsx    # types + LINT only
open-canvas check path/to/dir                    # every *.canvas.tsx under it: reports with problems, then one tally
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

`--page` and `--selector` work on every format; `--out`/`--name` route the file. `generate` prints browser console errors/warnings to stderr; `outline` also lists React warnings. `--render-options` Playwright JSON (`'{"page":{"deviceScaleFactor":2}}'` exports at 2x). `jpg`/`pdf` need not list `html`; `html` artifact kept only when `html` in `--formats`. Cursor IDE file: `--formats cursor` (inlines `./data/*`, stubs type-only imports as `any`; `--inline-state` embeds `.canvas.data.json`).

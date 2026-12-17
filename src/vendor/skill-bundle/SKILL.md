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

1. While editing, `open-canvas check --fast x.canvas.tsx`. Batch edits; do not render after each one.
2. When a draft is complete, `open-canvas fix x.canvas.tsx` with the export flags (`--theme`, `--width`, `--min-height`). Use `check` when files must not change. `fix --dry-run` lists edits; `--stage` runs `git add` first.
3. Clear errors. Warnings can stay when the hit is intentional: `// open-canvas-ignore` on the line above (`{/* open-canvas-ignore */}` in JSX). Above a multi-line object, array, or statement it covers all of it; a JSX element's children stay checked.
4. For where a problem sits, `outline` (not a measurement script). `--inspect <css>` for alignment.
5. `check` and exports use the default state only. Rerun step 2 per tab or select: `--state key=value`.
6. Multi-page: [pdf](references/pdf.md). Follow the `PAGES` hint, then `generate` with the same flags. Pass only the formats you need.
7. Open a PNG once `fix` prints `OK` and again only after a layout change. `generate x.canvas.tsx -f png --page all -o /tmp/oc -n p` writes one file per page; a full-height PNG is downscaled when read. `--selector '<css>' -n slice` crops one region. Without vision: `outline --text` or `-f md` for exact words and data; `-f ascii` for layout and darkness (pair both — ASCII is not a transcript). With vision, ASCII is still useful for quick structure diffs; use PNG for color, contrast, and final polish. [ascii](references/ascii.md)

Rebuild scripted `./data/*`, then rerun from step 2. What outline leaves out: [outline](references/outline.md).

## Data-heavy reports

- Import `./data/*.json` and index rows. Uniform rows are typed as tuples. Cast only what JSON cannot prove (flat arrays, nullable or mixed columns, a string narrowed to a union). A computed index is the union of every column: destructure, or index with a literal.
- Beyond the SDK: [recipes](references/recipes.md). Web formats only, except the recommended table row.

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
|Data|Any relative path (json, jsonl as an array of rows, yaml, tsv, csv, txt, md, svg — [svg](references/svg.md), png/jpg — [image](references/image.md)), e.g. a shared `../assets/logo.svg?react` or `logo.png`; optional `<stem>.canvas.data.json`|
|Check|`open-canvas check <file>` — also a directory of canvases. `--fast` while editing. Bundled libraries: [libraries](references/libraries.md)|
|Export|`open-canvas generate <file>` → `./out`|

Flags, defaults, and formats: `open-canvas <command> --help`.

PDF breaks and print-only UI: [pdf](references/pdf.md). Markdown of the page: [md](references/md.md). Picture of the page as text: [ascii](references/ascii.md). `--formats cursor` inlines `./data/*` and stubs type-only imports as `any`; `--inline-state` embeds `.canvas.data.json`. `jpg` and `pdf` do not need `html` in `--formats`. A 2× PNG is `--render-options '{"page":{"deviceScaleFactor":2}}'`.

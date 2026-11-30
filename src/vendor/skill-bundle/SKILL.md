---
name: open-canvas
description: Read when generating canvas visuals from .canvas.tsx files.
---

# open-canvas

```bash
VENDOR=$(open-canvas vendor-path)
```

Types: [typing](references/typing.md) when authoring props. Beyond the SDK, import the library directly: [libraries](references/libraries.md).

## Where open-canvas differs from the vendor reference

|Topic|open-canvas|
|---|---|
|Canvas file path|Any `*.canvas.tsx` — not only IDE `…/canvases/`|
|Data|Sibling `./data/*` (json, yaml, tsv, csv, txt, md); optional `<stem>.canvas.data.json`|
|Typecheck|`open-canvas verify <file>` (`cursor/canvas` + bundled libraries — [libraries](references/libraries.md))|
|See the page as text|`open-canvas outline <file>` — what each PDF page holds, sizes, text problems|
|Export|`open-canvas generate <file>` → `./out`|

```bash
open-canvas generate path/to/x.canvas.tsx --verify --formats html,png,pdf --theme light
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
|`--state key=value`|Render a non-default `useCanvasState` (repeatable; also on `outline`)|
|`--page n`|Only PDF page `n` (also on `outline`); the way to view one page legibly|
|`--selector css`|Only matched nodes (repeatable, stacked; within `--page` if both)|

PDF breaks, `--min-height`, print-only UI: [pdf](references/pdf.md).

`--page` and `--selector` work on every format; `--out`/`--name` route the file. `generate` prints browser console errors/warnings to stderr; `outline` also lists React warnings. `--render-options` Playwright JSON. `jpg`/`pdf` need not list `html`; `html` artifact kept only when `html` in `--formats`. Cursor IDE file: `--formats cursor` (inlines `./data/*`; `--inline-state` embeds `.canvas.data.json`).

## Verify loop (before calling it done)

1. `open-canvas verify x.canvas.tsx`
2. `open-canvas outline x.canvas.tsx` with your export flags, then once per tab/select value with `--state key=value`. Exports render only the default state, so other states are otherwise never seen. Fix every `TEXT`, `CONSOLE` and `⚠`.
3. Look at each page: `open-canvas generate x.canvas.tsx -f png --page N -o /tmp/oc -n pN` (add `--state` for other states). A full-height PNG gets downscaled when read; one page stays legible.
4. Move blocks with `<div style={{ breakBefore: 'page' }} />` until each `PAGE` is one story of similar height, pick `--min-height` from the `PAGES` hint, then `generate` with the same flags.

Data-driven canvases (`./data/*` built by a script): rerun steps 2–3 after every data rebuild. Targets and limits: [outline](references/outline.md).

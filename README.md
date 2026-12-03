# open-canvas

**Charts, tables, and structured visuals agents can one-shot** — from a single `.canvas.tsx` file to HTML, PNG, PDF, JPG, or an IDE-ready canvas. Same `cursor/canvas` primitives as Cursor Canvas; **no Cursor app required** to build or export.

Web rendering uses the Mantine shim: **[cursor-canvas-web](https://github.com/flesler/cursor-canvas-web)** (`@flesler/cursor-canvas-web` on npm).

## Agent loop

1. **`check`** — types, `LINT`, then render problems (`TEXT`, `SMALL TEXT`, `DATA ⚠`, `CONSOLE`, `SIZE ⚠`), ending in `OK` or `E errors, W warnings`. Each problem names its `file:line` and the fix.
2. **`fix`** — applies the fixes `check` can determine on its own, in place, then prints each edit and a fresh check. Add `--stage` in a git repo to `git add` the files first, so `git diff` shows only the fixes.
3. **Edit by hand** — whatever `fix` left: rerun `check` after each change until it prints `OK`.
4. **`generate`** — HTML, PNG, PDF (default) into `./out`.

```bash
npx @flesler/open-canvas check example/agent-report.canvas.tsx
npx @flesler/open-canvas fix example/agent-report.canvas.tsx
npx @flesler/open-canvas generate example/agent-report.canvas.tsx
```

Optional rebuild step for data-driven canvases:

```bash
open-canvas check example/agent-report.canvas.tsx --pre "node scripts/build-data.js"
```

|Command|Purpose|
|---|---|
|`check <canvas>`|Full gate: optional `--pre`, then `TYPES` + `LINT`, then render problems (dead `LINKS` included) and `TEXT CHANGES` snapshot; after a data file changes, `PROSE NUMBERS` lists numbers typed into the text. Exits `1` on errors (`TEXT`, types, console errors, failed render/`--pre`).|
|`check --fast <canvas>`|Types + `LINT` only (no render)|
|`fix <canvas>`|Edits in place what `check` can fix on its own: value-label chart height, SDK horizontal bar height so every label shows, `withDots={false}` on crowded Mantine charts, small SVG `fontSize`, unneeded JSON casts, `%` in pie labels. Literal props only; skips canvases with type errors and reverts edits that break types. `--dry-run` lists the edits; `--stage` runs `git add` first|
|`generate <canvas>`|Export artifacts; browser console errors/warnings go to stderr|
|`outline <canvas>`|Read-only page map: blocks, chart `DATA`, sizing hints. `--text` for the visible text, `--grep <regex>` for matching lines (`-i -F -v -C` as in grep), `--links` for links per page|

|Flag|Default|
|---|---|
|`-o`, `--out`|`./out` beside the canvas|
|`-t`, `--theme`|`light` or `dark`|
|`-f`, `--formats`|`html,png,pdf` — also `jpg`, `cursor`, `md`|
|`-n`, `--name`|Output basename|
|`-w`, `--width`|Viewport width (`1280`)|
|`--page`|Single PDF page `n` (→ `name-p<n>` unless `--name`) or `all` → one `name-p<n>` file per page|
|`--check`|`generate` only: run `check --fast` first|
|`--pre`|`check` and `generate`: shell command to run first (the data script); stops on failure|

Exports read `.canvas.data.json` when present. Run `open-canvas generate … --formats cursor` for an IDE-ready file (`--inline-state` embeds saved UI state). `--formats md` writes Markdown of the page (headings, tables, callouts, chart series, links).

### Public demo (synthetic metrics)

[`example/agent-report.canvas.tsx`](example/agent-report.canvas.tsx) loads entirely fictional deploy stats from [`example/data/`](example/data/) (JSON, TSV, CSV, YAML, JSONL).

<p>
  <img src="docs/report-p1.png" alt="Agent report — summary KPIs (synthetic)" width="32%" />
  <img src="docs/report-p2.png" alt="Agent report — phase charts" width="32%" />
  <img src="docs/report-p3.png" alt="Agent report — daily trends and outliers" width="32%" />
</p>

**Live SDK gallery:** [light](https://flesler.github.io/open-canvas/) · [dark](https://flesler.github.io/open-canvas/dark.html) · [markdown](https://flesler.github.io/open-canvas/index.md) (`example/showcase.canvas.tsx`).

**Repository social preview:** upload [`docs/social.png`](docs/social.png) under GitHub → Settings → Social preview (1280×640).

## Install

```bash
npm install -g @flesler/open-canvas
```

PNG, PDF, and JPG use headless Chromium (installed on first `generate`).

## Library

```bash
npm install @flesler/open-canvas
```

```ts
import openCanvas from '@flesler/open-canvas'

await openCanvas.generate({ canvas: 'report.canvas.tsx', formats: ['html', 'png'] })
const { text, errors } = await openCanvas.check({ canvas: 'report.canvas.tsx', fast: true })
```

Same handlers as the CLI (`generate`, `check`, `fix`, `outline`, `skill`, `vendorPath`): return values on success, throw on failure (`check` resolves to `{ text, errors, warnings }`; `fast: true` skips the render). Types ship in `dist/index.d.ts`.

### Agent skill

```bash
open-canvas skill ~/.cursor/skills/open-canvas   # SKILL.md only — read after open-canvas is on PATH
```

Installs agent guidance for authoring and exporting `.canvas.tsx` files with open-canvas.

## Author a `.canvas.tsx`

One React file: charts, tables, callouts — start from `cursor/canvas`. When the SDK is not enough, `check` and `generate` also resolve bundled `@mantine/core`, `@mantine/hooks`, `@mantine/charts`, and `recharts` from the installed package, plus `@flesler/cursor-canvas-web/extend`. `open-canvas source --eject LineChart` copies an SDK wrapper beside the canvas so you can extend it with the same look (web formats only). Static data can live in sibling `./data/*`. Saved toggles and form state can live in `<stem>.canvas.data.json` beside the canvas (same keys as `useCanvasState`).

```tsx
import { Stack, H1, BarChart } from "cursor/canvas";
import report from "./data/report.json";
```

Additional CLI commands:

|Command|Purpose|
|---|---|
|`source <name...>`|Print a `cursor/canvas` wrapper and library import for a name|
|`source --eject <Name...>`|Write wrappers to edit locally (web formats only)|
|`skill [dir]`|Print or install agent `SKILL.md`|
|`vendor-path`|Print bundled `cursor/canvas` reference and SDK types|

Theme in canvas code: `useHostTheme()` — same hook in Cursor and in export. Use `generate --theme` / `--brand` for a fixed light/dark or Cursor/Grok look in png/html/pdf.

**Live example:** [light](https://flesler.github.io/open-canvas/) · [dark](https://flesler.github.io/open-canvas/dark.html) · [markdown](https://flesler.github.io/open-canvas/index.md)

<p>
  <img src="docs/showcase-light.png" alt="Showcase (light)" width="49%" />
  <img src="docs/showcase-dark.png" alt="Showcase (dark)" width="49%" />
</p>

## License

MIT — [LICENSE](LICENSE).
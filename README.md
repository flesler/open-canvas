# open-canvas

**Charts, tables, and structured visuals agents can one-shot** — from a single `.canvas.tsx` file to HTML, PNG, PDF, JPG, or an IDE-ready canvas. Same `cursor/canvas` primitives as Cursor Canvas; **no Cursor app required** to build or export.

Web rendering uses the Mantine shim: **[cursor-canvas-web](https://github.com/flesler/cursor-canvas-web)** (`@flesler/cursor-canvas-web` on npm).

**Live example:** [light](https://flesler.github.io/open-canvas/) · [dark](https://flesler.github.io/open-canvas/dark.html)

<p>
  <img src="docs/showcase-light.png" alt="Showcase (light)" width="49%" />
  <img src="docs/showcase-dark.png" alt="Showcase (dark)" width="49%" />
</p>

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
openCanvas.verify('report.canvas.tsx')
```

Same handlers as the CLI (`generate`, `check`, `outline`, `verify`, `skill`, `vendorPath`): return values on success, throw on failure (`check` resolves to `{ text, errors, warnings }`). Types ship in `dist/index.d.ts`.

### Agent skill

```bash
open-canvas skill ~/.cursor/skills/open-canvas   # SKILL.md only — read after open-canvas is on PATH
```

Installs agent guidance for authoring and exporting `.canvas.tsx` files with open-canvas.

## Author a `.canvas.tsx`

One React file: charts, tables, callouts, forms — start from `cursor/canvas`. When the SDK is not enough, `verify` and `generate` also resolve bundled `@mantine/core`, `@mantine/hooks`, `@mantine/charts`, and `recharts` from the installed package (no extra install beside the canvas), plus `@flesler/cursor-canvas-web/extend` (the chart wrapper internals). `open-canvas source --eject LineChart` copies an SDK wrapper beside the canvas so you can extend it with the same look; such canvases export to web formats only. Static data can live in sibling `./data/*` files. Saved toggles and form state can live in `<stem>.canvas.data.json` beside the canvas (same keys as `useCanvasState`).

```tsx
import { Stack, H1, BarChart } from "cursor/canvas";
import report from "./data/report.json";
```

## Generate

```bash
open-canvas generate path/to/report.canvas.tsx
open-canvas check path/to/report.canvas.tsx --pre "node scripts/build-data.js"
```

|Command|Purpose|
|---|---|
|`generate <canvas>`|HTML, PNG, PDF (default) into `./out`; browser console errors/warnings go to stderr|
|`check <canvas>`|The whole verify loop in one call: optional `--pre` command, then `verify`, then `outline --text`; prints only problems and text changes, then `OK` or `N problems (E errors, W warnings)`. Exits 1 on errors: type errors, `--pre` or outline failure, `TEXT` problems, console errors. Warnings (exit 0): `LINT`, `DATA ⚠`, `SIZE ⚠`, console warnings. `PAGES` and `TEXT CHANGES` are information|
|`outline <canvas>`|Stdout: each PDF page's blocks with sizes, text problems, and page-height hints (no artifacts); `--page`/`--selector` scope output like `generate`; `DATA` checks chart props (SDK charts, ejected wrappers, and direct `@mantine/charts` / `recharts` charts), `SIZE` reports HTML and data bytes, `CONSOLE` lists React and browser errors/warnings; `--text` prints visible text per page with a diff against the last run|
|`verify <canvas>`|Typecheck `cursor/canvas`, data imports (JSON tuple rows typed as tuples), bundled libraries, and `@flesler/cursor-canvas-web/extend`; prints non-failing `LINT` warnings (`// open-canvas-ignore` silences a line)|
|`source <name...>`|A `cursor/canvas` wrapper, plus the library component imported under the same name. A package lists its names or `.d.ts`|
|`source --eject <Name...>`|Write each wrapper to `<-o dir or cwd>/<Name>.tsx` with imports pointed at `@flesler/cursor-canvas-web/extend`, ready to edit and import from a canvas (web formats only); `--force` overwrites|
|`skill [dir]`|Print or install agent `SKILL.md`|
|`vendor-path`|Print bundled `cursor/canvas` reference and SDK types|

|Flag|Default|
|---|---|
|`-o`, `--out`|`./out` beside the canvas (`source --eject`: the current directory)|
|`-t`, `--theme`|`light` or `dark`|
|`-f`, `--formats`|`html,png,pdf` — also `jpg`, `cursor`|
|`-n`, `--name`|Output basename (default: canvas stem)|
|`-w`, `--width`|Playwright viewport width (default `1280`)|
|`--min-height`|Optional minimum page height: px, width ratio up to 10 (`1.5`), `a4`, or `max` (every PDF page matches the tallest). Without it, each PDF page fits its content|
|`--selector`|Isolate matched nodes (`outline` or `generate`; repeatable)|
|`--page`|Keep only PDF page `n` (`outline` or `generate`, every format); `--selector` then matches within it. `generate --page all` writes one `<name>-p<n>` file per page|
|`--inline-state`|With `cursor`: embed `.canvas.data.json` in the emitted file|
|`-q`, `--quiet`|No stdout on success (outputs at `{--out}/{--name or stem}.{ext}`)|
|`--verify`|Typecheck before export (stderr: `canvas-sdk contract:` on success)|
|`--pre`|`check` only: shell command run first (e.g. the data script); `check` stops with its output when it fails|
|`--text`|`outline` only: visible text per page, saved to `{--out}/{stem}.outline.txt`, led by `TEXT CHANGES` since the previous run|
|`--force`|`source --eject` only: overwrite existing files|

Exports read `.canvas.data.json` when present. Run a separate `generate` for the IDE file: `open-canvas generate path/to/x.canvas.tsx --formats cursor` (optionally `-o` / `-n` for `{dir}/{stem}.canvas.tsx`). `--formats cursor` inlines `./data/*`; add `--inline-state` to include saved UI state too.

Theme in canvas code: `useHostTheme()` — same hook and return value in Cursor and in export. Use `generate --theme` / `--brand` when you need a fixed light/dark or Cursor/Grok look in png/html/pdf.

## License

MIT — [LICENSE](LICENSE).

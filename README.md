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

Same handlers as the CLI (`generate`, `verify`, `skill`, `vendorPath`): return values on success, throw on failure. Types ship in `dist/index.d.ts`.

### Agent skill

```bash
open-canvas skill ~/.cursor/skills/open-canvas   # SKILL.md only — read after open-canvas is on PATH
```

Installs agent guidance for authoring and exporting `.canvas.tsx` files with open-canvas.

## Author a `.canvas.tsx`

One React file: charts, tables, callouts, forms — start from `cursor/canvas`. When the SDK is not enough, `verify` and `generate` also resolve bundled `@mantine/core`, `@mantine/hooks`, `@mantine/charts`, and `recharts` from the installed package (no extra install beside the canvas). Static data can live in sibling `./data/*` files. Saved toggles and form state can live in `<stem>.canvas.data.json` beside the canvas (same keys as `useCanvasState`).

```tsx
import { Stack, H1, BarChart } from "cursor/canvas";
import report from "./data/report.json";
```

## Generate

```bash
open-canvas generate path/to/report.canvas.tsx
open-canvas verify path/to/report.canvas.tsx
```

|Command|Purpose|
|---|---|
|`generate <canvas>`|HTML, PNG, PDF (default) into `./out`; browser console errors/warnings go to stderr|
|`outline <canvas>`|Stdout: each PDF page's blocks with sizes, text problems, and page-height hints (no artifacts); `--page`/`--selector` scope output like `generate`; `CONSOLE` lists React and browser errors/warnings|
|`verify <canvas>`|Typecheck `cursor/canvas`, data imports, and bundled libraries|
|`source <name...>`|A `cursor/canvas` wrapper, plus the library component imported under the same name. A package lists its names or `.d.ts`|
|`skill [dir]`|Print or install agent `SKILL.md`|
|`vendor-path`|Print bundled `cursor/canvas` reference and SDK types|

|Flag|Default|
|---|---|
|`-o`, `--out`|`./out` beside the canvas|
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

Exports read `.canvas.data.json` when present. Run a separate `generate` for the IDE file: `open-canvas generate path/to/x.canvas.tsx --formats cursor` (optionally `-o` / `-n` for `{dir}/{stem}.canvas.tsx`). `--formats cursor` inlines `./data/*`; add `--inline-state` to include saved UI state too.

Theme in canvas code: `useHostTheme()` — same hook and return value in Cursor and in export. Use `generate --theme` / `--brand` when you need a fixed light/dark or Cursor/Grok look in png/html/pdf.

## License

MIT — [LICENSE](LICENSE).

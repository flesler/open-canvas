# Libraries (check / generate)

`cursor/canvas` is the SDK. Icons are `lucide-react` ([icons](icons.md)); unlike the libraries below, `--formats cursor` inlines its icons. When that is not enough, import `@mantine/core`, `@mantine/hooks`, `@mantine/charts`, `recharts`, or `@flesler/cursor-canvas-web/extend` in the canvas. `check` and `generate` (html, png, pdf, jpg) resolve them from the installed `open-canvas` package. The canvas directory does not need its own copy. `--formats cursor` cannot inline these imports — a canvas that imports them is not exportable to the Cursor IDE format; use web export only. Type-only imports are the exception: `import type { ReactNode } from 'react'` works in every format (`--formats cursor` writes `type ReactNode = any;`).

If the result should stay close to a `cursor/canvas` component, eject it: `open-canvas source --eject LineChart [-o <dir>] [--force]` writes `<dir>/LineChart.tsx` (default: the current directory; refuses to overwrite without `--force`). Its internal imports point at `@flesler/cursor-canvas-web/extend`, which exports the wrapper internals: `toneHex` (the hex charts render for each tone; use it for custom SVG), `toneColor` (Mantine color names), `useHostTheme`, `useSeriesColor`, `chartColorSequence`, `chartPalette`, the legend/tooltip/axis/bar-label helpers, `PieChartLegend`, and the chart prop types. Import the file from the canvas and edit it; [recipes](recipes.md) shows the usual additions. `/extend` is web-only like the libraries, and `check`/`generate` resolve it the same way.

If the result is different, import whatever you need from the library. `source LineChart` prints that `cursor/canvas` wrapper. When the wrapper imports a library symbol of the same name, the next lines are that symbol's `.d.ts`. `source @mantine/charts LineChart` starts from the library instead.

```bash
open-canvas check --fast path/to/x.canvas.tsx
```

No official skill exists for Mantine or Recharts.

## Mantine

The export shell already loads `@mantine/core/styles.css`. When you import from `@mantine/charts`, also add:

```tsx
import '@mantine/charts/styles.css'
```

```bash
open-canvas source LineChart
open-canvas source @mantine/charts
open-canvas source @mantine/core Button Card
open-canvas source @mantine/hooks useDisclosure
open-canvas source @mantine/charts LineChart BarChart
```

`source` prints each file as path, newline, then text (import lines omitted; pass `--imports` to keep them). `--` separates path+source blocks. Paths are absolute.

## recharts

```bash
open-canvas source recharts
open-canvas source recharts LineChart XAxis
```
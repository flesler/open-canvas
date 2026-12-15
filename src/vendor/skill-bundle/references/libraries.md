# Libraries (check / generate)

`cursor/canvas` is the SDK. Icons are `lucide-react` ([icons](icons.md)); unlike the libraries below, `--formats cursor` inlines its icons. When that is not enough, import `@mantine/core`, `@mantine/hooks`, `@mantine/charts`, `recharts`, or `@flesler/cursor-canvas-web/extend` in the canvas. `check` and `generate` (html, png, pdf, jpg) resolve them from the installed `open-canvas` package. The canvas directory does not need its own copy. `--formats cursor` cannot inline these imports — a canvas that imports them is not exportable to the Cursor IDE format; use web export only. Type-only imports are the exception: `import type { ReactNode } from 'react'` works in every format (`--formats cursor` writes `type ReactNode = any;`).

If the result should stay close to a `cursor/canvas` component, pass extra Mantine props through the web-only `library` prop (shallow merge after the shim builds them) — see [recipes](recipes.md). For a heavier fork, eject: `open-canvas source --eject LineChart [-o <dir>] [--force]` writes `<dir>/LineChart.tsx` (default: the current directory; refuses to overwrite without `--force`). Its internal imports point at `@flesler/cursor-canvas-web/extend`, which exports the wrapper internals: `toneHex`, `toneColor`, `useHostTheme`, `useSeriesColor`, chart axis/legend helpers, `PieChartLegend`, and the chart prop types. `/extend` is web-only like the libraries, and `check`/`generate` resolve it the same way. `--formats cursor` rejects `library` on SDK components.

`source LineChart` prints the `cursor/canvas` wrapper, then the `.d.ts` of a library symbol it imports under the same name. `source @mantine/charts LineChart` starts from the library. No official skill exists for Mantine or Recharts.

## Mantine

The export shell already loads `@mantine/core/styles.css`. When you import from `@mantine/charts`, also add:

```tsx
import '@mantine/charts/styles.css'
```

## recharts

```bash
open-canvas source recharts
open-canvas source recharts LineChart XAxis
```
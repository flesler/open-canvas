# Libraries (verify / generate)

`cursor/canvas` is the SDK. When that is not enough, import `@mantine/core`, `@mantine/hooks`, `@mantine/charts`, or `recharts` in the canvas. `verify` and `generate` (html, png, pdf, jpg) resolve them from the installed `open-canvas` package. The canvas directory does not need its own copy. **`--formats cursor` cannot inline these imports** — a canvas that imports them is not exportable to the Cursor IDE format; use web export only.

If the result should stay close to a `cursor/canvas` component, read that component's shim source, then import the library component it renders and extend it in the canvas. If the result is different, import whatever you need from the library. `source LineChart` prints that `cursor/canvas` wrapper. When the wrapper imports a library symbol of the same name, the next lines are that symbol's `.d.ts`. `source @mantine/charts LineChart` starts from the library instead.

```bash
open-canvas verify path/to/x.canvas.tsx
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
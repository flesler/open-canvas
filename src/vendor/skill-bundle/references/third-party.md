# Third-party imports (verify / generate)

`verify` and `generate` resolve these from the installed `open-canvas` package. The canvas directory does not need its own copy.

```bash
open-canvas verify path/to/x.canvas.tsx
```

`source` prints the shim files that import a package. With no name, it lists component and hook names. With one or more names, it prints the `.d.ts` for each.

No official skill exists for Mantine or Recharts.

## Mantine

The export shell already loads `@mantine/core/styles.css`. When you import from `@mantine/charts`, also add:

```tsx
import '@mantine/charts/styles.css'
```

```bash
open-canvas source @mantine/charts
open-canvas source @mantine/core Button Card
open-canvas source @mantine/hooks useDisclosure
open-canvas source @mantine/charts LineChart BarChart
```

The `shim:` lines are the wrappers. The JSX in that file is the underlying component. The `declaration:` line is the props or hook signature.

## recharts

```bash
open-canvas source recharts
open-canvas source recharts LineChart XAxis
```

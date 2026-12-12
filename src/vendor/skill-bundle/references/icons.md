# Icons

Icons are [Lucide](https://lucide.dev), imported from `lucide-react` like any React app. Name them from memory when you know them (`ChevronDown`, `Clock`, `CircleCheck`, `TriangleAlert`); `check --fast` rejects a name that does not exist.

```tsx
import { Clock, CircleDashed } from 'lucide-react'

<Clock size={12} color={theme.category.red} aria-label="Slow" />
```

- Props: `size` (default 24), `color` (default `currentColor`, so a parent's `color` paints it), `strokeWidth` (default 2), `absoluteStrokeWidth`, plus any SVG prop. Without `aria-label` the icon is `aria-hidden`. Children go inside the `<svg>`: `<Clock role="img" aria-label="Slow"><title>Slow</title></Clock>` adds a hover tooltip, which suits a flag that marks a value.
- `--formats cursor` inlines each imported icon, so the canvas still opens in Cursor. Only named icon imports inline (the `LucideIcon` and `LucideProps` types become `any`); `createLucideIcon`, `Icon`, `LucideProvider` and namespace imports are web-only.
- Old names still import (`TriangleAlert` is `TriangleExclamationPoint`), and search matches them but prints the current name.

Not sure of the name: `open-canvas icon <words>` prints import names, best first. Every word must match a word of the name; `"arrow down"` and `arrow down` are the same search. Numbered copies share a line (`Clock1…Clock12`). There are no tags: search the shape (`circle`, `arrow`, `alert`), not the meaning (`slow`).

With vision, when names look alike, compare once: `open-canvas icon --png CircleCheck BadgeCheck SquareCheck` writes a labeled PNG (`/tmp/open-canvas-icons.png` by default) and prints its path, plus the closest names for any unknown one.

Flag a table cell, legend, and sort arrow: [recipes](recipes.md).

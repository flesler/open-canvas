# Icons

Icons are [Lucide](https://lucide.dev), imported from `lucide-react` like any React app. Name them from memory when you know them (`ChevronDown`, `Clock`, `CircleCheck`, `TriangleAlert`); `check --fast` rejects a name that does not exist.

```tsx
import { Clock, CircleDashed } from 'lucide-react'

<Clock size={12} color={theme.category.red} aria-label="Slow" />
```

- Without `aria-label` the icon is `aria-hidden`. `<Clock role="img" aria-label="Slow"><title>Slow</title></Clock>` adds a hover tooltip.
- `--formats cursor` inlines each imported icon, so the canvas still opens in Cursor. Only named icon imports inline (the `LucideIcon` and `LucideProps` types become `any`); `createLucideIcon`, `Icon`, `LucideProvider` and namespace imports are web-only.
- Old names still import (`TriangleAlert` is `TriangleExclamationPoint`), and search matches them but prints the current name.

`open-canvas icon <words>` searches names, not meanings (`alert`, not `slow`). Numbered copies share a line (`Clock1…Clock12`). `--png` draws the named icons side by side when they look alike.

Flag a table cell, legend, and sort arrow: [recipes](recipes.md).

# SVG (any relative path)

|Import|Result|When|
|---|---|---|
|`import markup from './diagram.svg'`|`string`|`--formats cursor` inlines it. On the web, embed the string yourself.|
|`import Logo from '../assets/logo.svg?react'`|React component (`SVGProps<SVGSVGElement>`)|Web export and `--formats cursor` (inlined). Several canvases can share one file.|

```tsx
import Logo from '../assets/logo.svg?react'

<Logo width={16} height={16} style={{ color: theme.text.link }} aria-hidden />
```

Root attributes in the file are the defaults (`fill="currentColor"` follows `color`). The component renders `<svg …defaults… {...props}>`, so a prop replaces the same attribute on the root (`fill`, `style`, `width`). Attributes on child elements stay as in the file.

`?url` and `?raw` stay Vite's own loaders.

Photos and png/jpg logos: [image](image.md) (`import Logo from './logo.png'` → `<Logo />`).

# SVG (`./data/*.svg`)

| Import | Result | When |
|---|---|---|
| `import markup from './data/diagram.svg'` | `string` | `--formats cursor` inlines it. On the web, embed the string yourself. |
| `import Logo from './data/logo.svg?react'` | React component (`SVGProps<SVGSVGElement>`) | Web export. |

```tsx
import GithubLogo from './data/github-mark.svg?react'

<GithubLogo width={16} height={16} style={{ color: theme.text.link }} aria-hidden />
```

Root attributes in the file are the defaults (`fill="currentColor"` follows `color`). The component renders `<svg …defaults… {...props}>`, so a prop replaces the same attribute on the root (`fill`, `style`, `width`). Attributes on child elements stay as in the file.

`--formats cursor` rejects `?react`. `?url` and `?raw` stay Vite's own loaders.

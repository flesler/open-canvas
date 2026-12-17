# Images (png, jpg, …)

|Import|Result|When|
|---|---|---|
|`import Photo from './shot.png'`|React component (`<img>` with base64 `src`)|Web export and `--formats cursor` (inlined).|

```tsx
import GithubMark from './data/github-mark.png'

<GithubMark width={16} height={16} style={{ flexShrink: 0 }} aria-hidden />
```

Pixels are fixed in the file (unlike `svg?react` with `currentColor`). Use `?url` when you need a plain URL string instead of a component.
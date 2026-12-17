/** Host bridge; the Cursor IDE sets this. Export may set `state.theme.brand` when `--brand grok`. */
interface Window {
  __cursorCanvas?: {
    state?: {
      theme?: {
        kind?: 'light' | 'dark';
        brand?: 'cursor' | 'grok';
        editorBackground?: string
      }
    }
  }
}

declare module '*.jsonl' {
  const rows: unknown[]
  export default rows
}

declare module '*.csv' {
  const rows: Record<string, string>[]
  export default rows
}

declare module '*.tsv' {
  const rows: Record<string, string>[]
  export default rows
}

declare module '*.yaml' {
  const data: unknown
  export default data
}

declare module '*.yml' {
  const data: unknown
  export default data
}

declare module '*.txt' {
  const text: string
  export default text
}

declare module '*.md' {
  const text: string
  export default text
}

declare module '*.svg' {
  const markup: string
  export default markup
}

declare module '*.svg?react' {
  import type { FC, SVGProps } from 'react'
  const ReactComponent: FC<SVGProps<SVGSVGElement>>
  export default ReactComponent
}

declare module '*.png' {
  import type { FC, ImgHTMLAttributes } from 'react'
  const ImageImport: FC<ImgHTMLAttributes<HTMLImageElement>>
  export default ImageImport
}

declare module '*.jpg' {
  import type { FC, ImgHTMLAttributes } from 'react'
  const ImageImport: FC<ImgHTMLAttributes<HTMLImageElement>>
  export default ImageImport
}

declare module '*.jpeg' {
  import type { FC, ImgHTMLAttributes } from 'react'
  const ImageImport: FC<ImgHTMLAttributes<HTMLImageElement>>
  export default ImageImport
}

declare module '*.webp' {
  import type { FC, ImgHTMLAttributes } from 'react'
  const ImageImport: FC<ImgHTMLAttributes<HTMLImageElement>>
  export default ImageImport
}

declare module '*.gif' {
  import type { FC, ImgHTMLAttributes } from 'react'
  const ImageImport: FC<ImgHTMLAttributes<HTMLImageElement>>
  export default ImageImport
}

declare module '*.css' {
  const href: string
  export default href
}

/** Vite alias at build time → path from OPEN_CANVAS_CANVAS_PATH */
declare module '@open-canvas/user-canvas' {
  import type { ComponentType } from 'react'
  const Canvas: ComponentType
  export default Canvas
}

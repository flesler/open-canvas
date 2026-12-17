import fs from 'node:fs'
import path from 'node:path'

/** Alternation for `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`. */
export const IMAGE_EXT = 'png|jpe?g|webp|gif'

/** Default import of these files is a base64 `<img>` component (web + cursor emit). */
export const IMAGE_FILE_EXT = new RegExp(`\\.(?:${IMAGE_EXT})$`, 'i')

export function imageDataUrl(filePath: string): string {
  return dataUrl(path.extname(filePath), fs.readFileSync(filePath))
}

export function imageReactInline(name: string, src: string): string {
  return `const ${name} = (props: any) => <img src=${JSON.stringify(src)} alt="" {...props} />;`
}

/** Vite `load` for image default imports; `?url` / `?raw` stay on Vite's asset pipeline. */
export function viteImageModule(filePath: string, buf: Buffer): { code: string } | undefined {
  if (/\?(?:url|raw)\b/.test(filePath)) {
    return undefined
  }
  const file = filePath.split('?')[0] ?? filePath
  if (!IMAGE_FILE_EXT.test(file)) {
    return undefined
  }
  const src = dataUrl(path.extname(file), buf)
  return {
    code: [
      'import { jsx as _jsx } from "react/jsx-runtime";',
      `const ImageImport = (props) => _jsx("img", { src: ${JSON.stringify(src)}, alt: "", ...props });`,
      'export default ImageImport;',
    ].join('\n'),
  }
}

function dataUrl(ext: string, buf: Buffer): string {
  return `data:${imageMime(ext)};base64,${buf.toString('base64')}`
}

function imageMime(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    default:
      throw new Error(`unsupported image extension: ${ext}`)
  }
}
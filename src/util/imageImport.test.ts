import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { imageDataUrl, imageReactInline, viteImageModule } from './imageImport.js'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

describe('imageImport', () => {
  it('builds a data URL from the file extension', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-image-'))
    const png = path.join(dir, 'dot.png')
    const jpg = path.join(dir, 'dot.jpg')
    fs.writeFileSync(png, PNG)
    fs.writeFileSync(jpg, PNG)
    expect(imageDataUrl(png)).toMatch(/^data:image\/png;base64,/)
    expect(imageDataUrl(jpg)).toMatch(/^data:image\/jpeg;base64,/)
  })

  it('emits an img component for cursor', () => {
    expect(imageReactInline('Logo', 'data:image/png;base64,ab')).toBe(
      'const Logo = (props: any) => <img src="data:image/png;base64,ab" alt="" {...props} />;',
    )
  })

  it('vite module inlines base64 and exports default component', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-image-vite-'))
    const file = path.join(dir, 'icon.png')
    fs.writeFileSync(file, PNG)
    const mod = viteImageModule(file, PNG)
    expect(mod?.code).toContain('react/jsx-runtime')
    expect(mod?.code).toContain('data:image/png;base64,')
    expect(mod?.code).toContain('export default ImageImport')
    expect(viteImageModule(`${file}?url`, PNG)).toBeUndefined()
  })
})
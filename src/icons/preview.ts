import fs from 'node:fs'
import path from 'node:path'
import { withChromiumPage } from '../render/chromiumSession.js'
import { findIcon, iconSvg, unknownIcon } from './lucide.js'

const PREVIEW_LIMIT = 12
const CELL_PAD = 10
const LABEL_PX = 11

/** One labeled PNG of `names` side by side; unknown names are reported, not drawn. */
export async function writeIconPreview(names: string[], out: string, iconSize: number): Promise<string> {
  const wanted = [...new Set(names.map(name => name.trim()).filter(Boolean))]
  if (!wanted.length) {
    throw new Error('pass icon names with --png, e.g. open-canvas icon Clock CircleDashed --png')
  }
  if (wanted.length > PREVIEW_LIMIT) {
    throw new Error(`--png takes at most ${PREVIEW_LIMIT} names`)
  }
  const found = wanted.map(raw => ({ raw, icon: findIcon(raw) }))
  const drawn = found.flatMap(f => (f.icon ? [f.icon] : []))
  const missing = found.filter(f => !f.icon).map(f => unknownIcon(f.raw))
  if (!drawn.length) {
    throw new Error(missing.join('\n'))
  }
  const cell = Math.max(iconSize, 64) + CELL_PAD * 2
  const cells = drawn.map(icon => `<figure><div class="icon">${iconSvg(icon.slug, iconSize)}</div><figcaption>${breakable(icon.name)}</figcaption></figure>`).join('')
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font:${LABEL_PX}px/1.25 ui-sans-serif,system-ui,sans-serif;background:#fff;color:#111;padding:${CELL_PAD}px;width:max-content}
.row{display:flex;align-items:flex-start;gap:${CELL_PAD}px}
figure{display:flex;flex-direction:column;align-items:center;gap:6px;width:${cell}px}
.icon{display:flex;align-items:center;justify-content:center;height:${iconSize}px}
figcaption{text-align:center;overflow-wrap:normal;word-break:normal;color:#444}
</style></head><body><div class="row">${cells}</div></body></html>`
  const target = path.resolve(out)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  await withChromiumPage(undefined, { viewport: { width: drawn.length * (cell + CELL_PAD) + CELL_PAD, height: 1 }, deviceScaleFactor: 2 }, async (page) => {
    await page.setContent(html, { waitUntil: 'load' })
    await page.locator('body').screenshot({ path: target, type: 'png' })
  })
  return [target, ...missing].join('\n')
}

/** `TriangleExclamationPoint` wraps only between words. */
function breakable(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1<wbr>$2')
}

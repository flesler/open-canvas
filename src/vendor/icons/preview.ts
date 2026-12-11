import fs from 'node:fs'
import path from 'node:path'
import { withChromiumPage } from '../../render/chromiumSession.js'
import { renderIcon } from './catalog.js'

const PREVIEW_LIMIT = 12
const PREVIEW_ICON = 48
const PREVIEW_PAD = 12
const LABEL = 11

export async function writeIconPreview(names: string[], out: string, iconSize = PREVIEW_ICON): Promise<string> {
  const unique = [...new Set(names.map(name => name.trim().toLowerCase()).filter(Boolean))]
  if (!unique.length) {
    throw new Error('pass at least one icon name with --png')
  }
  if (unique.length > PREVIEW_LIMIT) {
    throw new Error(`--png accepts at most ${PREVIEW_LIMIT} icon names`)
  }
  const cells = unique.map((name) => {
    const svg = renderIcon(name, { markup: 'svg', size: iconSize, stroke: 2 })
    return `<figure><div class="icon">${svg}</div><figcaption>${escapeHtml(name)}</figcaption></figure>`
  }).join('')
  const width = unique.length * (iconSize + PREVIEW_PAD * 2) + PREVIEW_PAD
  const height = iconSize + PREVIEW_PAD * 2 + LABEL + PREVIEW_PAD
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font: ${LABEL}px/1.2 ui-sans-serif,system-ui,sans-serif;background:#fff;color:#111;padding:${PREVIEW_PAD}px}
.row{display:flex;flex-wrap:wrap;gap:${PREVIEW_PAD}px;align-items:flex-end}
figure{display:flex;flex-direction:column;align-items:center;gap:6px;width:${iconSize + PREVIEW_PAD}px}
.icon{color:#111;display:flex;align-items:center;justify-content:center;height:${iconSize}px}
figcaption{max-width:${iconSize + 36}px;white-space:normal;word-break:break-word;text-align:center}
</style></head><body><div class="row">${cells}</div></body></html>`
  const target = path.resolve(out)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  await withChromiumPage(undefined, { viewport: { width, height } }, async (page) => {
    await page.setContent(html, { waitUntil: 'load' })
    await page.screenshot({ path: target, type: 'png' })
  })
  return target
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
}
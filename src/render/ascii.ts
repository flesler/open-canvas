import fs from 'node:fs'
import type { Page } from 'playwright'
import sharp from 'sharp'

/** DOM text woven into a Bourke ramp, written beside the other artifacts. */
export async function writeWovenAscii(
  page: Page,
  png: Buffer,
  outPath: string,
  viewportWidth: number,
): Promise<void> {
  const view = await viewportScreenshotPx(page)
  const text = await imageBufferToWovenAscii(
    png,
    await collectAsciiGlyphs(page),
    view.w,
    view.h,
    { width: columns(viewportWidth) },
  )
  fs.writeFileSync(outPath, text, 'utf8')
}

export const forTests = { imageBufferToWovenAscii }

type AsciiGlyph = {
  ch: string;
  x: number;
  y: number;
  w: number;
  h: number
}

const skipTags = new Set(['SCRIPT', 'STYLE', 'SVG', 'NOSCRIPT'])

async function collectAsciiGlyphs(page: Page): Promise<AsciiGlyph[]> {
  return page.evaluate((skip: string[]) => {
    const blocked = new Set(skip)
    const glyphs: AsciiGlyph[] = []
    const root = document.getElementById('root')
    if (!root) {
      return glyphs
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node: Node | null
    while ((node = walker.nextNode())) {
      const parent = node.parentElement
      if (!parent || blocked.has(parent.tagName)) {
        continue
      }
      const text = node.textContent ?? ''
      for (let i = 0; i < text.length; i++) {
        const ch = text[i]!
        if (ch === '\n' || ch === '\r' || ch === '\t') {
          continue
        }
        const range = document.createRange()
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const rects = range.getClientRects()
        for (const r of rects) {
          if (r.width < 0.25 || r.height < 0.25) {
            continue
          }
          glyphs.push({ ch, x: r.left, y: r.top, w: r.width, h: r.height })
        }
      }
    }
    return glyphs
  }, [...skipTags])
}

async function viewportScreenshotPx(page: Page): Promise<{ w: number; h: number }> {
  return page.evaluate(() => {
    const root = document.getElementById('root')
    const rootH = root?.scrollHeight ?? 0
    const doc = document.documentElement.scrollHeight
    const body = document.body?.scrollHeight ?? 0
    return {
      w: document.documentElement.clientWidth,
      h: Math.ceil(Math.max(doc, body, rootH)),
    }
  })
}

/** CSS px of viewport width per column. Cell height is 2× this (glyphs are taller than wide). */
const ASCII_PX_PER_COL = 8

function columns(viewportWidth: number): number {
  return Math.max(40, Math.min(320, Math.round(viewportWidth / ASCII_PX_PER_COL)))
}

type WeaveOptions = {
  width: number
}

const defaultWeave: WeaveOptions = { width: 100 }

/** Literal text where glyphs land; grayscale ramp elsewhere. */
async function imageBufferToWovenAscii(
  input: Buffer,
  glyphs: AsciiGlyph[],
  viewW: number,
  viewH: number,
  opts: Partial<WeaveOptions> = {},
): Promise<string> {
  const { width: cols } = { ...defaultWeave, ...opts }
  const meta = await sharp(input).metadata()
  const srcW = meta.width ?? cols
  const srcH = meta.height ?? cols
  const viewHsafe = viewH > 0 ? viewH : srcH
  const viewWsafe = viewW > 0 ? viewW : srcW
  const rows = Math.max(1, Math.round((srcH / srcW) * cols / 2))
  const pxH = rows * 2
  const { data, info } = await sharp(input)
    .resize(cols, pxH, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const channels = info.channels
  const grid = placeGlyphs(glyphs, cols, rows, viewWsafe, viewHsafe)
  const lines: string[] = []
  for (let row = 0; row < rows; row++) {
    let line = ''
    for (let col = 0; col < cols; col++) {
      const placed = grid[row]![col]
      if (placed !== null && placed !== '') {
        line += placed
        continue
      }
      const top = (row * 2 * cols + col) * channels
      const bot = ((row * 2 + 1) * cols + col) * channels
      const luma = (luminance(data[top]!, data[top + 1]!, data[top + 2]!)
        + luminance(data[bot]!, data[bot + 1]!, data[bot + 2]!)) / 2
      line += rampChar(luma)
    }
    lines.push(line)
  }
  return `# "${GRAY_RAMP}" dark → light\n${lines.join('\n')}\n`
}

function placeGlyphs(
  glyphs: AsciiGlyph[],
  cols: number,
  rows: number,
  viewW: number,
  viewH: number,
): (string | null)[][] {
  const grid: (string | null)[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => null))
  if (viewW <= 0 || viewH <= 0) {
    return grid
  }
  const byRow = new Map<number, AsciiGlyph[]>()
  for (const g of glyphs) {
    const cy = g.y + g.h / 2
    const row = Math.min(rows - 1, Math.max(0, Math.floor((cy / viewH) * rows)))
    const list = byRow.get(row)
    if (list) {
      list.push(g)
    } else {
      byRow.set(row, [g])
    }
  }
  for (const [row, list] of byRow) {
    list.sort((a, b) => a.x - b.x)
    let col = Math.min(
      cols - 1,
      Math.max(0, Math.floor((list[0]!.x / viewW) * cols)),
    )
    let prev: AsciiGlyph | null = null
    for (const g of list) {
      // Abutting glyphs are one DOM run. A wider-than-column letter must not
      // open a hole before the next character; only a real gap jumps ahead.
      const split = prev !== null && g.x > prev.x + prev.w + 1
      if (split) {
        col = Math.max(col, Math.floor((g.x / viewW) * cols))
      }
      while (col < cols && grid[row]![col] !== null) {
        col++
      }
      if (col >= cols) {
        break
      }
      grid[row]![col] = g.ch
      col++
      prev = g
    }
    // Only the row that holds the characters is cleared. A tall glyph keeps its
    // other rows as ramp, so a huge word is a tall dark block, not a bigger font.
    for (const g of list) {
      const c0 = Math.max(0, Math.floor((g.x / viewW) * cols))
      const c1 = Math.min(cols, Math.ceil(((g.x + g.w) / viewW) * cols))
      for (let c = c0; c < c1; c++) {
        if (grid[row]![c] === null) {
          grid[row]![c] = ' '
        }
      }
    }
  }
  return grid
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Paul Bourke's short ramp, black → white. Equal-width bins; the last bin is space. */
const GRAY_RAMP = '@%#*+=-:. '

function rampChar(luma: number): string {
  const n = GRAY_RAMP.length
  const t = Math.max(0, Math.min(255, luma)) / 256
  const i = Math.min(n - 1, Math.floor(t * n))
  return GRAY_RAMP[i] ?? ' '
}
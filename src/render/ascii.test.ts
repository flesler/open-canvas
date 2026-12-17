import type { Browser } from 'playwright'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { forTests } from './ascii.js'
import { sharedBrowser } from './chromiumSession.js'

const { imageBufferToWovenAscii, placeGlyphs, clearExportPadding, fitViewportForAscii } = forTests

let browser: Browser

beforeAll(async () => {
  browser = await sharedBrowser()
})

async function solid(w: number, h: number, r: number, g: number, b: number): Promise<Buffer> {
  return sharp({
    create: { width: w, height: h, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer()
}

describe('imageBufferToWovenAscii', () => {
  it('ramp is dark for black and blank for paper', async () => {
    const black = await imageBufferToWovenAscii(await solid(20, 20, 0, 0, 0), [], 20, 20, { width: 10 })
    const white = await imageBufferToWovenAscii(await solid(20, 20, 255, 255, 255), [], 20, 20, { width: 10 })
    const paper = await imageBufferToWovenAscii(await solid(20, 20, 250, 250, 250), [], 20, 20, { width: 10 })
    const bodyLines = (s: string) => s.split('\n').slice(1).filter(l => l.length > 0)
    expect(bodyLines(black).some(l => l.includes('@'))).toBe(true)
    expect(bodyLines(white).every(l => l.length === 10 && /^ *$/.test(l))).toBe(true)
    expect(bodyLines(paper).every(l => l.length === 10 && /^ *$/.test(l))).toBe(true)
    expect(black).not.toEqual(white)
  })

  it('keeps distant labels on the same row separate by x position', () => {
    const cols = 80
    const rows = 4
    const viewW = 800
    const viewH = 100
    const glyphs = [
      { ch: 'A', x: 40, y: 10, w: 10, h: 16 },
      { ch: 'B', x: 52, y: 10, w: 8, h: 16 },
      { ch: 'C', x: 420, y: 10, w: 10, h: 16 },
      { ch: 'D', x: 432, y: 10, w: 10, h: 16 },
    ]
    const grid = placeGlyphs(glyphs, cols, rows, viewW, viewH)
    const line = grid[0]!.map(c => (c === null ? '.' : c)).join('')
    expect(line.indexOf('B')).toBeLessThan(line.indexOf('C'))
    expect(line.indexOf('C')).toBeGreaterThan(line.indexOf('A') + 2)
    expect(line.slice(line.indexOf('B') + 1, line.indexOf('C'))).not.toMatch(/[A-Za-z]/)
  })

  it('does not stop placing glyphs after the row fills from the left', () => {
    const cols = 40
    const rows = 2
    const grid = placeGlyphs(
      [
        { ch: 'X', x: 0, y: 0, w: 6, h: 12 },
        ...'left'.split('').map((ch, i) => ({ ch, x: 10 + i * 6, y: 0, w: 6, h: 12 })),
        { ch: 'Z', x: 300, y: 0, w: 6, h: 12 },
      ],
      cols,
      rows,
      320,
      40,
    )
    const line = grid[0]!.join('') ?? ''
    expect(line.includes('Z')).toBe(true)
  })

  it('places glyphs into the grid', async () => {
    const png = await solid(200, 40, 255, 255, 255)
    const out = await imageBufferToWovenAscii(png, [
      { ch: 'H', x: 10, y: 5, w: 8, h: 14 },
      { ch: 'i', x: 20, y: 5, w: 4, h: 14 },
    ], 200, 40, { width: 40 })
    expect(out).toMatch(/H i/)
  })
})

describe('fitViewportForAscii', () => {
  it('drops slack left from a padded fit after padding is cleared', async () => {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
    await page.setContent(`
      <style>html,body,#root{min-height:100vh;margin:0}</style>
      <body style="padding:24px 32px"><div id="root"><p style="margin:0">tail</p></div></body>
    `)
    const paddedHeight = await page.evaluate(() =>
      Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)))
    await page.setViewportSize({ width: 800, height: paddedHeight })
    await clearExportPadding(page)
    await fitViewportForAscii(page, 800)
    const tight = await page.evaluate(() => document.documentElement.clientHeight)
    expect(tight).toBeLessThan(paddedHeight)
    await page.close()
  })
})

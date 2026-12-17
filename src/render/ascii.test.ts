import type { Browser } from 'playwright'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { runTestCases } from '../test/utils.test.js'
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
    expect(bodyLines(white)).toEqual([])
    expect(bodyLines(paper)).toEqual([])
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

  it('queues overlapped letters into the next cell and keeps a space', () => {
    const cols = 80
    const viewW = 640
    const rowOf = (text: string, step: number, w: number) => {
      const glyphs = [...text].map((ch, i) => ({ ch, x: i * step, y: 0, w, h: 12 }))
      return placeGlyphs(glyphs, cols, 2, viewW, 40)[0]!
        .map(cell => cell ?? ' ')
        .join('')
        .trimEnd()
    }
    expect(rowOf('Deployed', 3, 6)).toBe('Deployed')
    expect(rowOf('Build published to Pages.', 3, 6)).toBe('Build published to Pages.')
    expect(rowOf('Contract tests track the IDE SDK snapshot.', 3, 6)).toBe(
      'Contract tests track the IDE SDK snapshot.',
    )
  })

  runTestCases(
    (input: { text: string; step: number; w: number; x0?: number }) => {
      const glyphs = [...input.text].map((ch, i) => ({
        ch,
        x: (input.x0 ?? 0) + i * input.step,
        y: 0,
        w: input.w,
        h: 12,
      }))
      return placeGlyphs(glyphs, 10, 2, 80, 40)[0]!
        .map(cell => cell ?? ' ')
        .join('')
        .trimEnd()
    },
    [
      {
        desc: 'a letter that shares a column',
        input: { text: 'AB', step: 2, w: 6 },
        expected: 'AB',
      },
      {
        desc: 'a space that shares a column',
        input: { text: 'A B', step: 2, w: 6 },
        expected: 'A B',
      },
      {
        desc: 'two spaces that share columns',
        input: { text: 'A  B', step: 2, w: 6 },
        expected: 'A  B',
      },
    ],
  )

  it('ends a run that still has queued characters with an ellipsis and the last one', () => {
    const glyphs = [...'Hello world'].map((ch, i) => ({ ch, x: i * 2, y: 0, w: 5, h: 12 }))
    const line = placeGlyphs(glyphs, 10, 2, 80, 40)[0]!
      .map(cell => cell ?? ' ')
      .join('')
      .trimEnd()
    expect(line).toBe('Hello ...d')
  })

  it('does not carry a truncated word onto the next row', () => {
    const glyphs = [
      ...[...'AB CD'].map((ch, i) => ({ ch, x: i * 2, y: 0, w: 5, h: 12 })),
      { ch: 'Z', x: 32, y: 0, w: 6, h: 12 },
    ]
    const grid = placeGlyphs(glyphs, 10, 3, 80, 40)
    const text = (row: (string | null)[]) => row.map(cell => cell ?? ' ').join('')
    expect(text(grid[0]!)).toMatch(/^\.\.\.DZ/)
    expect(text(grid[1]!).trim()).toBe('')
  })

  it('does not pull a distant label into an overlapped word', () => {
    const grid = placeGlyphs(
      [
        ...[...'AB'].map((ch, i) => ({ ch, x: i * 3, y: 0, w: 6, h: 12 })),
        { ch: 'Z', x: 64, y: 0, w: 6, h: 12 },
      ],
      10,
      2,
      80,
      40,
    )
    const line = grid[0]!.map(cell => cell ?? ' ').join('')
    expect(line).toMatch(/^AB +Z/)
  })

  it('drops trailing blank lines and keeps the last line that has something else', async () => {
    const png = await solid(40, 80, 255, 255, 255)
    const out = await imageBufferToWovenAscii(png, [
      { ch: 'Q', x: 2, y: 2, w: 6, h: 10 },
    ], 40, 80, { width: 8 })
    const body = out.trimEnd().split('\n').slice(1)
    expect(body.length).toBeGreaterThan(0)
    expect(body.at(-1)).toContain('Q')
    expect(body.some(l => /^ +$/.test(l))).toBe(false)
  })

  it('places glyphs into the grid', async () => {
    const png = await solid(200, 40, 255, 255, 255)
    const out = await imageBufferToWovenAscii(png, [
      { ch: 'H', x: 10, y: 5, w: 8, h: 14 },
      { ch: 'i', x: 20, y: 5, w: 4, h: 14 },
    ], 200, 40, { width: 40 })
    expect(out).toMatch(/Hi/)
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

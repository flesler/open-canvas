import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { forTests } from './ascii.js'

const { imageBufferToWovenAscii } = forTests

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
    expect(black).toMatch(/@/)
    expect(white).toMatch(/\n +\n/)
    expect(paper).toMatch(/\n +\n/)
    expect(black).not.toEqual(white)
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
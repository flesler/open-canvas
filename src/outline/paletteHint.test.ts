import { describe, expect, it } from 'vitest'
import { paletteHint } from './paletteHint.js'

describe('paletteHint', () => {
  it('names the closest-hue palette color that passes, with the least change', () => {
    expect(paletteHint('#52B896E0', '#fcfcfc', '3:1')).toBe('chart.palette.green (3.62:1)')
    expect(paletteHint('#9AAADCE0', '#ffffff', '3:1')).toBe('chart.palette.indigo (4.32:1)')
    expect(paletteHint('#38D591E0', '#ffffff', '3:1')).toBe('chart.palette.darkGreen (3.14:1)')
  })

  it('reads computed rgba() literals', () => {
    expect(paletteHint('rgba(240, 160, 136, 0.88)', '#ffffff', '3:1')).toBe('chart.palette.deepOrange (3.5:1)')
  })

  it('suggests nothing for non-palette colors, grays, or when no same-hue color passes', () => {
    expect(paletteHint('#2b6cb0', '#d4e4f7', '3:1')).toBeUndefined()
    expect(paletteHint('#8888A8E0', '#ffffff', '3:1')).toBeUndefined()
    expect(paletteHint('#E8C030E0', '#ffffff', '3:1')).toBeUndefined()
    expect(paletteHint(undefined, '#ffffff', '3:1')).toBeUndefined()
  })
})

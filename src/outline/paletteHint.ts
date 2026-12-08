import { createRequire } from 'node:module'
import { pathInPkg } from '../util/paths.js'

type Rgba = [number, number, number, number]
type Palettes = Record<string, Record<string, string>>

/** Same family: a palette swap that keeps the hue keeps the meaning. */
const HUE_SPAN = 20

let palettes: Palettes | undefined

function loadPalettes(): Palettes {
  if (!palettes) {
    const shim = createRequire(pathInPkg('package.json'))('@flesler/cursor-canvas-web/extend') as { chartPalette: Record<string, string>; chartPaletteGrok?: Record<string, string> }
    palettes = { cursor: shim.chartPalette, grok: shim.chartPaletteGrok ?? {} }
  }
  return palettes
}

function parse(color: string): Rgba | undefined {
  const h = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color)
  if (h) {
    const n = parseInt(h[1], 16)
    return [n >> 16 & 255, n >> 8 & 255, n & 255, h[2] ? parseInt(h[2], 16) / 255 : 1]
  }
  const m = /^rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)$/.exec(color)
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : undefined
}

const channel = (c: number) => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const luminance = ([r, g, b]: Rgba) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
const over = (fg: Rgba, bg: Rgba): Rgba => [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3])) as Rgba
const ratio = (a: Rgba, b: Rgba) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Hue in degrees, or undefined for grays (no family to stay in). */
function hue([r, g, b]: Rgba): number | undefined {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const light = (max + min) / 510
  if (d / 255 / (1 - Math.abs(2 * light - 1)) < 0.25) {
    return undefined
  }
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

const sameColor = (a: Rgba, b: Rgba) => a.every((v, i) => Math.abs(v - b[i]) <= (i === 3 ? 0.01 : 1))

/** When `literal` is a chart palette color, the same-hue palette color that passes on `bg` with the least change, e.g. `chart.palette.darkGreen (3.9:1)`. */
export function paletteHint(literal: string | undefined, bg: string, need: string): string | undefined {
  const lit = literal ? parse(literal) : undefined
  const back = parse(bg)
  const min = parseFloat(need)
  if (!lit || !back || !Number.isFinite(min)) {
    return undefined
  }
  for (const palette of Object.values(loadPalettes())) {
    const entries = Object.entries(palette).map(([name, v]) => [name, parse(v)] as const)
    const own = entries.find(([, c]) => c && sameColor(c, lit))
    const ownHue = own?.[1] ? hue(own[1]) : undefined
    if (!own || ownHue === undefined) {
      continue
    }
    let best: { name: string; r: number; near: number } | undefined
    for (const [name, c] of entries) {
      const h = c ? hue(c) : undefined
      const off = h === undefined ? Infinity : Math.min(Math.abs(h - ownHue), 360 - Math.abs(h - ownHue))
      if (!c || name === own[0] || off > HUE_SPAN) {
        continue
      }
      const r = Math.floor(ratio(over(c, back), back) * 100) / 100
      // Closest hue first (8° steps), then the least contrast that passes: the smallest visible change.
      const near = Math.round(off / 8)
      if (r >= min && (!best || near < best.near || (near === best.near && r < best.r))) {
        best = { name, r, near }
      }
    }
    return best && `chart.palette.${best.name} (${best.r}:1)`
  }
  return undefined
}

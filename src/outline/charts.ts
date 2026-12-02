import type { ChartData, SeriesStats } from '../render/index.js'

/** Series whose largest magnitudes differ by more than this share one axis badly. */
const MIXED_SCALE_RATIO = 20
const DATA_SERIES_SHOWN = 6
/** Thinner bars read as hairlines: their heights can no longer be compared. */
const MIN_BAR_PX = 3
/** Mantine's dots are 8px across, so closer ones overlap. */
const MIN_DOT_GAP_PX = 6

/** `3 categories · A 1–9 · B flat 2`: item count and per-series range from the chart's props. */
export function chartSummary(c: ChartData): string {
  const [one, many] = itemNames(c)
  const shown = c.series.slice(0, DATA_SERIES_SHOWN).map(s => [
    s.name,
    range(s),
    isLine(c) && s.nans && `(${s.nans} NaN skipped, 0 in Cursor)`,
    s.axis && `(${s.axis} axis)`,
  ].filter(Boolean).join(' '))
  if (c.series.length > DATA_SERIES_SHOWN) {
    shown.push(`+${c.series.length - DATA_SERIES_SHOWN} more series`)
  }
  return [`${c.categories} ${c.categories === 1 ? one : many}`, ...shown].join(' · ')
}

export function chartWarnings(c: ChartData): string[] {
  const out: string[] = []
  const pie = isPie(c)
  const [one, many] = itemNames(c)
  const named = (s: SeriesStats) => (s.name ? `"${s.name}"` : 'data')
  if (!c.categories) {
    out.push(`no ${many}: the chart draws empty (check the data import or filter)`)
  } else if (c.categories === 1) {
    out.push(`one ${one} only: a single value reads better as a Stat, or the data is filtered too hard`)
  }
  for (const s of c.series) {
    const bad = [
      !isLine(c) && s.nans && `${s.nans} NaN`,
      s.nulls && `${s.nulls} null`,
      s.undefs && `${s.undefs} undefined`,
    ].filter(Boolean)
    if (bad.length) {
      out.push(`${named(s)} has ${bad.join(', ')} of ${s.count} values: those points drop or draw as 0 (fix the data or the field name)`)
    }
    if (s.others) {
      out.push(`${named(s)} has ${s.others} non-number value${s.others === 1 ? '' : 's'} like ${s.otherSample}: chart data must be numbers`)
    }
    if (many === 'categories' && c.categories && s.count !== c.categories) {
      out.push(`${named(s)} has ${s.count} values for ${c.categories} categories: data aligns by index with categories`)
    }
    if (s.min === 0 && s.max === 0) {
      out.push(`${named(s)} is all zeros: empty filter, wrong field, or wrong unit?`)
    }
  }
  if (c.barPx !== undefined && c.barPx < MIN_BAR_PX) {
    out.push(`bars are ${c.barPx}px thick (${c.categories} categories × ${c.series.length} series): too thin to read or compare; aggregate (by week, top N), split the chart, or use a LineChart`)
  }
  if (c.dotGapPx !== undefined && c.dotGapPx < MIN_DOT_GAP_PX) {
    out.push(`dots sit ${c.dotGapPx}px apart and merge into a smear: hide them (withDots={false}; Cursor draws none past 20 categories) or aggregate`)
  }
  for (const k of c.covered ?? []) {
    out.push(`reference label "${k.label}" has ${k.on} running through it: set labelPosition to a clear corner, or draw it on a background like the SDK charts do`)
  }
  for (const axis of new Set(c.series.map(s => s.axis))) {
    const scaled = c.series
      .filter(s => s.axis === axis)
      .map(s => ({ s, mag: Math.max(Math.abs(s.min ?? 0), Math.abs(s.max ?? 0)) }))
      .filter(x => x.mag > 0)
      .sort((a, b) => b.mag - a.mag)
    if (!pie && scaled.length > 1) {
      const big = scaled[0]
      const small = scaled[scaled.length - 1]
      const ratio = big.mag / small.mag
      if (ratio > MIXED_SCALE_RATIO) {
        out.push(`series differ ${Math.round(ratio)}× in scale (${named(big.s)} up to ${num(big.mag)}, ${named(small.s)} up to ${num(small.mag)}): two units on one axis? split the chart or normalize`)
      }
    }
  }
  return out
}

function range(s: SeriesStats): string {
  if (s.min === undefined || s.max === undefined) {
    return 'no numbers'
  }
  return s.min === s.max ? `flat ${num(s.min)}` : `${num(s.min)}–${num(s.max)}`
}

function num(v: number): string {
  return Math.abs(v) >= 100 ? String(Math.round(v)) : String(Number(v.toPrecision(3)))
}

/** NaN in a line or area series marks a missing point: the web skips it (no dot, line bridged), Cursor draws 0. The SDK's `data` is `number[]`, so it is the only marker. */
function isLine(c: ChartData): boolean {
  return /\b(line|area)\b/.test(c.kind)
}

function isPie(c: ChartData): boolean {
  return c.kind === 'pie chart' || c.kind === 'donut chart'
}

/** What a chart's `categories` count: pie slices, scatter points, or category-axis values. */
function itemNames(c: ChartData): [string, string] {
  return isPie(c) ? ['slice', 'slices'] : c.kind === 'scatter chart' ? ['point', 'points'] : ['category', 'categories']
}

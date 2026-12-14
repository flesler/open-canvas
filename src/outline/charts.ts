import type { ChartData, SeriesStats } from '../render/index.js'

/** Series whose largest magnitudes differ by more than this share one axis badly. */
const MIXED_SCALE_RATIO = 20
const DATA_SERIES_SHOWN = 6
/** Thinner bars read as hairlines: their heights can no longer be compared. */
const MIN_BAR_PX = 3
/** Mantine's dots are 8px across, so closer ones overlap. */
export const MIN_DOT_GAP_PX = 6

/** Height at which an SDK horizontal BarChart draws every label: an 18px row each plus 36px of margins, as in the IDE. */
export function horizontalLabelsHeight(categories: number): number {
  return categories * 18 + 36
}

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

/** The IDE cuts at a fixed length to `max - 3` characters and `…`, so the sample gives the limit on any OS. */
export function labelCharLimit(c: ChartData): number | undefined {
  return c.sdk && c.labelsCut?.sample.endsWith('…') ? c.labelsCut.sample.length + 2 : undefined
}

/** `skipLabelsCut`: a TEXT error for the same chart's cut-off categories already names the character limit. */
export function chartWarnings(c: ChartData, opts: { skipLabelsCut?: boolean } = {}): string[] {
  const out: string[] = []
  const pie = isPie(c)
  const [one, many] = itemNames(c)
  const named = (s: SeriesStats) => (s.name ? `"${s.name}"` : 'data')
  if (!c.categories) {
    out.push(`no ${many}: chart is empty (check the import or filter)`)
  } else if (c.categories === 1) {
    out.push(`one ${one} only: use a Stat, or the filter is too tight`)
  }
  for (const s of c.series) {
    const bad = [
      !isLine(c) && s.nans && `${s.nans} NaN`,
      s.nulls && `${s.nulls} null`,
      s.undefs && `${s.undefs} undefined`,
    ].filter(Boolean)
    if (bad.length) {
      out.push(`${named(s)} has ${bad.join(', ')} of ${s.count} values: they drop or draw as 0 (data or field name?)`)
    }
    if (s.others) {
      out.push(`${named(s)} has ${s.others} non-number${s.others === 1 ? '' : 's'} like ${s.otherSample}: values must be numbers`)
    }
    if (many === 'categories' && c.categories && s.count !== c.categories) {
      out.push(`${named(s)} has ${s.count} values for ${c.categories} categories (aligned by index)`)
    }
    if (s.min === 0 && s.max === 0) {
      out.push(`${named(s)} is all zeros: empty filter, wrong field or unit?`)
    }
  }
  if (c.barPx !== undefined && c.barPx < MIN_BAR_PX) {
    out.push(`bars are ${c.barPx}px thick: aggregate, split, or use a LineChart`)
  }
  if (c.dotGapPx !== undefined && c.dotGapPx < MIN_DOT_GAP_PX) {
    out.push(`dots ${c.dotGapPx}px apart smear together: ${c.sdk ? 'a wider chart or fewer categories' : 'withDots={false} or aggregate'}`)
  }
  if (c.labelsShown !== undefined) {
    const fix = c.kind !== 'horizontal bar chart'
      ? 'a wider chart, shorter names or fewer categories'
      : c.sdk ? `height ≥ ${horizontalLabelsHeight(c.categories)}` : 'more height or fewer categories'
    out.push(`only ${c.labelsShown} of ${c.categories} bar labels drawn, the rest skipped to fit: ${fix}`)
  }
  if (c.labelsCut && !opts.skipLabelsCut) {
    const limit = labelCharLimit(c)
    out.push(`${c.labelsCut.count} bar label${c.labelsCut.count === 1 ? '' : 's'} cut short ("${c.labelsCut.sample}"): shorter category names${limit ? ` of up to ${limit} characters` : ''}`)
  }
  for (const k of c.covered ?? []) {
    out.push(`reference label "${k.label}" is crossed by ${k.on}: move it (labelPosition) or give it a background`)
  }
  if (c.categoryDupes?.length && !pie) {
    const list = c.categoryDupes.slice(0, 4).map(d => `"${d}"`).join(', ')
    const more = c.categoryDupes.length > 4 ? ` +${c.categoryDupes.length - 4} more` : ''
    out.push(`duplicate categories ${list}${more}: use unique labels (include year on dates)`)
  }
  for (const axis of new Set(c.series.map(s => s.axis))) {
    const scaled = c.series
      .filter(s => s.axis === axis)
      .map(s => ({ s, mag: Math.max(Math.abs(s.min ?? 0), Math.abs(s.max ?? 0)) }))
      .filter(x => x.mag > 0)
      .sort((a, b) => b.mag - a.mag)
    if (!pie && !c.stacked && !c.normalized && scaled.length > 1) {
      const big = scaled[0]
      const small = scaled[scaled.length - 1]
      const ratio = big.mag / small.mag
      if (ratio > MIXED_SCALE_RATIO) {
        out.push(`series differ ${Math.round(ratio)}× in scale (${named(big.s)} ≤${num(big.mag)}, ${named(small.s)} ≤${num(small.mag)}): split or normalize`)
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

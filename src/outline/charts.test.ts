import { describe, expect, it } from 'vitest'
import type { ChartData, SeriesStats } from '../render/index.js'
import { chartWarnings } from './charts.js'

const series = (partial: Partial<SeriesStats>): SeriesStats => ({
  name: 'A',
  count: 3,
  nulls: 0,
  nans: 0,
  undefs: 0,
  others: 0,
  min: 1,
  max: 9,
  ...partial,
})

const chart = (partial: Partial<ChartData>): ChartData => ({
  page: 1,
  y: 40,
  x: 0,
  w: 600,
  kind: 'bar chart',
  label: 'Deploys',
  categories: 3,
  series: [series({})],
  ...partial,
})

describe('chartWarnings', () => {
  it('warns on duplicate category labels', () => {
    const warnings = chartWarnings(chart({
      kind: 'line chart',
      categoryDupes: ['Jan 5', 'Jan 12'],
    }))
    expect(warnings).toContain('duplicate categories "Jan 5", "Jan 12": use unique labels (include year on dates)')
  })

  it('skips mixed-scale warnings on stacked bars', () => {
    const warnings = chartWarnings(chart({
      kind: 'bar chart',
      stacked: true,
      series: [series({ name: 'Low', max: 472 }), series({ name: 'High', max: 13 })],
    }))
    expect(warnings.some(w => w.includes('series differ'))).toBe(false)
  })

  it('keeps mixed-scale warnings on grouped bars', () => {
    const warnings = chartWarnings(chart({
      series: [series({ name: 'Minutes', max: 1200 }), series({ name: 'Orders', max: 30 })],
    }))
    expect(warnings).toContain('series differ 40× in scale ("Minutes" ≤1200, "Orders" ≤30): split or normalize')
  })
})
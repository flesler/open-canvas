import { describe, expect, it } from 'vitest'
import type { ChartData, OutlineNode, SeriesStats, StagedOutline } from '../render/index.js'
import { renderProblems } from './problems.js'

const size = { htmlBytes: 900_000, data: [] }

function node(partial: Partial<OutlineNode>): OutlineNode {
  return { depth: 0, page: 1, y: 0, x: 0, kind: 'div', label: '', w: 100, h: 20, ...partial }
}

function measured(partial: Partial<StagedOutline>): StagedOutline {
  return {
    widthPx: 1280,
    scrollHeight: 1600,
    paginate: true,
    pageHeightsPx: [900, 700],
    contentHeightsPx: [900, 700],
    nodes: [],
    nodesOmitted: 0,
    text: { overlaps: [], overlapsTotal: 0, clipped: [], clippedTotal: 0, overflow: [] },
    console: [],
    ...partial,
  }
}

const series = (partial: Partial<SeriesStats>): SeriesStats => ({ name: 'A', count: 3, min: 1, max: 9, nulls: 0, nans: 0, undefs: 0, others: 0, ...partial })
const chart = (partial: Partial<ChartData>): ChartData => ({ page: 1, y: 40, x: 0, w: 600, kind: 'bar chart', label: 'Deploys', categories: 3, series: [series({})], ...partial })

describe('renderProblems', () => {
  it('counts nothing for a clean render', () => {
    const p = renderProblems(measured({ charts: [chart({})] }), { size })
    expect([p.text.errors, p.data.warnings, p.size.warnings, p.console.errors, p.console.warnings]).toEqual([0, 0, 0, 0, 0])
  })

  it('lists text problems with page, position, and a fix', () => {
    const { text } = renderProblems(measured({
      nodes: [
        node({ kind: 'line chart', y: 80, w: 570, h: 200, minFont: { px: 7, sample: '120ms', fontSize: 7 } }),
        node({ kind: 'line chart', y: 80, w: 570, h: 200, minFont: { px: 8, sample: 'ok', fontSize: 8 } }),
        ...[0, 1].map(() => node({ kind: 'svg', y: 300, w: 376, h: 200, minFont: { px: 7.2, sample: '0%', fontSize: 10, scale: 0.72, viewBoxWidth: 520, drawnWidth: 376, smallCount: 4, smallMaxFontSize: 10 } })),
      ],
      text: {
        overlaps: [{ page: 1, y: 73, a: 'First', b: 'Second', w: 67, h: 18 }],
        overlapsTotal: 3,
        clipped: [{ page: 2, y: 10, text: '0.41 GB', px: 6 }],
        clippedTotal: 1,
        overflow: [{ page: 1, y: 126, label: 'div "Long"', px: 265, scrolls: false }],
      },
    }), { size })
    const out = text.lines.join('\n')
    expect(text.errors).toBe(7)
    expect(out).toContain('TEXT · 7 problems to fix before exporting')
    expect(out).toMatch(/page 1 \+73\s+"First" overlaps "Second" by 67×18px/)
    expect(out).toContain('… 2 more overlapping pairs')
    expect(out).toContain('SVG label cut off by 6px at the edge of its box: "0.41 GB"')
    expect(out).toContain('content 265px wider than its box (the rest is clipped): div "Long"')
    expect(out).toContain('7px text like "120ms" in line chart 570×200, under 8px is hard to read: fontSize 7; use fontSize ≥ 8')
    expect(out).not.toContain('"ok"')
    expect(out).toContain('7.2px text like "0%" (4 labels, fontSize up to 10) in svg 376×200, under 8px is hard to read: fontSize 10 in a viewBox 520 wide drawn at 376px (×0.72); set each of them to fontSize ≥ 11.5 (×2)')
  })

  it('labels a --page subset with the real page number', () => {
    const { text } = renderProblems(measured({
      text: { overlaps: [{ page: 1, y: 5, a: 'A', b: 'B', w: 1, h: 1 }], overlapsTotal: 1, clipped: [], clippedTotal: 0, overflow: [] },
    }), { page: 2, size })
    expect(text.lines.join('\n')).toMatch(/page 2 \+5\s+"A" overlaps "B"/)
  })

  it('lists deduplicated console errors and warnings', () => {
    const { console: logs } = renderProblems(measured({
      console: [
        { type: 'error', text: 'Each child in a list should have a unique "key" prop.', count: 3 },
        { type: 'warning', text: 'deprecated', count: 1 },
      ],
    }), { size })
    expect(logs).toMatchObject({ errors: 3, warnings: 1 })
    expect(logs.lines).toEqual([
      'CONSOLE · 4 error/warning messages (React development build; exports use production React)',
      '  error ×3: Each child in a list should have a unique "key" prop.',
      '  warning: deprecated',
    ])
  })

  it('lists only charts with a ⚠: bad values, zeros, one category, and mixed scales', () => {
    const { data } = renderProblems(measured({
      charts: [
        chart({ label: 'Fine' }),
        chart({ series: [series({ nans: 1, nulls: 2 }), series({ name: 'Z', min: 0, max: 0 })] }),
        chart({ kind: 'line chart', label: '', categories: 1, series: [series({ count: 1, min: 5, max: 5 })] }),
        chart({ series: [series({ name: 'Minutes', max: 1200 }), series({ name: 'Orders', max: 30 })] }),
        chart({ series: [series({ count: 2, others: 2, otherSample: '"12"', min: undefined, max: undefined })] }),
      ],
    }), { size })
    const out = data.lines.join('\n')
    expect(data.warnings).toBe(6)
    expect(data.lines[0]).toBe('DATA · 6 chart warnings (values from props: min–max per series)')
    expect(out).not.toContain('Fine')
    expect(out).toMatch(/page 1 \+40\s+bar chart "Deploys" · 3 categories · A 1–9 · Z flat 0\n {4}⚠ "A" has 1 NaN, 2 null of 3 values/)
    expect(out).toContain('⚠ "Z" is all zeros')
    expect(out).toContain('⚠ one category only')
    expect(out).toContain('⚠ series differ 40× in scale ("Minutes" up to 1200, "Orders" up to 30)')
    expect(out).toContain('⚠ "A" has 2 non-number values like "12"')
    expect(out).toContain('⚠ "A" has 2 values for 3 categories')
    expect(out).toContain('A no numbers')
  })

  it('treats NaN in a line chart as a skipped point, not a data warning', () => {
    const { data } = renderProblems(measured({
      charts: [
        chart({ kind: 'line chart', series: [series({ nans: 2 })] }),
        chart({ kind: 'line chart', label: 'Mixed', series: [series({ nans: 1, nulls: 1 })] }),
      ],
    }), { size })
    const out = data.lines.join('\n')
    expect(data.warnings).toBe(1)
    expect(out).toContain('A 1–9 (1 NaN skipped, 0 in Cursor)')
    expect(out).toMatch(/⚠ "A" has 1 null of 3 values/)
  })

  it('warns on hairline bars, merged dots, and reference labels drawn over the data', () => {
    const { data } = renderProblems(measured({
      charts: [
        chart({ label: 'Roomy', barPx: 12, dotGapPx: 14 }),
        chart({ label: 'Dense', barPx: 0.9 }),
        chart({ kind: 'line chart', label: 'Dots', dotGapPx: 2.8 }),
        chart({ kind: 'line chart', label: 'Ref', covered: [{ label: 'old rule, 184', on: 'the "Rate" line' }] }),
      ],
    }), { size })
    const out = data.lines.join('\n')
    expect(data.warnings).toBe(3)
    expect(out).not.toContain('Roomy')
    expect(out).toContain('⚠ bars are 0.9px thick (3 categories × 1 series)')
    expect(out).toContain('⚠ dots sit 2.8px apart')
    expect(out).toContain('⚠ reference label "old rule, 184" has the "Rate" line running through it')
  })

  it('does not compare scales or category counts for pie slices, per-axis scales, or scatter points', () => {
    const { data } = renderProblems(measured({
      charts: [
        chart({ kind: 'donut chart', categories: 2, series: [series({ name: '', count: 2, min: 1, max: 500 })] }),
        chart({ kind: 'line chart', series: [series({ name: 'Latency', max: 300 }), series({ name: 'Deploys', max: 12, axis: 'right' })] }),
        chart({ kind: 'scatter chart', categories: 5, series: [series({ name: 'S', count: 3 }), series({ name: 'T', count: 2 })] }),
      ],
    }), { size })
    expect(data.warnings).toBe(0)
  })

  it('reports staged HTML size and warns when data dominates the HTML or passes 1 MB', () => {
    const clean = renderProblems(measured({}), { size: { htmlBytes: 1_300_000, data: [{ file: 'data/viz.json', bytes: 42_000 }] } }).size
    expect(clean).toEqual({ lines: ['SIZE · staged HTML 1.3 MB (React development build, ~0.3 MB more than generate\'s) · data imports 42 kB (3%): data/viz.json 42 kB'], warnings: 0 })
    const data = [
      { file: 'data/a.jsonl', bytes: 1_500_000 },
      ...['b', 'c', 'd', 'e'].map(f => ({ file: `data/${f}.csv`, bytes: 10 })),
    ]
    const heavy = renderProblems(measured({}), { size: { htmlBytes: 2_800_000, data } }).size
    expect(heavy.warnings).toBe(2)
    expect(heavy.lines[0]).toContain('data imports 1.5 MB (54%): data/a.jsonl 1.5 MB, data/b.csv 10 B, data/c.csv 10 B, data/d.csv 10 B, +1 more')
    expect(heavy.lines).toContain('  ⚠ data is over half the HTML: aggregate in the data script and import only what the canvas shows')
    expect(heavy.lines[2]).toContain('  ⚠ data imports over 1.0 MB on top of the ~1 MB runtime')
  })
})

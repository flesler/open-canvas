import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ChartData, ContrastHit, OutlineNode, SeriesStats, StagedOutline } from '../render/index.js'
import { contrastIgnored, renderProblems } from './problems.js'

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
    expect([p.text.errors, p.small.warnings, p.contrast.warnings, p.data.warnings, p.size.warnings, p.console.errors, p.console.warnings]).toEqual([0, 0, 0, 0, 0, 0, 0])
  })

  it('lists text problems with page and position', () => {
    const { text } = renderProblems(measured({
      text: {
        overlaps: [{ page: 1, y: 73, a: 'First', b: 'Second', w: 67, h: 18 }],
        overlapsTotal: 3,
        clipped: [{ page: 2, y: 10, text: '0.41 GB', px: 6 }],
        clippedTotal: 1,
        overflow: [{ page: 1, y: 126, label: 'div "Long"', px: 265, scrolls: false }],
      },
    }), { size })
    const out = text.lines.join('\n')
    expect(text.errors).toBe(5)
    expect(out).toContain('TEXT · 5 errors')
    expect(out).toMatch(/page 1, 73px down\s+"First" overlaps "Second" \(67×18px\)/)
    expect(out).toContain('… 2 more overlaps')
    expect(out).toContain('"0.41 GB" cut off by 6px')
    expect(out).toContain('div "Long" 265px wider than its box (clipped)')
  })

  it('warns on low contrast, collapses hits by cause showing the worst, and drops an ignored source line', () => {
    const hit = (partial: Partial<ContrastHit>): ContrastHit => ({ page: 1, y: 12, text: 'Muted', fg: '#999999', bg: '#ffffff', ratio: 2.85, need: '3:1', ...partial })
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-contrast-'))
    const file = path.join(dir, 'x.canvas.tsx')
    fs.writeFileSync(file, '{/* open-canvas-ignore */}\n<p>Muted</p>\n')
    const { contrast, text } = renderProblems(measured({
      contrast: [
        hit({}),
        hit({ y: 40 }),
        hit({ y: 80, text: 'Dim', literal: '#999999', src: 'x.canvas.tsx:4:3' }),
        hit({ y: 90, text: 'Skip', src: `${file}:2:1` }),
        hit({ y: 100, text: 'Keep', src: '/tmp/does-not-exist-oc.tsx:1:1' }),
        hit({ y: 110, text: 'On', fg: '#bbbbbb', ratio: 2.4, literal: '#bbbbbb', src: 'hand.tsx:12:3' }),
        hit({ y: 140, text: '+2.40 pts', fg: '#bbbbbb', ratio: 2.4, literal: '#bbbbbb', src: 'hand.tsx:12:3' }),
        hit({ y: 150, text: 'Toned row', fg: '#bbbbbb', bg: '#eeeeee', ratio: 2.2, literal: '#bbbbbb', src: 'hand.tsx:12:3' }),
        hit({ y: 160, text: 'Other cell' }),
        hit({ y: 170, text: 'Live', fg: '#66c0a2', bg: '#fcfcfc', ratio: 2.12, literal: '#52B896E0', src: 'badge.tsx:3:1' }),
      ],
    }), { size })
    expect(text.errors).toBe(0)
    expect(contrast).toEqual({
      lines: [
        'CONTRAST · 5 warnings',
        '\tpage 1, 12px down\t"Muted" ×3 #999999 → #ffffff is 2.85:1 → use a stronger text tone to reach 3:1',
        '\tpage 1, 80px down\t"Dim" (x.canvas.tsx:4:3) #999999 → #ffffff is 2.85:1 → change #999999 to reach 3:1',
        '\tpage 1, 100px down\t"Keep" (/tmp/does-not-exist-oc.tsx:1:1) #999999 → #ffffff is 2.85:1 → use a stronger text tone to reach 3:1',
        '\tpage 1, 150px down\t"Toned row" (hand.tsx:12:3) ×3 #bbbbbb → #eeeeee is 2.2:1 → change #bbbbbb to reach 3:1',
        '\tpage 1, 170px down\t"Live" (badge.tsx:3:1) #66c0a2 → #fcfcfc is 2.12:1 → use chart.palette.green (3.62:1) instead of #52B896E0',
      ],
      warnings: 5,
    })
  })

  it('honors open-canvas-ignore on the contrast source line or the line above', () => {
    expect(contrastIgnored('color\n// open-canvas-ignore\n', 1)).toBe(false)
    expect(contrastIgnored('// open-canvas-ignore\n<p/>', 2)).toBe(true)
    expect(contrastIgnored('<p/> {/* open-canvas-ignore */}', 1)).toBe(true)
  })

  it('warns on text under 8px with the one fontSize that clears every small label', () => {
    const { small, text } = renderProblems(measured({
      nodes: [
        node({ kind: 'line chart', y: 80, w: 570, h: 200, minFont: { px: 7, sample: '120ms', fontSize: 7 } }),
        node({ kind: 'line chart', y: 80, w: 570, h: 200, minFont: { px: 8, sample: 'ok', fontSize: 8 } }),
        ...[0, 1].map(() => node({ kind: 'svg', y: 300, w: 376, h: 200, minFont: { px: 7.2, sample: '0%', fontSize: 10, scale: 0.72, viewBoxWidth: 520, drawnWidth: 376, smallCount: 4, smallMaxFontSize: 10 } })),
      ],
    }), { size })
    expect(text.errors).toBe(0)
    expect(small).toEqual({
      lines: [
        'SMALL TEXT · 2 warnings (under 8px)',
        '\tpage 1, 80px down\tline chart 570×200: 7px ("120ms") → fontSize ≥ 8',
        '\tpage 1, 300px down\tsvg 376×200 ×2: 4 labels down to 7.2px ("0%"), viewBox drawn ×0.72 → fontSize ≥ 11.5',
      ],
      warnings: 2,
    })
  })

  it('names the chart an overlap sits in and how to part colliding value labels', () => {
    const { text } = renderProblems(measured({
      text: {
        overlaps: [
          { page: 1, y: 497, a: '250 MiB', b: '119.4 MiB', w: 10, h: 8, chart: 'line chart' },
          { page: 1, y: 515, a: '119.4 MiB', b: '81.7 MiB', w: 49, h: 8, chart: 'line chart "v1, v2"', values: true, needPx: 690 },
          { page: 1, y: 600, a: '12', b: '14', w: 6, h: 12, chart: 'bar chart', values: true },
        ],
        overlapsTotal: 3,
        clipped: [],
        clippedTotal: 0,
        overflow: [],
      },
    }), { size })
    expect(text.lines.slice(1)).toEqual([
      '\tpage 1, 497px down\tline chart: "250 MiB" overlaps "119.4 MiB" (10×8px)',
      '\tpage 1, 515px down\tline chart "v1, v2": "119.4 MiB" overlaps "81.7 MiB" (49×8px): showValues={false} or height ≥ 690',
      '\tpage 1, 600px down\tbar chart: "12" overlaps "14" (6×12px): showValues={false} or a wider chart',
    ])
  })

  it('merges cut-off y-axis ticks into one line per chart with the fix', () => {
    const { text } = renderProblems(measured({
      text: {
        overlaps: [],
        overlapsTotal: 0,
        clipped: [
          { page: 1, y: 502, text: '500 MiB', px: 7, chart: 'line chart', ticks: 3, fitPx: 40 },
          { page: 1, y: 443, text: '511.3 MiB', px: 11 },
        ],
        clippedTotal: 2,
        overflow: [],
      },
    }), { size })
    expect(text.lines).toEqual([
      'TEXT · 2 errors',
      '\tpage 1, 502px down\tline chart: 3 y-axis ticks cut off up to 7px ("500 MiB"; 40px fit): move the unit from valueSuffix to the caption',
      '\tpage 1, 443px down\t"511.3 MiB" cut off by 11px',
    ])
  })

  it('asks for shorter labels when the cut-off y-axis ticks are categories', () => {
    const { text } = renderProblems(measured({
      text: {
        overlaps: [],
        overlapsTotal: 0,
        clipped: [{ page: 1, y: 80, text: 'heap memory…', px: 8, chart: 'bar chart', ticks: 1, fitPx: 78, category: true }],
        clippedTotal: 1,
        overflow: [],
      },
    }), { size })
    expect(text.lines).toEqual([
      'TEXT · 1 error',
      '\tpage 1, 80px down\tbar chart: y-axis tick cut off up to 8px ("heap memory…"; 78px fit): shorten the category labels',
    ])
  })

  it('names both limits on one line when the same chart cuts and clips its categories', () => {
    const { text, data } = renderProblems(measured({
      text: {
        overlaps: [],
        overlapsTotal: 0,
        clipped: [{ page: 1, y: 80, text: 'Recommended', px: 7, chart: 'bar chart', ticks: 1, fitPx: 78, category: true, src: 'x.canvas.tsx:3:5' }],
        clippedTotal: 1,
        overflow: [],
      },
      charts: [chart({ kind: 'horizontal bar chart', label: 'Rules', categories: 4, series: [series({ count: 4 })], labelsCut: { count: 1, sample: 'NP free, 15…' }, sdk: true, src: 'x.canvas.tsx:3:5' })],
    }), { size })
    expect(text.lines[1]).toBe('\tpage 1, 80px down\tbar chart: y-axis tick cut off up to 7px ("Recommended"; 78px fit): shorten the category labels to fit 78px and 14 characters')
    expect(data.warnings).toBe(0)
  })

  it('labels a --page subset with the real page number', () => {
    const { text } = renderProblems(measured({
      text: { overlaps: [{ page: 1, y: 5, a: 'A', b: 'B', w: 1, h: 1 }], overlapsTotal: 1, clipped: [], clippedTotal: 0, overflow: [] },
    }), { page: 2, size })
    expect(text.lines.join('\n')).toMatch(/page 2, 5px down\s+"A" overlaps "B"/)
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
      'CONSOLE · 4 messages (dev React; exports use production)',
      '\terror ×3: Each child in a list should have a unique "key" prop.',
      '\twarning: deprecated',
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
    expect(data.lines[0]).toBe('DATA · 6 warnings')
    expect(out).not.toContain('Fine')
    expect(out).toMatch(/page 1, 40px down\s+bar chart "Deploys" · 3 categories · A 1–9 · Z flat 0\n\t\t⚠ "A" has 1 NaN, 2 null of 3 values: they drop/)
    expect(out).toContain('⚠ "Z" is all zeros')
    expect(out).toContain('⚠ one category only')
    expect(out).toContain('⚠ series differ 40× in scale ("Minutes" ≤1200, "Orders" ≤30): split or normalize')
    expect(out).toContain('⚠ "A" has 2 non-numbers like "12"')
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

  it('warns on duplicate category-axis labels', () => {
    const { data } = renderProblems(measured({
      charts: [
        chart({ kind: 'line chart', label: 'Weeks', categoryDupes: ['Jan 5', 'Feb 2'] }),
        chart({ kind: 'pie chart', label: 'Slices', categories: 2, categoryDupes: ['Other', 'Other'] }),
      ],
    }), { size })
    const out = data.lines.join('\n')
    expect(data.warnings).toBe(1)
    expect(out).toContain('⚠ duplicate categories "Jan 5", "Feb 2": use unique labels (include year on dates)')
    expect(out).not.toContain('Slices')
  })

  it('warns on hairline bars, merged dots, and reference labels drawn over the data', () => {
    const { data } = renderProblems(measured({
      charts: [
        chart({ label: 'Roomy', barPx: 12, dotGapPx: 14 }),
        chart({ label: 'Dense', barPx: 0.9, src: 'x.canvas.tsx:12:5' }),
        chart({ kind: 'line chart', label: 'Dots', dotGapPx: 2.8 }),
        chart({ kind: 'line chart', label: 'Ref', covered: [{ label: 'old rule, 184', on: 'the "Rate" line' }] }),
      ],
    }), { size })
    const out = data.lines.join('\n')
    expect(data.warnings).toBe(3)
    expect(out).not.toContain('Roomy')
    expect(out).toContain('bar chart "Dense" (x.canvas.tsx:12:5) · 3 categories')
    expect(out).toContain('⚠ bars are 0.9px thick: aggregate, split, or use a LineChart')
    expect(out).toContain('⚠ dots 2.8px apart smear together')
    expect(out).toContain('⚠ reference label "old rule, 184" is crossed by the "Rate" line')
  })

  it('points SDK charts at props they accept for merged dots', () => {
    const { data } = renderProblems(measured({
      charts: [
        chart({ kind: 'line chart', label: 'Sdk', dotGapPx: 2.8, sdk: true }),
        chart({ kind: 'line chart', label: 'Lib', dotGapPx: 2.8 }),
      ],
    }), { size })
    const out = data.lines.join('\n')
    expect(out).toContain('⚠ dots 2.8px apart smear together: a wider chart or fewer categories')
    expect(out).toContain('⚠ dots 2.8px apart smear together: withDots={false} or aggregate')
  })

  it('warns when bar labels are skipped or cut short, with the height an SDK horizontal chart needs', () => {
    const { data } = renderProblems(measured({
      charts: [
        chart({ kind: 'horizontal bar chart', label: 'Rules', categories: 20, series: [series({ count: 20 })], labelsShown: 10, labelsCut: { count: 10, sample: 'Rule 2 depl…' }, sdk: true }),
        chart({ kind: 'horizontal bar chart', label: 'Lib', categories: 20, series: [series({ count: 20 })], labelsShown: 10 }),
        chart({ kind: 'bar chart', label: 'Teams', categories: 12, series: [series({ count: 12 })], labelsShown: 6 }),
      ],
    }), { size })
    const out = data.lines.join('\n')
    expect(data.warnings).toBe(4)
    expect(out).toContain('⚠ only 10 of 20 bar labels drawn, the rest skipped to fit: height ≥ 396')
    expect(out).toContain('⚠ 10 bar labels cut short ("Rule 2 depl…"): shorter category names')
    expect(out).toContain('⚠ only 10 of 20 bar labels drawn, the rest skipped to fit: more height or fewer categories')
    expect(out).toContain('⚠ only 6 of 12 bar labels drawn, the rest skipped to fit: a wider chart, shorter names or fewer categories')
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
    expect(clean).toEqual({ lines: ['SIZE · HTML 1.3 MB (dev build, ~0.3 MB over generate\'s) · data 42 kB (3%): data/viz.json 42 kB'], warnings: 0 })
    const data = [
      { file: 'data/a.jsonl', bytes: 1_500_000 },
      ...['b', 'c', 'd', 'e'].map(f => ({ file: `data/${f}.csv`, bytes: 10 })),
    ]
    const heavy = renderProblems(measured({}), { size: { htmlBytes: 2_800_000, data } }).size
    expect(heavy.warnings).toBe(2)
    expect(heavy.lines[0]).toContain('data 1.5 MB (54%): data/a.jsonl 1.5 MB, data/b.csv 10 B, data/c.csv 10 B, data/d.csv 10 B, +1 more')
    expect(heavy.lines).toContain('\t⚠ data is over half the HTML: aggregate in the data script')
    expect(heavy.lines[2]).toContain('\t⚠ data over 1.0 MB: slow to open')
  })
})

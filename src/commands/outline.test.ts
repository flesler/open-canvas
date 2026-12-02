import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { outlineReferenceDocPath } from '../util/paths.js'
import outlineCommand, { forTests } from './outline.js'
import type { CanvasOutline, ChartData, OutlineNode, SeriesStats } from '../render/index.js'

const { formatOutline } = forTests

const opts = { file: 'demo.canvas.tsx', maxLines: 200 }

function node(partial: Partial<OutlineNode>): OutlineNode {
  return { depth: 0, page: 1, y: 0, x: 0, kind: 'div', label: '', w: 100, h: 20, ...partial }
}

function outline(partial: Partial<CanvasOutline>): CanvasOutline {
  return {
    widthPx: 1280,
    scrollHeight: 1600,
    paginate: true,
    pageHeightsPx: [900, 700],
    contentHeightsPx: [900, 700],
    nodes: [],
    nodesOmitted: 0,
    text: { overlaps: [], overlapsTotal: 0, clipped: [], clippedTotal: 0, overflow: [] },
    ...partial,
  }
}

describe('outline', () => {
  it('prints a header, one block per page, and the reference path', () => {
    const text = formatOutline(outline({
      nodes: [
        node({ kind: 'h1', label: 'Title', w: 1216, h: 30, y: 24 }),
        node({ page: 2, kind: 'table', label: 'A, B', note: '8 rows', w: 1216, h: 300, y: 20 }),
      ],
    }), opts)
    expect(text).toContain('demo.canvas.tsx · print layout 1280px wide · 2 PDF pages')
    expect(text).toContain('PAGE 1 · 900px tall (fully used)')
    expect(text).toMatch(/\+24\s+h1 "Title" {2}1216×30/)
    expect(text).toContain('PAGE 2 · 700px tall')
    expect(text).toContain('table "A, B"  1216×300 · 8 rows')
    expect(text).toContain(outlineReferenceDocPath())
  })

  it('folds a section with its heading and an untitled wrapper with its only child', () => {
    const text = formatOutline(outline({
      nodes: [
        node({ kind: 'section#intro', w: 1216, h: 200 }),
        node({ depth: 1, kind: 'h2', label: 'Intro' }),
        node({ depth: 1, kind: 'card', y: 40, w: 400, h: 75 }),
        node({ depth: 2, kind: 'stat', label: '35 — Components', y: 55 }),
        node({ depth: 1, kind: 'p', label: 'tail', y: 120 }),
      ],
    }), opts)
    expect(text).toContain('section#intro › h2 "Intro"  1216×200')
    expect(text).toContain('card › stat "35 — Components"  400×75')
    expect(text).not.toMatch(/^\s+\+0\s+h2/m)
  })

  it('shows x relative to the parent and hides padding-sized offsets', () => {
    const text = formatOutline(outline({
      nodes: [
        node({ kind: 'card', label: 'Right', x: 616, w: 600, h: 200 }),
        node({ depth: 1, kind: 'bar chart', x: 631, y: 50 }),
        node({ depth: 1, kind: 'button', label: 'Go', x: 1000, y: 150 }),
      ],
    }), opts)
    expect(text).toContain('x=616 card "Right"')
    expect(text).toMatch(/\+50\s+bar chart/)
    expect(text).toContain('x=384 button "Go"')
  })

  it('compresses identical runs and caps lines', () => {
    const repeated = Array.from({ length: 5 }, (_, i) => node({ kind: 'card', w: 600, h: 99, y: i }))
    const text = formatOutline(outline({ nodes: [...repeated, node({ kind: 'p', label: 'x' }), node({ kind: 'p', label: 'y' })] }), { ...opts, maxLines: 2 })
    expect(text).toContain('card  600×99 · ×5 in a row')
    expect(text).toContain('… 1 more block line not shown (raise --max-lines)')
  })

  it('marks slack and blank padding from --min-height', () => {
    const text = formatOutline(
      outline({ contentHeightsPx: [900, 600], nodes: [node({ kind: 'card', label: 'Loose', h: 400, slack: 120 })] }),
      { ...opts, minHeight: 'max' },
    )
    expect(text).toContain('⚠ 120px empty at the bottom')
    expect(text).toContain('PAGE 2 · 700px tall (600px content + 100px blank from --min-height max)')
    expect(text).not.toContain('PAGES ·')
  })

  it('reports a clean TEXT section when nothing is wrong', () => {
    expect(formatOutline(outline({}), opts)).toContain('TEXT · no overlapping text')
  })

  it('lists text problems with page, position, and a fix', () => {
    const text = formatOutline(outline({
      nodes: [node({ kind: 'line chart', y: 80, w: 570, h: 200, minFont: { px: 8, sample: '120ms' } })],
      text: {
        overlaps: [{ page: 1, y: 73, a: 'First', b: 'Second', w: 67, h: 18 }],
        overlapsTotal: 3,
        clipped: [{ page: 2, y: 10, text: '0.41 GB', px: 6 }],
        clippedTotal: 1,
        overflow: [{ page: 1, y: 126, label: 'div "Long"', px: 265, scrolls: false }],
      },
    }), opts)
    expect(text).toContain('TEXT · 6 problems to fix before exporting')
    expect(text).toMatch(/page 1 \+73\s+"First" overlaps "Second" by 67×18px/)
    expect(text).toContain('… 2 more overlapping pairs')
    expect(text).toContain('SVG label cut off by 6px at the edge of its box: "0.41 GB"')
    expect(text).toContain('content 265px wider than its box (the rest is clipped): div "Long"')
    expect(text).toContain('8px text like "120ms" in line chart 570×200')
    expect(text).toContain('showValues={false}')
    expect(text).toContain('smallest text 8px ⚠')
  })

  it('suggests --min-height max with its cost when pages differ', () => {
    const text = formatOutline(outline({}), opts)
    expect(text).toContain('PAGES · content is 700–900px per page. --min-height max makes every page 900px (+200px blank, 11% of the PDF)')
  })

  it('suggests page breaks for one tall page', () => {
    const text = formatOutline(outline({ pageHeightsPx: [3000], contentHeightsPx: [3000] }), opts)
    expect(text).toContain('1 PDF page')
    expect(text).toContain('breakBefore: "page"')
  })

  it('names scoped selectors', () => {
    const text = formatOutline(outline({}), { ...opts, selectors: ['#section-charts', 'section:nth-of-type(2)'] })
    expect(text).toContain('Subset · --selector #section-charts · section:nth-of-type(2)')
  })

  it('labels a --page subset with the real page number', () => {
    const text = formatOutline(outline({
      pageHeightsPx: [3000],
      contentHeightsPx: [3000],
      nodes: [node({ kind: 'h2', label: 'Second' })],
      text: { overlaps: [{ page: 1, y: 5, a: 'A', b: 'B', w: 1, h: 1 }], overlapsTotal: 1, clipped: [], clippedTotal: 0, overflow: [] },
    }), { ...opts, page: 2, selectors: ['#x'] })
    expect(text).toContain('PDF page 2 only')
    expect(text).toContain('Subset · --page 2 · --selector #x')
    expect(text).toContain('PAGE 2 · 3000px tall')
    expect(text).toMatch(/page 2 \+5\s+"A" overlaps "B"/)
    expect(text).not.toContain('PAGE 1')
    expect(text).not.toContain('PAGES ·')
  })

  it('lists deduplicated console errors and warnings', () => {
    const text = formatOutline({
      ...outline({}),
      console: [
        { type: 'error', text: 'Each child in a list should have a unique "key" prop.', count: 3 },
        { type: 'warning', text: 'deprecated', count: 1 },
      ],
    }, opts)
    expect(text).toContain('CONSOLE · 4 error/warning messages')
    expect(text).toContain('  error ×3: Each child in a list should have a unique "key" prop.')
    expect(text).toContain('  warning: deprecated')
  })

  const series = (partial: Partial<SeriesStats>): SeriesStats => ({ name: 'A', count: 3, min: 1, max: 9, nulls: 0, nans: 0, undefs: 0, others: 0, ...partial })
  const chart = (partial: Partial<ChartData>): ChartData => ({ page: 1, y: 40, kind: 'bar chart', label: 'Deploys', categories: 3, series: [series({})], ...partial })

  it('summarizes chart data with ranges and no warnings when sane', () => {
    const text = formatOutline(outline({ charts: [chart({ series: [series({}), series({ name: 'B', min: 2, max: 2 })] })] }), opts)
    expect(text).toContain('DATA · 1 chart (values from props: min–max per series)')
    expect(text).toMatch(/page 1 \+40\s+bar chart "Deploys" · 3 categories · A 1–9 · B flat 2/)
    expect(text).not.toMatch(/DATA[^\n]*warning/)
  })

  it('warns about bad values, zeros, one category, and mixed scales', () => {
    const text = formatOutline(outline({
      charts: [
        chart({ series: [series({ nans: 1, nulls: 2 }), series({ name: 'Z', min: 0, max: 0 })] }),
        chart({ kind: 'line chart', label: '', categories: 1, series: [series({ count: 1, min: 5, max: 5 })] }),
        chart({ series: [series({ name: 'Minutes', max: 1200 }), series({ name: 'Orders', max: 30 })] }),
        chart({ series: [series({ count: 2, others: 2, otherSample: '"12"', min: undefined, max: undefined })] }),
      ],
    }), opts)
    expect(text).toContain('DATA · 4 charts (values from props: min–max per series) · 6 warnings')
    expect(text).toContain('⚠ "A" has 1 NaN, 2 null of 3 values')
    expect(text).toContain('⚠ "Z" is all zeros')
    expect(text).toContain('⚠ one category only')
    expect(text).toContain('⚠ series differ 40× in scale ("Minutes" up to 1200, "Orders" up to 30)')
    expect(text).toContain('⚠ "A" has 2 non-number values like "12"')
    expect(text).toContain('⚠ "A" has 2 values for 3 categories')
    expect(text).toContain('A no numbers')
  })

  it('does not compare scales or category counts for pie slices', () => {
    const text = formatOutline(outline({
      charts: [chart({ kind: 'donut chart', categories: 2, series: [series({ name: '', count: 2, min: 1, max: 500 })] })],
    }), opts)
    expect(text).toContain('donut chart "Deploys" · 2 slices · 1–500')
    expect(text).not.toContain('⚠')
  })

  it('compares scales per value axis and counts scatter points without category alignment', () => {
    const text = formatOutline(outline({
      charts: [
        chart({ kind: 'line chart', series: [series({ name: 'Latency', max: 300 }), series({ name: 'Deploys', max: 12, axis: 'right' })] }),
        chart({ kind: 'scatter chart', categories: 5, series: [series({ name: 'S', count: 3 }), series({ name: 'T', count: 2 })] }),
      ],
    }), opts)
    expect(text).toContain('line chart "Deploys" · 3 categories · Latency 1–300 · Deploys 1–12 (right axis)')
    expect(text).toContain('scatter chart "Deploys" · 5 points · S 1–9 · T 1–9')
    expect(text).not.toContain('⚠')
  })

  const textLines = [
    { page: 1, text: 'Report' },
    { page: 1, text: 'Signups rose to 4.6 per 1,000 visits.' },
    { page: 2, text: 'Pro | 40 min' },
  ]

  it('prints text per page instead of blocks with --text, and where the snapshot went', () => {
    const text = formatOutline(outline({ textLines, nodes: [node({ kind: 'h1', label: 'Report' })] }), { ...opts, snapshot: 'out/demo.outline.txt' })
    expect(text).toContain('Text: visible text per page in reading order')
    expect(text).toContain('PAGE 1 · 900px tall (fully used)\n  Report\n  Signups rose to 4.6 per 1,000 visits.\n')
    expect(text).toContain('PAGE 2 · 700px tall (fully used)\n  Pro | 40 min')
    expect(text).not.toContain('h1 "Report"')
    expect(text).not.toContain('TEXT CHANGES')
    expect(text).toContain('SNAPSHOT · text saved to out/demo.outline.txt')
  })

  it('lists changed text lines since the last snapshot first', () => {
    const previous = [
      { page: 1, text: 'Report' },
      { page: 1, text: 'Signups rose to 6.4 per 1,000 visits.' },
      { page: 2, text: 'Removed line' },
      { page: 2, text: 'Pro | 40 min' },
    ]
    const text = formatOutline(outline({ textLines }), { ...opts, snapshot: 'out/demo.outline.txt', previous })
    expect(text).toContain([
      'TEXT CHANGES since last run · -2 +1 lines (vs out/demo.outline.txt); check numbers the prose quotes',
      '  page 1   - Signups rose to 6.4 per 1,000 visits.',
      '  page 2   - Removed line',
      '  page 1   + Signups rose to 4.6 per 1,000 visits.',
    ].join('\n'))
    expect(text.indexOf('TEXT CHANGES')).toBeLessThan(text.indexOf('PAGE 1'))
    expect(formatOutline(outline({ textLines }), { ...opts, snapshot: 's.txt', previous: textLines })).toContain('TEXT CHANGES since last run · none')
  })

  it('does not save a snapshot for a subset', () => {
    const text = formatOutline(outline({ textLines }), { ...opts, page: 2 })
    expect(text).toContain('SNAPSHOT · not saved under --page/--selector')
  })

  it('diffs text lines ignoring page moves and round-trips snapshots', () => {
    const { diffTextLines, parseTextSnapshot, serializeTextSnapshot } = forTests
    const moved = textLines.map(l => ({ ...l, page: l.page + 1 }))
    expect(diffTextLines(textLines, moved)).toEqual([])
    expect(diffTextLines([], textLines).map(c => c.sign)).toEqual(['+', '+', '+'])
    expect(parseTextSnapshot(serializeTextSnapshot(textLines))).toEqual(textLines)
    expect(serializeTextSnapshot(textLines)).toBe('PAGE 1\nReport\nSignups rose to 4.6 per 1,000 visits.\nPAGE 2\nPro | 40 min\n')
  })

  it('reports staged HTML size and the share from data imports', () => {
    const text = formatOutline(outline({}), { ...opts, size: { htmlBytes: 1_300_000, data: [{ file: 'data/viz.json', bytes: 42_000 }] } })
    expect(text).toContain('SIZE · staged HTML 1.3 MB (React development build, ~0.3 MB more than generate\'s) · data imports 42 kB (3%): data/viz.json 42 kB')
    expect(text).not.toMatch(/SIZE[^\n]*\n {2}⚠/)
    expect(formatOutline(outline({}), { ...opts, size: { htmlBytes: 900_000, data: [] } })).toContain('SIZE · staged HTML 900 kB (React development build, ~0.3 MB more than generate\'s) · no data imports')
  })

  it('warns when data dominates the HTML or passes 1 MB', () => {
    const data = [
      { file: 'data/a.jsonl', bytes: 1_500_000 },
      ...['b', 'c', 'd', 'e'].map(f => ({ file: `data/${f}.csv`, bytes: 10 })),
    ]
    const text = formatOutline(outline({}), { ...opts, size: { htmlBytes: 2_800_000, data } })
    expect(text).toContain('data imports 1.5 MB (54%): data/a.jsonl 1.5 MB, data/b.csv 10 B, data/c.csv 10 B, data/d.csv 10 B, +1 more')
    expect(text).toContain('  ⚠ data is over half the HTML')
    expect(text).toContain('  ⚠ data imports over 1.0 MB on top of the ~1 MB runtime')
  })

  it('reports a clean console', () => {
    expect(formatOutline({ ...outline({}), console: [] }, opts)).toContain('CONSOLE · no errors or warnings')
  })

  it('outlines a canvas in a folder without React installed', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-outline-'))
    const canvas = path.join(dir, 'bare.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { H1, Stack } from 'cursor/canvas'
export default function Bare() {
  return <Stack><H1>Outside the repo</H1></Stack>
}
`,
    )
    const text = await outlineCommand.run(outlineCommand.input.parse({ canvas }))
    expect(text).toContain('h1 "Outside the repo"')
  }, 30_000)
})

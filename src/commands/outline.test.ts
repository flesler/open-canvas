import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { outlineReferenceDocPath } from '../util/paths.js'
import outlineCommand, { forTests } from './outline.js'
import type { CanvasOutline, ChartData, OutlineNode, SeriesStats } from '../render/index.js'
import type { InspectResult } from '../render/inspectEval.js'

const { formatOutline, formatInspect } = forTests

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
  it('prints the gap between stacked blocks at the same depth', () => {
    const text = formatOutline(outline({
      nodes: [
        node({ kind: 'div', label: 'Header', y: 24, h: 80, w: 800 }),
        node({ kind: 'div', label: 'Body', y: 120, h: 40, w: 800 }),
      ],
    }), opts)
    expect(text).toContain('div "Body"  800×40 · gap 16')
  })

  it('does not print a gap that crosses a shallower block', () => {
    const text = formatOutline(outline({
      nodes: [
        node({ kind: 'div', label: 'A', y: 0, h: 40 }),
        node({ depth: 1, kind: 'p', label: 'inside', y: 10, h: 20 }),
        node({ kind: 'div', label: 'B', y: 80, h: 40 }),
        node({ depth: 1, kind: 'p', label: 'next', y: 90, h: 20 }),
      ],
    }), opts)
    expect(text).toContain('div "B"  100×40 · gap 40')
    expect(text).not.toMatch(/p "next".*gap/)
  })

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

  it('suggests --min-height max with its cost when pages differ', () => {
    const text = formatOutline(outline({}), opts)
    expect(text).toContain('PAGES · content is 700–900px per page. --min-height max makes every page 900px (+200px blank, 11% of the PDF)')
  })

  it('names the tallest page and its last top-level block when pages are over 1.5x apart', () => {
    const text = formatOutline(outline({
      pageHeightsPx: [1400, 800],
      contentHeightsPx: [1400, 800],
      nodes: [
        node({ kind: 'section', h: 1400 }),
        node({ depth: 1, kind: 'h2', label: 'Plan', y: 0, h: 40 }),
        node({ depth: 1, kind: 'table', label: 'Owner, Step', y: 900, h: 420 }),
        node({ depth: 2, kind: 'td', y: 1300, h: 20 }),
        node({ page: 2, kind: 'h2', label: 'Method' }),
      ],
    }), opts)
    expect(text).toContain('⚠ page 1 (1400px) is over 1.5x page 2 (800px); its last block is table "Owner, Step" at +900, 420px: move it to the next page or split the page.')
    expect(formatOutline(outline({}), opts)).not.toContain('is over 1.5x')
  })

  it('prints only matching text lines with --grep', () => {
    const text = formatOutline(outline({ textLines }), { ...opts, grep: { patterns: ['1,000'], fixedStrings: true } })
    expect(text).toContain('Grep: p<page>:<line>')
    expect(text).toContain('\n\np1:2: Signups rose to 4.6 per 1,000 visits.\n1 matching line')
    expect(text).not.toContain('PAGE 1')
    expect(formatOutline(outline({ textLines }), { ...opts, grep: { patterns: ['nope'] } })).toMatch(/no lines match "nope"$/)
  })

  it('lists links per page with ⚠ fixes, keeping #anchors quiet in a subset', () => {
    const links = [
      { page: 1, y: 10, text: 'Plan', href: '#plan' },
      { page: 2, y: 30, text: 'Spec', href: '#gone', problem: 'anchor' as const },
      { page: 2, y: 50, text: 'Docs', href: 'docs/a.md', problem: 'relative' as const },
      { page: 2, y: 70, text: 'Run', href: 'javascript:throw new Error(\'React has blocked a javascript: URL\')', problem: 'javascript' as const },
    ]
    const text = formatOutline(outline({ links }), { ...opts, links: true })
    expect(text).toContain('PAGE 1 · 1 link\n  +10    "Plan" → #plan\n')
    expect(text).toContain('"Spec" → #gone  ⚠ no element has this id')
    expect(text).toContain('"Docs" → docs/a.md  ⚠ relative path')
    expect(text).toContain('"Run" → javascript:…  ⚠ javascript: URL')
    const subset = formatOutline(outline({ links }), { ...opts, links: true, selectors: ['#x'] })
    expect(subset).toContain('"Spec" → #gone\n')
    expect(formatOutline(outline({}), { ...opts, links: true })).toContain('No links.')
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
    }), { ...opts, page: 2, selectors: ['#x'] })
    expect(text).toContain('PDF page 2 only')
    expect(text).toContain('Subset · --page 2 · --selector #x')
    expect(text).toContain('PAGE 2 · 3000px tall')
    expect(text).not.toContain('PAGE 1')
    expect(text).not.toContain('PAGES ·')
  })

  const series = (partial: Partial<SeriesStats>): SeriesStats => ({ name: 'A', count: 3, min: 1, max: 9, nulls: 0, nans: 0, undefs: 0, others: 0, ...partial })
  const chart = (partial: Partial<ChartData>): ChartData => ({ page: 1, y: 40, x: 0, w: 600, kind: 'bar chart', label: 'Deploys', categories: 3, series: [series({})], ...partial })

  it('prints chart DATA and its ⚠ marks under the chart block', () => {
    const text = formatOutline(outline({
      nodes: [
        node({ kind: 'card', label: 'Deploys', w: 600, h: 300, y: 20 }),
        node({ depth: 1, kind: 'bar chart', label: 'A, Z', y: 42, x: 16, w: 570, h: 240 }),
      ],
      charts: [chart({ series: [series({}), series({ name: 'Z', min: 0, max: 0 })] })],
    }), opts)
    expect(text).toContain([
      '    +42    bar chart "A, Z"  570×240',
      '           DATA · 3 categories · A 1–9 · Z flat 0',
      '           ⚠ "Z" is all zeros: empty filter, wrong field or unit?',
    ].join('\n'))
    expect(text).not.toContain('without a block')
  })

  it('matches side-by-side charts by x and keeps identical chart blocks apart', () => {
    const text = formatOutline(outline({
      nodes: [
        node({ kind: 'line chart', y: 40, x: 0, w: 600, h: 240 }),
        node({ kind: 'line chart', y: 40, x: 616, w: 600, h: 240 }),
      ],
      charts: [
        chart({ kind: 'line chart', x: 616, series: [series({ name: 'Right' })] }),
        chart({ kind: 'line chart', x: 0, series: [series({ name: 'Left' })] }),
      ],
    }), opts)
    expect(text).not.toContain('×2 in a row')
    expect(text.indexOf('Left 1–9')).toBeLessThan(text.indexOf('x=616 line chart'))
    expect(text.indexOf('x=616 line chart')).toBeLessThan(text.indexOf('Right 1–9'))
  })

  it('places a pie centered inside its full-width host', () => {
    const text = formatOutline(outline({
      nodes: [node({ kind: 'pie chart', y: 40, x: 727, w: 170, h: 170 })],
      charts: [chart({ kind: 'donut chart', x: 616, w: 392, categories: 2, series: [series({ name: '', count: 2 })] })],
    }), opts)
    expect(text).toMatch(/x=727 pie chart {2}170×170\n\s+DATA · 2 slices · 1–9/)
  })

  it('lists charts with no block at their position after the pages', () => {
    const text = formatOutline(outline({ charts: [chart({ kind: 'donut chart', categories: 2, series: [series({ name: '', count: 2, min: 1, max: 500 })] })] }), opts)
    expect(text).toMatch(/DATA · charts without a block above\n {2}page 1 \+40\s+donut chart "Deploys" · 2 slices · 1–500/)
  })

  const textLines = [
    { page: 1, text: 'Report' },
    { page: 1, text: 'Signups rose to 4.6 per 1,000 visits.' },
    { page: 2, text: 'Pro | 40 min' },
  ]

  it('prints text per page instead of blocks with --text', () => {
    const text = formatOutline(outline({ textLines, nodes: [node({ kind: 'h1', label: 'Report' })], charts: [chart({})] }), opts)
    expect(text).toContain('Text: visible text per page in reading order')
    expect(text).toContain('PAGE 1 · 900px tall (fully used)\n  Report\n  Signups rose to 4.6 per 1,000 visits.\n')
    expect(text).toContain('PAGE 2 · 700px tall (fully used)\n  Pro | 40 min')
    expect(text).not.toContain('h1 "Report"')
    expect(text).not.toContain('DATA ·')
  })

  it('leaves problems and the verdict to check', () => {
    const text = formatOutline(outline({
      text: { overlaps: [{ page: 1, y: 5, a: 'A', b: 'B', w: 1, h: 1 }], overlapsTotal: 1, clipped: [], clippedTotal: 0, overflow: [] },
    }), opts)
    expect(text).not.toMatch(/^(TEXT|SIZE|CONSOLE|TEXT CHANGES|SNAPSHOT) ·/m)
  })

  it('outlines a canvas in a folder without React installed', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-outline-'))
    const canvas = path.join(dir, 'bare.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { BarChart, Grid, H1, Stack } from 'cursor/canvas'
export default function Bare() {
  return (
    <Stack>
      <H1>Outside the repo</H1>
      <Grid columns={2} gap={16}>
        <BarChart categories={['a', 'b']} series={[{ name: 'Left', data: [1, 2] }]} />
        <BarChart categories={['a', 'b']} series={[{ name: 'Right', data: [0, 0] }]} />
      </Grid>
    </Stack>
  )
}
`,
    )
    const text = await outlineCommand.run(outlineCommand.input.parse({ canvas }))
    expect(text).toContain('h1 "Outside the repo"')
    expect(text).toMatch(/bar chart[^\n]*\n\s+DATA · 2 categories · Left 1–2\n/)
    expect(text).toMatch(/x=\d+ bar chart[^\n]*\n\s+DATA · 2 categories · Right flat 0\n\s+⚠ "Right" is all zeros/)
    expect(text).not.toContain('without a block')
  }, 30_000)

  it('prints pairwise inspect deltas from the first match', () => {
    const result: InspectResult = {
      widthPx: 1280,
      contentLeft: 32,
      matches: [],
      omitted: 0,
      pairs: [{
        a: 'h1 "Title"',
        b: 'svg "Logo"',
        top: 0,
        capTop: 0,
        baseline: 0.1,
        vCenter: -0.4,
        bottom: 0.1,
        left: 100,
        right: 0,
        hCenter: 50,
      }],
    }
    const text = formatInspect(result, { file: 'x.canvas.tsx', selectors: ['h1', 'svg'] })
    expect(text).toContain('cap-top Δ0.0')
    expect(text).toContain('baseline Δ0.1')
    expect(text).toContain('h1 "Title" ↔ svg "Logo"')
  })

  it('prints text ink for one match and hides it for several unless --ink', () => {
    const box = { page: 1, top: 24, left: 0, width: 100, height: 40, parentDx: 0, parentDy: 0, padding: '0px', margin: '0px' }
    const text = {
      font: '16px sans-serif',
      sizePx: 16,
      weight: '400',
      lineHeight: '24px',
      letterSpacing: 'normal',
      lines: [{ lineTop: 24, lineBottom: 48, capTop: 28, xHeightTop: 30, baseline: 44, descenderBottom: 48 }],
    }
    const one = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [],
      matches: [{ selector: 'h1', label: 'h1 "Title"', box, text }],
    }, { file: 'x.canvas.tsx', selectors: ['h1'] })
    expect(one).toContain('cap 28.0')
    const many = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [],
      matches: [
        { selector: 'div', label: 'div "A"', box, text },
        { selector: 'div', label: 'div "B"', box: { ...box, top: 80 }, text },
      ],
    }, { file: 'x.canvas.tsx', selectors: ['div'] })
    expect(many).not.toContain('cap ')
    expect(many).toContain('--ink')
    const ink = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [],
      matches: [
        { selector: 'div', label: 'div "A"', box, text },
        { selector: 'div', label: 'div "B"', box: { ...box, top: 80 }, text },
      ],
    }, { file: 'x.canvas.tsx', selectors: ['div'], ink: true })
    expect(ink).toContain('cap 28.0')
  })

  it('prints a selector once and one line per match', () => {
    const box = { page: 1, top: 24, left: 0, width: 100, height: 40, parentDx: 0, parentDy: 0, padding: '0px', margin: '0px' }
    const text = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [],
      matches: [
        { selector: 'body > div > *', label: 'div "A"', box },
        { selector: 'body > div > *', label: 'div "B"', box: { ...box, top: 80, height: 50 } },
      ],
    }, { file: 'x.canvas.tsx', selectors: ['body > div > *'] })
    expect(text).toContain('body > div > * · 2 matches')
    expect(text).toContain('1  div "A"  top 24.0  h 40.0')
    expect(text).toContain('2  div "B"  top 80.0  h 50.0')
    expect(text.match(/body > div > \*/g)).toHaveLength(1)
    expect(text).not.toContain('Scope')
  })

  it('prints neighbor gaps for one sibling column and skips pairs', () => {
    const box = { page: 1, top: 0, left: 0, width: 200, height: 40, parentDx: 0, parentDy: 0, padding: '0px', margin: '0px' }
    const match = (top: number, height: number) => ({
      selector: 'div',
      label: `div "${top}"`,
      parent: 1,
      box: { ...box, top, height },
    })
    const text = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [{ a: 'div "24"', b: 'div "120"', top: 96, vCenter: 0, bottom: 0, left: 0, right: 0, hCenter: 0 }],
      matches: [match(24, 80), match(120, 40), match(176, 40)],
    }, { file: 'x.canvas.tsx', selectors: ['div'] })
    expect(text).toContain('2  div "120"  top 120.0  h 40.0  gap 16.0')
    expect(text).toContain('gaps down: 16.0 · 16.0 · even')
    expect(text).not.toContain('Pairs')
    expect(text).not.toMatch(/pairs/i)
  })

  it('keeps pairs when matches are not one sibling column or row', () => {
    const box = { page: 1, top: 10, left: 0, width: 40, height: 20, parentDx: 0, parentDy: 0, padding: '0px', margin: '0px' }
    const text = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [{ a: 'h1 "A"', b: 'h1 "B"', top: 80, vCenter: 0, bottom: 0, left: 40, right: 0, hCenter: 0 }],
      matches: [
        { selector: 'h1', label: 'h1 "A"', parent: 1, box },
        { selector: 'h1', label: 'h1 "B"', parent: 2, box: { ...box, top: 90, left: 80 } },
      ],
    }, { file: 'x.canvas.tsx', selectors: ['h1'] })
    expect(text).toContain('Pairs · first match vs each other')
    expect(text).not.toContain('gaps down')
  })

  it('treats vertically centered siblings as a row and prints left and w', () => {
    const box = { page: 1, top: 10, left: 0, width: 40, height: 20, parentDx: 0, parentDy: 0, padding: '0px', margin: '0px' }
    const match = (label: string, left: number, top: number, width: number, height: number) => ({
      selector: 'span',
      label,
      parent: 1,
      box: { ...box, left, top, width, height },
    })
    const text = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [],
      matches: [
        match('span "Label"', 0, 10, 48, 20),
        match('span "Bar"', 58, 14, 120, 12),
        match('span "42"', 188, 10, 24, 20),
      ],
    }, { file: 'x.canvas.tsx', selectors: ['span'] })
    expect(text).toContain('1  span "Label"  left 0.0  w 48.0')
    expect(text).toContain('2  span "Bar"  left 58.0  w 120.0  gap 10.0')
    expect(text).toContain('gaps across: 10.0 · 10.0 · even')
    expect(text).toContain('left and w are the border box')
    expect(text).not.toContain(' top ')
  })

  it('collapses identical ink lines', () => {
    const box = { page: 1, top: 24, left: 0, width: 200, height: 30, parentDx: 0, parentDy: 0, padding: '0px', margin: '0px' }
    const line = { lineTop: 24, lineBottom: 48, capTop: 28, xHeightTop: 30, baseline: 44, descenderBottom: 48 }
    const text = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [],
      matches: [{
        selector: 'h1',
        label: 'h1 "Title"',
        box,
        text: {
          font: '16px sans-serif',
          sizePx: 16,
          weight: '400',
          lineHeight: '24px',
          letterSpacing: 'normal',
          lines: [line, line, line],
        },
      }],
    }, { file: 'x.canvas.tsx', selectors: ['h1'] })
    expect(text).toContain('cap 28.0 x-height 30.0 baseline 44.0 desc 48.0 · ×3')
    expect(text.match(/baseline 44.0/g)).toHaveLength(1)
  })

  it('treats a 0.5px gap spread as even and skips the verdict for one gap', () => {
    const box = { page: 1, top: 0, left: 0, width: 200, height: 40, parentDx: 0, parentDy: 0, padding: '0px', margin: '0px' }
    const match = (selector: string, parent: number, top: number, height: number) => ({
      selector,
      label: `${selector} "${top}"`,
      parent,
      box: { ...box, top, height },
    })
    const even = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [],
      matches: [match('div', 1, 0, 40), match('div', 1, 63.9, 40), match('div', 1, 128, 40)],
    }, { file: 'x.canvas.tsx', selectors: ['div'] })
    expect(even).toContain('gaps down: 23.9 · 24.1 · even')
    const one = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [],
      matches: [match('div', 1, 0, 40), match('div', 1, 50, 40)],
    }, { file: 'x.canvas.tsx', selectors: ['div'] })
    expect(one).toContain('gaps down: 10.0')
    expect(one).not.toContain('even')
    const uneven = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [],
      matches: [match('div', 1, 0, 40), match('div', 1, 64.6, 40), match('div', 1, 128, 40)],
    }, { file: 'x.canvas.tsx', selectors: ['div'] })
    expect(uneven).toContain('not even')
  })

  it('prints neighbor gaps for each selector and skips pairs', () => {
    const box = { page: 1, top: 0, left: 0, width: 100, height: 20, parentDx: 0, parentDy: 0, padding: '0px', margin: '0px' }
    const match = (selector: string, parent: number, top: number) => ({
      selector,
      label: `${selector} "${top}"`,
      parent,
      box: { ...box, top },
    })
    const text = formatInspect({
      widthPx: 960,
      contentLeft: 0,
      omitted: 0,
      pairs: [
        { a: 'section "0"', b: 'section "40"', top: 40, vCenter: 0, bottom: 0, left: 0, right: 0, hCenter: 0 },
        { a: 'section "0"', b: 'card "200"', top: 200, vCenter: 0, bottom: 0, left: 0, right: 0, hCenter: 0 },
      ],
      matches: [
        match('section', 1, 0),
        match('section', 1, 44),
        match('card', 2, 200),
        match('card', 2, 230),
      ],
    }, { file: 'x.canvas.tsx', selectors: ['section', 'card'] })
    expect(text).toContain('gaps down: 24.0')
    expect(text).toContain('gaps down: 10.0')
    expect(text).not.toContain('Pairs')
  })
})

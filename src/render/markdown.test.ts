import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import generateCommand from '../commands/generate.js'
import { pathInPkg } from '../util/paths.js'
import { renderMarkdown, type MarkdownChart, type MarkdownPiece } from './markdown.js'
import { runTestCases, toModule } from '../test/utils.test.js'

describe(toModule(__filename), () => {
  runTestCases(chartMarkdown, [
    {
      desc: 'series table',
      input: ['Latency', { type: 'line', categories: ['Mon', 'Tue'], series: [{ name: 'p50', data: [10, 12] }] } satisfies MarkdownChart],
      expected: '**Latency** — line chart\n\n|category|Mon|Tue|\n|---|---|---|\n|p50|10|12|',
    },
    {
      desc: 'tall when categories would be a long header',
      input: ['Daily', {
        type: 'line',
        categories: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9'],
        series: [{ name: 'n', data: [1, 2, 3, 4, 5, 6, 7, 8, 9] }],
      } satisfies MarkdownChart],
      expected: '**Daily** — line chart\n\n|category|n|\n|---|---|\n|d1|1|\n|d2|2|\n|d3|3|\n|d4|4|\n|d5|5|\n|d6|6|\n|d7|7|\n|d8|8|\n|d9|9|',
    },
    {
      desc: 'names a non-default axis',
      input: ['Load', {
        type: 'line',
        categories: ['Mon'],
        series: [{ name: 'rss', data: [1], axis: 'right' }, { name: 'cpu', data: [2] }],
      } satisfies MarkdownChart],
      expected: '**Load** — line chart\n\n|category|Mon|\n|---|---|\n|rss (right)|1|\n|cpu|2|',
    },
    {
      desc: 'pie slices',
      input: ['Outcomes', { type: 'pie', flags: { donut: true }, data: [{ label: 'Passing', value: 68 }] } satisfies MarkdownChart, 'Passing 75%'],
      expected: '**Outcomes** — donut chart\nPassing 75%\n\n|label|value|\n|---|---|\n|Passing|68|\n|Total|68|',
    },
  ])

  it('keeps a reference label and drops a legend the table already names', () => {
    const md = renderMarkdown([{
      page: 1,
      y: 0,
      chart: {
        title: 'Uptime',
        rec: { type: 'line', categories: ['Mon'], series: [{ name: 'uptime %', data: [99] }] },
        shown: 'uptime %',
        guides: 'SLO',
      },
    }])
    expect(md).toBe('**Uptime** — line chart\nSLO\n\n|category|Mon|\n|---|---|\n|uptime %|99|\n')
  })

  it('states a reference value once when its label already names it', () => {
    const rec = (label: string) => ({ type: 'bar', categories: ['a'], series: [{ name: 'n', data: [1] }], guides: [{ label, value: 155 }] }) satisfies MarkdownChart
    expect(chartMarkdown('Demand', rec('busy-day demand, 155')).split('\n')[1]).toBe('busy-day demand, 155')
    expect(chartMarkdown('Demand', rec('target 1550')).split('\n')[1]).toBe('target 1550 155')
  })

  it('keeps a unit the caption only spells out in a word', () => {
    const noted = renderMarkdown([{
      page: 1,
      y: 0,
      chart: {
        title: 'Duration',
        rec: { type: 'line', categories: ['Mon'], series: [{ name: 'n', data: [1] }], suffix: 's' },
        note: 'Y: seconds',
      },
    }])
    expect(noted).toContain('unit s')
  })

  it('wraps a long chart legend the way other dot rows wrap', () => {
    const shown = Array.from({ length: 13 }, (_, i) => `L${i}`).join(' · ')
    const lines = chartMarkdown('Latency', {
      type: 'line',
      categories: ['Mon'],
      series: [{ name: 'p50', data: [1] }],
    }, shown).split('\n')
    expect(lines[1]).toBe(Array.from({ length: 12 }, (_, i) => `L${i}`).join(' · '))
    expect(lines[2]).toBe('L12')
  })

  it('keeps short blocks that share a row on one line', () => {
    const pieces: MarkdownPiece[] = [
      { page: 1, y: 0, markdown: '# Report' },
      { page: 1, y: 4, markdown: 'Synthetic metrics' },
      { page: 1, y: 40, markdown: '1 — Author — Write it.' },
      { page: 1, y: 44, markdown: '2 — Alias — Redirect it.' },
    ]
    expect(renderMarkdown(pieces)).toBe('# Report · Synthetic metrics\n\n1 — Author — Write it. · 2 — Alias — Redirect it.\n')
  })

  it('joins stats that share a row and marks later pages', () => {
    const pieces: MarkdownPiece[] = [
      { page: 1, y: 10, markdown: '# Report' },
      { page: 1, y: 40, join: 'stat', markdown: '**35** Components' },
      { page: 1, y: 42, join: 'stat', markdown: '**3** Hooks' },
      { page: 2, y: 8, markdown: '## Later' },
    ]
    expect(renderMarkdown(pieces)).toBe('<!-- page:1 -->\n\n# Report\n\n**35** Components · **3** Hooks\n\n\n<!-- page:2 -->\n\n## Later\n')
  })

  it('folds a kicker into the heading beside it, joins list marks, and drops lone separators', () => {
    const pieces: MarkdownPiece[] = [
      { page: 1, y: 0, markdown: 'PART 1 · FOR REVIEWERS' },
      { page: 1, y: 6, markdown: '## Why orders run late' },
      { page: 1, y: 60, markdown: 'Body copy right above a heading' },
      { page: 1, y: 70, markdown: '### Not a kicker' },
      { page: 1, y: 120, markdown: '1.' },
      { page: 1, y: 121, markdown: 'Ship it alone?' },
      { page: 1, y: 160, markdown: 'Plan' },
      { page: 1, y: 160, markdown: '·' },
      { page: 1, y: 160, markdown: 'Method' },
      { page: 1, y: 160, markdown: '-' },
    ]
    expect(renderMarkdown(pieces)).toBe('## PART 1 · FOR REVIEWERS · Why orders run late\n\nBody copy right above a heading\n\n### Not a kicker\n\n1. Ship it alone?\n\nPlan · Method · -\n')
  })

  it('breaks a long dot-separated row so each line stays scannable', () => {
    const parts = Array.from({ length: 13 }, (_, i) => `n${i}`)
    const md = renderMarkdown([{ page: 1, y: 0, markdown: parts.join(' · ') }])
    expect(md).toBe(`${parts.slice(0, 12).join(' · ')}\n${parts.slice(12).join(' · ')}\n`)
  })

  it('does not merge a same-row piece that already looks like tick or legend soup', () => {
    const ticks = Array.from({ length: 7 }, (_, i) => `${i * 5}%`).join(' · ')
    const md = renderMarkdown([
      { page: 1, y: 0, markdown: 'Chart title' },
      { page: 1, y: 4, markdown: ticks },
    ])
    expect(md).toBe('Chart title\n\n' + `${ticks}\n`)
  })

  it('keeps long side-by-side paragraphs apart and limits each item, not the joined row', () => {
    const long = 'x'.repeat(120)
    const items = Array.from({ length: 6 }, (_, i): MarkdownPiece => ({ page: 1, y: 0, markdown: `Part ${i} · Section name` }))
    expect(renderMarkdown([{ page: 1, y: 0, markdown: long }, { page: 1, y: 0, markdown: long }])).toBe(`${long}\n\n${long}\n`)
    expect(renderMarkdown(items).trim().split('\n')).toHaveLength(1)
  })

  it('names an untitled chart on its caption', () => {
    const rec: MarkdownChart = { type: 'bar', categories: ['a'], series: [{ name: 'n', data: [1] }] }
    expect(renderMarkdown([{ page: 1, y: 0, chart: { title: '', rec, note: 'Weeks start on Monday.' } }]).split('\n')[0]).toBe('Weeks start on Monday. (bar chart)')
  })

  it('emits tables the markdown compactor would leave unchanged', () => {
    const padded = '|  | Mon | Tue |\n| --- | --- | --- |\n| p50 | 10 | 12 |\n'
    expect(compactMarkdown(padded)).toBe('||Mon|Tue|\n|---|---|---|\n|p50|10|12|\n')
    const chart = `${chartMarkdown('Latency', { type: 'line', categories: ['Mon'], series: [{ name: 'p50', data: [1] }] })}\n`
    expect(compactMarkdown(chart)).toBe(chart)
    const fenced = '```\n|  | keep |\n```\n'
    expect(compactMarkdown(fenced)).toBe(fenced)
  })

  it('showcase md is already compact', async () => {
    // Vite's single-file build duplicates scripts when NODE_ENV=test, so the page never mounts.
    const prev = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-md-'))
    try {
      await generateCommand.run(generateCommand.input.parse({
        canvas: pathInPkg('example', 'showcase.canvas.tsx'),
        formats: ['md'],
        out,
        quiet: true,
      }))
      const md = fs.readFileSync(path.join(out, 'showcase.md'), 'utf8')
      expect(md.length).toBeGreaterThan(1000)
      expect(compactMarkdown(md)).toBe(md)
    } finally {
      if (prev === undefined) {
        delete process.env.NODE_ENV
      } else {
        process.env.NODE_ENV = prev
      }
    }
  }, 90_000)

  it('keeps links, a whole-card link, and text typed next to child elements', async () => {
    const prev = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-md-links-'))
    const canvas = path.join(dir, 'links.canvas.tsx')
    fs.writeFileSync(canvas, `import { Stack, Table, Text } from 'cursor/canvas'
export default function Links() {
  return (
    <Stack gap={12}>
      <Text>Draft PR <a href="https://x.dev/pull/1">#1</a> and <a href="#plan">the plan</a>.</Text>
      <a href="https://x.dev/thread"><div><span>“Quote”</span><div>Ann Lee <span>↗</span></div></div></a>
      <div>Bo Chen <span>↗</span></div>
      <Table headers={['PR', 'Why']} rows={[[<a href="https://x.dev/pull/2">#2</a>, 'schema']]} />
      <Text><b>Data.</b> Threads give each deploy's PRs.</Text>
      <Table headers={['Outcome', 'p']} rows={[['Build failed', <b>0.009</b>]]} />
    </Stack>
  )
}
`)
    try {
      await generateCommand.run(generateCommand.input.parse({ canvas, formats: ['md'], quiet: true }))
      const md = fs.readFileSync(path.join(dir, 'out', 'links.md'), 'utf8')
      expect(md).toContain('Draft PR [#1](https://x.dev/pull/1) and the plan.')
      expect(md).toContain('[“Quote” · Ann Lee ↗](https://x.dev/thread)')
      expect(md).toContain('\nBo Chen ↗\n')
      expect(md).toContain('|[#2](https://x.dev/pull/2)|schema|')
      expect(md).toContain("**Data.** Threads give each deploy's PRs.")
      expect(md).toContain('|Build failed|**0.009**|')
    } finally {
      if (prev === undefined) {
        delete process.env.NODE_ENV
      } else {
        process.env.NODE_ENV = prev
      }
    }
  }, 90_000)

  it('drops hand-built svg text marked skip and keeps the rest', async () => {
    const prev = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-md-svg-skip-'))
    const canvas = path.join(dir, 'svgskip.canvas.tsx')
    fs.writeFileSync(canvas, `export default function SvgSkip() {
  return (
    <svg viewBox="0 0 200 100" width="200" role="img" aria-label="Deploys: 3 bars, largest 9">
      <text x="10" y="20" data-oc-md="skip">20</text>
      <text x="10" y="60" data-oc-md="skip">Nov 30</text>
      <text x="120" y="40">12-PR cap</text>
    </svg>
  )
}
`)
    try {
      await generateCommand.run(generateCommand.input.parse({ canvas, formats: ['md'], quiet: true }))
      const md = fs.readFileSync(path.join(dir, 'out', 'svgskip.md'), 'utf8')
      expect(md).toContain('Deploys: 3 bars, largest 9')
      expect(md).toContain('12-PR cap')
      expect(md).not.toContain('Nov 30')
      expect(md).not.toMatch(/^20$/m)
    } finally {
      if (prev === undefined) {
        delete process.env.NODE_ENV
      } else {
        process.env.NODE_ENV = prev
      }
    }
  }, 90_000)
})

function chartMarkdown(title: string, rec: MarkdownChart, shown?: string): string {
  return renderMarkdown([{ page: 1, y: 0, chart: { title, rec, ...(shown ? { shown } : {}) } }]).replace(/\n$/, '')
}

/** Same table and bold-backtick passes as optimize_markdown.py. Fenced blocks stay put. */
function compactMarkdown(text: string): string {
  const ends = text.endsWith('\n')
  const lines = (ends ? text.slice(0, -1) : text).split('\n')
  let inFence = false
  const out = lines.map((line) => {
    if (line.startsWith('```')) {
      inFence = !inFence
      return line
    }
    if (inFence) {
      return line
    }
    return compactTableLine(stripBoldBacktick(line))
  })
  return ends ? `${out.join('\n')}\n` : out.join('\n')
}

function stripBoldBacktick(line: string): string {
  const outside = (start: number) => (line.slice(0, start).match(/`/g) ?? []).length % 2 === 0
  line = line.replace(/\*\*(`[^`]+`)\*\*/g, (match, code: string, offset: number) => (outside(offset) ? code : match))
  return line.replace(/\*\*(`[^`]+`)([^*]+?)\*\*/g, (match, code: string, suffix: string, offset: number) => (outside(offset) ? code + suffix : match))
}

function compactTableLine(line: string): string {
  if (line.includes('\\|')) {
    if (/^[ \t]*\|([ \t]*[-:]+[ \t]*\|)+[ \t]*$/.test(line)) {
      const parts = line.replace(/ /g, '').replace(/^\|/, '').replace(/\|$/, '').split('|')
      return `|${parts.map(compactSepCell).join('|')}|`
    }
    return line.replace(/(?<!\\)\| +/g, '|').replace(/ +\|/g, '|')
  }
  const stripped = line.trim()
  if (!stripped.startsWith('|') || !stripped.endsWith('|')) {
    return line
  }
  const inner = stripped.slice(1, -1)
  const cells = inner ? inner.split('|').map(cell => cell.trim()) : []
  const sep = cells.length > 0 && cells.every(cell => /^:?-+:?$/.test(cell) && cell.includes('-'))
  return `|${(sep ? cells.map(compactSepCell) : cells).join('|')}|`
}

function compactSepCell(cell: string): string {
  if (/^:?-+:?$/.test(cell) && cell.includes('-')) {
    return `${cell.startsWith(':') ? ':' : ''}---${cell.endsWith(':') ? ':' : ''}`
  }
  return cell
}

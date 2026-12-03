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
      expected: '**Latency** — line chart\n\n||Mon|Tue|\n|---|---|---|\n|p50|10|12|',
    },
    {
      desc: 'pie slices',
      input: ['Outcomes', { type: 'pie', flags: { donut: true }, data: [{ label: 'Passing', value: 68 }] } satisfies MarkdownChart, 'Passing 75%'],
      expected: '**Outcomes** — donut chart\nPassing 75%\n\n||value|\n|---|---|\n|Passing|68|\n|Total|68|',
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
    expect(md).toBe('**Uptime** — line chart\nSLO\n\n||Mon|\n|---|---|\n|uptime %|99|\n')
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
    expect(renderMarkdown(pieces)).toBe('Page 1\n\n# Report\n\n**35** Components · **3** Hooks\n\n\nPage 2\n\n## Later\n')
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

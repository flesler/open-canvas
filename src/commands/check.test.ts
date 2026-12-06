import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { RenderProblems } from '../outline/problems.js'
import { textSnapshotPath } from '../outline/textSnapshot.js'
import { formatCheck } from '../typecheck/report.js'
import { pathInPkg } from '../util/paths.js'
import checkCommand, { forTests } from './check.js'

const { textChangeLines } = forTests

const clean: RenderProblems = {
  text: { lines: ['TEXT · none'], errors: 0 },
  small: { lines: [], warnings: 0 },
  data: { lines: ['DATA · 0 warnings'], warnings: 0 },
  size: { lines: ['SIZE · 1 MB'], warnings: 0 },
  console: { lines: ['CONSOLE · 0'], errors: 0, warnings: 0 },
  links: { lines: ['LINKS · 0 warnings'], warnings: 0 },
  contrast: { lines: ['CONTRAST · 0 warnings'], warnings: 0 },
}

const exampleCanvas = pathInPkg('example', 'showcase.canvas.tsx')

function tmpCanvas(prefix: string, name: string, source: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  const canvas = path.join(dir, name)
  fs.writeFileSync(canvas, source)
  return canvas
}

async function fastCheck(canvas: string) {
  return checkCommand.run(checkCommand.input.parse({ canvas, fast: true }))
}

describe('check', () => {
  it('prints only OK when nothing is wrong or changed', () => {
    expect(formatCheck({ typeErrors: [], lint: [], render: { problems: clean } })).toEqual({ text: 'OK', errors: 0, warnings: 0 })
  })

  it('counts type errors, TEXT problems, and console errors as errors', () => {
    const result = formatCheck({
      typeErrors: ['x.canvas.tsx:1:1 - nope'],
      lint: [],
      render: {
        problems: {
          ...clean,
          text: { lines: ['TEXT · 2 errors', '\ta', '\tb'], errors: 2 },
          console: { lines: ['CONSOLE · 3 messages', '\terror ×2: boom', '\twarning: meh'], errors: 2, warnings: 1 },
        },
      },
    })
    expect(result.errors).toBe(5)
    expect(result.warnings).toBe(1)
    expect(result.text).toContain('TYPES · 1 error\nx.canvas.tsx:1:1 - nope')
    expect(result.text).toContain('TEXT · 2 errors')
    expect(result.text).toContain('\terror ×2: boom')
    expect(result.text.endsWith('\n\n5 errors, 1 warning')).toBe(true)
  })

  it('counts LINT, DATA ⚠ and SIZE ⚠ as warnings', () => {
    const result = formatCheck({
      typeErrors: [],
      lint: [{ rule: 'color', file: pathInPkg('x.canvas.tsx'), line: 3, col: 5, message: 'hard-coded color "#fff"' }],
      render: {
        problems: {
          ...clean,
          data: { lines: ['DATA · 1 warning', '\tbad chart', '\t\t⚠ all zeros'], warnings: 1 },
          size: { lines: ['SIZE · 3 MB', '\t⚠ data is over half the HTML'], warnings: 1 },
        },
      },
    })
    expect(result).toMatchObject({ errors: 0, warnings: 3 })
    expect(result.text).toContain('LINT · 1 warning')
    expect(result.text).toContain('\tbad chart\n\t\t⚠ all zeros')
    expect(result.text).toContain('⚠ data is over half the HTML')
    expect(result.text).not.toContain('TEXT · none')
  })

  it('counts CONTRAST as a warning', () => {
    const result = formatCheck({
      typeErrors: [],
      lint: [],
      render: {
        problems: {
          ...clean,
          contrast: { lines: ['CONTRAST · 1 warning', '\tpage 1 +12\t"Muted" #777777 → #ffffff is 4.48:1 → use a stronger text tone to reach 4.5:1'], warnings: 1 },
        },
      },
    })
    expect(result).toMatchObject({ errors: 0, warnings: 1 })
    expect(result.text).toBe('CONTRAST · 1 warning\n\tpage 1 +12\t"Muted" #777777 → #ffffff is 4.48:1 → use a stronger text tone to reach 4.5:1\n\nOK · 1 warning')
  })

  it('counts dead LINKS as warnings and shows PROSE NUMBERS as information', () => {
    const result = formatCheck({
      typeErrors: [],
      lint: [],
      render: {
        problems: { ...clean, links: { lines: ['LINKS · 1 warning', '\tpage 1 +10\t"x" → #gone: no element has this id'], warnings: 1 } },
        proseNumbers: ['PROSE NUMBERS · data files changed; 1 number is typed into the text', '\ta.canvas.tsx:3:5\t81%\t"81% fine"'],
      },
    })
    expect(result).toMatchObject({ errors: 0, warnings: 1 })
    expect(result.text).toBe('LINKS · 1 warning\n\tpage 1 +10\t"x" → #gone: no element has this id\n\nPROSE NUMBERS · data files changed; 1 number is typed into the text\n\ta.canvas.tsx:3:5\t81%\t"81% fine"\n\nOK · 1 warning')
  })

  it('--no-warns hides warnings but counts them in the verdict', () => {
    const result = formatCheck({
      typeErrors: [],
      lint: [{ rule: 'color', file: pathInPkg('x.canvas.tsx'), line: 3, col: 5, message: 'hard-coded color "#fff"' }],
      render: {
        problems: {
          ...clean,
          small: { lines: ['SMALL TEXT · 1 warning (under 8px)', '\tpage 1 +0\tsvg 10×10: 6px ("a") → fontSize ≥ 8'], warnings: 1 },
          console: { lines: ['CONSOLE · 2 messages', '\terror: boom', '\twarning: meh'], errors: 1, warnings: 1 },
        },
      },
    }, { warns: false })
    expect(result).toMatchObject({ errors: 1, warnings: 3 })
    expect(result.text).toBe('CONSOLE · 2 messages\n\terror: boom\n\n1 error, 3 warnings hidden')
  })

  it('shows TEXT CHANGES as information only, and nothing when the text is unchanged', () => {
    const lines = { lines: [{ page: 1, text: 'a' }] }
    expect(textChangeLines(lines, 'out/x.check.txt', lines)).toBeUndefined()
    expect(textChangeLines(lines, 'out/x.check.txt', undefined)).toEqual(['TEXT CHANGES · baseline saved (out/x.check.txt)'])
    expect(textChangeLines(lines, undefined, undefined)).toEqual(['TEXT CHANGES · skipped under --page/--selector'])
    expect(textChangeLines({ ...lines, data: 'b2' }, 'out/x.check.txt', { ...lines, data: 'a1' })).toEqual([
      'TEXT CHANGES · none, but chart data changed: recheck prose that describes it',
    ])
    expect(textChangeLines({ ...lines, data: 'b2' }, 'out/x.check.txt', lines)).toBeUndefined()
    const changes = textChangeLines({ lines: [{ page: 1, text: 'b' }] }, 'out/x.check.txt', lines) ?? []
    expect(formatCheck({ typeErrors: [], lint: [], render: { problems: clean, textChanges: changes } }).text)
      
      .toBe('TEXT CHANGES · -1 +1 lines vs out/x.check.txt: recheck prose that quotes them\n\tpage 1\t- a\n\tpage 1\t+ b\n\nOK')
  })

  it('reports a render failure as an error', () => {
    const result = formatCheck({ typeErrors: [], lint: [], render: { failed: 'vite build did not produce _build/index.html' } })
    expect(result.errors).toBe(1)
    expect(result.text).toContain('RENDER · failed: vite build did not produce _build/index.html')
  })

  it('names the hand-drawn svg and its JSX line for text problems inside it', async () => {
    const canvas = tmpCanvas('open-canvas-check-', 'svg.canvas.tsx', `export default function C() {
  return (
    <svg width={300} height={60}>
      <text x={10} y={30} fontSize={14}>Nov 27</text>
      <text x={40} y={32} fontSize={14}>Nov 28</text>
      <text x={250} y={30} fontSize={14}>Nov 29 release</text>
    </svg>
  )
}
`)
    const { text } = await checkCommand.run(checkCommand.input.parse({ canvas }))
    expect(text).toMatch(/svg \(\S*svg\.canvas\.tsx:3:5\): "Nov 27" overlaps "Nov 28"/)
    expect(text).toMatch(/svg \(\S*svg\.canvas\.tsx:3:5\): "Nov 29 release" cut off by \d+px/)
  }, 60_000)

  it('lets dates thin out and SDK x labels overhang the edge, as the IDE draws them', async () => {
    const canvas = tmpCanvas('open-canvas-check-', 'dates.canvas.tsx', `import { BarChart, LineChart, Stack } from 'cursor/canvas'

const days = Array.from({ length: 90 }, (_, i) => \`Nov \${i + 1}\`)

export default function C() {
  return (
    <Stack>
      <BarChart categories={days} series={[{ name: 'PRs', data: days.map((_, i) => (i % 5) + 1) }]} />
      <LineChart categories={days} series={[{ name: 'PRs', data: days.map((_, i) => (i % 5) + 1) }]} />
    </Stack>
  )
}
`)
    const { text } = await checkCommand.run(checkCommand.input.parse({ canvas }))
    expect(text).not.toContain('bar labels drawn')
    expect(text).not.toMatch(/"Nov \d+" cut off/)
  }, 60_000)

  it('renders, saves <out>/<stem>.check.txt, and lists text changes on the next run', async () => {
    const source = (n: number, extra = 0) => `import { BarChart, H1, Stack, Text } from 'cursor/canvas'
export default function Report() {
  return <Stack><H1>Report</H1><Text>Signups: ${n}</Text><BarChart categories={['a', 'b']} series={[{ name: 'Zero', data: [0, 0] }, { name: 'More', data: [1, ${1 + extra}] }]} showValues={false} /></Stack>
}
`
    const canvas = tmpCanvas('open-canvas-check-', 'report.canvas.tsx', source(4))
    const snapshot = textSnapshotPath(canvas, 'out')
    const first = await checkCommand.run(checkCommand.input.parse({ canvas }))
    expect(first.errors).toBe(0)
    expect(first.text).toContain('⚠ "Zero" is all zeros')
    expect(first.text).toMatch(/bar chart "Report" \(\S*report\.canvas\.tsx:3:\d+\) · 2 categories/)
    expect(first.text).toContain('TEXT CHANGES · baseline saved (')
    expect(fs.readFileSync(snapshot, 'utf8')).toContain('Signups: 4')
    fs.writeFileSync(canvas, source(5))
    const second = await checkCommand.run(checkCommand.input.parse({ canvas }))
    expect(second.text).toMatch(/TEXT CHANGES · -0 \+0 ~1 lines[^\n]*\n\tpage 1\t~ Signups: \[4 → 5\]\n/)
    expect(second.text.endsWith('OK · 1 warning')).toBe(true)
    fs.writeFileSync(canvas, source(5, 1))
    const third = await checkCommand.run(checkCommand.input.parse({ canvas }))
    expect(third.text).toContain('TEXT CHANGES · none, but chart data changed')
  }, 60_000)

  it('lists numbers typed into the prose only on the run after a data file changes', async () => {
    const canvas = tmpCanvas('open-canvas-check-', 'facts.canvas.tsx', `import { Stack, Text } from 'cursor/canvas'
import facts from './facts.json'
export default function Facts() {
  return <Stack><Text>{facts.n} PRs moved, 81% of the sample.</Text></Stack>
}
`)
    const data = path.join(path.dirname(canvas), 'facts.json')
    fs.writeFileSync(data, '{ "n": 12 }\n')
    const run = () => checkCommand.run(checkCommand.input.parse({ canvas }))
    expect((await run()).text).not.toContain('PROSE NUMBERS')
    expect((await run()).text).not.toContain('PROSE NUMBERS')
    fs.writeFileSync(data, '{ "n": 13 }\n')
    expect((await run()).text).toMatch(/PROSE NUMBERS · data files changed; 1 number is typed[^\n]*\n\t\S*facts\.canvas\.tsx:4:\d+\t81%\t/)
    expect((await run()).text).not.toContain('PROSE NUMBERS')
  }, 90_000)

  describe('--fast', () => {
    it('accepts the example canvas without rendering', async () => {
      expect(await fastCheck(exampleCanvas)).toEqual({ text: 'OK', errors: 0, warnings: 0 })
    })

    it('accepts DOM attrs on layout primitives', async () => {
      const canvas = tmpCanvas('open-canvas-check-dom-', 'dom.canvas.tsx', `import { Row, Stack } from 'cursor/canvas'

export default function Dom() {
  return (
    <Stack className="stack" data-section="main" aria-label="Main">
      <Row className="hide-for-pdf" title="Metrics row">ok</Row>
    </Stack>
  )
}
`)
      expect((await fastCheck(canvas)).text).toBe('OK')
    })

    it('accepts bundled @mantine and recharts imports', async () => {
      const canvas = tmpCanvas('open-canvas-check-bundled-', 'bundled.canvas.tsx', `import { Paper, Text } from '@mantine/core'
import { LineChart, Line } from 'recharts'
import { Stack } from 'cursor/canvas'

export default function Bundled() {
  return (
    <Stack>
      <Paper p="md">
        <Text>ok</Text>
      </Paper>
      <LineChart width={400} height={200} data={[{ x: 1, y: 2 }]}>
        <Line type="monotone" dataKey="y" />
      </LineChart>
    </Stack>
  )
}
`)
      expect((await fastCheck(canvas)).text).toBe('OK')
    })

    it('typechecks the shim /extend subpath', async () => {
      const canvas = tmpCanvas('open-canvas-check-extend-', 'extend.canvas.tsx', `import { toneHex, useHostTheme, type ChartTone } from '@flesler/cursor-canvas-web/extend'
import { Text } from 'cursor/canvas'

const tone: ChartTone = 'success'

export default function Extend() {
  const theme = useHostTheme()
  return <Text>{toneHex[tone]}{theme.text.primary}</Text>
}
`)
      expect((await fastCheck(canvas)).text).toBe('OK')

      fs.writeFileSync(canvas, 'import { toneHex } from \'@flesler/cursor-canvas-web/extend\'\nexport const bad: number = toneHex.success\nexport default function T() { return null }\n')
      const result = await fastCheck(canvas)
      expect(result.errors).toBe(1)
      expect(result.text).toMatch(/TYPES · 1 error\n[^\n]*'string' is not assignable to type 'number'/)
    })

    it('types tuple-shaped JSON data as tuples without touching the data dir', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-check-json-'))
      fs.mkdirSync(path.join(dir, 'data'))
      fs.writeFileSync(
        path.join(dir, 'data', 'viz.json'),
        JSON.stringify({ daily: [['2026-11-01', 3, 5], ['2026-11-02', 4, 6]], mixed: [['a', 1], ['b', null]], range: ['a', 'b', 1] }),
      )
      const canvas = path.join(dir, 'tuples.canvas.tsx')
      fs.writeFileSync(
        canvas,
        `import viz from './data/viz.json'
import { Text } from 'cursor/canvas'

const daily: [string, number, number][] = viz.daily
const label: string = viz.daily[0][0]
const total: number = viz.daily[0][1] + viz.daily[0][2]
const legacy = viz.daily as unknown as [string, number, number][]
const range = viz.range as unknown as [string, string, number]
const mixed: (string | number | null)[][] = viz.mixed

export default function Tuples() {
  return <Text>{label}{total}{daily.length}{legacy.length}{range[2]}{mixed.length}</Text>
}
`,
      )
      expect(await fastCheck(canvas)).toMatchObject({ errors: 0 })
      expect(fs.readdirSync(path.join(dir, 'data'))).toEqual(['viz.json'])
      expect(fs.readdirSync(dir).sort()).toEqual(['data', 'tuples.canvas.tsx'])

      fs.writeFileSync(canvas, 'import viz from \'./data/viz.json\'\nexport const bad: number = viz.daily[0][0]\nexport default function T() { return null }\n')
      expect((await fastCheck(canvas)).text).toMatch(/'string' is not assignable to type 'number'/)
    })

    it('reports a syntax error as an error with the verdict', async () => {
      const canvas = tmpCanvas('open-canvas-check-syntax-', 'broken.canvas.tsx', 'import { Stack } from \'cursor/canvas\'\nexport default function Broken() { return <Stack> }\n')
      const result = await fastCheck(canvas)
      expect(result.errors).toBeGreaterThan(0)
      expect(result.text).toMatch(/^TYPES · \d+ errors?\n/)
      expect(result.text).toMatch(/\n\n\d+ errors?$/)
    })
  })
})

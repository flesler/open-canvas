import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { RenderProblems } from '../outline/problems.js'
import { formatCheck } from '../typecheck/report.js'
import { pathInPkg } from '../util/paths.js'
import checkCommand, { canvasesUnder, checkFailed } from './check.js'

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
  it('fails on warnings only when --max-warnings is set', () => {
    const result = { text: 'OK · 1 warning', errors: 0, warnings: 1 }
    expect(checkFailed(result)).toBe(false)
    expect(checkFailed(result, 0)).toBe(true)
    expect(checkFailed(result, 1)).toBe(false)
    expect(checkFailed({ text: '1 error', errors: 1, warnings: 0 }, 0)).toBe(true)
  })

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

  it('counts dead LINKS as warnings', () => {
    const result = formatCheck({
      typeErrors: [],
      lint: [],
      render: {
        problems: { ...clean, links: { lines: ['LINKS · 1 warning', '\tpage 1, 10px down\t"x" → #gone: no element has this id'], warnings: 1 } },
      },
    })
    expect(result).toMatchObject({ errors: 0, warnings: 1 })
    expect(result.text).toBe('LINKS · 1 warning\n\tpage 1, 10px down\t"x" → #gone: no element has this id\n\nOK · 1 warning')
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
    expect(text).toMatch(/svg \(svg\.canvas\.tsx:3:5\): "Nov 27" overlaps "Nov 28"/)
    expect(text).toMatch(/svg \(svg\.canvas\.tsx:3:5\): "Nov 29 release" cut off by \d+px/)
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

  it('names a chart after the bold line above it, with paths relative to the canvas folder', async () => {
    const canvas = tmpCanvas('open-canvas-check-', 'report.canvas.tsx', `import { BarChart, H1, Stack, Text } from 'cursor/canvas'
export default function Report() {
  return <Stack><H1>Report</H1><Text weight="medium">Signups by plan</Text><BarChart categories={['a', 'b']} series={[{ name: 'Zero', data: [0, 0] }, { name: 'More', data: [1, 2] }]} showValues={false} /></Stack>
}
`)
    const { text, errors } = await checkCommand.run(checkCommand.input.parse({ canvas }))
    expect(errors).toBe(0)
    expect(text).toMatch(/\tpage 1, \d+px down\tbar chart "Signups by plan" \(report\.canvas\.tsx:3:\d+\) · 2 categories/)
    expect(text).toContain('⚠ "Zero" is all zeros')
    expect(text).toBe(text.replace(/TEXT CHANGES|\(ranges from props\)/g, ''))
  }, 60_000)

  describe('--fast', () => {
    it('accepts the example canvas without rendering', async () => {
      expect(await fastCheck(exampleCanvas)).toEqual({ text: 'OK', errors: 0, warnings: 0 })
    })

    it('checks every canvas under a directory and prints only the ones with problems', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-check-dir-'))
      fs.mkdirSync(path.join(dir, 'nested'))
      fs.mkdirSync(path.join(dir, 'node_modules'))
      const good = 'import { Stack } from \'cursor/canvas\'\nexport default function Good() { return <Stack>ok</Stack> }\n'
      fs.writeFileSync(path.join(dir, 'good.canvas.tsx'), good)
      fs.writeFileSync(path.join(dir, 'nested', 'bad.canvas.tsx'), 'export default function Bad() { const n: number = \'x\'; return <div>{n}</div> }\n')
      fs.writeFileSync(path.join(dir, 'node_modules', 'skip.canvas.tsx'), 'nope')
      expect(canvasesUnder(dir).map(f => path.relative(dir, f))).toEqual(['good.canvas.tsx', path.join('nested', 'bad.canvas.tsx')])
      const result = await fastCheck(dir)
      expect(result.errors).toBe(1)
      expect(result.text).toMatch(/^== .*nested\/bad\.canvas\.tsx\nTYPES · 1 error\n/)
      expect(result.text).not.toContain('good.canvas.tsx')
      expect(result.text.split('\n').at(-1)).toBe('2 canvases: 1 OK · 1 failing')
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

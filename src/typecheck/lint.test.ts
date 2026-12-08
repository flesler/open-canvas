import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatLint } from './lint.js'
import { formatCheck } from './report.js'
import { typecheckCanvas } from './typecheck.js'

/** `check --fast` output. */
function checkCanvas(body: string, data?: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-lint-'))
  if (data !== undefined) {
    fs.mkdirSync(path.join(dir, 'data'))
    fs.writeFileSync(path.join(dir, 'data', 'viz.json'), JSON.stringify(data))
  }
  const canvas = path.join(dir, 'lint.canvas.tsx')
  fs.writeFileSync(canvas, body)
  const { errors, lint } = typecheckCanvas(canvas)
  return formatCheck({ typeErrors: errors, lint }).text
}

function lintLines(out: string): string[] {
  return out.split('\n').filter(l => / - /.test(l)).map(l => l.replace(/^.*lint\.canvas\.tsx:/, ''))
}

describe('check LINT', () => {
  it('stays silent on a clean canvas', () => {
    const out = checkCanvas(`import { PieChart, useHostTheme } from 'cursor/canvas'

export default function Clean() {
  const theme = useHostTheme()
  const title = 'Issue #123 and #abc'
  return (
    <div title="#abc" style={{ color: theme.text.primary, border: '1px solid var(--border, #dddddd)' }}>
      {title}
      <PieChart data={[{ label: 'Done', value: 40, tone: 'success' }]} />
    </div>
  )
}
`)
    expect(out).not.toContain('LINT')
  })

  it('flags hard-coded colors in JSX props, style objects, and palettes', () => {
    const out = checkCanvas(`const PALETTE = ['#1f8a5b', 'hsl(10, 50%, 40%)']
const box = { background: '#fff', padding: 4 }

export default function Colors() {
  return (
    <svg style={box}>
      <rect fill="#1f8a5b" stroke={PALETTE[1]} />
      <circle fill={true ? 'rgb(1, 2, 3)' : 'rgba(0,0,0,.5)'} />
      <text style={{ border: '1px solid #dddddd', color: '#000' }}>x</text>
      <text fill="#ffffff" style={{ boxShadow: '0 1px 2px rgba(0, 0, 0, 0.2)', background: '#0000001a' }}>badge</text>
      {/* open-canvas-ignore */}
      <rect fill="#000000" />
    </svg>
  )
}
`)
    expect(out).toMatch(/^LINT · 6 warnings[\s\S]*\n\nOK · 6 warnings$/)
    expect(lintLines(out)).toEqual([
      '1:18 - hard-coded color \'#1f8a5b\'',
      '1:29 - hard-coded color \'hsl(10, 50%, 40%)\'',
      '7:18 - hard-coded color \'#1f8a5b\'',
      '8:28 - hard-coded color \'rgb(1, 2, 3)\'',
      '9:30 - hard-coded color \'#dddddd\'',
      '9:58 - hard-coded color \'#000\'',
    ])
    expect(out).toContain('fix: useHostTheme().category')
    expect(out).toContain('open-canvas-ignore')
  })

  it('lets one ignore cover a multi-line block but not a JSX element\'s children', () => {
    const out = checkCanvas(`// open-canvas-ignore
const MOCK = {
  bg: '#252830',
  link: '#6a5acd',
}

export default function Mock() {
  return (
    <svg>
      {/* open-canvas-ignore */}
      <g
        fill="#111111">
        <rect fill="#222222" />
      </g>
    </svg>
  )
}
`)
    expect(lintLines(out)).toEqual(['13:20 - hard-coded color \'#222222\''])
  })

  it('flags PieChart labels that already contain a percent', () => {
    const out = checkCanvas(`import { PieChart as Pie } from 'cursor/canvas'

const share = 40
const slices = [
  { label: 'Done (40%)', value: 40 },
  { label: \`Left \${100 - share}%\`, value: 60 },
  // open-canvas-ignore
  { label: '100% remote', value: 1 },
]

export default function Pies() {
  return (
    <>
      <Pie data={slices} />
      <Pie data={[1, 2].map(v => ({ label: v > 1 ? 'Big %' : 'Small', value: v }))} />
      <Pie data={[{ label: 'Rate', value: share }]} />
    </>
  )
}
`)
    expect(lintLines(out)).toEqual([
      '5:12 - PieChart label already has a percent: \'Done (40%)\'',
      '6:12 - PieChart label already has a percent: `Left ${100 - share}%`',
      '15:52 - PieChart label already has a percent: \'Big %\'',
    ])
    expect(out).toContain('the legend adds it')
  })

  it('flags as unknown as casts on JSON imports only when tuple typing makes them unnecessary', () => {
    const out = checkCanvas(`import viz from './data/viz.json'

type Outcome = 'ok' | 'bad'
const daily = viz.daily as unknown as [string, number][]
const nested = (viz.meta.blocks) as unknown as [string, number][]
const range = viz.range as unknown as [string, string, number]
const outcomes = viz.outcomes as unknown as [number, Outcome][]
const local = [1] as unknown as string[]
const meta = viz.meta
const aliased = meta.blocks as unknown as [string, number][]

export default function Casts() {
  return <div>{daily.length}{nested.length}{range[2]}{outcomes.length}{local.length}{aliased.length}</div>
}
`, { daily: [['a', 1]], meta: { blocks: [['b', 2]] }, range: ['a', 'b', 1], outcomes: [[1, 'ok']] })
    expect(lintLines(out)).toEqual([
      '4:15 - unneeded cast: viz.daily as unknown as [string, number][]',
      '5:16 - unneeded cast: (viz.meta.blocks) as unknown as [string, number][]',
      '10:17 - unneeded cast: meta.blocks as unknown as [string, number][]',
    ])
    expect(out).toContain('fix: drop it; JSON imports are typed')
  })

  it('appends LINT to type errors without hiding them', () => {
    expect(checkCanvas('export const n: number = \'x\'\nexport const c = { color: \'#123456\' }\n')).toMatch(
      /^TYPES · 1 error\n[\s\S]*LINT · 1 warning[\s\S]*\n\n1 error, 1 warning$/,
    )
  })

  it('caps long rule groups', () => {
    const warnings = Array.from({ length: 12 }, (_, i) => ({ rule: 'color' as const, file: '/x/a.canvas.tsx', line: i + 1, col: 1, message: 'hard-coded color' }))
    const out = formatLint(warnings, '/x')
    expect(out.split('\n')).toHaveLength(1 + 10 + 1 + 1 + 1)
    expect(out).toContain('… +2 more color')
  })
})

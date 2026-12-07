import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { StagedOutline } from '../render/index.js'
import { typecheckCanvas } from '../typecheck/typecheck.js'
import { applyEdits, formatEdits, planFixes, restoreFiles } from './plan.js'
import type { Edit } from './plan.js'

function writeCanvas(source: string, data?: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-fix-'))
  if (data !== undefined) {
    fs.writeFileSync(path.join(dir, 'd.json'), JSON.stringify(data))
  }
  const file = path.join(dir, 'x.canvas.tsx')
  fs.writeFileSync(file, source)
  return file
}

/** `file:line:col` of the `nth` occurrence of `needle`, as the outline build tags it. */
function src(file: string, needle: string, nth = 0): string {
  const text = fs.readFileSync(file, 'utf8')
  let at = -1
  for (let i = 0; i <= nth; i++) {
    at = text.indexOf(needle, at + 1)
  }
  if (at < 0) {
    throw new Error(`${needle} not found`)
  }
  const before = text.slice(0, at).split('\n')
  return `${file}:${before.length}:${before[before.length - 1].length + 1}`
}

type Overlap = StagedOutline['text']['overlaps'][number]
type Chart = NonNullable<StagedOutline['charts']>[number]
type MinFont = NonNullable<StagedOutline['nodes'][number]['minFont']>

type Clipped = StagedOutline['text']['clipped'][number]

function outline({ overlaps = [], clipped = [], charts = [], fonts = [] }: { overlaps?: Partial<Overlap>[]; clipped?: Partial<Clipped>[]; charts?: Partial<Chart>[]; fonts?: Partial<MinFont>[] }): StagedOutline {
  return {
    text: { overlaps, clipped, overlapsTotal: overlaps.length, clippedTotal: clipped.length, overflow: [] },
    charts,
    nodes: fonts.map(minFont => ({ minFont })),
  } as unknown as StagedOutline
}

const tickClip = (file: string, needle: string, tick: string): Partial<Clipped> => ({
  ticks: 1,
  text: tick,
  px: 7,
  fitPx: 40,
  src: src(file, needle),
})

const overlap = (at: string, needPx: number): Partial<Overlap> => ({ src: at, values: true, needPx })

/** Plans from real LINT plus the given measurements, applies, and returns the new source. */
function fixed(file: string, measure?: StagedOutline): { text: string; edits: Edit[] } {
  const edits = planFixes({ lint: typecheckCanvas(file).lint, measure })
  applyEdits(edits)
  return { text: fs.readFileSync(file, 'utf8'), edits }
}

/** Measure-only fixes; skips the TS program unless LINT edits are under test. */
function fixedMeasure(file: string, measure?: StagedOutline): { text: string; edits: Edit[] } {
  const edits = planFixes({ lint: [], measure })
  applyEdits(edits)
  return { text: fs.readFileSync(file, 'utf8'), edits }
}

const SDK_LINE = 'import { LineChart } from \'cursor/canvas\'\n'
const MANTINE_LINE = 'import { LineChart as Trend } from \'@mantine/charts\'\n'
const series = 'categories={[\'a\']} series={[{ name: \'A\', data: [1] }]}'
const mantine = 'data={[]} dataKey="d" series={[{ name: \'v\' }]}'

describe('planFixes LINT', () => {
  it('drops a double JSON cast, keeping the expression', () => {
    const file = writeCanvas(`import d from './d.json'

const rows = d.rows as unknown as [string, number][]

export default function C() {
  return <div>{rows.length}</div>
}
`, { rows: [['a', 1]] })
    expect(fixed(file).text).toContain('const rows = d.rows\n')
  })

  it('drops the percent from pie labels and leaves templates alone', () => {
    const file = writeCanvas(`import { PieChart } from 'cursor/canvas'

const n = 3

export default function C() {
  return (
    <PieChart
      data={[
        { label: 'Done (40%)', value: 40 },
        { label: '35% left', value: 35 },
        { label: \`Other \${n}%\`, value: 25 },
      ]}
    />
  )
}
`)
    const { text } = fixed(file)
    expect(text).toContain("{ label: 'Done', value: 40 }")
    expect(text).toContain("{ label: 'left', value: 35 }")
    expect(text).toContain('`Other ${n}%`')
  })

  it('plans one edit when the same warning repeats', () => {
    const file = writeCanvas(`import d from './d.json'

const rows = d.rows as unknown as [string, number][]

export default function C() {
  return <div>{rows.length}</div>
}
`, { rows: [] })
    const lint = typecheckCanvas(file).lint
    expect(planFixes({ lint: [...lint, ...lint] })).toHaveLength(1)
  })
})

describe('planFixes value-label height', () => {
  it('raises a literal height, numeric or string, to the largest need', () => {
    const file = writeCanvas(`${SDK_LINE}
export default function C() {
  return (
    <>
      <LineChart ${series} height={200} showValues />
      <LineChart ${series} height="200" showValues />
    </>
  )
}
`)
    const first = src(file, '<LineChart', 0)
    const { text } = fixedMeasure(file, outline({ overlaps: [overlap(first, 300), overlap(first, 440), overlap(src(file, '<LineChart', 1), 320)] }))
    expect(text).toContain('height={440} showValues')
    expect(text).toContain('height={320} showValues')
  })

  it('inserts height on SDK charts and h on Mantine charts', () => {
    const file = writeCanvas(`${SDK_LINE}${MANTINE_LINE}
export default function C() {
  return (
    <>
      <LineChart ${series} showValues />
      <Trend ${mantine} withPointLabels />
    </>
  )
}
`)
    const { text } = fixedMeasure(file, outline({ overlaps: [overlap(src(file, '<LineChart'), 400), overlap(src(file, '<Trend'), 360)] }))
    expect(text).toContain('<LineChart height={400} ')
    expect(text).toContain('<Trend h={360} ')
  })

  it('targets the right chart when two share a line', () => {
    const file = writeCanvas(`${SDK_LINE}
export default function C() {
  return <><LineChart ${series} height={200} /><LineChart ${series} height={200} /></>
}
`)
    const { text } = fixedMeasure(file, outline({ overlaps: [overlap(src(file, '<LineChart', 1), 400)] }))
    expect(text).toContain(`<LineChart ${series} height={200} /><LineChart ${series} height={400} />`)
  })

  it('leaves computed, larger, spread-fed and unknown-library heights alone', () => {
    const file = writeCanvas(`${SDK_LINE}import { LineChart as Raw } from 'recharts'

const h = 200
const props = { height: 200 }

export default function C() {
  return (
    <>
      <LineChart ${series} height={h} />
      <LineChart ${series} height={600} />
      <LineChart ${series} {...props} />
      <Raw data={[]} />
    </>
  )
}
`)
    const overlaps = [0, 1, 2].map(i => overlap(src(file, '<LineChart', i), 400))
    expect(planFixes({ lint: [], measure: outline({ overlaps: [...overlaps, overlap(src(file, '<Raw'), 400)] }) })).toEqual([])
  })

  it('ignores overlaps that are not value labels or have no source', () => {
    const file = writeCanvas(`${SDK_LINE}
export default function C() {
  return <LineChart ${series} height={200} />
}
`)
    const at = src(file, '<LineChart')
    expect(planFixes({ lint: [], measure: outline({ overlaps: [{ src: at, needPx: 400 }, { values: true, needPx: 400 }, overlap(`${file}.missing:1:1`, 400)] }) })).toEqual([])
  })
})

describe('planFixes bar labels', () => {
  it('raises an SDK horizontal bar chart to the height that draws every label, and nothing else', () => {
    const file = writeCanvas(`import { BarChart } from 'cursor/canvas'
import { BarChart as Bars } from '@mantine/charts'

export default function C() {
  return (
    <>
      <BarChart horizontal categories={['a']} series={[{ name: 'A', data: [1] }]} height={250} />
      <BarChart categories={['a']} series={[{ name: 'A', data: [1] }]} height={250} />
      <Bars orientation="vertical" h={250} data={[]} dataKey="d" series={[]} />
    </>
  )
}
`)
    const charts: Partial<Chart>[] = [
      { kind: 'horizontal bar chart', categories: 20, labelsShown: 10, src: src(file, '<BarChart', 0) },
      { kind: 'bar chart', categories: 20, labelsShown: 10, src: src(file, '<BarChart', 1) },
      { kind: 'horizontal bar chart', categories: 20, labelsShown: 10, src: src(file, '<Bars') },
    ]
    const { text, edits } = fixedMeasure(file, outline({ charts }))
    expect(edits).toHaveLength(1)
    expect(text).toContain("series={[{ name: 'A', data: [1] }]} height={396} />\n      <BarChart categories")
  })
})

describe('planFixes withDots', () => {
  const dotted = (at: string, dotGapPx = 3): Partial<Chart> => ({ src: at, dotGapPx })

  it('turns dots off on crowded Mantine charts, however withDots is written', () => {
    const file = writeCanvas(`${MANTINE_LINE}
export default function C() {
  return (
    <>
      <Trend ${mantine} />
      <Trend withDots ${mantine} />
      <Trend withDots={true} ${mantine} />
    </>
  )
}
`)
    const { text } = fixedMeasure(file, outline({ charts: [0, 1, 2].map(i => dotted(src(file, '<Trend', i))) }))
    expect(text.match(/withDots=\{false\}/g)).toHaveLength(3)
    expect(text).not.toMatch(/withDots(=\{true\})? /)
  })

  it('leaves spaced dots, computed values, spreads and SDK charts alone', () => {
    const file = writeCanvas(`${SDK_LINE}${MANTINE_LINE}
const show = true
const props = { withDots: true }

export default function C() {
  return (
    <>
      <Trend ${mantine} />
      <Trend withDots={show} ${mantine} />
      <Trend {...props} ${mantine} />
      <LineChart ${series} />
    </>
  )
}
`)
    const charts = [dotted(src(file, '<Trend', 0), 6), dotted(src(file, '<Trend', 1)), dotted(src(file, '<Trend', 2)), dotted(src(file, '<LineChart'))]
    expect(planFixes({ lint: [], measure: outline({ charts }) })).toEqual([])
  })
})

describe('planFixes small SVG text', () => {
  const small = (at: string, scale = 0.5): Partial<MinFont> => ({ src: at, px: 4.5, fontSize: 9, sample: 'x', scale, viewBoxWidth: 400, drawnWidth: 400 * scale })

  it('raises every small literal fontSize in that svg, attribute or style', () => {
    const file = writeCanvas(`const size = 9

export default function C() {
  return (
    <>
      <svg viewBox="0 0 400 100" width={200}>
        <text fontSize={10}>a</text>
        <text style={{ fontSize: 9 }}>b</text>
        <text fontSize="9">c</text>
        <text fontSize={20}>big</text>
        <text fontSize={size}>computed</text>
      </svg>
      <svg viewBox="0 0 400 100"><text fontSize={10}>other svg</text></svg>
    </>
  )
}
`)
    const { text, edits } = fixedMeasure(file, outline({ fonts: [small(src(file, '<svg'))] }))
    expect(edits).toHaveLength(3)
    expect(text).toContain('<text fontSize={16}>a</text>')
    expect(text).toContain('style={{ fontSize: 16 }}')
    expect(text).toContain('<text fontSize={16}>c</text>')
    expect(text).toContain('<text fontSize={20}>big</text>')
    expect(text).toContain('<text fontSize={size}>computed</text>')
    expect(text).toContain('<text fontSize={10}>other svg</text>')
  })

  it('uses the plain floor when the svg is not scaled', () => {
    const file = writeCanvas(`export default function C() {
  return <svg><text fontSize={6}>a</text></svg>
}
`)
    const { text } = fixedMeasure(file, outline({ fonts: [{ src: src(file, '<svg'), px: 6, fontSize: 6, sample: 'a' }] }))
    expect(text).toContain('fontSize={8}')
  })

  it('skips fonts already at the floor', () => {
    const file = writeCanvas(`export default function C() {
  return <svg><text fontSize={8}>a</text></svg>
}
`)
    expect(planFixes({ lint: [], measure: outline({ fonts: [{ src: src(file, '<svg'), px: 8, fontSize: 8, sample: 'a' }] }) })).toEqual([])
  })
})

describe('planFixes valueSuffix on clipped y-axis ticks', () => {
  const CLIP = '500 MiB'

  it('drops a literal valueSuffix when a sibling caption already names the unit', () => {
    const file = writeCanvas(`import { LineChart, Stack, Text } from 'cursor/canvas'

export default function C() {
  return (
    <Stack gap={8}>
      <Text tone="secondary" size="small">Y-axis: peak RSS (GiB)</Text>
      <LineChart categories={['a', 'b']} series={[{ name: 'A', data: [8, 9.25] }]} valueSuffix=" GiB" height={240} />
    </Stack>
  )
}
`)
    const { text, edits } = fixedMeasure(file, outline({ clipped: [{ ...tickClip(file, '<LineChart', '9.25 GiB'), text: '9.25 GiB' }] }))
    expect(edits).toHaveLength(1)
    expect(text).not.toContain('valueSuffix')
    expect(text).toContain('peak RSS (GiB)')
  })

  it('inserts a caption and drops valueSuffix when Text is imported', () => {
    const file = writeCanvas(`import { LineChart, Stack, Text } from 'cursor/canvas'

export default function C() {
  return (
    <Stack gap={8}>
      <LineChart categories={['a']} series={[{ name: 'A', data: [500] }]} valueSuffix=" MiB" height={240} />
    </Stack>
  )
}
`)
    const { text, edits } = fixedMeasure(file, outline({ clipped: [tickClip(file, '<LineChart', CLIP)] }))
    expect(edits).toHaveLength(2)
    expect(text).toContain('Y-axis: values in MiB')
    expect(text).not.toContain('valueSuffix')
  })

  it('reads the unit from CardHeader on the parent card', () => {
    const file = writeCanvas(`import { Card, CardBody, CardHeader, LineChart } from 'cursor/canvas'

export default function C() {
  return (
    <Card>
      <CardHeader>Drop from peak (GB)</CardHeader>
      <CardBody>
        <LineChart categories={['a']} series={[{ name: 'A', data: [2.1] }]} valueSuffix=" GB" height={240} />
      </CardBody>
    </Card>
  )
}
`)
    const { text, edits } = fixedMeasure(file, outline({ clipped: [{ ...tickClip(file, '<LineChart', '2.1 GB'), text: '2.1 GB' }] }))
    expect(edits).toHaveLength(1)
    expect(text).not.toContain('valueSuffix')
  })

  it('leaves dynamic suffixes, spreads, unrelated ticks, and missing Text import', () => {
    const suffixVar = writeCanvas(`import { LineChart } from 'cursor/canvas'

const unit = ' MiB'
export default function C() {
  return <LineChart categories={['a']} series={[{ name: 'A', data: [1] }]} valueSuffix={unit} height={200} />
}
`)
    const spread = writeCanvas(`import { LineChart } from 'cursor/canvas'

const props = { valueSuffix: ' MiB' as const }
export default function C() {
  return <LineChart categories={['a']} series={[{ name: 'A', data: [1] }]} {...props} height={200} />
}
`)
    const noText = writeCanvas(`import { LineChart } from 'cursor/canvas'

export default function C() {
  return <LineChart categories={['a']} series={[{ name: 'A', data: [1] }]} valueSuffix=" MiB" height={200} />
}
`)
    const clip = tickClip(suffixVar, '<LineChart', CLIP)
    expect(planFixes({ lint: [], measure: outline({ clipped: [clip] }) })).toEqual([])
    expect(planFixes({ lint: [], measure: outline({ clipped: [tickClip(spread, '<LineChart', CLIP)] }) })).toEqual([])
    expect(planFixes({ lint: [], measure: outline({ clipped: [{ ...tickClip(noText, '<LineChart', CLIP), text: 'ticks only' }] }) })).toEqual([])
  })
})

describe('applyEdits and formatEdits', () => {
  it('applies several edits to one file, restores it, and lists them in file order', () => {
    const file = writeCanvas('abc def ghi\n')
    const original = fs.readFileSync(file, 'utf8')
    const at = (start: number, end: number, text: string): Edit => ({ file, line: 1, start, end, text, before: original.slice(start, end) })
    const edits = [at(8, 11, 'GHI'), at(0, 3, 'ABC'), at(4, 4, 'new ')]
    const originals = applyEdits(edits)
    expect(fs.readFileSync(file, 'utf8')).toBe('ABC new def GHI\n')
    expect(formatEdits(edits, path.dirname(file)).map(l => l.replace(path.basename(file), 'x'))).toEqual(['\tx:1\tabc → ABC', '\tx:1\t+new ', '\tx:1\tghi → GHI'])
    restoreFiles(originals)
    expect(fs.readFileSync(file, 'utf8')).toBe(original)
  })
})

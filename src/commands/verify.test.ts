import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { pathInPkg } from '../util/paths.js'
import verifyCommand from './verify.js'

const exampleCanvas = pathInPkg('example', 'showcase.canvas.tsx')

describe('verify', () => {
  it('accepts the example canvas', () => {
    expect(verifyCommand.run(verifyCommand.input.parse({ canvas: exampleCanvas }))).toMatch(/^canvas-sdk contract:/)
  })

  it('accepts DOM attrs on layout primitives (verify typings)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-verify-dom-'))
    const canvas = path.join(dir, 'dom.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { Row, Stack } from 'cursor/canvas'

export default function Dom() {
  return (
    <Stack className="stack" data-section="main" aria-label="Main">
      <Row className="hide-for-pdf" title="Metrics row">ok</Row>
    </Stack>
  )
}
`,
    )
    expect(verifyCommand.run(verifyCommand.input.parse({ canvas }))).toMatch(/^canvas-sdk contract:/)
  })

  it('accepts bundled @mantine and recharts imports', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-verify-bundled-'))
    const canvas = path.join(dir, 'bundled.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { Paper, Text } from '@mantine/core'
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
`,
    )
    expect(verifyCommand.run(verifyCommand.input.parse({ canvas }))).toMatch(/^canvas-sdk contract:/)
  })

  it('accepts the shim /extend subpath', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-verify-extend-'))
    const canvas = path.join(dir, 'extend.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { toneHex, useHostTheme, type ChartTone } from '@flesler/cursor-canvas-web/extend'
import { Text } from 'cursor/canvas'

const tone: ChartTone = 'success'

export default function Extend() {
  const theme = useHostTheme()
  return <Text>{toneHex[tone]}{theme.text.primary}</Text>
}
`,
    )
    expect(verifyCommand.run(verifyCommand.input.parse({ canvas }))).toMatch(/^canvas-sdk contract:/)

    fs.writeFileSync(canvas, 'import { toneHex } from \'@flesler/cursor-canvas-web/extend\'\nexport const bad: number = toneHex.success\nexport default function T() { return null }\n')
    expect(() => verifyCommand.run(verifyCommand.input.parse({ canvas }))).toThrow(/'string' is not assignable to type 'number'/)
  })

  it('types tuple-shaped JSON data as tuples without touching the data dir', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-verify-json-'))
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
    expect(verifyCommand.run(verifyCommand.input.parse({ canvas }))).toMatch(/^canvas-sdk contract:/)
    expect(fs.readdirSync(path.join(dir, 'data'))).toEqual(['viz.json'])
    expect(fs.readdirSync(dir).sort()).toEqual(['data', 'tuples.canvas.tsx'])

    fs.writeFileSync(canvas, 'import viz from \'./data/viz.json\'\nexport const bad: number = viz.daily[0][0]\nexport default function T() { return null }\n')
    expect(() => verifyCommand.run(verifyCommand.input.parse({ canvas }))).toThrow(/'string' is not assignable to type 'number'/)
  })

  it('rejects a syntax error', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-verify-'))
    const bad = path.join(dir, 'broken.canvas.tsx')
    fs.writeFileSync(
      bad,
      'import { Stack } from \'cursor/canvas\'\nexport default function Broken() { return <Stack> }\n',
    )
    expect(() => verifyCommand.run(verifyCommand.input.parse({ canvas: bad }))).toThrow(/verify failed/)
  })
})

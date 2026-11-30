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

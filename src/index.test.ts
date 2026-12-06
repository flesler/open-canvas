import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import openCanvas from './index.js'
import { pathInPkg, shimVendorDir } from './util/paths.js'

const bundledSkill = pathInPkg('src', 'vendor', 'skill-bundle', 'SKILL.md')

describe('index', () => {
  it('loads the published entry', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-api-'))
    const canvas = path.join(dir, 'api.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { Stack, Text } from 'cursor/canvas'
export default function Api() {
  return <Stack><Text>ok</Text></Stack>
}
`,
    )
    expect(await openCanvas.check({ canvas, fast: true })).toEqual({ text: 'OK', errors: 0, warnings: 0 })
    expect(openCanvas.skill()).toBe(fs.readFileSync(bundledSkill, 'utf8'))
    expect(openCanvas.vendorPath()).toBe(path.resolve(shimVendorDir()))
  })
})
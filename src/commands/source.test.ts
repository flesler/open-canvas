import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import generateCommand from './generate.js'
import sourceCommand, { forTests } from './source.js'
import checkCommand from './check.js'

describe('source', () => {
  it('lists names when none are given and resolves several names in one call', () => {
    const listed = sourceCommand.run(sourceCommand.input.parse({ pkg: '@mantine/charts' }))
    expect(listed).not.toContain('shim')
    expect(listed).toContain('\nLineChart')
    expect(listed).toContain('\nBarChart')

    const several = sourceCommand.run(sourceCommand.input.parse({
      pkg: '@mantine/charts',
      name: ['LineChart', 'BarChart'],
    }))
    expect(several).toContain('LineChart:')
    expect(several).toContain('/shim/line-chart.tsx')
    expect(several).toContain('/shim/bar-chart.tsx')
    expect(several).not.toContain('/shim/pie-chart.tsx')
    expect(several).not.toContain('/shim/chart-shared.tsx')
    expect(several).toContain('BarChart:')
    if (typeof several !== 'string') {
      throw new Error('expected source to return a string')
    }
    expect(several.split('\n').filter(line => line.endsWith('/LineChart.d.ts'))).toHaveLength(1)
    expect(several).toContain('BarChart.d.ts')

    const hook = sourceCommand.run(sourceCommand.input.parse({ pkg: '@mantine/hooks', name: ['useDisclosure'] }))
    expect(hook).toContain('use-disclosure.d.ts')
  })

  it('resolves a cursor/canvas name to its wrapper and the same-named library component', () => {
    const line = sourceCommand.run(sourceCommand.input.parse({ pkg: 'LineChart' }))
    expect(line).toContain('/shim/line-chart.tsx')
    expect(line).toContain('@mantine/charts LineChart:')
    expect(line).toContain('/LineChart.d.ts')
    expect(line).toMatch(/\n--\n@mantine\/charts LineChart:/)

    const heading = sourceCommand.run(sourceCommand.input.parse({ pkg: 'H1' }))
    expect(heading).toContain('/shim/ui/typography.tsx')
    expect(heading).not.toContain('@mantine/')
  })

  it('skips multiline import and export-from blocks', () => {
    const src = `import {
  foo,
  Bar,
} from 'pkg'
export type {
  Baz,
} from './types.js'
export const kept = 1`
    expect(forTests.stripModuleSpecifiers(src)).toBe('export const kept = 1')

    const local = `export {
  foo,
}
export const kept = 1`
    expect(forTests.stripModuleSpecifiers(local)).toBe(local)
  })

  it('ejects BarChart, LineChart and PieChart as local files a canvas can check and render', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-eject-'))
    const out = await sourceCommand.run(sourceCommand.input.parse({ eject: ['BarChart', 'LineChart'], pkg: 'PieChart', out: dir }))
    expect(out.split('\n')).toEqual(['BarChart', 'LineChart', 'PieChart'].map(n => `wrote ${path.join(dir, `${n}.tsx`)}`))
    for (const name of ['BarChart', 'LineChart', 'PieChart']) {
      const text = fs.readFileSync(path.join(dir, `${name}.tsx`), 'utf8')
      expect(text).toContain(`export function ${name}(`)
      expect(text).toContain('from \'@flesler/cursor-canvas-web/extend\'')
      expect(text).not.toMatch(/from '\.|import\('\./)
      expect(text).not.toMatch(/^import [^\n]*;$/m)
    }
    const canvas = path.join(dir, 'ejected.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { Stack } from 'cursor/canvas'
import { BarChart } from './BarChart'
import { LineChart } from './LineChart'
import { PieChart } from './PieChart'

export default function Ejected() {
  return (
    <Stack>
      <BarChart categories={['a', 'b']} series={[{ name: 'n', data: [1, 2] }]} />
      <LineChart categories={['a', 'b']} series={[{ name: 'n', data: [1, 2], tone: 'success' }]} />
      <PieChart data={[{ label: 'a', value: 1 }, { label: 'b', value: 2 }]} donut />
    </Stack>
  )
}
`,
    )
    expect(await checkCommand.run(checkCommand.input.parse({ canvas, fast: true }))).toMatchObject({ errors: 0 })
    await generateCommand.run(generateCommand.input.parse({ canvas, formats: ['html'], quiet: true }))
    expect(fs.existsSync(path.join(dir, 'out', 'ejected.html'))).toBe(true)

    expect(() => sourceCommand.run(sourceCommand.input.parse({ eject: ['BarChart'], out: dir }))).toThrow(/exists \(pass --force/)
    expect(sourceCommand.run(sourceCommand.input.parse({ eject: ['BarChart'], out: dir, force: true }))).toContain('BarChart.tsx')
    expect(() => sourceCommand.run(sourceCommand.input.parse({ eject: ['NoSuch'], out: dir }))).toThrow(/no cursor\/canvas wrapper/)
  }, 60_000)

  it('prints wrapper source without import lines by default', () => {
    const line = sourceCommand.run(sourceCommand.input.parse({ pkg: 'LineChart' }))
    expect(line).toMatch(/export function LineChart/)
    expect(line).not.toMatch(/from '@mantine\/charts'/)

    const full = sourceCommand.run(sourceCommand.input.parse({ pkg: 'LineChart', imports: true }))
    expect(full).toMatch(/from '@mantine\/charts'/)
  })
})
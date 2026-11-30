import { describe, expect, it } from 'vitest'
import sourceCommand, { forTests } from './source.js'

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

  it('prints wrapper source without import lines by default', () => {
    const line = sourceCommand.run(sourceCommand.input.parse({ pkg: 'LineChart' }))
    expect(line).toMatch(/export function LineChart/)
    expect(line).not.toMatch(/from '@mantine\/charts'/)

    const full = sourceCommand.run(sourceCommand.input.parse({ pkg: 'LineChart', imports: true }))
    expect(full).toMatch(/from '@mantine\/charts'/)
  })
})
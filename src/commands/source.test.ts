import { describe, expect, it } from 'vitest'
import sourceCommand from './source.js'

describe('source', () => {
  it('lists names when none are given and resolves several names in one call', () => {
    const listed = sourceCommand.run(sourceCommand.input.parse({ pkg: '@mantine/charts' }))
    expect(listed).toContain('src/shim/line-chart.tsx')
    expect(listed).toContain('\nLineChart')
    expect(listed).toContain('\nBarChart')

    const several = sourceCommand.run(sourceCommand.input.parse({
      pkg: '@mantine/charts',
      name: ['LineChart', 'BarChart'],
    }))
    expect(several).toContain('LineChart:')
    expect(several).toContain('BarChart:')
    expect(several).toContain('LineChart.d.ts')
    expect(several).toContain('BarChart.d.ts')

    const hook = sourceCommand.run(sourceCommand.input.parse({ pkg: '@mantine/hooks', name: ['useDisclosure'] }))
    expect(hook).toContain('use-disclosure.d.ts')
  })
})
import { describe, expect, it } from 'vitest'
import { apiSheet } from './apiSheet.js'

describe('apiSheet', () => {
  it('matches the bundled skill reference', async () => {
    await expect(apiSheet()).toMatchFileSnapshot('../vendor/skill-bundle/references/api.md')
  })

  it('lists component props, hook generics and literal unions', () => {
    const sheet = apiSheet()
    expect(sheet).toMatch(/^- \*\*LineChart\*\* .*categories\?: string\[\].*series\?: ChartSeries\[\]/m)
    expect(sheet).toContain('- `useCanvasState<T>(key: string, defaultValue: T): [T, SetCanvasState<T>]`')
    expect(sheet).toMatch(/^- `CanvasHostTheme` .*text: \{primary, secondary, tertiary, quaternary, link, onAccent\}/m)
    expect(sheet).toContain('- `ChartTone` = "success" | "danger" | "warning" | "info" | "neutral"')
  })
})

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { typecheckCanvas } from '../typecheck/typecheck.js'
import { forTests, iconCatalog, searchIcons } from '../vendor/icons/catalog.js'
import iconCommand from './icon.js'

describe('icon', () => {
  it('ships a pinned Lucide snapshot', () => {
    const icons = iconCatalog().icons
    expect(Object.keys(icons).length).toBeGreaterThan(2000)
    expect(icons.clock.nodes.length).toBeGreaterThan(0)
  })

  it('ranks an exact name first, and finds clock from a tag', () => {
    const clock = searchIcons(['clock']).split('\n')
    expect(clock.length).toBeLessThanOrEqual(15)
    expect(clock[0]).toBe('clock: time')
    expect(searchIcons(['Clock']).split('\n')[0]).toMatch(/^clock:/)
    expect(searchIcons(['time']).split('\n').some(line => line.startsWith('clock:'))).toBe(true)
    expect(searchIcons(['delay']).split('\n').some(line => line.startsWith('clock:'))).toBe(true)
  })

  it('ANDs terms and errors when nothing matches', () => {
    const split = searchIcons(['arrow', 'down']).split('\n')
    const quoted = searchIcons(['"arrow down"']).split('\n')
    expect(split[0]).toMatch(/^arrow-down:/)
    expect(quoted[0]).toBe(split[0])
    expect(split.some(line => line.startsWith('arrow-up:'))).toBe(false)
    expect(() => searchIcons(['zzzz'])).toThrow('no icon matches "zzzz"; try broader terms like "alert", "time", "arrow"')
    expect(() => searchIcons(['arrow', 'zzzz'])).toThrow('no icon matches "arrow zzzz"')
  })

  it('prints matched tag words only when a term hit a tag, not the name', () => {
    expect(searchIcons(['clock']).split('\n')[0]).toBe('clock: time')
    const slow = searchIcons(['slow'])
    expect(slow).toContain('chevron-down: arrows · matched "slow"')
    expect(slow).toContain('chevrons-down: arrows · matched "slower"')
    expect(slow.split('\n').find(line => line.startsWith('snail:'))).toMatch(/matched "slow"/)
  })

  it('collapses numbered variants and ranks shorter names on tag ties', () => {
    const clock = searchIcons(['clock']).split('\n')
    expect(clock[0]).toBe('clock: time')
    expect(clock[1]).toBe('clock-1…clock-12: time')
    expect(clock.some((line, i) => i > 1 && /^clock-\d+:/.test(line))).toBe(false)
    const delay = searchIcons(['delay']).split('\n').slice(0, 5)
    expect(delay.some(line => line.startsWith('clock:'))).toBe(true)
  })

  it('suggests renamed icons when an exact --jsx name is missing', async () => {
    await expect(iconCommand.run(iconCommand.input.parse({ terms: ['triangle-alert'], jsx: true })))
      .rejects.toThrow(/no icon named "triangle-alert"; closest:.*triangle-exclamation-point/)
  })

  it('prints camelCased JSX for an exact name', async () => {
    const jsx = await iconCommand.run(iconCommand.input.parse({ terms: ['clock'], jsx: true }))
    expect(jsx).toMatchInlineSnapshot('"<svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Clock"><title>Clock</title><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>"')
    expect(jsx).toContain('strokeWidth={2}')
    expect(jsx).not.toContain('stroke-width')
    expect(forTests.nodesToJsx([['path', { 'stroke-width': '3', d: 'M0 0' }]])).toBe('<path strokeWidth="3" d="M0 0" />')
    const titled = await iconCommand.run(iconCommand.input.parse({ terms: ['clock'], jsx: true, size: 16, title: 'Pending' }))
    expect(titled).toContain('width={16}')
    expect(titled).toContain('aria-label="Pending"')
    expect(titled).toContain('<title>Pending</title>')
    await expect(iconCommand.run(iconCommand.input.parse({ terms: ['clok'], jsx: true }))).rejects.toThrow(/no icon named "clok"; closest: clock/)
  })

  it('typechecks the JSX pasted into a canvas', async () => {
    const jsx = await iconCommand.run(iconCommand.input.parse({ terms: ['clock'], jsx: true }))
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-icon-'))
    const canvas = path.join(dir, 'icon.canvas.tsx')
    fs.writeFileSync(canvas, `import { Stack, Text } from 'cursor/canvas'
export default function IconSnippet() {
  return <Stack><Text>Clock</Text>${jsx}</Stack>
}
`)
    expect(typecheckCanvas(canvas).errors).toEqual([])
  })
})

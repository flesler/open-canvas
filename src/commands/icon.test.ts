import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { findIcon, iconInlineTsx, iconNodes, lucideIndex, searchIcons, unknownIcon } from '../icons/lucide.js'
import { typecheckCanvas } from '../typecheck/typecheck.js'

describe('icon', () => {
  it('reads every icon from the installed lucide-react, with an exported canonical name', () => {
    const { icons, byExport } = lucideIndex()
    expect(icons.length).toBeGreaterThan(2000)
    expect(icons.filter(icon => !byExport.has(icon.name))).toEqual([])
    expect(iconNodes('clock')).toEqual([['circle', { cx: '12', cy: '12', r: '10' }], ['path', { d: 'M12 6v6l4 2' }]])
  })

  it('resolves import names, slugs and old names', () => {
    expect(findIcon('Clock')?.slug).toBe('clock')
    expect(findIcon('clock')?.name).toBe('Clock')
    expect(findIcon('TriangleAlert')?.slug).toBe('triangle-exclamation-point')
    expect(findIcon('triangle-alert')?.name).toBe('TriangleExclamationPoint')
    expect(findIcon('Clok')).toBeUndefined()
    expect(unknownIcon('Clok')).toMatch(/^no icon named "Clok"; closest: Clock/)
  })

  it('prints import names, exact match first, numbered variants on one line', () => {
    const clock = searchIcons(['clock']).split('\n')
    expect(clock.slice(0, 2)).toEqual(['Clock', 'Clock1…Clock12'])
    expect(clock.length).toBeLessThanOrEqual(15)
    expect(searchIcons(['Clock']).split('\n')[0]).toBe('Clock')
  })

  it('ANDs words, treats a quoted phrase like separate words, and notes the old name that matched', () => {
    const split = searchIcons(['arrow', 'down']).split('\n')
    expect(split[0]).toBe('ArrowDown')
    expect(searchIcons(['"arrow down"']).split('\n')[0]).toBe('ArrowDown')
    expect(split.some(line => line === 'ArrowUp')).toBe(false)
    expect(searchIcons(['triangle', 'alert'])).toContain('TriangleExclamationPoint')
    expect(() => searchIcons(['zzzz'])).toThrow(/^no icon matches "zzzz"/)
  })

  it('inlines an icon with lucide-react props for the Cursor IDE, and the result typechecks', () => {
    const inline = iconInlineTsx('Slow', 'clock')
    expect(inline).toMatch(/^const Slow = \(\{ size = 24, color = "currentColor", strokeWidth = 2,/)
    expect(inline).toContain('<circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-icon-'))
    const canvas = path.join(dir, 'inline.canvas.tsx')
    fs.writeFileSync(canvas, `import { Stack } from 'cursor/canvas'\n${inline}\nexport default function C() {\n  return <Stack><Slow size={12} color="red" aria-label="Slow" /></Stack>\n}\n`)
    expect(typecheckCanvas(canvas).errors).toEqual([])
  })

  it('typechecks a canvas that imports lucide-react, and names a wrong icon', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-icon-'))
    const ok = path.join(dir, 'ok.canvas.tsx')
    fs.writeFileSync(ok, 'import { Stack } from \'cursor/canvas\'\nimport { Clock, TriangleAlert } from \'lucide-react\'\nexport default function C() {\n  return <Stack><Clock size={12} /><TriangleAlert strokeWidth={1.5} /></Stack>\n}\n')
    expect(typecheckCanvas(ok).errors).toEqual([])
    const bad = path.join(dir, 'bad.canvas.tsx')
    fs.writeFileSync(bad, 'import { Clok } from \'lucide-react\'\nexport default function C() {\n  return <Clok />\n}\n')
    expect(typecheckCanvas(bad).errors.join('\n')).toMatch(/Clok/)
  })
})

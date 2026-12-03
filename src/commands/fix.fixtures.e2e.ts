import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FIX_CASES, checkCanvas, copyFixFixture, fixCanvas, verdictLine } from './fixE2eHarness.js'

describe.concurrent('fix fixtures', () => {
  for (const c of FIX_CASES) {
    it(`${c.name}: check reports it, fix clears it`, async () => {
      const canvas = copyFixFixture(c.name)
      const before = await checkCanvas(canvas)
      for (const problem of c.problems) {
        expect(before.text).toMatch(problem)
      }
      expect(verdictLine(before.text)).not.toBe('OK')

      const fixed = await fixCanvas(canvas)
      expect(fixed.text).toMatch(new RegExp(`^FIX · ${c.edits} edits?\\n`))
      expect(verdictLine(fixed.text)).toBe('OK')
      const source = fs.readFileSync(canvas, 'utf8')
      for (const line of c.fixed) {
        expect(source).toContain(line)
      }
    })
  }

  it('second fix is a no-op once check is OK', async () => {
    const canvas = copyFixFixture('lint')
    expect(verdictLine((await fixCanvas(canvas)).text)).toBe('OK')
    expect((await fixCanvas(canvas)).text).toMatch(/^FIX · nothing to fix automatically\n/)
  })

  it('manual: leaves a computed height alone and keeps the error', async () => {
    const canvas = copyFixFixture('manual')
    const original = fs.readFileSync(canvas, 'utf8')
    const result = await fixCanvas(canvas)
    expect(result.text).toMatch(/^FIX · nothing to fix automatically\n/)
    expect(result.errors).toBe(1)
    expect(fs.readFileSync(canvas, 'utf8')).toBe(original)
  })
})
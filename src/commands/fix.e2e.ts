import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FIX_CASES, checkCanvas, copyFixFixture, fixCanvas, verdictLine } from './fixE2eHarness.js'

describe.concurrent('fix --stage', () => {
  it('git diff shows only the fixes', async () => {
    const canvas = copyFixFixture('lint')
    const git = (...args: string[]) => execFileSync('git', args, { cwd: path.dirname(canvas), encoding: 'utf8' })
    git('init', '-q')
    const agentEdit = fs.readFileSync(canvas, 'utf8').replace('rows</Text>', 'rows total</Text>')
    fs.writeFileSync(canvas, agentEdit)
    expect((await fixCanvas(canvas, true)).text).toMatch(/^FIX · 2 edits \(staged before: `git diff` shows the fixes\)\n/)
    const diff = git('diff', '--', 'x.canvas.tsx')
    expect(diff).toContain('-const rows = d.rows as unknown as [string, number][]')
    expect(diff).toContain("+      <PieChart data={[{ label: 'Done', value: 40 }")
    expect(diff).not.toMatch(/^[-+].*rows total/m)
    expect(git('diff', '--cached', '--', 'x.canvas.tsx')).toContain('rows total')
  })

  it('outside git still fixes and says why nothing was staged', async () => {
    const canvas = copyFixFixture('lint')
    expect((await fixCanvas(canvas, true)).text).toMatch(/^FIX · 2 edits \(not staged: not a git repository\)\n/)
    expect(fs.readFileSync(canvas, 'utf8')).toContain('const rows = d.rows\n')
  })
})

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

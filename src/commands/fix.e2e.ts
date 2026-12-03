import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { pathInPkg } from '../util/paths.js'
import checkCommand from './check.js'
import fixCommand from './fix.js'

const FIXTURES = pathInPkg('test', 'fix-fixtures')

// Each fixture is a folder with `x.canvas.tsx`; `fixed` lines must all appear in the edited file.
const CASES: { name: string; problems: RegExp[]; edits: number; fixed: string[] }[] = [
  { name: 'lint', problems: [/unneeded cast/, /already has a percent/], edits: 2, fixed: ['const rows = d.rows\n', "label: 'Done'"] },
  { name: 'value-labels', problems: [/line chart \(\S*x\.canvas\.tsx:5:\d+\): .* overlaps .*height ≥ \d+/], edits: 1, fixed: ['height={'] },
  { name: 'value-labels-default', problems: [/overlaps .*height ≥ \d+/], edits: 1, fixed: ['<LineChart height={'] },
  { name: 'bar-labels', problems: [/only 10 of 20 bar labels drawn, the rest skipped to fit: height ≥ 396/], edits: 1, fixed: ['height={396}'] },
  { name: 'dots', problems: [/dots .* apart smear together/], edits: 1, fixed: ['<Trend withDots={false}'] },
  { name: 'small-svg', problems: [/SMALL TEXT · 1 warning/, /fontSize ≥ 16/], edits: 2, fixed: ['fontSize={16}', 'fontSize: 16'] },
  { name: 'value-suffix-caption', problems: [/y-axis ticks cut off/, /valueSuffix to the caption/], edits: 1, fixed: ['median growth (MiB)'] },
  { name: 'value-suffix-insert', problems: [/y-axis ticks cut off/], edits: 2, fixed: ['Y-axis: values in MiB'] },
]

function copyFixture(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `oc-fix-${name}-`))
  fs.cpSync(path.join(FIXTURES, name), dir, { recursive: true })
  return path.join(dir, 'x.canvas.tsx')
}

const check = (canvas: string) => checkCommand.run(checkCommand.input.parse({ canvas }))
const fix = (canvas: string, stage = false) => fixCommand.run(fixCommand.input.parse({ canvas, stage }))
const verdict = (text: string) => text.split('\n').at(-1)

// Each case is an isolated tmp canvas + full render stack; run in parallel (fix already re-checks after edits).
describe.concurrent('fix end to end', () => {
  for (const c of CASES) {
    it(`${c.name}: check reports it, fix clears it`, async () => {
      const canvas = copyFixture(c.name)
      const before = await check(canvas)
      for (const problem of c.problems) {
        expect(before.text).toMatch(problem)
      }
      expect(verdict(before.text)).not.toBe('OK')

      const fixed = await fix(canvas)
      expect(fixed.text).toMatch(new RegExp(`^FIX · ${c.edits} edits?\\n`))
      expect(verdict(fixed.text)).toBe('OK')
      const source = fs.readFileSync(canvas, 'utf8')
      for (const line of c.fixed) {
        expect(source).toContain(line)
      }
    })
  }

  it('second fix is a no-op once check is OK', async () => {
    const canvas = copyFixture('lint')
    expect(verdict((await fix(canvas)).text)).toBe('OK')
    expect((await fix(canvas)).text).toMatch(/^FIX · nothing to fix automatically\n/)
  })

  it('--stage: git diff shows only the fixes', async () => {
    const canvas = copyFixture('lint')
    const git = (...args: string[]) => execFileSync('git', args, { cwd: path.dirname(canvas), encoding: 'utf8' })
    git('init', '-q')
    const agentEdit = fs.readFileSync(canvas, 'utf8').replace('rows</Text>', 'rows total</Text>')
    fs.writeFileSync(canvas, agentEdit)
    expect((await fix(canvas, true)).text).toMatch(/^FIX · 2 edits \(staged before: `git diff` shows the fixes\)\n/)
    const diff = git('diff', '--', 'x.canvas.tsx')
    expect(diff).toContain('-const rows = d.rows as unknown as [string, number][]')
    expect(diff).toContain("+      <PieChart data={[{ label: 'Done', value: 40 }")
    expect(diff).not.toMatch(/^[-+].*rows total/m)
    expect(git('diff', '--cached', '--', 'x.canvas.tsx')).toContain('rows total')
  })

  it('--stage outside git still fixes and says why nothing was staged', async () => {
    const canvas = copyFixture('lint')
    expect((await fix(canvas, true)).text).toMatch(/^FIX · 2 edits \(not staged: not a git repository\)\n/)
    expect(fs.readFileSync(canvas, 'utf8')).toContain('const rows = d.rows\n')
  })

  it('manual: leaves a computed height alone and keeps the error', async () => {
    const canvas = copyFixture('manual')
    const original = fs.readFileSync(canvas, 'utf8')
    const result = await fix(canvas)
    expect(result.text).toMatch(/^FIX · nothing to fix automatically\n/)
    expect(result.errors).toBe(1)
    expect(fs.readFileSync(canvas, 'utf8')).toBe(original)
  })
})

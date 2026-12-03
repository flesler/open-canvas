import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { copyFixFixture, fixCanvas } from './fixE2eHarness.js'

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
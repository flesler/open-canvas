import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { z } from 'zod'
import { applyEdits, formatEdits, planFixes, restoreFiles } from '../fix/plan.js'
import { defineCommand } from '../util/defineCommand.js'
import { formatCheck } from '../typecheck/report.js'
import type { CheckResult } from '../typecheck/report.js'
import { typecheckCanvas } from '../typecheck/typecheck.js'
import checkCommand, { gatherCheck } from './check.js'

const fixInput = checkCommand.input.omit({ fast: true }).extend({
  dryRun: z.boolean().default(false).describe('list the edits without writing them'),
  stage: z.boolean().default(false).describe('git add the files before editing, so `git diff` shows only the fixes'),
})

export type FixInput = z.infer<typeof fixInput>

export default defineCommand({
  meta: {
    description: 'Apply the fixes check can determine on its own (value-label height, literal valueSuffix when y-axis ticks clip, horizontal bar height, withDots, small SVG fontSize, JSON casts, % in pie labels), then print the edits and a fresh check. Leaves everything else to you; reverts if the edits break types',
  },
  input: fixInput,
  run: executeFix,
})

async function executeFix(opts: FixInput): Promise<CheckResult> {
  const before = await gatherCheck({ ...opts, fast: false })
  const report = (head: string[], result = formatCheck(before.report, opts)) => ({ ...result, text: [...head, '', result.text].join('\n') })
  if (before.report.typeErrors.length) {
    return report(['FIX · skipped: fix the type errors first'])
  }
  const edits = planFixes({ lint: before.report.lint, measure: before.measure })
  if (!edits.length) {
    return report([`FIX · nothing to fix automatically${opts.dryRun ? ' (dry run)' : ''}`])
  }
  const lines = formatEdits(edits, path.dirname(path.resolve(opts.canvas)))
  if (opts.dryRun) {
    return report([`FIX · ${edits.length} edit${edits.length === 1 ? '' : 's'} (dry run, nothing written)`, ...lines])
  }
  const staged = opts.stage ? stageFiles([...new Set(edits.map(e => e.file))]) : undefined
  const originals = applyEdits(edits)
  const types = typecheckCanvas(opts.canvas)
  if (types.errors.length) {
    restoreFiles(originals)
    return report(['FIX · reverted: the edits broke types', ...lines, ...types.errors])
  }
  const after = await gatherCheck({ ...opts, fast: false })
  return report([`FIX · ${edits.length} edit${edits.length === 1 ? '' : 's'}${staged ?? ''}`, ...lines], formatCheck(after.report, opts))
}

/** Returns the header note: what `git diff` will show, or why nothing was staged. */
function stageFiles(files: string[]): string {
  try {
    for (const file of files) {
      execFileSync('git', ['add', '--', path.basename(file)], { cwd: path.dirname(file), stdio: 'pipe' })
    }
    return ' (staged before: `git diff` shows the fixes)'
  } catch (err) {
    const reason = String((err as { stderr?: Buffer }).stderr ?? err).trim().split('\n')[0].replace(/^fatal: /, '').replace(/ \(.*$/, '')
    return ` (not staged: ${reason})`
  }
}

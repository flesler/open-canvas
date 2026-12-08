import path from 'node:path'
import { z } from 'zod'
import { runOutline } from '../outline/index.js'
import { renderProblems } from '../outline/problems.js'
import { isNarrowed } from '../render/index.js'
import type { StagedOutline } from '../render/index.js'
import { defineCommand } from '../util/defineCommand.js'
import { parseSelectors } from '../util/index.js'
import { formatCheck } from '../typecheck/report.js'
import type { CheckReport, CheckResult } from '../typecheck/report.js'
import { typecheckCanvas } from '../typecheck/typecheck.js'
import outlineCommand, { OUTLINE_VIEW_ONLY } from './outline.js'

const checkInput = outlineCommand.input.omit(OUTLINE_VIEW_ONLY).extend({
  fast: z.boolean().default(false).describe('typecheck and LINT only, no render (no TEXT, CONTRAST, DATA, SIZE or CONSOLE)'),
  warns: z.boolean().default(true).describe('print warnings; --no-warns prints errors only and counts warnings in the verdict'),
  maxWarnings: z.coerce.number().int().nonnegative().optional().describe('exit 1 when warnings exceed this count; omit and warnings stay non-blocking'),
})

export type CheckInput = z.infer<typeof checkInput>

export type { CheckResult } from '../typecheck/report.js'

/** Default `check` exits only on errors. `--max-warnings 0` also exits when warnings exceed the cap. */
export function checkFailed(result: CheckResult, maxWarnings?: number): boolean {
  return result.errors > 0 || (maxWarnings !== undefined && result.warnings > maxWarnings)
}

export default defineCommand({
  meta: {
    description: 'Is it right? Typecheck + LINT, then render and report TEXT, CONTRAST, DATA, SIZE, CONSOLE and LINKS problems; prints only problems, then OK or N errors; exit 1 on errors (--max-warnings also exits above that count). --fast: typecheck + LINT only',
  },
  input: checkInput,
  run: executeCheck,
})

async function executeCheck(opts: CheckInput): Promise<CheckResult> {
  const { report } = await gatherCheck(opts)
  return formatCheck(report, opts)
}

/** What `check` reports, plus the raw measurements `fix` plans its edits from. */
export async function gatherCheck(opts: CheckInput): Promise<{ report: CheckReport; measure?: StagedOutline }> {
  const { errors, lint } = typecheckCanvas(opts.canvas)
  const dir = path.dirname(path.resolve(opts.canvas))
  if (opts.fast) {
    return { report: { typeErrors: errors, lint, dir } }
  }
  let measure: StagedOutline | undefined
  let render: CheckReport['render']
  try {
    const outline = await runOutline(opts)
    const { format, size } = outline
    measure = outline.measure
    const narrowed = isNarrowed({ selectors: parseSelectors(opts.selector), page: opts.page })
    render = { problems: renderProblems(measure, { page: format.page, narrowed, size, dir }) }
  } catch (e) {
    render = { failed: e instanceof Error ? e.message : String(e) }
  }
  return { report: { typeErrors: errors, lint, render, dir }, measure }
}

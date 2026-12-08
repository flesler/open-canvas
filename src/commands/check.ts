import fs from 'node:fs'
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
  canvas: z.string().describe('path to *.canvas.tsx, or a directory to check every *.canvas.tsx under it').meta({ positional: true }),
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
  if (fs.statSync(opts.canvas, { throwIfNoEntry: false })?.isDirectory()) {
    return checkAll(opts)
  }
  const { report } = await gatherCheck(opts)
  return formatCheck(report, opts)
}

const CHECK_PARALLEL = 4

/** Every `*.canvas.tsx` under `dir`, skipping dependencies, build output, and dot folders. */
export function canvasesUnder(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter(e => e.isFile() && e.name.endsWith('.canvas.tsx'))
    .map(e => path.join(e.parentPath, e.name))
    .filter(f => !path.relative(dir, f).split(path.sep).some(seg => seg === 'node_modules' || seg === 'dist' || seg === '_build' || seg.startsWith('.')))
    .sort()
}

/** Checks a directory: only canvases with problems print their report, then one verdict line for all. */
async function checkAll(opts: CheckInput): Promise<CheckResult> {
  const files = canvasesUnder(opts.canvas)
  if (!files.length) {
    throw new Error(`no *.canvas.tsx under ${opts.canvas}`)
  }
  const results: CheckResult[] = new Array(files.length)
  let next = 0
  const worker = async () => {
    while (next < files.length) {
      const i = next++
      results[i] = await executeCheck({ ...opts, canvas: files[i] })
    }
  }
  await Promise.all(Array.from({ length: Math.min(CHECK_PARALLEL, files.length) }, worker))
  const blocks = files.flatMap((f, i) => (results[i].text === 'OK' ? [] : [`== ${path.relative(process.cwd(), f)}\n${results[i].text}`]))
  const errors = results.reduce((n, r) => n + r.errors, 0)
  const warnings = results.reduce((n, r) => n + r.warnings, 0)
  const failing = results.filter(r => r.errors).length
  const ok = results.filter(r => r.text === 'OK').length
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const tally = [`${ok} OK`, failing ? `${failing} failing` : '', warnings ? plural(warnings, 'warning') : ''].filter(Boolean).join(' · ')
  return { text: [...blocks, `${files.length} canvas${files.length === 1 ? '' : 'es'}: ${tally}`].join('\n\n'), errors, warnings }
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

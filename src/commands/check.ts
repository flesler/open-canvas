import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { runOutline } from '../outline/index.js'
import { renderProblems } from '../outline/problems.js'
import { diffTextLines, formatTextChanges, replaceTextSnapshot, textSnapshotPath } from '../outline/textSnapshot.js'
import type { TextSnapshot } from '../outline/textSnapshot.js'
import { isNarrowed } from '../render/index.js'
import type { ChartData, StagedOutline } from '../render/index.js'
import { defineCommand } from '../util/defineCommand.js'
import { parseSelectors } from '../util/index.js'
import { runPre } from '../util/runPre.js'
import { formatProseNumbers, proseNumbers } from '../typecheck/proseNumbers.js'
import { formatCheck } from '../typecheck/report.js'
import type { CheckReport, CheckResult } from '../typecheck/report.js'
import { typecheckCanvas } from '../typecheck/typecheck.js'
import outlineCommand, { OUTLINE_VIEW_ONLY } from './outline.js'

const checkInput = outlineCommand.input.omit(OUTLINE_VIEW_ONLY).extend({
  pre: z.string().optional().describe('shell command to run first, e.g. the data script; check stops with its output when it fails'),
  fast: z.boolean().default(false).describe('typecheck and LINT only, no render (no TEXT, DATA, SIZE, CONSOLE or TEXT CHANGES)'),
  warns: z.boolean().default(true).describe('print warnings; --no-warns prints errors only and counts warnings in the verdict'),
})

export type CheckInput = z.infer<typeof checkInput>

export type { CheckResult } from '../typecheck/report.js'

export const forTests = { textChangeLines }

export default defineCommand({
  meta: {
    description: 'Is it right? Run --pre, typecheck + LINT, then render and report TEXT, DATA, SIZE and CONSOLE problems and TEXT CHANGES since the last check (snapshot in <out>/<stem>.check.txt); prints only problems and changes, then OK or N errors; exit 1 on errors. --fast: typecheck + LINT only',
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
  if (opts.pre) {
    runPre(opts.pre, 'check')
  }
  const { errors, lint } = typecheckCanvas(opts.canvas)
  if (opts.fast) {
    return { report: { typeErrors: errors, lint } }
  }
  let measure: StagedOutline | undefined
  let render: CheckReport['render']
  try {
    const outline = await runOutline({ ...opts, text: true })
    const { format, size } = outline
    measure = outline.measure
    const narrowed = isNarrowed({ selectors: parseSelectors(opts.selector), page: opts.page })
    const snapshot = narrowed ? undefined : textSnapshotPath(opts.canvas, opts.out)
    const imports = importsDigest(size.data.map(d => path.resolve(path.dirname(opts.canvas), d.file)))
    const current: TextSnapshot = { lines: measure.textLines ?? [], data: chartDataDigest(measure.charts), imports }
    const previous = snapshot && measure.textLines ? replaceTextSnapshot(snapshot, current) : undefined
    // Only when the data moved: listed every run, typed numbers would be noise.
    const dataMoved = !!(previous?.imports && imports && previous.imports !== imports)
    render = {
      problems: renderProblems(measure, { page: format.page, narrowed, size }),
      textChanges: textChangeLines(current, snapshot && shortestPath(snapshot), previous),
      proseNumbers: dataMoved ? formatProseNumbers(proseNumbers(path.resolve(opts.canvas))) : undefined,
    }
  } catch (e) {
    render = { failed: e instanceof Error ? e.message : String(e) }
  }
  return { report: { typeErrors: errors, lint, render }, measure }
}

/** Nothing when the text is unchanged; `snapshot` is undefined under `--page`/`--selector`. */
function textChangeLines(current: TextSnapshot, snapshot: string | undefined, previous: TextSnapshot | undefined): string[] | undefined {
  if (!snapshot) {
    return ['TEXT CHANGES · skipped under --page/--selector']
  }
  if (!previous) {
    return [`TEXT CHANGES · baseline saved (${snapshot})`]
  }
  const changes = diffTextLines(previous.lines, current.lines)
  if (changes.length) {
    return formatTextChanges(changes, snapshot)
  }
  if (previous.data && current.data && previous.data !== current.data) {
    return ['TEXT CHANGES · none, but chart data changed: recheck prose that describes it']
  }
  return undefined
}

/** One fingerprint for every chart's data; undefined when nothing was probed. */
function chartDataDigest(charts: ChartData[] | undefined): string | undefined {
  const digests = charts?.map(c => c.digest ?? '') ?? []
  return digests.length ? createHash('sha1').update(digests.join('\n')).digest('hex').slice(0, 12) : undefined
}

/** One fingerprint for the contents of every imported data file; undefined when there are none. */
function importsDigest(files: string[]): string | undefined {
  if (!files.length) {
    return undefined
  }
  const hash = createHash('sha1')
  for (const f of [...files].sort()) {
    hash.update(f).update('\0').update(fs.existsSync(f) ? fs.readFileSync(f) : '').update('\0')
  }
  return hash.digest('hex').slice(0, 12)
}

function shortestPath(file: string): string {
  const rel = path.relative(process.cwd(), file)
  return rel.length < file.length ? rel : file
}

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { z } from 'zod'
import { runOutline } from '../outline/index.js'
import { renderProblems } from '../outline/problems.js'
import { diffTextLines, formatTextChanges, replaceTextSnapshot, textSnapshotPath } from '../outline/textSnapshot.js'
import { isNarrowed } from '../render/index.js'
import type { TextLine } from '../render/index.js'
import { defineCommand } from '../util/defineCommand.js'
import { parseSelectors } from '../util/index.js'
import { formatCheck } from '../typecheck/report.js'
import type { CheckReport, CheckResult } from '../typecheck/report.js'
import { typecheckCanvas } from '../typecheck/typecheck.js'
import outlineCommand from './outline.js'

const checkInput = outlineCommand.input.omit({ text: true, slack: true, maxLines: true }).extend({
  pre: z.string().optional().describe('shell command to run first, e.g. the data script; check stops with its output when it fails'),
  fast: z.boolean().default(false).describe('typecheck and LINT only, no render (no TEXT, DATA, SIZE, CONSOLE or TEXT CHANGES)'),
})

export type CheckInput = z.infer<typeof checkInput>

export type { CheckResult } from '../typecheck/report.js'

export const forTests = { textChangeLines }

export default defineCommand({
  meta: {
    description: 'Is it right? Run --pre, typecheck + LINT, then render and report TEXT, DATA, SIZE and CONSOLE problems and TEXT CHANGES since the last check (snapshot in <out>/<stem>.text.txt); prints only problems and changes, then OK or N problems; exit 1 on errors. --fast: typecheck + LINT only',
  },
  input: checkInput,
  run: executeCheck,
})

async function executeCheck(opts: CheckInput): Promise<CheckResult> {
  if (opts.pre) {
    runPre(opts.pre)
  }
  const { errors, lint } = typecheckCanvas(opts.canvas)
  if (opts.fast) {
    return formatCheck({ typeErrors: errors, lint })
  }
  let render: CheckReport['render']
  try {
    const { measure, format, size } = await runOutline({ ...opts, text: true })
    const narrowed = isNarrowed({ selectors: parseSelectors(opts.selector), page: opts.page })
    const snapshot = narrowed ? undefined : textSnapshotPath(opts.canvas, opts.out)
    const previous = snapshot && measure.textLines ? replaceTextSnapshot(snapshot, measure.textLines) : undefined
    render = {
      problems: renderProblems(measure, { page: format.page, size }),
      textChanges: textChangeLines(measure.textLines ?? [], snapshot && shortestPath(snapshot), previous),
    }
  } catch (e) {
    render = { failed: e instanceof Error ? e.message : String(e) }
  }
  return formatCheck({ typeErrors: errors, lint, render })
}

/** Nothing when the text is unchanged; `snapshot` is undefined under `--page`/`--selector`. */
function textChangeLines(current: TextLine[], snapshot: string | undefined, previous: TextLine[] | undefined): string[] | undefined {
  if (!snapshot) {
    return ['TEXT CHANGES · skipped under --page/--selector (the snapshot holds the full canvas)']
  }
  if (!previous) {
    return [`TEXT CHANGES · baseline saved to ${snapshot}; the next check lists changed lines`]
  }
  const changes = diffTextLines(previous, current)
  return changes.length ? formatTextChanges(changes, snapshot) : undefined
}

function shortestPath(file: string): string {
  const rel = path.relative(process.cwd(), file)
  return rel.length < file.length ? rel : file
}

function runPre(command: string): void {
  const res = spawnSync(command, { shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (res.status === 0) {
    return
  }
  const output = `${res.stdout ?? ''}${res.stderr ?? ''}`.trimEnd()
  const why = res.error ? res.error.message : res.signal ? `killed by ${res.signal}` : `exit ${res.status}`
  throw new Error(`check: --pre failed (${why}): ${command}${output ? `\n${output}` : ''}`)
}

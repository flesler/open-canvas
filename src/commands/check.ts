import { spawnSync } from 'node:child_process'
import { z } from 'zod'
import { outlineSections, runOutline } from '../outline/index.js'
import type { OutlineSections } from '../outline/index.js'
import { defineCommand } from '../util/defineCommand.js'
import { formatLint } from '../verify/lint.js'
import type { LintWarning } from '../verify/lint.js'
import { typecheckCanvas } from '../verify/typecheck.js'
import outlineCommand from './outline.js'

const checkInput = outlineCommand.input.omit({ text: true }).extend({
  pre: z.string().optional().describe('shell command to run first, e.g. the data script; check stops with its output when it fails'),
})

export type CheckResult = {
  /** Only problems and changes, ending with the verdict line. */
  text: string;
  errors: number;
  warnings: number
}

export const forTests = { formatCheck }

export default defineCommand({
  meta: {
    description: 'Run --pre, verify, and outline --text; print only errors, warnings and text changes, then OK or N problems (exit 1 on errors)',
  },
  input: checkInput,
  run: executeCheck,
})

async function executeCheck(opts: z.infer<typeof checkInput>): Promise<CheckResult> {
  if (opts.pre) {
    runPre(opts.pre)
  }
  const { errors, lint } = typecheckCanvas(opts.canvas)
  let outline: CheckInput['outline']
  try {
    const { measure, format } = await runOutline({ ...opts, text: true })
    outline = { sections: outlineSections(measure, format), baseline: format.previous ? undefined : format.snapshot }
  } catch (e) {
    outline = { failed: e instanceof Error ? e.message : String(e) }
  }
  return formatCheck({ typeErrors: errors, lint, outline })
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

type CheckInput = {
  typeErrors: string[];
  lint: LintWarning[];
  /** `baseline`: snapshot path written on the first `--text` run (nothing to diff yet). */
  outline: { sections: OutlineSections; baseline?: string } | { failed: string }
}

/**
 * Errors: type errors, outline failure, TEXT problems, console errors.
 * Warnings: LINT, DATA ⚠, SIZE ⚠, console warnings. PAGES and TEXT CHANGES are information.
 */
function formatCheck(input: CheckInput): CheckResult {
  const blocks: string[][] = []
  let errors = input.typeErrors.length
  let warnings = input.lint.length
  if (errors) {
    blocks.push([`TYPES · ${errors} error${errors === 1 ? '' : 's'}`, ...input.typeErrors])
  }
  if (input.lint.length) {
    blocks.push(formatLint(input.lint).split('\n'))
  }
  if ('failed' in input.outline) {
    errors += 1
    blocks.push([`OUTLINE · failed: ${input.outline.failed}`])
  } else {
    const { sections, baseline } = input.outline
    const { text, data, size, console: logs, pages, textChanges } = sections
    errors += text.problems + (logs?.errors ?? 0)
    warnings += (data?.warnings ?? 0) + (size?.warnings ?? 0) + (logs?.warnings ?? 0)
    if (text.problems) {
      blocks.push(text.lines)
    }
    if (data?.warnings) {
      blocks.push(data.flagged)
    }
    if (logs && logs.errors + logs.warnings) {
      blocks.push(logs.lines)
    }
    if (size?.warnings) {
      blocks.push(size.lines)
    }
    if (pages) {
      blocks.push([pages])
    }
    if (textChanges?.changes) {
      blocks.push(textChanges.lines)
    } else if (baseline) {
      blocks.push([`TEXT CHANGES · baseline saved to ${baseline}; the next check lists changed lines`])
    }
  }
  const total = errors + warnings
  const verdict = total
    ? `${total} problem${total === 1 ? '' : 's'} (${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'})`
    : 'OK'
  return { text: [...blocks.map(b => b.join('\n')), verdict].join('\n\n'), errors, warnings }
}

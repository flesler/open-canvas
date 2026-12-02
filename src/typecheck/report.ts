import type { RenderProblems } from '../outline/problems.js'
import { formatLint } from './lint.js'
import type { LintWarning } from './lint.js'

export type CheckResult = {
  /** Only problems and changes, ending with the verdict line. */
  text: string;
  errors: number;
  warnings: number
}

export type CheckReport = {
  typeErrors: string[];
  lint: LintWarning[];
  /** Absent with `--fast`. `textChanges`: information lines (changed text, first baseline, or why there is no snapshot). */
  render?: { problems: RenderProblems; textChanges?: string[] } | { failed: string }
}

/**
 * Errors: type errors, render failure, TEXT problems, console errors.
 * Warnings: LINT, SMALL TEXT, DATA ⚠, SIZE ⚠, console warnings; `warns: false` counts them without printing.
 * TEXT CHANGES is information.
 */
export function formatCheck(report: CheckReport, { warns = true }: { warns?: boolean } = {}): CheckResult {
  const blocks: string[][] = []
  let errors = report.typeErrors.length
  let warnings = report.lint.length
  if (errors) {
    blocks.push([`TYPES · ${errors} error${errors === 1 ? '' : 's'}`, ...report.typeErrors])
  }
  if (warns && report.lint.length) {
    blocks.push(formatLint(report.lint).split('\n'))
  }
  const { render } = report
  if (render && 'failed' in render) {
    errors += 1
    blocks.push([`RENDER · failed: ${render.failed}`])
  } else if (render) {
    const { text, small, data, size, console: logs } = render.problems
    errors += text.errors + logs.errors
    warnings += small.warnings + data.warnings + size.warnings + logs.warnings
    if (text.errors) {
      blocks.push(text.lines)
    }
    if (warns && small.warnings) {
      blocks.push(small.lines)
    }
    if (warns && data.warnings) {
      blocks.push(data.lines)
    }
    if (logs.errors || (warns && logs.warnings)) {
      blocks.push(warns ? logs.lines : logs.lines.filter(l => !l.startsWith('\twarning')))
    }
    if (warns && size.warnings) {
      blocks.push(size.lines)
    }
    if (render.textChanges) {
      blocks.push(render.textChanges)
    }
  }
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const warned = warnings ? plural(warnings, 'warning') + (warns ? '' : ' hidden') : ''
  // Warnings never block: agents loop until OK, and chasing a nitpick costs a turn.
  const verdict = errors
    ? [plural(errors, 'error'), warned].filter(Boolean).join(', ')
    : ['OK', warned].filter(Boolean).join(' · ')
  return { text: [...blocks.map(b => b.join('\n')), verdict].join('\n\n'), errors, warnings }
}

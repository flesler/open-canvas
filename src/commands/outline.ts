import { z } from 'zod'
import { grepMatcher } from '../outline/grep.js'
import { DEFAULT_MAX_LINES, DEFAULT_SLACK_PX, formatInspect, formatOutline, runInspect, runOutline } from '../outline/index.js'
import { defineCommand } from '../util/defineCommand.js'
import { sharedCliExportOptionsSchema, sharedRuntimeExportFields } from './generate.js'

const outlineInput = sharedCliExportOptionsSchema.extend({
  canvas: z.string().describe('path to *.canvas.tsx').meta({ positional: true }),
  slack: z.coerce.number().default(DEFAULT_SLACK_PX).describe(`flag containers with at least this many empty px at the bottom (default ${DEFAULT_SLACK_PX})`),
  maxLines: z.coerce.number().default(DEFAULT_MAX_LINES).describe(`max block lines across all pages (default ${DEFAULT_MAX_LINES})`),
  text: z.boolean().default(false).describe('print the visible text per page instead of blocks'),
  grep: z.array(z.string()).default([]).describe('print only text lines matching this regex as p<page>:<line>: text (implies --text; repeatable, any matches; a leading (?i) ignores case)').meta({ alias: 'e' }),
  ignoreCase: z.boolean().default(false).describe('with --grep: ignore case').meta({ alias: 'i' }),
  smartCase: z.boolean().default(false).describe('with --grep: ignore case unless a pattern has an uppercase letter').meta({ alias: 'S' }),
  fixedStrings: z.boolean().default(false).describe('with --grep: patterns are literal strings').meta({ alias: 'F' }),
  wordRegexp: z.boolean().default(false).describe('with --grep: match whole words only (no short flag; -w is --width)'),
  invertMatch: z.boolean().default(false).describe('with --grep: print lines that do not match').meta({ alias: 'v' }),
  context: z.coerce.number().int().nonnegative().optional().describe('with --grep: lines of context around each match').meta({ alias: 'C' }),
  beforeContext: z.coerce.number().int().nonnegative().optional().describe('with --grep: lines of context before each match').meta({ alias: 'B' }),
  afterContext: z.coerce.number().int().nonnegative().optional().describe('with --grep: lines of context after each match').meta({ alias: 'A' }),
  links: z.boolean().default(false).describe('list the links per page with their href and ⚠ for ones that go nowhere'),
  inspect: z.array(z.string()).default([]).describe('deep in-place measurements for matched elements (repeatable; comma-separated ok); cannot combine with --selector'),
  ink: z.boolean().default(false).describe('with --inspect: print font, text ink, SVG ink, and contrast for every match (default: only when one element matches)'),
  ...sharedRuntimeExportFields,
})

export type OutlineInput = z.infer<typeof outlineInput>

/** Flags that only change what `outline` prints; `check` leaves them out. */
export const OUTLINE_VIEW_ONLY = {
  text: true,
  slack: true,
  maxLines: true,
  grep: true,
  ignoreCase: true,
  smartCase: true,
  fixedStrings: true,
  wordRegexp: true,
  invertMatch: true,
  context: true,
  beforeContext: true,
  afterContext: true,
  links: true,
  inspect: true,
  ink: true,
} as const

export type OutlineViewKey = keyof typeof OUTLINE_VIEW_ONLY

export { forTests } from '../outline/index.js'

export default defineCommand({
  meta: {
    description: 'Show what each PDF page contains: blocks with sizes, chart DATA and ⚠ marks under their block, or the visible text with --text, matching text lines with --grep (grep/rg flags -i -S -F -v -C -A -B), links with --links (stdout; same print layout as generate; problems and the verdict come from check)',
  },
  input: outlineInput,
  run: executeOutline,
})

async function executeOutline(opts: OutlineInput): Promise<string> {
  if (opts.inspect.length && opts.selector.length) {
    throw new Error('cannot combine --inspect with --selector (--inspect measures in place; --selector re-parents matches)')
  }
  if (opts.inspect.length) {
    if (opts.text || opts.grep.length || opts.links) {
      throw new Error('--inspect cannot combine with --text, --grep, or --links')
    }
    const { measure, format } = await runInspect(opts)
    return formatInspect(measure, format)
  }
  const grep = opts.grep.length
    ? {
      patterns: opts.grep,
      ignoreCase: opts.ignoreCase,
      smartCase: opts.smartCase,
      fixedStrings: opts.fixedStrings,
      wordRegexp: opts.wordRegexp,
      invertMatch: opts.invertMatch,
      before: opts.beforeContext ?? opts.context,
      after: opts.afterContext ?? opts.context,
    }
    : undefined
  if (grep) {
    grepMatcher(grep)
  }
  const { measure, format } = await runOutline({ ...opts, text: opts.text || !!grep })
  return formatOutline(measure, { ...format, grep, links: opts.links })
}

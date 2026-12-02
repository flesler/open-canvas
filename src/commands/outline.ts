import { z } from 'zod'
import { DEFAULT_MAX_LINES, DEFAULT_SLACK_PX, formatOutline, runOutline } from '../outline/index.js'
import { defineCommand } from '../util/defineCommand.js'
import { sharedCliExportOptionsSchema, sharedRuntimeExportFields } from './generate.js'

const outlineInput = sharedCliExportOptionsSchema.extend({
  canvas: z.string().describe('path to *.canvas.tsx').meta({ positional: true }),
  slack: z.coerce.number().default(DEFAULT_SLACK_PX).describe(`flag containers with at least this many empty px at the bottom (default ${DEFAULT_SLACK_PX})`),
  maxLines: z.coerce.number().default(DEFAULT_MAX_LINES).describe(`max block lines across all pages (default ${DEFAULT_MAX_LINES})`),
  text: z.boolean().default(false).describe('print the visible text per page instead of blocks'),
  ...sharedRuntimeExportFields,
})

export type OutlineInput = z.infer<typeof outlineInput>

export { forTests } from '../outline/index.js'

export default defineCommand({
  meta: {
    description: 'Show what each PDF page contains: blocks with sizes, chart DATA and ⚠ marks under their block, or the visible text with --text (stdout; same print layout as generate; problems and the verdict come from check)',
  },
  input: outlineInput,
  run: executeOutline,
})

async function executeOutline(opts: OutlineInput): Promise<string> {
  const { measure, format } = await runOutline(opts)
  return formatOutline(measure, format)
}

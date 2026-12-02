import { z } from 'zod'
import { formatOutline, runOutline } from '../outline/index.js'
import { defineCommand } from '../util/defineCommand.js'
import { sharedCliExportOptionsSchema, sharedRuntimeExportFields } from './generate.js'

const DEFAULT_SLACK_PX = 80
const DEFAULT_MAX_LINES = 200

const outlineInput = sharedCliExportOptionsSchema.extend({
  canvas: z.string().describe('path to *.canvas.tsx').meta({ positional: true }),
  slack: z.coerce.number().default(DEFAULT_SLACK_PX).describe(`flag containers with at least this many empty px at the bottom (default ${DEFAULT_SLACK_PX})`),
  maxLines: z.coerce.number().default(DEFAULT_MAX_LINES).describe(`max block lines across all pages (default ${DEFAULT_MAX_LINES})`),
  text: z.boolean().default(false).describe('print all visible text per page instead of blocks; saves <out>/<stem>.outline.txt and prints what changed since the last --text run'),
  ...sharedRuntimeExportFields,
})

export type OutlineInput = z.infer<typeof outlineInput>

export { forTests } from '../outline/index.js'

export default defineCommand({
  meta: {
    description: 'Print what each PDF page contains, with sizes and text problems (stdout; same print layout as generate)',
  },
  input: outlineInput,
  run: executeOutline,
})

async function executeOutline(opts: OutlineInput): Promise<string> {
  const { measure, format } = await runOutline(opts)
  return formatOutline(measure, format)
}

import { z } from 'zod'
import { formatCanvasSdkContractLine } from '../canvas/sdkContract.js'
import { defineCommand } from '../util/defineCommand.js'
import { formatLint } from '../verify/lint.js'
import { typecheckCanvas } from '../verify/typecheck.js'

const verifyInput = z.object({
  canvas: z.string().describe('path to *.canvas.tsx').meta({ positional: true }),
})

export default defineCommand({
  meta: {
    description: 'Typecheck a .canvas.tsx (cursor/canvas, data imports, bundled @mantine/*, recharts and @flesler/cursor-canvas-web/extend); LINT warnings do not fail',
  },
  input: verifyInput,
  run: executeVerify,
})

function executeVerify(input: z.infer<typeof verifyInput>): string {
  const { errors, lint: warnings } = typecheckCanvas(input.canvas)
  const lint = formatLint(warnings)
  const withLint = (text: string) => lint ? `${text}\n${lint}` : text

  if (errors.length === 0) {
    return withLint(formatCanvasSdkContractLine())
  }
  throw new Error(
    withLint(`verify failed (${errors.length} error${errors.length === 1 ? '' : 's'})\n${errors.join('\n')}`),
  )
}

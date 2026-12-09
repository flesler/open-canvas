import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { defineCommand } from '../util/defineCommand.js'
import { shimCanvasTypesPath, shimVendorDir } from '../util/paths.js'

const vendorPathInput = z.object({
  superset: z.boolean().default(false).describe('print the cursor/canvas typings check uses (SDK plus forwarded host attrs) instead'),
})

export default defineCommand({
  meta: {
    description: 'Print absolute path to shim src/vendor (canvas/SKILL.md, canvas-sdk/), or with --superset the typings check uses',
  },
  input: vendorPathInput,
  run: executeVendorPath,
})

function executeVendorPath(input: z.infer<typeof vendorPathInput>): string {
  if (input.superset) {
    return path.resolve(shimCanvasTypesPath())
  }
  const dir = path.resolve(shimVendorDir())
  const reference = path.join(dir, 'canvas', 'SKILL.md')
  const sdkIndex = path.join(dir, 'canvas-sdk', 'index.d.ts')
  if (!fs.existsSync(reference) || !fs.existsSync(sdkIndex)) {
    throw new Error(`shim vendor missing under ${dir}`)
  }
  return dir
}
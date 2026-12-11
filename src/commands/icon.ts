import os from 'node:os'
import path from 'node:path'
import { z } from 'zod'
import { searchIcons } from '../icons/lucide.js'
import { writeIconPreview } from '../icons/preview.js'
import { defineCommand } from '../util/defineCommand.js'

const iconInput = z.object({
  terms: z.array(z.string()).default([]).describe('words to search (every word must match), or names with --png').meta({ positional: true }),
  png: z.boolean().default(false).describe('write a labeled PNG of these icon names side by side, to compare them by eye'),
  out: z.string().optional().describe('with --png: output path (default: /tmp/open-canvas-icons.png)').meta({ alias: 'o' }),
  size: z.coerce.number().positive().default(32).describe('with --png: icon size in px'),
})

export default defineCommand({
  meta: {
    description: 'Search lucide-react icon names to import in a canvas, or compare some as one PNG (--png)',
  },
  input: iconInput,
  run: executeIcon,
})

async function executeIcon(input: z.infer<typeof iconInput>): Promise<string> {
  if (input.png) {
    const out = path.resolve(input.out ?? path.join(os.tmpdir(), 'open-canvas-icons.png'))
    return writeIconPreview(input.terms, out, input.size)
  }
  return searchIcons(input.terms)
}

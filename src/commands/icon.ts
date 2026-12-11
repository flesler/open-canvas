import os from 'node:os'
import path from 'node:path'
import { z } from 'zod'
import { defineCommand } from '../util/defineCommand.js'
import { renderIcon, searchIcons } from '../vendor/icons/catalog.js'
import { writeIconPreview } from '../vendor/icons/preview.js'

const iconInput = z.object({
  terms: z.array(z.string()).default([]).describe('words to search; every word must match a name or tag').meta({ positional: true }),
  jsx: z.boolean().default(false).describe('print one exact name as a JSX <svg>'),
  svg: z.boolean().default(false).describe('print one exact name as an <svg> element'),
  png: z.boolean().default(false).describe('write a labeled PNG of exact names side by side (for agents that can view images)'),
  out: z.string().optional().describe('with --png: output path (default: /tmp/open-canvas-icons.png)').meta({ alias: 'o' }),
  size: z.coerce.number().positive().default(12).describe('width and height in px (default 12)'),
  stroke: z.coerce.number().positive().default(2).describe('stroke width in the 24-unit viewBox (default 2, so 12px draws a 1px stroke)'),
  title: z.string().optional().describe('accessible name (default: the icon name in words)'),
})

export default defineCommand({
  meta: {
    description: 'Search Lucide icons, print JSX/SVG (--jsx/--svg), or compare names as one PNG (--png)',
  },
  input: iconInput,
  run: executeIcon,
})

async function executeIcon(input: z.infer<typeof iconInput>): Promise<string> {
  const flags = [input.jsx, input.svg, input.png].filter(Boolean).length
  if (flags > 1) {
    throw new Error('pass only one of --jsx, --svg, or --png')
  }
  if (input.png) {
    if (!input.terms.length) {
      throw new Error('pass icon names with --png')
    }
    const out = path.resolve(input.out ?? path.join(os.tmpdir(), 'open-canvas-icons.png'))
    return writeIconPreview(input.terms, out, Math.max(input.size, 24))
  }
  if (input.jsx || input.svg) {
    if (input.terms.length !== 1) {
      throw new Error(`${input.jsx ? '--jsx' : '--svg'} takes one icon name`)
    }
    return renderIcon(input.terms[0], {
      markup: input.jsx ? 'jsx' : 'svg',
      size: input.size,
      stroke: input.stroke,
      title: input.title,
    })
  }
  return searchIcons(input.terms)
}

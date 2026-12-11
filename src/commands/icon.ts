import { z } from 'zod'
import { defineCommand } from '../util/defineCommand.js'
import { renderIcon, searchIcons } from '../vendor/icons/catalog.js'

const iconInput = z.object({
  terms: z.array(z.string()).default([]).describe('words to search; every word must match a name or tag').meta({ positional: true }),
  jsx: z.boolean().default(false).describe('print one exact name as a JSX <svg>'),
  svg: z.boolean().default(false).describe('print one exact name as an <svg> element'),
  size: z.coerce.number().positive().default(12).describe('width and height in px (default 12)'),
  stroke: z.coerce.number().positive().default(2).describe('stroke width in the 24-unit viewBox (default 2, so 12px draws a 1px stroke)'),
  title: z.string().optional().describe('accessible name (default: the icon name in words)'),
})

export default defineCommand({
  meta: {
    description: 'Search Lucide icons, or print one as JSX (--jsx) or SVG (--svg)',
  },
  input: iconInput,
  run: executeIcon,
})

function executeIcon(input: z.infer<typeof iconInput>): string {
  if (input.jsx && input.svg) {
    throw new Error('pass either --jsx or --svg')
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

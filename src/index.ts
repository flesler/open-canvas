import type { z } from 'zod'
import checkCommand from './commands/check.js'
import fixCommand from './commands/fix.js'
import generateCommand from './commands/generate.js'
import iconCommand from './commands/icon.js'
import outlineCommand from './commands/outline.js'
import skillCommand from './commands/skill.js'
import sourceCommand from './commands/source.js'
import vendorPathCommand from './commands/vendor-path.js'

const openCanvas = {
  generate: (raw: z.input<typeof generateCommand.input>) => generateCommand.run(generateCommand.input.parse(raw)),
  check: (raw: z.input<typeof checkCommand.input>) => checkCommand.run(checkCommand.input.parse(raw)),
  fix: (raw: z.input<typeof fixCommand.input>) => fixCommand.run(fixCommand.input.parse(raw)),
  outline: (raw: z.input<typeof outlineCommand.input>) => outlineCommand.run(outlineCommand.input.parse(raw)),
  source: (raw: z.input<typeof sourceCommand.input>) => sourceCommand.run(sourceCommand.input.parse(raw)),
  icon: (raw: z.input<typeof iconCommand.input>) => iconCommand.run(iconCommand.input.parse(raw)),
  skill: (raw?: z.input<typeof skillCommand.input>) =>
    skillCommand.run(skillCommand.input.parse(raw ?? {})),
  vendorPath: (raw?: z.input<typeof vendorPathCommand.input>) =>
    vendorPathCommand.run(vendorPathCommand.input.parse(raw ?? {})),
}

export default openCanvas
import fs from 'node:fs'
import { createCli, t } from 'trpc-cli'
import { pdfPageCount } from './render/index.js'
import { formatCanvasSdkContractLine } from './canvas/sdkContract.js'
import checkCommand, { checkFailed } from './commands/check.js'
import fixCommand from './commands/fix.js'
import generateCommand from './commands/generate.js'
import iconCommand from './commands/icon.js'
import outlineCommand from './commands/outline.js'
import skillCommand from './commands/skill.js'
import sourceCommand from './commands/source.js'
import vendorPathCommand from './commands/vendor-path.js'
import pkg from './pkg.js'
import { tolerateAgentArgv } from './util/agentTolerance.js'
import { bindArrayFlags, bindBooleanFlags } from './util/booleanFlags.js'
import { shimCanvasTypesPath } from './util/paths.js'

const cliRouter = t.router({
  'vendor-path': t.procedure
    .meta(vendorPathCommand.meta)
    .input(vendorPathCommand.input)
    .handler(({ input }) => {
      console.log(vendorPathCommand.run(input))
      console.error(formatCanvasSdkContractLine())
      console.error(`cursor/canvas types: ${shimCanvasTypesPath()}`)
    }),
  skill: t.procedure
    .meta(skillCommand.meta)
    .input(skillCommand.input)
    .handler(async ({ input }) => {
      const result = await skillCommand.run(input)
      if (typeof result === 'string') {
        console.error(
          'Install with `open-canvas skill <dir>`. Vendor docs: `open-canvas vendor-path`.\n',
        )
        process.stdout.write(result)
        return
      }
      console.error(result.status)
      console.error(formatCanvasSdkContractLine())
    }),
  source: t.procedure
    .meta(sourceCommand.meta)
    .input(sourceCommand.input)
    .handler(({ input }) => {
      console.log(sourceCommand.run(input))
    }),
  icon: t.procedure
    .meta(iconCommand.meta)
    .input(iconCommand.input)
    .handler(async ({ input }) => {
      console.log(await iconCommand.run(input))
    }),
  check: t.procedure
    .meta(checkCommand.meta)
    .input(checkCommand.input)
    .handler(async ({ input }) => {
      const result = await checkCommand.run(input)
      await new Promise<void>((resolve) => {
        process.stdout.write(`${result.text}\n`, () => resolve())
      })
      // trpc-cli exits 0 after a handler returns, so exit here (stdout is flushed above).
      if (checkFailed(result, input.maxWarnings)) {
        process.exit(1)
      }
    }),
  fix: t.procedure
    .meta(fixCommand.meta)
    .input(fixCommand.input)
    .handler(async ({ input }) => {
      const result = await fixCommand.run(input)
      await new Promise<void>((resolve) => {
        process.stdout.write(`${result.text}\n`, () => resolve())
      })
      if (result.errors) {
        process.exit(1)
      }
    }),
  outline: t.procedure
    .meta(outlineCommand.meta)
    .input(outlineCommand.input)
    .handler(async ({ input }) => {
      const text = await outlineCommand.run(input)
      process.stdout.write(text)
      process.stdout.write('\n')
    }),
  generate: t.procedure
    .meta(generateCommand.meta)
    .input(generateCommand.input)
    .handler(async ({ input }) => {
      const paths = await generateCommand.run(input)
      if (!input.quiet) {
        for (const p of paths) {
          if (p.endsWith('.pdf')) {
            const pages = pdfPageCount(fs.readFileSync(p))
            console.log(`→ ${p} (${pages} page${pages === 1 ? '' : 's'})`)
          } else {
            console.log(`→ ${p}`)
          }
        }
      }
    }),
})

const commandInputs = {
  'vendor-path': vendorPathCommand.input,
  skill: skillCommand.input,
  source: sourceCommand.input,
  icon: iconCommand.input,
  check: checkCommand.input,
  fix: fixCommand.input,
  outline: outlineCommand.input,
  generate: generateCommand.input,
}

const cli = createCli({
  router: cliRouter,
  name: pkg.name,
  version: pkg.version,
  description: pkg.description,
})

function cliFail(e: unknown): never {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
}

async function run(): Promise<void> {
  try {
    await cli.run({
      argv: bindBooleanFlags(bindArrayFlags(tolerateAgentArgv(process.argv.slice(2), commandInputs), commandInputs), commandInputs),
      prompts: false,
      logger: console,
      formatError: (err: unknown) => (err instanceof Error ? err.message : String(err)),
    })
  } catch (e) {
    cliFail(e)
  }
}

run().catch(cliFail)
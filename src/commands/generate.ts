import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { build } from 'vite'
import { resolveCanvasState } from '../canvas/stateSidecar.js'
import { exportCssPurgeEnabled, purgeExportHtmlStyles } from '../export/cssPurge.js'
import { buildExportViteConfig, cleanupViteBuildDir, viteBuildDir } from '../export/viteConfig.js'
import { DEFAULT_FORMATS, DEFAULT_OUTPUT_FORMATS, exportBrandSchema, exportThemeSchema, normalizeFormatInput, OutputFormat, outputFormatListSchema } from '../export/enums.js'
import { resolveRenderOptions } from '../render/options.js'
import { countPages, isNarrowed, render } from '../render/index.js'
import type { ConsoleEntry } from '../render/index.js'
import { defineCommand } from '../util/defineCommand.js'
import { canvasStem, emitCursorCanvas, outputSlug, parseSelectors, titleCaseFromStem } from '../util/index.js'
import { runPre } from '../util/runPre.js'
import { formatCheck } from '../typecheck/report.js'
import { typecheckCanvas } from '../typecheck/typecheck.js'

/** Shared generate/outline CLI flags (`trpc-cli` + Zod `.meta()` for aliases). */
export const sharedCliExportOptionsSchema = z.object({
  out: z.string().default('out').describe('output directory relative to canvas').meta({ alias: 'o' }),
  title: z.string().optional().describe('HTML document title'),
  theme: exportThemeSchema.describe('light or dark').meta({ alias: 't' }),
  brand: exportBrandSchema.describe('cursor or grok (host theme brand)'),
  width: z.coerce.number().default(1280).describe('Playwright viewport width (default 1280)').meta({ alias: 'w' }),
  renderOptions: z.string().optional().describe('Playwright options JSON (launch / page / screenshot / pdf)'),
  selector: z.array(z.string()).default([]).describe('isolate matched nodes only (repeatable; comma-separated ok); same on outline and generate'),
  page: z.coerce.number().int().positive().optional().describe('only PDF page n (1-based, same breaks as the PDF); --selector then applies within it; same on outline and generate'),
  state: z.array(z.string()).default([]).describe('useCanvasState override key=value over .canvas.data.json (repeatable; JSON values ok)'),
})

export const sharedRuntimeExportFields = {
  minHeight: z.preprocess(
    normalizeMinHeight,
    z
      .union([z.string(), z.number()])
      .optional()
      .describe(
        'minimum page height: px, width ratio (<= 10, e.g. 1.5), a4, or max (PDF pages all match the tallest)',
      ),
  ),
} as const

const generateInput = sharedCliExportOptionsSchema.extend({
  canvas: z.string().describe('path to *.canvas.tsx').meta({ positional: true }),
  page: z.coerce
    .string()
    .regex(/^(all|[1-9]\d*)$/, 'expected a page number or all')
    .optional()
    .describe('only PDF page n (1-based, same breaks as the PDF), or all for one <name>-p<n> file per page; --selector then applies within it'),
  name: z.string().optional().describe('output basename without extension').meta({ alias: 'n' }),
  formats: z.preprocess(normalizeFormatInput, outputFormatListSchema.optional()).describe(`comma-separated: html,png,pdf,jpg,cursor,md (default ${DEFAULT_FORMATS})`).meta({ alias: 'f' }),
  inlineState: z.boolean().default(false).describe('with --formats cursor: inline .canvas.data.json and seed localStorage'),
  quiet: z.boolean().default(false).describe('no stdout on success').meta({ alias: 'q' }),
  check: z.boolean().default(false).describe('run check --fast (typecheck + LINT) before export; type errors stop it, LINT goes to stderr'),
  pre: z.string().optional().describe('shell command to run first, e.g. the data script; generate stops with its output when it fails'),
  ...sharedRuntimeExportFields,
})

export default defineCommand({
  meta: {
    description: 'Build artifacts from a canvas file',
    usage: [
      '[options] <canvas>',
      ` --formats <list>   comma-separated (default ${DEFAULT_FORMATS})`,
    ],
  },
  input: generateInput,
  run: executeGenerate,
})

async function executeGenerate(opts: z.infer<typeof generateInput>): Promise<string[]> {
  const canvasPath = path.resolve(opts.canvas)
  if (!fs.existsSync(canvasPath)) {
    throw new Error(`canvas not found: ${canvasPath}`)
  }
  if (opts.pre) {
    runPre(opts.pre, 'generate')
  }
  if (opts.check) {
    const { errors, lint } = typecheckCanvas(opts.canvas)
    const result = formatCheck({ typeErrors: errors, lint })
    if (result.errors) {
      throw new Error(`check --fast failed\n${result.text}`)
    }
    if (result.warnings) {
      process.stderr.write(`${result.text}\n`)
    }
  }

  const canvasDir = path.dirname(canvasPath)
  const fileStem = canvasStem(canvasPath)
  const title = opts.title ?? titleCaseFromStem(fileStem)
  const outDir = path.resolve(canvasDir, opts.out ?? 'out')
  const stem = outputSlug({
    name: opts.name,
    canvasStem: fileStem,
    title,
  })
  const { theme, brand } = opts
  const formats = opts.formats ?? [...DEFAULT_OUTPUT_FORMATS]
  const needsHtml = formats.some(
    f => f === OutputFormat.Html || f === OutputFormat.Png || f === OutputFormat.Pdf || f === OutputFormat.Jpg || f === OutputFormat.Md,
  )
  const wantsMd = formats.includes(OutputFormat.Md)
  const needsRender = formats.some(
    f => f === OutputFormat.Png || f === OutputFormat.Pdf || f === OutputFormat.Jpg,
  )
  const allPages = opts.page === 'all'
  const narrowing = {
    selectors: parseSelectors(opts.selector),
    page: opts.page === undefined || allPages ? undefined : Number(opts.page),
  }
  const narrowed = allPages || isNarrowed(narrowing)
  const needsBrowser =
    needsRender || wantsMd || (narrowed && formats.includes(OutputFormat.Html))

  fs.mkdirSync(outDir, { recursive: true })

  const canvasStateForBuild = resolveCanvasState(canvasPath, opts.state)

  const options = resolveRenderOptions({
    theme,
    width: opts.width,
    minHeight: opts.minHeight,
    renderOptions: opts.renderOptions,
  })
  const buildDir = viteBuildDir(outDir, canvasPath)
  const renderCtx = { outDir, buildDir, stem, options, ...narrowing }
  // One page under the default name would overwrite the full export with that page.
  let stems = [narrowing.page && !opts.name ? `${stem}-p${narrowing.page}` : stem]
  const artifacts: string[] = []
  const noteArtifact = (p: string) => {
    artifacts.push(p)
  }

  if (formats.includes(OutputFormat.Cursor)) {
    const cursorPath = path.join(outDir, `${stem}.canvas.tsx`)
    emitCursorCanvas(canvasPath, cursorPath, {
      inlineState: opts.inlineState,
    })
    noteArtifact(cursorPath)
  }

  const stagedHtml = path.join(buildDir, 'index.html')
  const deliveredHtml = path.join(outDir, `${stem}.html`)
  let viteFailed = false

  try {
    if (needsHtml) {
      const debug = generateDebug()
      try {
        await build({
          ...buildExportViteConfig({
            canvasPath,
            outDir,
            theme,
            brand,
            title,
            canvasState: canvasStateForBuild,
            basePath: process.env.BASE_PATH,
            chartProbe: wantsMd,
          }),
          logLevel: debug ? 'info' : 'silent',
        })
      } catch (e) {
        viteFailed = true
        if (debug) {
          console.error(e)
        }
      }
      if (!viteFailed && exportCssPurgeEnabled() && fs.existsSync(stagedHtml)) {
        await purgeExportHtmlStyles(stagedHtml)
      }
    }

    if (!viteFailed) {
      if (needsBrowser) {
        const pages = allPages
          ? Array.from({ length: await countPages(renderCtx) }, (_, i) => i + 1)
          : [narrowing.page]
        if (allPages) {
          stems = pages.map(n => `${stem}-p${n}`)
        }
        for (const [i, page] of pages.entries()) {
          reportConsole(await render({ ...renderCtx, page, stem: stems[i] }, {
            png: formats.includes(OutputFormat.Png),
            pdf: formats.includes(OutputFormat.Pdf),
            jpg: formats.includes(OutputFormat.Jpg),
            html: narrowed && formats.includes(OutputFormat.Html),
            md: wantsMd,
          }))
        }
      }
      if (formats.includes(OutputFormat.Html) && !narrowed && fs.existsSync(stagedHtml)) {
        fs.renameSync(stagedHtml, deliveredHtml)
      }
    }
  } finally {
    cleanupViteBuildDir(buildDir)
  }

  if (viteFailed) {
    throw new Error('vite build failed')
  }

  for (const s of stems) {
    for (const f of formats) {
      if (f === OutputFormat.Html) {
        noteArtifact(path.join(outDir, `${s}.html`))
      }
      if (f === OutputFormat.Png) {
        noteArtifact(path.join(outDir, `${s}.png`))
      }
      if (f === OutputFormat.Pdf) {
        noteArtifact(path.join(outDir, `${s}.pdf`))
      }
      if (f === OutputFormat.Jpg) {
        noteArtifact(path.join(outDir, `${s}.jpg`))
      }
      if (f === OutputFormat.Md) {
        noteArtifact(path.join(outDir, `${s}.md`))
      }
    }
  }

  return artifacts
}

/** Production React hides its own warnings; `outline` builds React in development mode to show them. */
function reportConsole(entries: ConsoleEntry[]): void {
  if (!entries.length) {
    return
  }
  const total = entries.reduce((sum, e) => sum + e.count, 0)
  const lines = [
    `console: ${total} error/warning message${total === 1 ? '' : 's'} while rendering (outline also lists React warnings)`,
    ...entries.map(e => `  ${e.type}${e.count > 1 ? ` ×${e.count}` : ''}: ${e.text}`),
  ]
  process.stderr.write(`${lines.join('\n')}\n`)
}

function generateDebug(): boolean {
  const v = process.env.OPEN_CANVAS_DEBUG
  return v === '1' || v === 'true'
}

function normalizeMinHeight(raw: unknown): string | number | undefined {
  if (raw === undefined) {
    return undefined
  }
  if (typeof raw === 'number') {
    return raw
  }
  const s = String(raw).trim()
  return s.length > 0 ? s : undefined
}
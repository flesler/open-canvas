import fs from 'node:fs'
import path from 'node:path'
import { build } from 'vite'
import { pathInPkg } from '../util/paths.js'

/** Browser IIFE for Playwright `outline --inspect` (built into `dist/` with `build:cli`). */
export async function writeInspectBrowserBundle(outDir = pathInPkg('dist')): Promise<void> {
  const entry = pathInPkg('src/render/inspectEvalBrowserEntry.ts')
  const outFile = path.join(outDir, 'inspectEval.browser.js')
  fs.mkdirSync(outDir, { recursive: true })
  await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      outDir,
      emptyOutDir: false,
      lib: {
        entry,
        formats: ['iife'],
        name: '_ocInspectSetup',
        fileName: () => 'inspectEval.browser.js',
      },
      minify: true,
      target: 'es2022',
    },
  })
  if (!fs.existsSync(outFile)) {
    throw new Error(`inspect browser bundle missing after vite build: ${outFile}`)
  }
}
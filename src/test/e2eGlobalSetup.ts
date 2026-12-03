import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { build } from 'vite'
import { resolveCanvasState } from '../canvas/stateSidecar.js'
import { buildExportViteConfig, viteBuildDir } from '../export/viteConfig.js'
import { outlineReactDev } from '../outline/reactDev.js'
import { pathInPkg } from '../util/paths.js'

/** One outline vite build so parallel E2E cases share a warm dep-prebundle cache. */
export default async function e2eGlobalSetup(): Promise<void> {
  process.env.OPEN_CANVAS_OUTLINE_REACT_DEV = '0'
  const canvasPath = pathInPkg('test', 'fix-fixtures', 'lint', 'x.canvas.tsx')
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-e2e-warm-'))
  fs.mkdirSync(outDir, { recursive: true })
  await build({
    ...buildExportViteConfig({
      canvasPath,
      outDir,
      theme: 'light',
      brand: 'cursor',
      title: 'Warm',
      canvasState: resolveCanvasState(canvasPath, undefined),
      reactDev: outlineReactDev(),
      chartProbe: true,
    }),
    logLevel: 'silent',
  })
  fs.rmSync(viteBuildDir(outDir, canvasPath), { recursive: true, force: true })
  fs.rmSync(outDir, { recursive: true, force: true })
}
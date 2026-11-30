import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin, UserConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import type { CanvasStateSidecar } from '../canvas/stateSidecar.js'
import { canvasStateSeedPreamble } from '../canvas/stateSidecar.js'
import { pathInPkg, viteResolveForCanvas } from '../util/paths.js'
import { viteDataModule } from '../util/index.js'

export type ExportViteBuildInput = {
  canvasPath: string;
  outDir: string;
  theme: 'light' | 'dark';
  brand: 'cursor' | 'grok';
  title: string;
  canvasState: CanvasStateSidecar;
  basePath?: string;
  /** React development build so its warnings (NaN attributes, missing keys) reach the console. */
  reactDev?: boolean
}

/** Vite config for bundling `src/shell` + the user canvas (html/png/pdf/jpg export). */
export function buildExportViteConfig(input: ExportViteBuildInput): UserConfig {
  const shellDir = pathInPkg('src', 'shell')
  const absCanvas = path.resolve(input.canvasPath)
  const viteBuildDir = path.join(input.outDir, '_build')
  const canvasResolve = viteResolveForCanvas(absCanvas)

  return {
    base: input.basePath ?? './',
    plugins: [
      canvasStateSeedPlugin(absCanvas, input.canvasState),
      react(),
      dataImportsPlugin(),
      htmlTitlePlugin(input.title),
      exportShellThemePlugin(input.theme),
      viteSingleFile(),
    ],
    define: {
      __THEME__: JSON.stringify(input.theme),
      __BRAND__: JSON.stringify(input.brand),
      ...(input.reactDev ? { 'process.env.NODE_ENV': JSON.stringify('development') } : {}),
    },
    resolve: {
      alias: canvasResolve.alias,
      modules: canvasResolve.modules,
    } as UserConfig['resolve'],
    server: {
      fs: {
        allow: canvasResolve.fsAllow,
      },
    },
    root: shellDir,
    build: {
      outDir: viteBuildDir,
      emptyOutDir: true,
      assetsInlineLimit: 100_000_000,
      reportCompressedSize: false,
      target: 'es2022',
      rollupOptions: {
        treeshake: {
          preset: 'smallest',
        },
      },
    },
  }
}

export const forTests = {
  escapeHtmlForExportTitle,
  htmlTitlePlugin,
  dataImportsPlugin,
  canvasStateSeedPlugin,
}

function escapeHtmlForExportTitle(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
}

function htmlTitlePlugin(title: string): Plugin {
  return {
    name: 'html-title',
    transformIndexHtml(html) {
      return html.replace(
        '<title>Canvas</title>',
        `<title>${escapeHtmlForExportTitle(title)}</title>`,
      )
    },
  }
}

function exportShellThemePlugin(theme: 'light' | 'dark'): Plugin {
  return {
    name: 'export-shell-theme',
    transformIndexHtml(html) {
      return html.replace(
        '<html lang="en">',
        `<html lang="en" data-export-theme="${theme}">`,
      )
    },
  }
}

function dataImportsPlugin(): Plugin {
  return {
    name: 'canvas-data-imports',
    transform(src, id) {
      const mod = viteDataModule(id, src)
      if (!mod) {
        return
      }
      return { ...mod, map: null }
    },
  }
}

function canvasStateSeedPlugin(
  canvasPath: string,
  state: CanvasStateSidecar,
): Plugin {
  const preamble = canvasStateSeedPreamble(state)
  const absCanvas = path.resolve(canvasPath)
  /** Vite ids are real paths, e.g. `/private/var/…` for a `/var/…` (macOS tmp) canvas. */
  const canvasIds = new Set([absCanvas, fs.existsSync(absCanvas) ? fs.realpathSync(absCanvas) : absCanvas])
  return {
    name: 'canvas-state-seed',
    enforce: 'pre',
    transform(src, id) {
      if (!preamble) {
        return
      }
      const file = id.split('?')[0] ?? id
      if (!canvasIds.has(path.resolve(file))) {
        return
      }
      return { code: preamble + src, map: null }
    },
  }
}

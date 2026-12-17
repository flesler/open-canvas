import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import type { Plugin, UserConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import svgr from 'vite-plugin-svgr'
import type { CanvasStateSidecar } from '../canvas/stateSidecar.js'
import { canvasStateSeedPreamble } from '../canvas/stateSidecar.js'
import { pkgRoot } from '../pkg.js'
import { CHART_PROBE } from '../render/outlineEval.js'
import { pathInPkg, viteResolveForCanvas } from '../util/paths.js'
import { escapeInlinedScriptClosers } from './singleFileScriptEscape.js'
import { canvasStem, DATA_FILE_EXT, viteDataModule } from '../util/index.js'
import { IMAGE_EXT, IMAGE_FILE_EXT, viteImageModule } from '../util/imageImport.js'

export type ExportViteBuildInput = {
  canvasPath: string;
  outDir: string;
  theme: 'light' | 'dark';
  brand: 'cursor' | 'grok';
  title: string;
  canvasState: CanvasStateSidecar;
  basePath?: string;
  /** React development build so its warnings (NaN attributes, missing keys) reach the console. */
  reactDev?: boolean;
  /** Wraps `cursor/canvas` charts so they record their data props (outline only). */
  chartProbe?: boolean;
  /** Receives the bundled size of each data file the canvas imports (outline only). */
  onDataImports?: (sizes: DataImportSize[]) => void;
  /** Isolates this run under `out/_build/<stem>/<buildId>` so a parallel command cannot delete its html. */
  buildId?: string
}

export type DataImportSize = { file: string; bytes: number }

/** Per-canvas staging dir, so canvases sharing an `out/` can build at the same time. */
export function viteBuildDir(outDir: string, canvasPath: string, buildId?: string): string {
  const stem = path.join(outDir, '_build', canvasStem(canvasPath))
  return buildId ? path.join(stem, buildId) : stem
}

/** A private staging dir for this run. Parallel commands on one canvas must not share `index.html`. */
export function allocateViteBuild(outDir: string, canvasPath: string): { buildDir: string; buildId: string } {
  const buildId = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`
  return { buildId, buildDir: viteBuildDir(outDir, canvasPath, buildId) }
}

/** Remove this run's staging tree; drop empty `out/_build/<stem>` and `out/_build`. */
export function cleanupViteBuildDir(buildDir: string): void {
  fs.rmSync(buildDir, { recursive: true, force: true })
  let dir = path.dirname(buildDir)
  for (let i = 0; i < 2; i++) {
    const base = path.basename(dir)
    const inBuild = base === '_build' || path.basename(path.dirname(dir)) === '_build'
    if (!inBuild) {
      return
    }
    try {
      fs.rmdirSync(dir)
    } catch {
      return
    }
    if (base === '_build') {
      return
    }
    dir = path.dirname(dir)
  }
}

/** Vite config for bundling `src/shell` + the user canvas (html/png/pdf/jpg export). */
export function buildExportViteConfig(input: ExportViteBuildInput): UserConfig {
  const shellDir = pathInPkg('src', 'shell')
  const absCanvas = path.resolve(input.canvasPath)
  const buildDir = viteBuildDir(input.outDir, absCanvas, input.buildId)
  const canvasResolve = viteResolveForCanvas(absCanvas)
  const stagedHtml = path.join(buildDir, 'index.html')
  const canvasAlias = canvasResolve.alias as Record<string, string>
  const shimEntry = canvasAlias['cursor/canvas']

  return {
    base: input.basePath ?? './',
    cacheDir: path.join(pkgRoot, 'node_modules', '.cache', 'open-canvas-vite'),
    plugins: [
      ...(input.chartProbe ? [chartSourcePlugin()] : []),
      canvasStateSeedPlugin(absCanvas, input.canvasState),
      react(),
      svgr(),
      dataImportsPlugin(),
      imageImportsPlugin(),
      ...(input.chartProbe ? [chartProbePlugin(shimEntry, canvasAlias)] : []),
      htmlTitlePlugin(input.title),
      exportShellThemePlugin(input.theme),
      ...(input.onDataImports ? [dataImportSizesPlugin(input.onDataImports)] : []),
      viteSingleFile(),
      ...(input.reactDev ? [reactDevInlinedScriptEscapePlugin(stagedHtml)] : []),
    ],
    define: {
      __THEME__: JSON.stringify(input.theme),
      __BRAND__: JSON.stringify(input.brand),
      ...(input.reactDev ? { 'process.env.NODE_ENV': JSON.stringify('development') } : {}),
    },
    resolve: {
      alias: [
        ...(input.chartProbe ? LIBRARY_CHART_PROBE_ALIASES : []),
        ...viteResolveAliases(
          input.chartProbe ? { ...canvasAlias, 'cursor/canvas': CHART_PROBE_ID } : canvasAlias,
          input.reactDev,
        ),
      ],
      modules: canvasResolve.modules,
    } as UserConfig['resolve'],
    server: {
      fs: {
        allow: canvasResolve.fsAllow,
      },
    },
    root: shellDir,
    build: {
      outDir: buildDir,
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

/** Canvas vite aliases pin production React; outline strips those keys and substitutes dev builds. */
const REACT_ALIAS_KEYS = new Set([
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
])

function viteResolveAliases(
  canvasAlias: Record<string, string>,
  reactDev: boolean | undefined,
): Array<{ find: string | RegExp; replacement: string }> {
  const base = Object.entries(canvasAlias).filter(([key]) => !reactDev || !REACT_ALIAS_KEYS.has(key))
  return [
    ...base.map(([find, replacement]) => ({ find, replacement })),
    ...(reactDev ? reactDevResolveAliases() : []),
  ]
}

/** Production Vite build + dev React entrypoints (single-file inlining stays stable; no `mode: development`). */
function reactDevResolveAliases(): Array<{ find: string | RegExp; replacement: string }> {
  const nm = path.join(pkgRoot, 'node_modules')
  return [
    { find: /^react$/, replacement: path.join(nm, 'react/cjs/react.development.js') },
    { find: /^react\/jsx-runtime$/, replacement: path.join(nm, 'react/cjs/react-jsx-runtime.development.js') },
    { find: /^react\/jsx-dev-runtime$/, replacement: path.join(nm, 'react/cjs/react-jsx-dev-runtime.development.js') },
    { find: /^react-dom$/, replacement: path.join(nm, 'react-dom/cjs/react-dom.development.js') },
    { find: /^react-dom\/client$/, replacement: path.join(nm, 'react-dom/cjs/react-dom-client.development.js') },
  ]
}

function reactDevInlinedScriptEscapePlugin(htmlPath: string): Plugin {
  return {
    name: 'react-dev-inlined-script-escape',
    closeBundle() {
      if (fs.existsSync(htmlPath)) {
        escapeInlinedScriptClosers(htmlPath)
      }
    },
  }
}

export const forTests = {
  escapeHtmlForExportTitle,
  htmlTitlePlugin,
  dataImportsPlugin,
  imageImportsPlugin,
  canvasStateSeedPlugin,
  chartProbePlugin,
  chartSourcePlugin,
  dataImportSizesPlugin,
  viteResolveAliases,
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
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0] ?? id
      if (!/\.svg$/i.test(file) || file.includes(`${path.sep}node_modules${path.sep}`) || !fs.existsSync(file)) {
        return
      }
      // `viteDataModule` returns nothing for `?url`, `?raw`, and `?react` (SVGR owns `?react`).
      return viteDataModule(id, fs.readFileSync(file, 'utf8'))?.code
    },
    transform(src, id) {
      const file = id.split('?')[0] ?? id
      if (/\.svg$/i.test(file)) {
        return
      }
      const mod = viteDataModule(id, src)
      if (!mod) {
        return
      }
      return { ...mod, map: null }
    },
  }
}

function imageImportsPlugin(): Plugin {
  return {
    name: 'canvas-image-imports',
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0] ?? id
      if (!IMAGE_FILE_EXT.test(file) || file.includes(`${path.sep}node_modules${path.sep}`) || !fs.existsSync(file)) {
        return
      }
      return viteImageModule(id, fs.readFileSync(file))?.code
    },
  }
}

/** Reports bundled bytes per data import (before minify), excluding dependency and shell JSON. */
function dataImportSizesPlugin(report: (sizes: DataImportSize[]) => void): Plugin {
  const shellDir = pathInPkg('src') + path.sep
  return {
    name: 'canvas-data-import-sizes',
    generateBundle(_, bundle) {
      const sizes = new Map<string, number>()
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') {
          continue
        }
        for (const [id, mod] of Object.entries(chunk.modules)) {
          const file = id.replace(/^\0/, '').split('?')[0] ?? id
          if ((DATA_FILE_EXT.test(file) || IMAGE_FILE_EXT.test(file)) && !file.includes(`${path.sep}node_modules${path.sep}`) && !file.startsWith(shellDir)) {
            sizes.set(file, (sizes.get(file) ?? 0) + mod.renderedLength)
          }
        }
      }
      report([...sizes].map(([file, bytes]) => ({ file, bytes })).sort((a, b) => b.bytes - a.bytes))
    },
  }
}

const CHART_PROBE_ID = 'virtual:open-canvas/chart-probe'
const CHART_PROBE_RESOLVED = `\0${CHART_PROBE_ID}`
/** Probed library entry per bare import, and the `src/shell/chartProbe.ts` export that wraps it. */
const LIBRARY_CHART_PROBES = [
  { spec: '@mantine/charts', find: /^@mantine\/charts$/, wrap: 'probeMantineCharts', names: ['LineChart', 'BarChart', 'AreaChart', 'CompositeChart', 'PieChart', 'DonutChart', 'ScatterChart', 'Sparkline'] },
  { spec: 'recharts', find: /^recharts$/, wrap: 'probeRecharts', names: ['LineChart', 'BarChart', 'AreaChart', 'ComposedChart', 'PieChart', 'ScatterChart'], reads: ['Line', 'Bar', 'Area', 'Scatter', 'Pie', 'XAxis', 'YAxis', 'ReferenceLine'] },
].map(p => ({ reads: [], ...p, id: `${CHART_PROBE_ID}/${p.spec}` }))
/** Exact matches only, ahead of the package aliases, so `@mantine/charts/styles.css` still resolves. */
const LIBRARY_CHART_PROBE_ALIASES = LIBRARY_CHART_PROBES.map(p => ({ find: p.find, replacement: p.id }))

/**
 * `cursor/canvas` with BarChart/LineChart/PieChart wrapped to record their data props under a
 * `useId` key and tag their host div with it (the shim forwards `data-*` props to that div).
 * Bare `@mantine/charts` and `recharts` imports (canvas, ejected wrappers, and the shim itself) get
 * the same probe from `src/shell/chartProbe.ts`; `outlineEval` keeps only the outermost chart.
 */
function chartProbePlugin(shimEntry: string, canvasAlias: Record<string, string>): Plugin {
  const shim = JSON.stringify(shimEntry)
  const { global, attr } = CHART_PROBE
  const probeModule = JSON.stringify(pathInPkg('src', 'shell', 'chartProbe.ts'))
  const libraries = new Map(LIBRARY_CHART_PROBES.map((p) => {
    const real = JSON.stringify(canvasAlias[p.spec])
    // Static member reads only: indexing the namespace by name would keep the whole library in the bundle.
    const used = [...p.names, ...p.reads].map(n => `${n}: lib.${n}`).join(', ')
    return [`\0${p.id}`, [
      `import * as lib from ${real}`,
      `import { ${p.wrap} } from ${probeModule}`,
      `export * from ${real}`,
      `export const { ${p.names.join(', ')} } = ${p.wrap}({ ${used} }, ${JSON.stringify(CHART_PROBE)})`,
    ].join('\n')] as [string, string]
  }))
  const code = [
    'import { createElement, useId } from \'react\'',
    `import * as shim from ${shim}`,
    `export * from ${shim}`,
    `const store = (globalThis.${global} ??= {})`,
    'function guides(lines) {',
    '  if (!Array.isArray(lines)) return undefined',
    '  const out = []',
    '  for (const line of lines) {',
    '    if (!line || typeof line !== "object") continue',
    '    const value = line.value ?? line.y ?? line.x',
    '    if (line.label == null && value == null) continue',
    '    out.push({ label: line.label, value })',
    '  }',
    '  return out.length ? out : undefined',
    '}',
    'function unit(props) {',
    '  const suffix = typeof props.valueSuffix === "string" ? props.valueSuffix.trim() : ""',
    '  const prefix = typeof props.valuePrefix === "string" ? props.valuePrefix.trim() : ""',
    '  if (!suffix && !prefix) return undefined',
    '  return { ...(prefix ? { prefix } : {}), ...(suffix ? { suffix } : {}) }',
    '}',
    'function probe(type, Chart) {',
    '  function Probed(props) {',
    '    const id = useId()',
    '    const guidesFor = guides(props.referenceLines)',
    '    const unitFor = unit(props)',
    '    store[id] = { type, categories: props.categories, series: props.series, data: props.data, src: props[\'data-oc-src\'], sdk: true, flags: { fill: !!props.fill, donut: !!props.donut, horizontal: !!props.horizontal, stacked: !!props.stacked, normalized: !!props.normalized }, ...(guidesFor ? { guides: guidesFor } : {}), ...(unitFor ? unitFor : {}) }',
    `    return createElement(Chart, { ...props, ${JSON.stringify(attr)}: id })`,
    '  }',
    '  Probed.displayName = Chart.displayName || Chart.name',
    '  return Probed',
    '}',
    'export const BarChart = probe(\'bar\', shim.BarChart)',
    'export const LineChart = probe(\'line\', shim.LineChart)',
    'export const PieChart = probe(\'pie\', shim.PieChart)',
  ].join('\n')
  return {
    name: 'canvas-chart-probe',
    resolveId(id) {
      if (id === CHART_PROBE_ID) {
        return CHART_PROBE_RESOLVED
      }
      return libraries.has(`\0${id}`) ? `\0${id}` : undefined
    },
    load(id) {
      return id === CHART_PROBE_RESOLVED ? code : libraries.get(id)
    },
  }
}

const SOURCE_TAGS = [...new Set(['svg', 'BarChart', 'LineChart', 'PieChart', ...LIBRARY_CHART_PROBES.flatMap(p => p.names)])]

/**
 * Outline build only: tags chart and `<svg>` JSX in the canvas's own files with `data-oc-src="file:line:col"` (cwd-relative, else absolute),
 * which the probes record so `check` can point at the source line.
 */
function chartSourcePlugin(): Plugin {
  return {
    name: 'canvas-chart-source',
    enforce: 'pre',
    transform(src, id) {
      const file = id.split('?')[0] ?? id
      if (!/\.[jt]sx$/.test(file) || file.includes('/node_modules/')) {
        return
      }
      // `import { LineChart as Trend }` tags `<Trend`; `import Logo from '…svg?react'` tags `<Logo`.
      const aliases = [...src.matchAll(new RegExp(`\\b(?:${SOURCE_TAGS.join('|')})\\s+as\\s+(\\w+)`, 'g'))].map(m => m[1])
      const svgReact = [...src.matchAll(/import\s+(?:type\s+)?(\w+)\s+from\s+['"][^'"]+\.svg\?react['"]/g)].map(m => m[1])
      const imageImports = [...src.matchAll(new RegExp(`import\\s+(?:type\\s+)?(\\w+)\\s+from\\s+['"][^'"]+\\.(?:${IMAGE_EXT})['"]`, 'gi'))].map(m => m[1])
      // Lowercase HTML/SVG elements with an inline `style` too, where hard-coded text colors live (CONTRAST points at them).
      const tags = new RegExp(`<(${[...SOURCE_TAGS, ...aliases, ...svgReact, ...imageImports].join('|')})(?=[\\s/>])|<(?!svg\\b)([a-z][a-z0-9]*)(?=\\s[^<>]*?\\bstyle=)`, 'g')
      if (!tags.test(src)) {
        return
      }
      const rel = path.relative(process.cwd(), file).startsWith('..') ? file : path.relative(process.cwd(), file)
      const jsxStarts = jsxTagStarts(src, file)
      tags.lastIndex = 0
      const code = src.replace(tags, (tag, _name, _html, at: number) => {
        if (!jsxStarts.has(at)) {
          return tag
        }
        const before = src.slice(0, at).split('\n')
        return `${tag} data-oc-src=${JSON.stringify(`${rel}:${before.length}:${before[before.length - 1].length + 1}`)}`
      })
      return { code, map: null }
    },
  }
}

/** Offsets of real JSX `<tag`, so markup inside strings, templates and comments stays untouched. */
function jsxTagStarts(src: string, file: string): Set<number> {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX)
  const starts = new Set<number>()
  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      starts.add(node.getStart(sf))
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return starts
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

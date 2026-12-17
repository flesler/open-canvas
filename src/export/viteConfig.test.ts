import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { IndexHtmlTransformContext, Plugin, TransformResult, UserConfig } from 'vite'
import { describe, expect, it } from 'vitest'
import { matchTestCases, runTestCases } from '../test/utils.test.js'
import { canvasStateSeedPreamble } from '../canvas/stateSidecar.js'
import { allocateViteBuild, buildExportViteConfig, cleanupViteBuildDir, forTests, type ExportViteBuildInput } from './viteConfig.js'

const {
  canvasStateSeedPlugin,
  chartSourcePlugin,
  dataImportsPlugin,
  imageImportsPlugin,
  escapeHtmlForExportTitle,
  htmlTitlePlugin,
} = forTests
import { pathInPkg } from '../util/paths.js'

const SHOWCASE = pathInPkg('example', 'showcase.canvas.tsx')

function defaultInput(
  overrides: Partial<ExportViteBuildInput> = {},
): ExportViteBuildInput {
  return {
    canvasPath: SHOWCASE,
    outDir: path.join(os.tmpdir(), 'open-canvas-export-vite'),
    theme: 'light',
    brand: 'cursor',
    title: 'Test Canvas',
    canvasState: {},
    ...overrides,
  }
}

function flattenPlugins(plugins: UserConfig['plugins']): Plugin[] {
  const out: Plugin[] = []
  for (const item of plugins ?? []) {
    if (!item) {
      continue
    }
    if (Array.isArray(item)) {
      out.push(...flattenPlugins(item))
      continue
    }
    if (typeof item === 'object' && 'name' in item) {
      out.push(item)
    }
  }
  return out
}

function pluginNamed(config: UserConfig, name: string): Plugin {
  const found = flattenPlugins(config.plugins).find(p => p.name === name)
  if (!found) {
    throw new Error(`plugin not found: ${name}`)
  }
  return found
}

const htmlCtx: IndexHtmlTransformContext = {
  filename: 'index.html',
  path: '/index.html',
  server: undefined as never,
  bundle: undefined as never,
}

function runTransform(plugin: Plugin, code: string, id: string) {
  const hook = plugin.transform
  if (!hook) {
    return undefined
  }
  const fn = typeof hook === 'function' ? hook : hook.handler
  return (fn as (code: string, id: string) => TransformResult | undefined)(code, id)
}

function runLoad(plugin: Plugin, id: string): string | undefined {
  const hook = plugin.load
  if (!hook) {
    return undefined
  }
  const fn = typeof hook === 'function' ? hook : hook.handler
  const result = (fn as (id: string) => string | undefined)(id)
  return typeof result === 'string' ? result : undefined
}

function runTransformIndexHtml(plugin: Plugin, html: string) {
  const hook = plugin.transformIndexHtml
  if (!hook || typeof hook !== 'function') {
    return html
  }
  return (
    (hook as (html: string, ctx: IndexHtmlTransformContext) => string | undefined)(
      html,
      htmlCtx,
    ) ?? html
  )
}

describe('escapeHtmlForExportTitle', () => {
  runTestCases(escapeHtmlForExportTitle, [
    { desc: 'plain text', input: 'Plain', expected: 'Plain' },
    { desc: 'ampersand', input: 'A & B', expected: 'A &amp; B' },
    { desc: 'less-than', input: '1 < 2', expected: '1 &lt; 2' },
    { desc: 'quotes', input: 'Say "hi"', expected: 'Say &quot;hi&quot;' },
    { desc: 'mixed entities', input: '&<"', expected: '&amp;&lt;&quot;' },
  ])
})

describe('htmlTitlePlugin', () => {
  it('replaces the default shell title', () => {
    const plugin = htmlTitlePlugin('My Report')
    const html = runTransformIndexHtml(
      plugin,
      '<!doctype html><head><title>Canvas</title></head>',
    )
    expect(html).toContain('<title>My Report</title>')
  })

  it('escapes unsafe title text', () => {
    const plugin = htmlTitlePlugin('X & Y')
    const html = runTransformIndexHtml(plugin, '<title>Canvas</title>')
    expect(html).toContain('<title>X &amp; Y</title>')
  })
})

describe('canvasStateSeedPlugin', () => {
  it('does not transform when state is empty', () => {
    const plugin = canvasStateSeedPlugin(SHOWCASE, {})
    const out = runTransform(plugin, 'export default function X() {}', SHOWCASE)
    expect(out).toBeUndefined()
  })

  it('prepends preamble only for the canvas module id', () => {
    const state = { tab: 'chart' }
    const plugin = canvasStateSeedPlugin(SHOWCASE, state)
    const body = 'export default function X() {}'
    const hit = runTransform(plugin, body, SHOWCASE)
    expect(hit?.code).toBe(canvasStateSeedPreamble(state) + body)
    expect(runTransform(plugin, body, '/other/file.tsx')).toBeUndefined()
  })

  it('matches canvas path when id has a query suffix', () => {
    const state = { k: 1 }
    const plugin = canvasStateSeedPlugin(SHOWCASE, state)
    const body = 'export {}'
    const id = `${SHOWCASE}?t=1`
    expect(runTransform(plugin, body, id)?.code).toContain('__canvasJsonState')
  })
})

describe('chartSourcePlugin', () => {
  it('tags charts, svg, and lowercase elements with an inline style, leaving the rest', () => {
    const body = [
      '<Stack gap={4}>',
      '  <span style={{ color: "#2b6cb0" }}>@mention</span>',
      '  <div className="x">plain</div>',
      '  <svg width={20}><text style={{ fill: "#fff" }}>1</text></svg>',
      '  <BarChart categories={[]} series={[]} />',
      '  {list.map((v: Array<string>) => v)}',
      '</Stack>',
    ].join('\n')
    const code = runTransform(chartSourcePlugin(), body, '/tmp/x.canvas.tsx')?.code ?? ''
    expect(code).toContain('<span data-oc-src="/tmp/x.canvas.tsx:2:3" style=')
    expect(code).toContain('<div className="x">')
    expect(code).toContain('<svg data-oc-src="/tmp/x.canvas.tsx:4:3" width')
    expect(code).toContain('<text data-oc-src="/tmp/x.canvas.tsx:4:19" style=')
    expect(code).toContain('<BarChart data-oc-src="/tmp/x.canvas.tsx:5:3"')
    expect(code).toContain('Array<string>')
    expect(code).not.toContain('<Stack data-oc-src')
  })

  it('leaves markup inside strings, templates and comments untouched', () => {
    const body = [
      'const raw = "<svg viewBox=\\"0 0 4 4\\"></svg>"',
      'const tpl = `<span style="color:red">x</span>`',
      '// <svg width={1} />',
      'export default () => <svg width={2} />',
    ].join('\n')
    const code = runTransform(chartSourcePlugin(), body, '/tmp/x.canvas.tsx')?.code ?? ''
    expect(code.split('data-oc-src')).toHaveLength(2)
    expect(code).toContain('<svg data-oc-src="/tmp/x.canvas.tsx:4:22" width={2}')
  })
})

describe('dataImportsPlugin', () => {
  it('ignores non-data modules', () => {
    const plugin = dataImportsPlugin()
    expect(runTransform(plugin, 'export const x = 1', '/foo/bar.tsx')).toBeUndefined()
  })

  it('rewrites sibling csv imports', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-data-plugin-'))
    const csv = path.join(dir, 'rows.csv')
    fs.writeFileSync(csv, 'a,b\n1,2\n')
    const plugin = dataImportsPlugin()
    const src = 'import rows from "./rows.csv"'
    const out = runTransform(plugin, src, csv)
    expect(out?.code).toContain('export default')
    expect(out?.map).toBeNull()
  })

  it('rewrites txt to a default string export', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-data-plugin-'))
    const txt = path.join(dir, 'copy.txt')
    fs.writeFileSync(txt, 'export copy')
    const plugin = dataImportsPlugin()
    const out = runTransform(plugin, 'export copy', txt)
    expect(out?.code).toBe('export default "export copy"')
  })

  it('loads a plain svg as a markup string', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-data-plugin-svg-'))
    const svg = path.join(dir, 'pipe.svg')
    fs.writeFileSync(svg, '<svg></svg>')
    const plugin = dataImportsPlugin()
    expect(runLoad(plugin, svg)).toBe('export default "<svg></svg>"')
    expect(runTransform(plugin, '<svg></svg>', svg)).toBeUndefined()
  })

  it('leaves svg?url and svg?react to Vite and SVGR', () => {
    const plugin = dataImportsPlugin()
    expect(runLoad(plugin, '/foo/pipe.svg?url')).toBeUndefined()
    expect(runLoad(plugin, '/foo/pipe.svg?react')).toBeUndefined()
  })

  it('loads png as a base64 img component', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-image-plugin-'))
    const pngPath = path.join(dir, 'mark.png')
    fs.writeFileSync(
      pngPath,
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
    )
    const plugin = imageImportsPlugin()
    const out = runLoad(plugin, pngPath)
    expect(out).toContain('export default ImageImport')
    expect(out).toContain('data:image/png;base64,')
    expect(runLoad(plugin, `${pngPath}?url`)).toBeUndefined()
  })

  it('leaves node_modules svg to Vite', () => {
    const plugin = dataImportsPlugin()
    const id = `/pkg${path.sep}node_modules${path.sep}ui${path.sep}icon.svg`
    expect(runLoad(plugin, id)).toBeUndefined()
  })
})

describe('buildExportViteConfig', () => {
  it('defaults base to ./', () => {
    const config = buildExportViteConfig(defaultInput())
    expect(config.base).toBe('./')
  })

  it('honors basePath', () => {
    const config = buildExportViteConfig(
      defaultInput({ basePath: '/docs/' }),
    )
    expect(config.base).toBe('/docs/')
  })

  matchTestCases(
    (input: Pick<ExportViteBuildInput, 'theme' | 'brand'>) => buildExportViteConfig(defaultInput(input)),
    [
      {
        desc: 'light cursor theme',
        input: { theme: 'light', brand: 'cursor' },
        expected: { define: { __THEME__: '"light"', __BRAND__: '"cursor"' } },
      },
      {
        desc: 'dark grok theme',
        input: { theme: 'dark', brand: 'grok' },
        expected: { define: { __THEME__: '"dark"', __BRAND__: '"grok"' } },
      },
    ],
  )

  it('roots the build in src/shell', () => {
    const config = buildExportViteConfig(defaultInput())
    expect(config.root).toBe(pathInPkg('src', 'shell'))
  })

  it('writes staged html under outDir/_build/<canvas>', () => {
    const outDir = path.join(os.tmpdir(), 'oc-vite-build-out')
    const config = buildExportViteConfig(defaultInput({ outDir }))
    expect(config.build?.outDir).toBe(path.join(outDir, '_build', 'showcase'))
  })

  it('gives parallel runs separate staging dirs and cleans only its own', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-vite-run-'))
    const canvas = path.join(outDir, 'demo.canvas.tsx')
    const a = allocateViteBuild(outDir, canvas)
    const b = allocateViteBuild(outDir, canvas)
    expect(a.buildDir).not.toBe(b.buildDir)
    fs.mkdirSync(a.buildDir, { recursive: true })
    fs.mkdirSync(b.buildDir, { recursive: true })
    fs.writeFileSync(path.join(a.buildDir, 'index.html'), 'a')
    fs.writeFileSync(path.join(b.buildDir, 'index.html'), 'b')
    cleanupViteBuildDir(a.buildDir)
    expect(fs.readFileSync(path.join(b.buildDir, 'index.html'), 'utf8')).toBe('b')
    cleanupViteBuildDir(b.buildDir)
    expect(fs.existsSync(path.join(outDir, '_build'))).toBe(false)
  })

  it('aliases the user canvas module', () => {
    const canvasPath = path.resolve(SHOWCASE)
    const config = buildExportViteConfig(defaultInput({ canvasPath }))
    const alias = config.resolve?.alias as Array<{ find: string; replacement: string }>
    const user = alias.find(a => a.find === '@open-canvas/user-canvas')
    expect(user?.replacement).toBe(canvasPath)
  })

  it('outline reactDev swaps React entrypoints without keeping production react alias', () => {
    const config = buildExportViteConfig(defaultInput({ reactDev: true }))
    const alias = config.resolve?.alias as Array<{ find: string | RegExp; replacement: string }>
    expect(alias.some(a => a.find === 'react')).toBe(false)
    expect(alias.some(a => a.find instanceof RegExp && String(a.find) === '/^react$/')).toBe(true)
    for (const spec of ['react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client']) {
      expect(alias.find(a => a.find instanceof RegExp && a.find.test(spec))?.replacement).toMatch(/\.development\.js$/)
    }
    expect(config.define).toEqual(expect.objectContaining({
      'process.env.NODE_ENV': '"development"',
    }))
    const names = flattenPlugins(config.plugins).map(p => p.name)
    expect(names).toContain('react-dev-inlined-script-escape')
  })

  it('chartProbe routes cursor/canvas through a module that wraps the real shim charts', () => {
    const plain = buildExportViteConfig(defaultInput())
    const plainAlias = plain.resolve?.alias as Array<{ find: string | RegExp; replacement: string }>
    const shim = plainAlias.find(a => a.find === 'cursor/canvas')?.replacement ?? ''
    expect(flattenPlugins(plain.plugins).map(p => p.name)).not.toContain('canvas-chart-probe')

    const config = buildExportViteConfig(defaultInput({ chartProbe: true }))
    const alias = config.resolve?.alias as Array<{ find: string | RegExp; replacement: string }>
    const probeId = alias.find(a => a.find === 'cursor/canvas')?.replacement ?? ''
    expect(probeId).not.toBe(shim)
    const plugin = pluginNamed(config, 'canvas-chart-probe')
    const resolved = (plugin.resolveId as (id: string) => string | undefined)(probeId)
    const code = (plugin.load as (id: string) => string | undefined)(resolved ?? '')
    expect(code).toContain(`export * from ${JSON.stringify(shim)}`)
    expect(code).toContain('export const BarChart = probe(\'bar\', shim.BarChart)')
    expect(code).toContain('guides(props.referenceLines)')
    expect(code).toContain('props.valueSuffix')
    expect(code).toContain('props.valuePrefix')
    expect(code).toContain('"data-oc-chart": id')
  })

  it('chartProbe routes bare @mantine/charts and recharts imports through probe modules', () => {
    const plainAlias = buildExportViteConfig(defaultInput()).resolve?.alias as Array<{ find: string | RegExp; replacement: string }>
    const config = buildExportViteConfig(defaultInput({ chartProbe: true }))
    const alias = config.resolve?.alias as Array<{ find: string | RegExp; replacement: string }>
    const plugin = pluginNamed(config, 'canvas-chart-probe')
    for (const [spec, wrap] of [['@mantine/charts', 'probeMantineCharts'], ['recharts', 'probeRecharts']] as const) {
      const real = plainAlias.find(a => a.find === spec)?.replacement ?? ''
      const probe = alias.find(a => a.find instanceof RegExp && a.find.test(spec))
      expect(probe?.find instanceof RegExp && probe.find.test(`${spec}/styles.css`)).toBe(false)
      expect(alias.indexOf(probe!)).toBeLessThan(alias.findIndex(a => a.find === spec))
      const resolved = (plugin.resolveId as (id: string) => string | undefined)(probe!.replacement)
      const code = (plugin.load as (id: string) => string | undefined)(resolved ?? '') ?? ''
      expect(code).toContain(`export * from ${JSON.stringify(real)}`)
      expect(code).toContain(`} = ${wrap}({ LineChart: lib.LineChart, BarChart: lib.BarChart`)
      expect(code).toContain(JSON.stringify(pathInPkg('src', 'shell', 'chartProbe.ts')))
    }
    expect(plainAlias.some(a => a.find instanceof RegExp)).toBe(false)
  })

  it('reports bundled data import sizes only when asked', () => {
    expect(flattenPlugins(buildExportViteConfig(defaultInput()).plugins).map(p => p.name)).not.toContain('canvas-data-import-sizes')
    let sizes: Array<{ file: string; bytes: number }> = []
    const plugin = pluginNamed(buildExportViteConfig(defaultInput({ onDataImports: (s) => {
      sizes = s
    } })), 'canvas-data-import-sizes')
    const modules = {
      '/c/data/small.csv': { renderedLength: 10 },
      '/c/data/big.jsonl?import': { renderedLength: 500 },
      '/c/demo.canvas.tsx': { renderedLength: 900 },
      '/c/node_modules/pkg/data.json': { renderedLength: 70 },
      [pathInPkg('src', 'shell', 'x.json')]: { renderedLength: 5 },
    }
    const hook = plugin.generateBundle as (opts: unknown, bundle: unknown) => void
    hook({}, { 'index.js': { type: 'chunk', modules }, 'a.css': { type: 'asset' } })
    expect(sizes).toEqual([
      { file: '/c/data/big.jsonl', bytes: 500 },
      { file: '/c/data/small.csv', bytes: 10 },
    ])
  })

  it('allows reading the canvas directory via server.fs', () => {
    const canvasPath = path.resolve(SHOWCASE)
    const config = buildExportViteConfig(defaultInput({ canvasPath }))
    const allow = config.server?.fs?.allow ?? []
    expect(allow).toContain(path.dirname(canvasPath))
  })

  it('registers export pipeline plugins by name', () => {
    const config = buildExportViteConfig(defaultInput())
    const names = flattenPlugins(config.plugins).map(p => p.name)
    expect(names).toContain('canvas-state-seed')
    expect(names).toContain('vite-plugin-svgr')
    expect(names).toContain('canvas-data-imports')
    expect(names).toContain('canvas-image-imports')
    expect(names).toContain('html-title')
    expect(names).toContain('vite:singlefile')
  })

  it('uses aggressive Rollup treeshake for export bundles', () => {
    const config = buildExportViteConfig(defaultInput())
    const treeshake = config.build?.rollupOptions?.treeshake
    expect(treeshake).toMatchObject({ preset: 'smallest' })
  })

  it('wires html-title from input title', () => {
    const config = buildExportViteConfig(
      defaultInput({ title: 'Quarterly KPIs' }),
    )
    const plugin = pluginNamed(config, 'html-title')
    const html = runTransformIndexHtml(plugin, '<title>Canvas</title>')
    expect(html).toContain('Quarterly KPIs')
  })

  it('wires state seed from input canvasState', () => {
    const config = buildExportViteConfig(
      defaultInput({ canvasState: { env: 'prod' } }),
    )
    const plugin = pluginNamed(config, 'canvas-state-seed')
    const body = 'export default function C() {}'
    expect(runTransform(plugin, body, SHOWCASE)?.code).toContain('"env":"prod"')
  })

  it('sets build options for single-file export', () => {
    const config = buildExportViteConfig(defaultInput())
    expect(config.build).toMatchObject({
      emptyOutDir: true,
      assetsInlineLimit: 100_000_000,
      reportCompressedSize: false,
    })
  })
})

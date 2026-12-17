import { transform } from '@svgr/core'
import { csvParse, tsvParse } from 'd3-dsv'
import fs from 'node:fs'
import path from 'node:path'
import { type ImportDeclaration, Project } from 'ts-morph'
import { parse as parseYaml } from 'yaml'
import { canvasStateSeedPreamble, readCanvasStateSidecar } from '../canvas/stateSidecar.js'
import { findIcon, iconInlineTsx, LUCIDE_SPEC } from '../icons/lucide.js'
import { IMAGE_FILE_EXT, imageDataUrl, imageReactInline } from './imageImport.js'
export { canvasStem } from './canvasStem.js'

/** Relative data imports beside a canvas (json handled by Vite natively). */
export const DATA_FILE_EXT = /\.(jsonl|json|csv|tsv|ya?ml|txt|md|svg)$/i

const VITE_DATA_EXT = /\.(jsonl|csv|tsv|ya?ml|txt|md|svg)$/i

export function parseJsonl(raw: string): unknown[] {
  const lines = raw.split(/\r?\n/).filter(line => line.trim() !== '')
  return lines.map((line, index) => {
    try {
      return JSON.parse(line) as unknown
    } catch {
      throw new Error(`invalid JSONL at line ${index + 1}`)
    }
  })
}

export function parseDataContent(ext: string, raw: string): unknown {
  switch (ext.toLowerCase()) {
    case '.jsonl':
      return parseJsonl(raw)
    case '.json':
      return JSON.parse(raw)
    case '.csv':
      return csvParse(raw)
    case '.tsv':
      return tsvParse(raw)
    case '.yaml':
    case '.yml':
      return parseYaml(raw)
    case '.txt':
    case '.md':
    case '.svg':
      return raw
    default:
      throw new Error(`unsupported data file extension: ${ext}`)
  }
}

export function loadDataFile(filePath: string): unknown {
  const ext = path.extname(filePath).toLowerCase()
  const raw = fs.readFileSync(filePath, 'utf8')
  return parseDataContent(ext, raw)
}

/** Vite transform for non-JSON data imports; JSON uses Vite's built-in handling. */
export function viteDataModule(filePath: string, raw: string): { code: string } | undefined {
  if (/\?(?:url|raw|react)\b/.test(filePath)) {
    return undefined
  }
  const file = filePath.split('?')[0] ?? filePath
  if (!VITE_DATA_EXT.test(file)) {
    return undefined
  }
  const ext = path.extname(file).toLowerCase()
  const data = parseDataContent(ext, raw)
  return { code: `export default ${JSON.stringify(data)}` }
}

function assertOutputSlug(name: string): string {
  if (name.includes('/') || name.includes('\\') || name.endsWith('.html')) {
    throw new Error('--name must be a slug (e.g. index, dark), not a path or .html file')
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)) {
    throw new Error('--name must be a simple filename slug')
  }
  return name
}

/** Kebab slug from a human title (fallback output basename). */
export function titleSlug(title: string): string {
  const s = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return s || 'canvas'
}

/** Output basename without extension: `--name`, else canvas stem, else title slug. */
export function outputSlug(input: {
  name?: string;
  canvasStem: string;
  title?: string
}): string {
  if (input.name !== undefined && input.name !== '') {
    return assertOutputSlug(input.name)
  }
  if (input.canvasStem) {
    return input.canvasStem
  }
  if (input.title) {
    return titleSlug(input.title)
  }
  return 'canvas'
}

export function titleCaseFromStem(stem: string): string {
  return stem
    .split('-')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export type OutputFormat = 'html' | 'png' | 'pdf' | 'jpg' | 'cursor'

export const DEFAULT_FORMAT_LIST = ['html', 'png', 'pdf']
export const DEFAULT_FORMATS = DEFAULT_FORMAT_LIST.join(',')

export function parseFormats(raw: string | string[]): OutputFormat[] {
  const allowed = new Set<OutputFormat>(['html', 'png', 'pdf', 'jpg', 'cursor'])
  const list = (typeof raw === 'string' ? raw.split(',') : raw).map(s => s.trim().toLowerCase())
  for (const f of list) {
    if (!allowed.has(f as OutputFormat)) {
      throw new Error(`unknown format: ${f}`)
    }
  }
  return list as OutputFormat[]
}

export function parseSelectors(
  raw?: string | string[],
): string[] | undefined {
  if (!raw) {
    return undefined
  }
  const parts = Array.isArray(raw) ? raw : [raw]
  const selectors = parts
    .flatMap(p => p.split(','))
    .map(s => s.trim())
    .filter(Boolean)
  return selectors.length > 0 ? selectors : undefined
}

export function emitCursorCanvas(
  canvasPath: string,
  outPath: string,
  opts?: { inlineState?: boolean },
): void {
  const absCanvas = path.resolve(canvasPath)
  if (path.resolve(outPath) === absCanvas) {
    throw new Error(`cursor emit: output would overwrite the canvas itself (${outPath}); pass another -o directory or -n name`)
  }
  const canvasDir = path.dirname(absCanvas)
  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    compilerOptions: { allowJs: false },
  })
  const source = project.addSourceFileAtPath(absCanvas)
  const inlines: string[] = []
  const cursorImports: string[] = []

  for (const imp of [...source.getImportDeclarations()]) {
    const spec = imp.getModuleSpecifierValue()
    if (spec === 'cursor/canvas') {
      cursorImports.push(imp.getText().trimEnd())
      imp.remove()
      continue
    }
    if (spec === LUCIDE_SPEC) {
      inlines.push(...lucideInlines(imp))
      imp.remove()
      continue
    }
    const typeStubs = typeOnlyStubs(imp)
    if (typeStubs) {
      inlines.push(...typeStubs)
      imp.remove()
      continue
    }
    if (!spec.startsWith('.')) {
      throw new Error(`cursor emit: only cursor/canvas and relative data imports allowed (got ${spec}, a web-only library import; export html/png/pdf/jpg instead)`)
    }
    if (/\.svg\?react$/i.test(spec)) {
      const binding = imp.getDefaultImport()
      if (!binding) {
        throw new Error(`cursor emit: use default import for data: ${spec}`)
      }
      const svgPath = path.resolve(canvasDir, spec.replace(/\?react$/i, ''))
      const svg = fs.readFileSync(svgPath, 'utf8')
      if (SVG_COLOR.test(svg)) {
        inlines.push(`// open-canvas-ignore: colors from ${path.basename(svgPath)}`)
      }
      inlines.push(svgReactInline(binding.getText(), svg))
      imp.remove()
      continue
    }
    if (IMAGE_FILE_EXT.test(spec)) {
      const binding = imp.getDefaultImport()
      if (!binding) {
        throw new Error(`cursor emit: use default import for data: ${spec}`)
      }
      const imagePath = path.resolve(canvasDir, spec)
      inlines.push(imageReactInline(binding.getText(), imageDataUrl(imagePath)))
      imp.remove()
      continue
    }
    const resolved = path.resolve(canvasDir, spec)
    if (!DATA_FILE_EXT.test(resolved)) {
      throw new Error(`cursor emit: not a data file import: ${spec}`)
    }
    const binding = imp.getDefaultImport()
    if (!binding) {
      throw new Error(`cursor emit: use default import for data: ${spec}`)
    }
    const name = binding.getText()
    const value = loadDataFile(resolved)
    inlines.push(`const ${name} = ${JSON.stringify(value)}`)
    imp.remove()
  }

  const body = source.getFullText().trim()
  if (/\blibrary\s*=\s*\{/.test(body)) {
    throw new Error(
      'cursor emit: web-only `library` on cursor/canvas components (export html/png/pdf/jpg instead)',
    )
  }
  const statePreamble =
    opts?.inlineState
      ? canvasStateSeedPreamble(readCanvasStateSidecar(absCanvas) ?? {})
      : ''
  const out = formatCursorCanvasEmit({ cursorImports, inlines, body, statePreamble })
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, out)
}

export function formatCursorCanvasEmit(parts: {
  cursorImports: string[];
  inlines: string[];
  body: string;
  statePreamble?: string
}): string {
  let out = ''
  if (parts.cursorImports.length > 0) {
    out += `${parts.cursorImports.join('\n')}\n\n`
  }
  if (parts.statePreamble) {
    out += parts.statePreamble
  }
  if (parts.inlines.length > 0) {
    out += `${parts.inlines.join('\n')}\n`
  }
  out += `${parts.body}\n`
  return out
}

const SVG_COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i

/** `import type { ReactNode } from 'react'` → `type ReactNode = any;`: Cursor allows no other module, and types never run. */
function typeOnlyStubs(imp: ImportDeclaration): string[] | undefined {
  const named = imp.getNamedImports()
  const def = imp.getDefaultImport()
  const typeOnly = imp.isTypeOnly() || (!def && named.length > 0 && named.every(n => n.isTypeOnly()))
  if (!typeOnly || imp.getNamespaceImport()) {
    return undefined
  }
  const names = [...(def ? [def.getText()] : []), ...named.map(n => n.getAliasNode()?.getText() ?? n.getName())]
  return names.map(name => `type ${name} = any;`)
}

const LUCIDE_TYPES = new Set(['LucideIcon', 'LucideProps'])

/** `import { Clock, Clock as Slow } from 'lucide-react'` → one inline component per binding. */
function lucideInlines(imp: ImportDeclaration): string[] {
  if (imp.getDefaultImport() || imp.getNamespaceImport()) {
    throw new Error(`cursor emit: import icons by name, e.g. import { Clock } from '${LUCIDE_SPEC}' (got ${imp.getText()})`)
  }
  return imp.getNamedImports().map((named) => {
    const name = named.getName()
    if (LUCIDE_TYPES.has(name) || imp.isTypeOnly() || named.isTypeOnly()) {
      return `type ${named.getAliasNode()?.getText() ?? name} = any;`
    }
    const icon = findIcon(name)
    if (!icon) {
      throw new Error(`cursor emit: only icon components inline from ${LUCIDE_SPEC} (got ${name}); drop it or export html/png/pdf/jpg instead`)
    }
    return iconInlineTsx(named.getAliasNode()?.getText() ?? name, icon.slug)
  })
}

// Cursor's canvas stubs expose `React` as a value, not a namespace, so `React.SVGProps` fails there.
// `any` accepts width, fill, and style in that check and in open-canvas.
function svgReactInline(name: string, svg: string): string {
  return transform.sync(svg, {
    plugins: ['@svgr/plugin-jsx'],
    jsxRuntime: 'automatic',
    typescript: true,
    template: ({ componentName, jsx }, { tpl }) => tpl`const ${componentName} = (props: any) => ${jsx};`,
  }, { componentName: name }).trim()
}

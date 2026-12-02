import fs from 'node:fs'
import path from 'node:path'
import { IndentationText, Node, Project, QuoteKind, SyntaxKind } from 'ts-morph'
import type { ImportDeclaration, SourceFile, Statement } from 'ts-morph'
import { z } from 'zod'
import { defineCommand } from '../util/defineCommand.js'
import { cursorCanvasDir, resolvePackageRoot, SHIM_EXTEND_SPEC, shimExtendTypesPath, shimVendorDir, shimCanvasTypesPath } from '../util/paths.js'

/** Between path+source blocks (not between path and source within a block). */
const SOURCE_PAIR_SEP = '--'

const sourceInput = z.object({
  pkg: z.string().optional().describe('package name, or a cursor/canvas component name').meta({ positional: true }),
  name: z.array(z.string()).default([]).describe('more component or hook names').meta({ positional: true }),
  imports: z.boolean().default(false).describe('pass --imports to include import and re-export lines in printed source'),
  eject: z.array(z.string()).default([]).describe('cursor/canvas component names to write as <out>/<Name>.tsx, imports rewritten to @flesler/cursor-canvas-web/extend (web-only)'),
  out: z.string().default('.').describe('with --eject: output directory (default: current directory)').meta({ alias: 'o' }),
  force: z.boolean().default(false).describe('with --eject: overwrite existing files'),
})

export default defineCommand({
  meta: {
    description: 'Library .d.ts for a package, or a cursor/canvas wrapper and the library component it imports under the same name; --eject writes the wrapper as an editable local .tsx',
  },
  input: sourceInput,
  run: executeSource,
})

function executeSource(input: z.infer<typeof sourceInput>): string {
  if (input.eject.length) {
    return ejectWrappers([...input.eject, ...input.pkg ? [input.pkg] : [], ...input.name], input.out, input.force)
  }
  if (!input.pkg) {
    throw new Error('source: pass a package or component name, or --eject <Name...>')
  }
  const root = packageRoot(input.pkg)
  if (!root) {
    return wrapperSource([input.pkg, ...input.name], input.imports)
  }
  const byName = declarationsByName(root)
  const lines: string[] = []
  if (!input.name.length) {
    lines.push('names:', ...[...byName.keys()].sort())
    return lines.join('\n')
  }
  const shims = shimByImportedName(input.pkg)
  const blocks: string[] = []
  for (const name of input.name) {
    const files = byName.get(name)
    if (!files?.length) {
      throw new Error(`no declaration for ${name} in ${input.pkg}`)
    }
    const pairs = [...(shims.get(name) ?? []), ...files].map(file =>
      formatPair(file, input.imports),
    )
    blocks.push(`${name}:\n${joinPairs(pairs)}`)
  }
  return blocks.join(`\n${SOURCE_PAIR_SEP}\n`)
}

function packageRoot(spec: string): string | undefined {
  try {
    return resolvePackageRoot(spec)
  } catch {
    return undefined
  }
}

function wrapperSource(names: string[], imports: boolean): string {
  const files = wrapperFiles()
  const blocks: string[] = []
  for (const name of names) {
    const file = files.get(name)
    if (!file) {
      throw new Error(`no wrapper for ${name}`)
    }
    let block = `${name}:\n${formatPair(file, imports)}`
    const lib = sameNameLibraryImport(fs.readFileSync(file, 'utf8'), name)
    if (lib) {
      const decls = declarationsByName(resolvePackageRoot(lib.spec)).get(name) ?? []
      const libPairs = joinPairs(decls.map(decl => formatPair(decl, imports)))
      block += `\n${SOURCE_PAIR_SEP}\n${lib.spec} ${name}:\n${libPairs}`
    }
    blocks.push(block)
  }
  return blocks.join(`\n${SOURCE_PAIR_SEP}\n`)
}

function ejectWrappers(names: string[], outDir: string, force: boolean): string {
  const files = wrapperFiles()
  const written: string[] = []
  for (const name of names) {
    const file = files.get(name)
    if (!file) {
      throw new Error(`no cursor/canvas wrapper for ${name}`)
    }
    written.push(ejectWrapper({ name, file, outDir, force }))
  }
  return written.map(file => `wrote ${file}`).join('\n')
}

function formatPair(file: string, imports: boolean): string {
  const body = fileBody(file, imports)
  return body ? `${file}\n${body}` : file
}

function joinPairs(pairs: string[]): string {
  return pairs.join(`\n${SOURCE_PAIR_SEP}\n`)
}

function fileBody(file: string, imports: boolean): string {
  const text = fs.readFileSync(file, 'utf8')
  if (imports) {
    return text.trimEnd()
  }
  return stripModuleSpecifiers(text)
}

function stripModuleSpecifiers(text: string): string {
  let out = text
  const blocks = [
    /import\s+(?:type\s+)?\{[\s\S]*?\}\s+from\s+['"][^'"]+['"]\s*;?/g,
    /import\s+(?:type\s+)?(?:\*\s+as\s+\w+|\w+)\s+from\s+['"][^'"]+['"]\s*;?/g,
    /import\s+['"][^'"]+['"]\s*;?/g,
    /export\s+(?:type\s+)?\{[\s\S]*?\}\s+from\s+['"][^'"]+['"]\s*;?/g,
    /export\s+\*\s+from\s+['"][^'"]+['"]\s*;?/g,
    /export\s+(?:type\s+)?\w+\s+from\s+['"][^'"]+['"]\s*;?/g,
  ]
  for (const re of blocks) {
    out = out.replace(re, '')
  }
  const outLines: string[] = []
  for (const line of out.split('\n')) {
    const t = line.trim()
    if (!t) {
      outLines.push(line)
      continue
    }
    if (t.startsWith('import ') || t.startsWith('import{')) {
      continue
    }
    if (/^export\s+(?:type\s+)?(?:\*|\{[\s\S]*\}|\w+)\s+from\s+['"]/.test(t)) {
      continue
    }
    outLines.push(line)
  }
  while (outLines.length && !outLines[0].trim()) {
    outLines.shift()
  }
  return outLines.join('\n').trimEnd()
}

function shimByImportedName(spec: string): Map<string, string[]> {
  const shimDir = path.resolve(shimVendorDir(), '../shim')
  const byName = new Map<string, string[]>()
  for (const file of walk(shimDir)) {
    if (file.includes(`${path.sep}__tests__${path.sep}`)) {
      continue
    }
    if (!file.endsWith('.tsx') && !file.endsWith('.ts')) {
      continue
    }
    for (const name of importedNames(fs.readFileSync(file, 'utf8'), spec)) {
      const files = byName.get(name) ?? []
      if (!files.includes(file)) {
        files.push(file)
      }
      byName.set(name, files)
    }
  }
  for (const files of byName.values()) {
    files.sort()
  }
  return byName
}

function wrapperFiles(): Map<string, string> {
  const shimDir = path.resolve(shimVendorDir(), '../shim')
  const barrel = fs.readFileSync(path.join(shimDir, 'cursor-canvas.tsx'), 'utf8')
  const files = new Map<string, string>()
  for (const match of barrel.matchAll(/export\s+\{([^}]+)\}\s+from\s+['"](\.[^'"]+)['"]/g)) {
    const file = resolveSource(path.resolve(shimDir, match[2]))
    for (const part of match[1].split(',')) {
      const bits = part.trim().split(/\s+as\s+/)
      const exported = (bits[1] ?? bits[0])?.trim()
      if (exported) {
        files.set(exported, file)
      }
    }
  }
  return files
}

function resolveSource(file: string): string {
  for (const ext of ['.tsx', '.ts', '']) {
    const candidate = file + ext
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate
    }
  }
  throw new Error(`wrapper file not found: ${file}`)
}

function sameNameLibraryImport(text: string, name: string): { spec: string } | undefined {
  const re = /import\s+(type\s+)?(?:(\w+)|\{([^}]+)\})\s+from\s+['"]([^'"]+)['"]/g
  for (const match of text.matchAll(re)) {
    if (match[1] || match[4].startsWith('.')) {
      continue
    }
    const bindings = match[2] ? [match[2]] : match[3].split(',').map((part) => {
      const trimmed = part.trim().replace(/^type\s+/, '')
      return trimmed.split(/\s+as\s+/)[0]?.trim() ?? ''
    })
    if (bindings.includes(name)) {
      return { spec: match[4] }
    }
  }
  return undefined
}

function importedNames(text: string, spec: string): string[] {
  const specLit = spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(
    `import\\s+(?:type\\s+)?(?:(\\w+)|\\{([^}]+)\\})\\s+from\\s+['"]${specLit}['"]`,
    'g',
  )
  const names: string[] = []
  for (const match of text.matchAll(re)) {
    if (match[1]) {
      names.push(match[1])
      continue
    }
    for (const part of match[2].split(',')) {
      const binding = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]?.trim()
      if (binding) {
        names.push(binding)
      }
    }
  }
  return names
}

function declarationsByName(root: string): Map<string, string[]> {
  const byName = new Map<string, string[]>()
  for (const file of walk(root)) {
    if (!file.endsWith('.d.ts') && !file.endsWith('.d.mts')) {
      continue
    }
    for (const name of declaredNames(fs.readFileSync(file, 'utf8'))) {
      const files = byName.get(name) ?? []
      if (!files.includes(file)) {
        files.push(file)
      }
      byName.set(name, files)
    }
  }
  for (const files of byName.values()) {
    files.sort()
  }
  return byName
}

function declaredNames(text: string): string[] {
  const re = /export (?:interface|type) (\w+)Props\b|export declare (?:const|function) (\w+)\b/g
  const names: string[] = []
  for (const match of text.matchAll(re)) {
    const name = match[1] ?? match[2]
    if (name) {
      names.push(name)
    }
  }
  return names
}

function walk(dir: string): string[] {
  const out: string[] = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules') {
      continue
    }
    const abs = path.join(dir, ent.name)
    if (ent.isDirectory()) {
      out.push(...walk(abs))
    } else {
      out.push(abs)
    }
  }
  return out
}

const CANVAS_SPEC = 'cursor/canvas'

/** Lazy local chunk, e.g. `lazy(() => import('./pie-donut.js').then(...))`. */
const LAZY_LOCAL_IMPORT = /^lazy\(\s*\(\)\s*=>\s*import\(\s*['"](\.[^'"]+)['"]\s*\)/

/**
 * Copies a `cursor/canvas` wrapper to `<outDir>/<name>.tsx` with its shim-internal imports pointed at
 * `@flesler/cursor-canvas-web/extend` (or `cursor/canvas` for SDK types) and lazy local chunks inlined.
 */
function ejectWrapper(input: { name: string; file: string; outDir: string; force: boolean }): string {
  const out = path.resolve(input.outDir, `${input.name}.tsx`)
  if (fs.existsSync(out) && !input.force) {
    throw new Error(`eject: ${out} exists (pass --force to overwrite)`)
  }
  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    manipulationSettings: { quoteKind: QuoteKind.Single, indentationText: IndentationText.TwoSpaces },
  })
  const source = project.addSourceFileAtPath(input.file)
  inlineLazyLocalModules(project, source, input.name)
  rewriteLocalImports(source, input.name)
  mergeNamedImports(source)
  pruneUnusedNamedImports(source)
  const header = `/** Ejected cursor/canvas ${input.name} (@flesler/cursor-canvas-web ${shimVersion()}). Web-only: a canvas importing it cannot use --formats cursor. */\n`
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, `${header}${source.getFullText().trimStart().replace(/^(import [^\n]*);$/gm, '$1')}`)
  return out
}

function inlineLazyLocalModules(project: Project, source: SourceFile, name: string): void {
  for (const statement of source.getVariableStatements()) {
    const decls = statement.getDeclarations()
    const spec = decls.length === 1 ? decls[0].getInitializer()?.getText().match(LAZY_LOCAL_IMPORT)?.[1] : undefined
    if (!spec) {
      continue
    }
    const file = resolveSource(path.resolve(path.dirname(source.getFilePath()), spec.replace(/\.js$/, '')))
    const chunk = project.addSourceFileAtPath(file)
    const hostDecls = topLevelDeclarations(source, statement)
    const inlined: string[] = []
    for (const child of chunk.getStatements()) {
      if (Node.isImportDeclaration(child)) {
        source.insertImportDeclaration(source.getImportDeclarations().length, child.getStructure())
        continue
      }
      if (Node.isExportDeclaration(child)) {
        continue
      }
      const text = withoutExportKeyword(child)
      const names = statementNames(child)
      const clash = names.find(n => hostDecls.has(n))
      if (clash) {
        if (hostDecls.get(clash) !== text) {
          throw new Error(`eject ${name}: ${clash} in ${path.basename(file)} differs from the wrapper's`)
        }
        continue
      }
      inlined.push(text)
    }
    statement.replaceWithText(inlined.join('\n\n'))
  }
}

function rewriteLocalImports(source: SourceFile, name: string): void {
  const targets: [string, Set<string>][] = [
    [SHIM_EXTEND_SPEC, moduleExportNames(shimExtendTypesPath())],
    [CANVAS_SPEC, moduleExportNames(shimCanvasTypesPath())],
  ]
  for (const imp of source.getImportDeclarations()) {
    const spec = imp.getModuleSpecifierValue()
    if (!spec.startsWith('.')) {
      continue
    }
    if (imp.getDefaultImport() || imp.getNamespaceImport() || !imp.getNamedImports().length) {
      throw new Error(`eject ${name}: cannot rewrite import from ${spec}`)
    }
    const byTarget = new Map<string, { name: string; alias?: string; isTypeOnly: boolean }[]>()
    for (const named of imp.getNamedImports()) {
      const imported = named.getName()
      const target = targets.find(([, names]) => names.has(imported))?.[0]
      if (!target) {
        throw new Error(`eject ${name}: ${imported} (from ${spec}) is not exported by ${SHIM_EXTEND_SPEC} or ${CANVAS_SPEC}`)
      }
      const list = byTarget.get(target) ?? []
      list.push({ name: imported, alias: named.getAliasNode()?.getText(), isTypeOnly: imp.isTypeOnly() || named.isTypeOnly() })
      byTarget.set(target, list)
    }
    const index = imp.getChildIndex()
    imp.remove()
    for (const [target, namedImports] of byTarget) {
      source.insertImportDeclaration(index, { moduleSpecifier: target, namedImports })
    }
  }
}

/** One `import { … }` per module (side-effect, default and namespace imports stay as they are). */
function mergeNamedImports(source: SourceFile): void {
  const bySpec = new Map<string, ImportDeclaration[]>()
  for (const imp of source.getImportDeclarations()) {
    if (imp.getDefaultImport() || imp.getNamespaceImport() || !imp.getNamedImports().length) {
      continue
    }
    const spec = imp.getModuleSpecifierValue()
    bySpec.set(spec, [...bySpec.get(spec) ?? [], imp])
  }
  for (const [first, ...rest] of bySpec.values()) {
    if (!rest.length) {
      continue
    }
    const entries = new Map<string, { name: string; alias?: string; isTypeOnly: boolean }>()
    for (const imp of [first, ...rest]) {
      for (const named of imp.getNamedImports()) {
        const alias = named.getAliasNode()?.getText()
        const key = `${named.getName()} ${alias ?? ''}`
        const isTypeOnly = imp.isTypeOnly() || named.isTypeOnly()
        entries.set(key, { name: named.getName(), alias, isTypeOnly: isTypeOnly && (entries.get(key)?.isTypeOnly ?? true) })
      }
    }
    const allTypes = [...entries.values()].every(e => e.isTypeOnly)
    for (const imp of rest) {
      imp.remove()
    }
    first.removeNamedImports()
    first.setIsTypeOnly(allTypes)
    first.addNamedImports([...entries.values()].map(e => ({ ...e, isTypeOnly: !allTypes && e.isTypeOnly })))
  }
}

/** Drops named imports that inlining left unreferenced (for example `lazy`). */
function pruneUnusedNamedImports(source: SourceFile): void {
  const counts = new Map<string, number>()
  for (const id of source.getDescendantsOfKind(SyntaxKind.Identifier)) {
    counts.set(id.getText(), (counts.get(id.getText()) ?? 0) + 1)
  }
  for (const imp of source.getImportDeclarations()) {
    const named = imp.getNamedImports()
    const unused = named.filter(n => (counts.get(n.getAliasNode()?.getText() ?? n.getName()) ?? 0) <= 1)
    if (!unused.length) {
      continue
    }
    if (unused.length === named.length && !imp.getDefaultImport()) {
      imp.remove()
      continue
    }
    for (const n of unused) {
      n.remove()
    }
  }
}

function topLevelDeclarations(source: SourceFile, replaced: Statement): Map<string, string> {
  const byName = new Map<string, string>()
  for (const statement of source.getStatements()) {
    if (statement === replaced) {
      continue
    }
    for (const n of statementNames(statement)) {
      byName.set(n, withoutExportKeyword(statement))
    }
  }
  return byName
}

function statementNames(statement: Statement): string[] {
  if (Node.isVariableStatement(statement)) {
    return statement.getDeclarations().map(d => d.getName())
  }
  if (Node.isFunctionDeclaration(statement) || Node.isClassDeclaration(statement) || Node.isInterfaceDeclaration(statement) || Node.isTypeAliasDeclaration(statement) || Node.isEnumDeclaration(statement)) {
    const n = statement.getName()
    return n ? [n] : []
  }
  return []
}

function withoutExportKeyword(statement: Statement): string {
  return statement.getText().replace(/^export\s+/, '')
}

function moduleExportNames(typesPath: string): Set<string> {
  const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { skipLibCheck: true, noEmit: true } })
  return new Set(project.addSourceFileAtPath(typesPath).getExportedDeclarations().keys())
}

function shimVersion(): string {
  const meta = JSON.parse(fs.readFileSync(path.join(cursorCanvasDir(), 'package.json'), 'utf8')) as { version?: string }
  return meta.version ?? 'unknown'
}

export const forTests = {
  stripModuleSpecifiers,
}
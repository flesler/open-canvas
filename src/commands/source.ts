import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { defineCommand } from '../util/defineCommand.js'
import { resolvePackageRoot, shimVendorDir } from '../util/paths.js'

/** Between path+source blocks (not between path and source within a block). */
const SOURCE_PAIR_SEP = '--'

const sourceInput = z.object({
  pkg: z.string().describe('package name, or a cursor/canvas component name').meta({ positional: true }),
  name: z.array(z.string()).default([]).describe('more component or hook names').meta({ positional: true }),
  imports: z.boolean().default(false).describe('pass --imports to include import and re-export lines in printed source'),
})

export default defineCommand({
  meta: {
    description: 'Library .d.ts for a package, or a cursor/canvas wrapper and the library component it imports under the same name',
  },
  input: sourceInput,
  run: executeSource,
})

function executeSource(input: z.infer<typeof sourceInput>): string {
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

export const forTests = {
  stripModuleSpecifiers,
}
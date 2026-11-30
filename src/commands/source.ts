import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { defineCommand } from '../util/defineCommand.js'
import { resolvePackageRoot, shimVendorDir } from '../util/paths.js'

const sourceInput = z.object({
  pkg: z.string().describe('package name, e.g. @mantine/charts or recharts').meta({ positional: true }),
  name: z.array(z.string()).default([]).describe('component or hook names; omit to list names in the package').meta({ positional: true }),
})

export default defineCommand({
  meta: {
    description: 'List a package\'s component and hook names, or the .d.ts for one or more names, plus shim files that import it',
  },
  input: sourceInput,
  run: executeSource,
})

function executeSource(input: z.infer<typeof sourceInput>): string {
  const root = resolvePackageRoot(input.pkg)
  const byName = declarationsByName(root)
  const lines: string[] = []
  const shimHits = shimImports(input.pkg)
  if (shimHits.length) {
    lines.push('shim:', ...shimHits)
  }
  if (!input.name.length) {
    lines.push('names:', ...[...byName.keys()].sort())
    return lines.join('\n')
  }
  for (const name of input.name) {
    const files = byName.get(name)
    if (!files?.length) {
      throw new Error(`no declaration for ${name} in ${input.pkg}`)
    }
    lines.push(`${name}:`, ...files)
  }
  return lines.join('\n')
}

function shimImports(spec: string): string[] {
  const shimDir = path.resolve(shimVendorDir(), '../shim')
  const webRoot = path.resolve(shimDir, '../..')
  const needle = `from '${spec}'`
  const hits: string[] = []
  for (const file of walk(shimDir)) {
    if (!file.endsWith('.tsx') && !file.endsWith('.ts')) {
      continue
    }
    if (fs.readFileSync(file, 'utf8').includes(needle)) {
      hits.push(path.relative(webRoot, file))
    }
  }
  return hits.sort()
}

function declarationsByName(root: string): Map<string, string[]> {
  const byName = new Map<string, string[]>()
  for (const file of walk(root)) {
    if (!file.endsWith('.d.ts') && !file.endsWith('.d.mts')) {
      continue
    }
    for (const name of declaredNames(fs.readFileSync(file, 'utf8'))) {
      const files = byName.get(name) ?? []
      files.push(file)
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
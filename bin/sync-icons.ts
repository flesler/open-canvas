/**
 * Pin one lucide-static release into src/vendor/icons/lucide.jsonl (one icon per line).
 * The package is ~60 MB unpacked, so it is not a runtime dependency.
 *
 *   npm run sync:icons -- 1.90.0
 */
import { execFile } from 'node:child_process'
import { copyFile, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'src/vendor/icons')

type IconNode = [string, Record<string, string>]

type IconRecord = {
  nodes: IconNode[];
  categories?: string[];
  use?: string;
  aliases?: string[];
  tags?: string[]
}

type IconMeta = {
  categories: string[];
  use?: string;
  aliases: string[]
}

async function main(): Promise<void> {
  const version = process.argv[2]
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('usage: npm run sync:icons -- <version>')
  }
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'lucide-static-'))
  try {
    const packed = await exec('npm', ['pack', `lucide-static@${version}`, '--pack-destination', tmp, '--json'], { encoding: 'utf8' })
    const packedMeta = JSON.parse(packed.stdout.slice(packed.stdout.indexOf('['))) as { filename: string }[]
    const tgz = path.join(tmp, packedMeta[0].filename)
    await exec('tar', ['-xzf', tgz, '-C', tmp, 'package/tags.json', 'package/icon-nodes.json', 'package/LICENSE'])
    const srcArchive = path.join(tmp, 'lucide-src.tgz')
    const srcRes = await fetch(`https://github.com/lucide-icons/lucide/archive/refs/tags/${version}.tar.gz`)
    if (!srcRes.ok) {
      throw new Error(`lucide ${version} source: ${srcRes.status}`)
    }
    await writeFile(srcArchive, Buffer.from(await srcRes.arrayBuffer()))
    await exec('tar', ['-xzf', srcArchive, '-C', tmp, `lucide-${version}/icons`])
    const pkg = path.join(tmp, 'package')
    const tags = JSON.parse(await readFile(path.join(pkg, 'tags.json'), 'utf8')) as Record<string, string[]>
    const nodes = JSON.parse(await readFile(path.join(pkg, 'icon-nodes.json'), 'utf8')) as Record<string, unknown>
    const meta = await readIconMeta(path.join(tmp, `lucide-${version}`, 'icons'))
    const icons: Record<string, IconRecord> = {}
    for (const name of Object.keys(nodes).sort()) {
      const info = meta.get(name)
      const record: IconRecord = { nodes: iconNodes(name, nodes[name]) }
      const categories = info ? resolvedCategories(name, meta) : []
      const keptTags = keepTags(name, tags[name] ?? [])
      const aliases = info?.aliases ?? []
      if (categories.length) {
        record.categories = categories
      }
      if (info?.use) {
        record.use = info.use
      }
      if (aliases.length) {
        record.aliases = aliases
      }
      if (keptTags.length) {
        record.tags = keptTags
      }
      icons[name] = record
    }
    const lines = Object.entries(icons).map(([name, icon]) => JSON.stringify({ name, ...icon }))
    const jsonl = `${lines.join('\n')}\n`
    await writeFile(path.join(outDir, 'lucide.jsonl'), jsonl)
    await rm(path.join(outDir, 'lucide.json'), { force: true })
    await copyFile(path.join(pkg, 'LICENSE'), path.join(outDir, 'LICENSE'))
    console.log(`lucide-static@${version}: ${lines.length} icons, ${Math.round(jsonl.length / 1024)} KB → src/vendor/icons/lucide.jsonl`)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}

async function readIconMeta(dir: string): Promise<Map<string, IconMeta>> {
  const meta = new Map<string, IconMeta>()
  for (const file of await readdir(dir)) {
    if (!file.endsWith('.json')) {
      continue
    }
    const raw = JSON.parse(await readFile(path.join(dir, file), 'utf8')) as {
      categories?: string[];
      aliases?: { name?: string }[];
      'use-cases'?: string[]
    }
    const use = raw['use-cases']?.[0]?.replace(/\s+/g, ' ').trim()
    meta.set(file.slice(0, -'.json'.length), {
      categories: raw.categories ?? [],
      use: use || undefined,
      aliases: (raw.aliases ?? []).map(alias => alias.name).filter((name): name is string => Boolean(name)),
    })
  }
  return meta
}

/** Parent categories from `$extends:name`, dropping the internal marker. */
function resolvedCategories(name: string, meta: Map<string, IconMeta>, seen = new Set<string>()): string[] {
  const info = meta.get(name)
  if (!info || seen.has(name)) {
    return []
  }
  seen.add(name)
  const out: string[] = []
  for (const category of info.categories) {
    const inherited = category.startsWith('$extends:')
      ? resolvedCategories(category.slice('$extends:'.length), meta, seen)
      : [category]
    for (const item of inherited) {
      if (item && !out.includes(item)) {
        out.push(item)
      }
    }
  }
  return out
}

/** Drop tags that only repeat the icon name (or one of its words); search still matches those on the name. */
function keepTags(name: string, tags: string[]): string[] {
  const drop = new Set([name, ...name.split('-')])
  const seen = new Set<string>()
  const out: string[] = []
  for (const tag of tags) {
    const key = tag.toLowerCase()
    if (drop.has(key) || seen.has(key)) {
      continue
    }
    seen.add(key)
    out.push(tag)
  }
  return out
}

function iconNodes(name: string, raw: unknown): IconNode[] {
  if (!Array.isArray(raw)) {
    throw new Error(`${name}: expected icon nodes`)
  }
  return raw.map((node) => {
    if (!Array.isArray(node) || typeof node[0] !== 'string' || !node[1] || typeof node[1] !== 'object') {
      throw new Error(`${name}: bad icon node`)
    }
    const attrs: Record<string, string> = {}
    for (const [key, value] of Object.entries(node[1] as Record<string, unknown>)) {
      attrs[key] = String(value)
    }
    return [node[0], attrs]
  })
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})

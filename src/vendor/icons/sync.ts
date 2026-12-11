/**
 * Pin one lucide-static release into src/vendor/icons/lucide.json.
 * The package is ~60 MB unpacked, so it is not a runtime dependency.
 *
 *   npm run sync:icons -- 1.90.0
 */
import { execFile } from 'node:child_process'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const outDir = path.join(root, 'src/vendor/icons')

type IconNode = [string, Record<string, string>]

async function main(): Promise<void> {
  const version = process.argv[2]
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('usage: npm run sync:icons -- <version>')
  }
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'lucide-static-'))
  try {
    const packed = await exec('npm', ['pack', `lucide-static@${version}`, '--pack-destination', tmp, '--json'], { encoding: 'utf8' })
    const meta = JSON.parse(packed.stdout.slice(packed.stdout.indexOf('['))) as { filename: string }[]
    const tgz = path.join(tmp, meta[0].filename)
    await exec('tar', ['-xzf', tgz, '-C', tmp, 'package/tags.json', 'package/icon-nodes.json', 'package/LICENSE'])
    const pkg = path.join(tmp, 'package')
    const tags = JSON.parse(await readFile(path.join(pkg, 'tags.json'), 'utf8')) as Record<string, string[]>
    const nodes = JSON.parse(await readFile(path.join(pkg, 'icon-nodes.json'), 'utf8')) as Record<string, unknown>
    const icons: Record<string, { tags: string[]; nodes: IconNode[] }> = {}
    for (const name of Object.keys(nodes).sort()) {
      icons[name] = { tags: keepTags(name, tags[name] ?? []), nodes: iconNodes(name, nodes[name]) }
    }
    const json = JSON.stringify({ version, icons })
    await writeFile(path.join(outDir, 'lucide.json'), json)
    await copyFile(path.join(pkg, 'LICENSE'), path.join(outDir, 'LICENSE'))
    console.log(`lucide-static@${version}: ${Object.keys(icons).length} icons, ${Math.round(json.length / 1024)} KB → src/vendor/icons/lucide.json`)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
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

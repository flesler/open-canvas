import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { resolvePackageRoot } from '../util/paths.js'

export const LUCIDE_SPEC = 'lucide-react'

const MATCH_LIMIT = 15
const CLOSE_LIMIT = 3
const SUGGEST_LIMIT = 5
const NO_MATCH_HINT = 'Lucide names describe the shape; try words like "circle", "arrow", "alert", "clock"'
const NUMBERED = /^(.+)-(\d+)$/

export type IconNode = [string, Record<string, string>]

type Icon = {
  /** File stem in `lucide-react/dist/esm/icons`, e.g. `triangle-exclamation-point`. */
  slug: string;
  /** Canonical export, e.g. `TriangleExclamationPoint`. */
  name: string;
  /** Other importable names (old names), without the `…Icon` and `Lucide…` spellings. */
  aliases: string[]
}

type Index = { icons: Icon[]; byExport: Map<string, Icon> }

let index: Index | undefined

function lucideRoot(): string {
  return resolvePackageRoot(LUCIDE_SPEC)
}

/** Every icon `lucide-react` exports, read from its ESM barrel. */
export function lucideIndex(): Index {
  if (index) {
    return index
  }
  const barrel = fs.readFileSync(path.join(lucideRoot(), 'dist', 'esm', 'lucide-react.mjs'), 'utf8')
  const icons: Icon[] = []
  const byExport = new Map<string, Icon>()
  for (const m of barrel.matchAll(/export \{([^}]+)\} from '\.\/icons\/([\w-]+)\.mjs'/g)) {
    const slug = m[2]
    const names = [...m[1].matchAll(/default as (\w+)/g)].map(n => n[1])
    const name = pascal(slug)
    const icon: Icon = {
      slug,
      name,
      aliases: names.filter(n => n !== name && !/^Lucide/.test(n) && !/Icon$/.test(n)),
    }
    icons.push(icon)
    for (const n of names) {
      byExport.set(n, icon)
    }
  }
  if (!icons.length) {
    throw new Error(`${LUCIDE_SPEC}: no icons found in dist/esm/lucide-react.mjs`)
  }
  index = { icons, byExport }
  return index
}

/** The shapes of one icon, as `lucide-react` draws them on its 24×24 grid. */
export function iconNodes(slug: string): IconNode[] {
  const file = path.join(lucideRoot(), 'dist', 'esm', 'icons', `${slug}.mjs`)
  const src = fs.readFileSync(file, 'utf8')
  const start = src.indexOf('node: [')
  if (start < 0) {
    throw new Error(`${LUCIDE_SPEC}: no icon node in ${file}`)
  }
  const open = start + 'node: '.length
  let depth = 0
  let end = open
  for (; end < src.length; end++) {
    if (src[end] === '[') {
      depth++
    } else if (src[end] === ']' && --depth === 0) {
      break
    }
  }
  const nodes = vm.runInNewContext(`(${src.slice(open, end + 1)})`) as IconNode[]
  return nodes.map(([tag, attrs]) => {
    const { key: _key, ...rest } = attrs
    return [tag, rest]
  })
}

/** Resolve `Clock`, `clock`, `TriangleAlert` or `triangle-alert` to an icon. */
export function findIcon(raw: string): Icon | undefined {
  const { byExport, icons } = lucideIndex()
  const name = raw.replace(/^['"]+|['"]+$/g, '').trim()
  return byExport.get(name) ?? byExport.get(pascal(name)) ?? icons.find(icon => icon.slug === name.toLowerCase())
}

export function unknownIcon(raw: string): string {
  const { icons, byExport } = lucideIndex()
  const wanted = pascal(raw.trim())
  const close = [...byExport.keys()]
    .filter(n => !/^Lucide/.test(n) && !/Icon$/.test(n))
    .map(n => ({ n, d: editDistance(wanted.toLowerCase(), n.toLowerCase()) }))
    .filter(x => x.d > 0 && x.d <= CLOSE_LIMIT)
    .sort((a, b) => a.d - b.d || (a.n < b.n ? -1 : 1))
    .map(x => byExport.get(x.n)!.name)
  const searched = rankedHits(kebab(wanted).split('-'), icons).map(hit => hit.icon.name)
  const closest = [...new Set([...close, ...searched])].slice(0, SUGGEST_LIMIT)
  return closest.length
    ? `no icon named "${raw}"; closest: ${closest.join(', ')}`
    : `no icon named "${raw}"; ${NO_MATCH_HINT}`
}

/** One import name per line, best match first; old names that matched are noted. */
export function searchIcons(terms: string[]): string {
  const needles = normalizeTerms(terms)
  if (!needles.length) {
    throw new Error('pass words to search, e.g. open-canvas icon arrow down')
  }
  const hits = rankedHits(needles, lucideIndex().icons)
  if (!hits.length) {
    throw new Error(`no icon matches "${needles.join(' ')}"; ${NO_MATCH_HINT}`)
  }
  return formatHits(hits)
}

/** A `const Name = (props) => <svg…/>` with `lucide-react`'s props, for the Cursor IDE format. */
export function iconInlineTsx(binding: string, slug: string): string {
  const children = iconNodes(slug).map(([tag, attrs]) => `<${tag} ${jsxAttrs(attrs)} />`).join('')
  return `const ${binding} = ({ size = 24, color = "currentColor", strokeWidth = 2, absoluteStrokeWidth = false, children, ...props }: any) => (`
    + '<svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} '
    + 'strokeWidth={absoluteStrokeWidth ? (Number(strokeWidth) * 24) / Number(size) : strokeWidth} strokeLinecap="round" strokeLinejoin="round" '
    + `aria-hidden={props["aria-label"] || props["aria-labelledby"] || props.title || props.role ? undefined : true} {...props}>${children}{children}</svg>);`
}

/** Plain SVG markup, for previews. */
export function iconSvg(slug: string, size: number): string {
  const body = iconNodes(slug).map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${escapeAttr(v)}"`).join(' ')}/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
}

export const forTests = { normalizeTerms, pascal, kebab }

type Hit = { icon: Icon; rank: number; sum: number }

function normalizeTerms(terms: string[]): string[] {
  return terms
    .flatMap(term => term.replace(/^['"]+|['"]+$/g, '').trim().split(/[\s-]+/))
    .map(word => word.toLowerCase())
    .filter(Boolean)
}

/** Exact name, then a name prefix, then name words, then an old name's words. */
function rankedHits(needles: string[], icons: Icon[]): Hit[] {
  const hits: Hit[] = []
  for (const icon of icons) {
    const hit = matchIcon(icon, needles)
    if (hit) {
      hits.push(hit)
    }
  }
  return hits.sort((a, b) => a.rank - b.rank || a.sum - b.sum || a.icon.slug.length - b.icon.slug.length || (a.icon.slug < b.icon.slug ? -1 : 1))
}

function matchIcon(icon: Icon, needles: string[]): Hit | undefined {
  const words = icon.slug.split('-')
  if (needles.length === words.length && needles.every((n, i) => words[i] === n)) {
    return { icon, rank: 0, sum: 0 }
  }
  const named = scoreWords(icon.slug, words, needles)
  if (named) {
    return { icon, ...named }
  }
  let best: Hit | undefined
  for (const alias of icon.aliases) {
    const slug = kebab(alias)
    const exact = slug === needles.join('-')
    const scored = exact ? { rank: 0, sum: 0 } : scoreWords(slug, slug.split('-'), needles)
    if (scored && (!best || scored.sum + 3 * needles.length < best.sum)) {
      best = { icon, rank: scored.rank + 3, sum: scored.sum + 3 * needles.length }
    }
  }
  return best
}

function scoreWords(slug: string, words: string[], needles: string[]): { rank: number; sum: number } | undefined {
  let rank = 0
  let sum = 0
  for (const needle of needles) {
    const r = slug === needle ? 0 : slug.startsWith(needle) ? 1 : words.some(w => w === needle || w.startsWith(needle)) ? 2 : -1
    if (r < 0) {
      return undefined
    }
    rank = Math.max(rank, r)
    sum += r
  }
  return { rank, sum }
}

function formatHits(hits: Hit[]): string {
  const groups = new Map<string, Hit[]>()
  for (const hit of hits) {
    const m = hit.icon.slug.match(NUMBERED)
    if (m) {
      groups.set(m[1], [...(groups.get(m[1]) ?? []), hit])
    }
  }
  const lines: string[] = []
  const done = new Set<string>()
  for (const hit of hits) {
    if (lines.length >= MATCH_LIMIT) {
      break
    }
    const m = hit.icon.slug.match(NUMBERED)
    const group = m && groups.get(m[1])
    if (group && group.length > 1) {
      if (done.has(m[1])) {
        continue
      }
      done.add(m[1])
      const nums = group.map(h => Number(h.icon.slug.match(NUMBERED)![2])).sort((a, b) => a - b)
      const base = pascal(m[1])
      lines.push(`${base}${nums[0]}…${base}${nums[nums.length - 1]}`)
      continue
    }
    lines.push(hit.icon.name)
  }
  return lines.join('\n')
}

function pascal(name: string): string {
  if (!/[-\s_]/.test(name) && /[A-Z]/.test(name.charAt(0))) {
    return name
  }
  return name.split(/[-\s_]+/).filter(Boolean).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('')
}

function kebab(name: string): string {
  return name.replace(/([a-z])([A-Z0-9])/g, '$1-$2').replace(/([0-9])([A-Za-z])/g, '$1-$2').toLowerCase()
}

function jsxAttrs(attrs: Record<string, string>): string {
  return Object.entries(attrs)
    .map(([key, value]) => `${key.startsWith('aria-') || key.startsWith('data-') ? key : key.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())}="${escapeAttr(value)}"`)
    .join(' ')
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) {
    rows[0][j] = j
  }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
  }
  return rows[a.length][b.length]
}

import fs from 'node:fs'
import { pathInPkg } from '../../util/paths.js'

const MATCH_LIMIT = 15
const TAG_PREVIEW = 8
const CLOSE_LIMIT = 3
const VIEW = 24
const NO_MATCH_HINT = 'try broader terms like "alert", "time", "arrow"'

type IconNode = [string, Record<string, string>]

type IconEntry = {
  tags: string[];
  nodes: IconNode[]
}

type Catalog = {
  version: string;
  icons: Record<string, IconEntry>
}

type Score = { rank: number; sum: number; tagIndex: number }

const file = pathInPkg('src', 'vendor', 'icons', 'lucide.json')
let catalog: Catalog | undefined

export function iconCatalog(): Catalog {
  if (!catalog) {
    catalog = JSON.parse(fs.readFileSync(file, 'utf8')) as Catalog
  }
  return catalog
}

export function searchIcons(terms: string[]): string {
  const needles = terms.map(term => term.toLowerCase()).filter(Boolean)
  if (!needles.length) {
    throw new Error('pass icon terms, or a name with --jsx')
  }
  const hits: { name: string; tags: string[]; score: Score }[] = []
  for (const [name, icon] of Object.entries(iconCatalog().icons)) {
    const score = matchIcon(name, icon.tags, needles)
    if (score) {
      hits.push({ name, tags: icon.tags, score })
    }
  }
  if (!hits.length) {
    throw new Error(`no icon matches "${needles.join(' ')}"; ${NO_MATCH_HINT}`)
  }
  hits.sort((a, b) => a.score.rank - b.score.rank || a.score.sum - b.score.sum || a.score.tagIndex - b.score.tagIndex || (a.name < b.name ? -1 : 1))
  return hits.slice(0, MATCH_LIMIT).map(hit => formatHit(hit.name, hit.tags)).join('\n')
}

export function renderIcon(name: string, opts: { markup: 'jsx' | 'svg'; size: number; stroke: number; title?: string }): string {
  const icons = iconCatalog().icons
  const key = name.toLowerCase()
  const icon = icons[key]
  if (!icon) {
    throw new Error(unknownName(key, Object.keys(icons)))
  }
  const title = opts.title ?? wordsTitle(key)
  return opts.markup === 'jsx'
    ? jsx(icon.nodes, opts.size, opts.stroke, title)
    : svg(icon.nodes, opts.size, opts.stroke, title)
}

export const forTests = { nodesToJsx }

/** Exact name (the words are the query), then a name prefix, then a name word, then a tag. */
function matchIcon(name: string, tags: string[], terms: string[]): Score | undefined {
  const words = name.split('-')
  if (terms.length === words.length && terms.every(term => words.includes(term)) && words.every(word => terms.includes(word))) {
    return { rank: 0, sum: 0, tagIndex: 0 }
  }
  let rank = 0
  let sum = 0
  let tagIndex = 0
  let tagged = false
  for (const term of terms) {
    const part = matchTerm(name, words, tags, term)
    if (!part) {
      return undefined
    }
    rank = Math.max(rank, part.rank)
    sum += part.rank
    if (part.tagIndex !== undefined) {
      tagIndex = tagged ? Math.max(tagIndex, part.tagIndex) : part.tagIndex
      tagged = true
    }
  }
  return { rank, sum, tagIndex }
}

function matchTerm(name: string, words: string[], tags: string[], term: string): { rank: number; tagIndex?: number } | undefined {
  if (name === term) {
    return { rank: 0 }
  }
  if (name.startsWith(term)) {
    return { rank: 1 }
  }
  if (words.some(word => word === term || word.startsWith(term))) {
    return { rank: 2 }
  }
  const exact = tagHit(tags, term, false)
  if (exact) {
    return exact
  }
  return tagHit(tags, term, true)
}

function tagHit(tags: string[], term: string, prefix: boolean): { rank: number; tagIndex: number } | undefined {
  for (let i = 0; i < tags.length; i++) {
    const parts = tags[i].toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    const hit = prefix ? parts.some(word => word.startsWith(term)) : parts.some(word => word === term)
    if (hit) {
      return { rank: prefix ? 4 : 3, tagIndex: i }
    }
  }
  return undefined
}

function formatHit(name: string, tags: string[]): string {
  if (!tags.length) {
    return name
  }
  const shown = tags.slice(0, TAG_PREVIEW).join(', ')
  return tags.length > TAG_PREVIEW ? `${name}: ${shown}, …` : `${name}: ${shown}`
}

function unknownName(name: string, names: string[]): string {
  const closest = names
    .map(candidate => ({ candidate, distance: editDistance(name, candidate) }))
    .filter(item => item.distance > 0 && item.distance <= CLOSE_LIMIT)
    .sort((a, b) => a.distance - b.distance || (a.candidate < b.candidate ? -1 : 1))
    .slice(0, 5)
    .map(item => item.candidate)
  if (!closest.length) {
    return `no icon named "${name}"; ${NO_MATCH_HINT}`
  }
  return `no icon named "${name}"; closest: ${closest.join(', ')}`
}

function wordsTitle(name: string): string {
  return name.split('-').filter(Boolean).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
}

function jsx(nodes: IconNode[], size: number, stroke: number, title: string): string {
  const attrs = [
    `width={${num(size)}}`,
    `height={${num(size)}}`,
    `viewBox="0 0 ${VIEW} ${VIEW}"`,
    'fill="none"',
    'stroke="currentColor"',
    `strokeWidth={${num(stroke)}}`,
    'strokeLinecap="round"',
    'strokeLinejoin="round"',
    'role="img"',
    `aria-label="${escapeAttr(title)}"`,
  ].join(' ')
  return `<svg ${attrs}><title>${escapeText(title)}</title>${nodesToJsx(nodes)}</svg>`
}

function svg(nodes: IconNode[], size: number, stroke: number, title: string): string {
  const attrs = [
    'xmlns="http://www.w3.org/2000/svg"',
    `width="${num(size)}"`,
    `height="${num(size)}"`,
    `viewBox="0 0 ${VIEW} ${VIEW}"`,
    'fill="none"',
    'stroke="currentColor"',
    `stroke-width="${num(stroke)}"`,
    'stroke-linecap="round"',
    'stroke-linejoin="round"',
    'role="img"',
    `aria-label="${escapeAttr(title)}"`,
  ].join(' ')
  const body = nodes.map(([tag, attrs]) => `<${tag} ${attrText(attrs, key => key)}/>`).join('')
  return `<svg ${attrs}><title>${escapeText(title)}</title>${body}</svg>`
}

function nodesToJsx(nodes: IconNode[]): string {
  return nodes.map(([tag, attrs]) => `<${tag} ${attrText(attrs, jsxAttrName)} />`).join('')
}

function attrText(attrs: Record<string, string>, nameOf: (name: string) => string): string {
  return Object.entries(attrs).map(([key, value]) => `${nameOf(key)}="${escapeAttr(value)}"`).join(' ')
}

function jsxAttrName(name: string): string {
  if (name === 'class') {
    return 'className'
  }
  if (name.startsWith('aria-') || name.startsWith('data-')) {
    return name
  }
  return name.replace(/[:-]([a-z])/g, (_match, char: string) => char.toUpperCase())
}

function num(value: number): string {
  return String(value)
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
}

function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) {
    rows[0][j] = j
  }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)
    }
  }
  return rows[a.length][b.length]
}

import fs from 'node:fs'
import { pathInPkg } from '../../util/paths.js'

const MATCH_LIMIT = 15
const CLOSE_LIMIT = 3
const SUGGEST_LIMIT = 5
const VIEW = 24
const NO_MATCH_HINT = 'try broader terms like "alert", "time", "arrow"'
const NUMBERED_ICON = /^(.+)-(\d+)$/

type IconNode = [string, Record<string, string>]

type IconEntry = {
  nodes: IconNode[];
  tags?: string[];
  /** Resolved Lucide categories, the text search prints. */
  categories?: string[];
  /** First Lucide use-case, when the icon has one. */
  use?: string;
  /** Old names. Matched, not printed. */
  aliases?: string[]
}

type Catalog = {
  icons: Record<string, IconEntry>
}

type Score = { rank: number; sum: number; tagIndex: number; matchedTags: string[] }

type Hit = { name: string; icon: IconEntry; score: Score }

const file = pathInPkg('src', 'vendor', 'icons', 'lucide.jsonl')
let catalog: Catalog | undefined

export function iconCatalog(): Catalog {
  if (!catalog) {
    const icons: Record<string, IconEntry> = {}
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line) {
        continue
      }
      const { name, ...icon } = JSON.parse(line) as IconEntry & { name: string }
      icons[name] = icon
    }
    catalog = { icons }
  }
  return catalog
}

export function searchIcons(terms: string[]): string {
  const hits = rankedHits(terms)
  if (!hits.length) {
    const needles = normalizeTerms(terms)
    throw new Error(`no icon matches "${needles.join(' ')}"; ${NO_MATCH_HINT}`)
  }
  return formatSearchLines(hits)
}

export function renderIcon(name: string, opts: { markup: 'jsx' | 'svg'; size: number; stroke: number; title?: string }): string {
  const icons = iconCatalog().icons
  const key = lookupName(name)
  const icon = icons[key]
  if (!icon) {
    throw new Error(unknownName(key, Object.keys(icons)))
  }
  const title = opts.title ?? wordsTitle(key)
  return opts.markup === 'jsx'
    ? jsx(icon.nodes, opts.size, opts.stroke, title)
    : svg(icon.nodes, opts.size, opts.stroke, title)
}

export const forTests = { nodesToJsx, normalizeTerms }

/** Strip wrapping quotes and split every term on whitespace (so `"arrow down"` matches `arrow down`). */
function normalizeTerms(terms: string[]): string[] {
  const out: string[] = []
  for (const term of terms) {
    const stripped = term.replace(/^['"]+|['"]+$/g, '').trim()
    for (const piece of stripped.split(/\s+/)) {
      const word = piece.toLowerCase()
      if (word) {
        out.push(word)
      }
    }
  }
  return out
}

function lookupName(name: string): string {
  return name.replace(/^['"]+|['"]+$/g, '').trim().toLowerCase()
}

function rankedHits(terms: string[]): Hit[] {
  const needles = normalizeTerms(terms)
  if (!needles.length) {
    return []
  }
  const hits: Hit[] = []
  for (const [name, icon] of Object.entries(iconCatalog().icons)) {
    const score = matchIcon(name, icon.tags ?? [], icon.aliases ?? [], needles)
    if (score) {
      hits.push({ name, icon, score })
    }
  }
  hits.sort(compareHits)
  return hits
}

function compareHits(a: Hit, b: Hit): number {
  return a.score.rank - b.score.rank
    || a.score.sum - b.score.sum
    || a.score.tagIndex - b.score.tagIndex
    || a.name.length - b.name.length
    || (a.name < b.name ? -1 : 1)
}

function formatSearchLines(hits: Hit[]): string {
  const groups = numberedGroups(hits)
  const emittedPrefix = new Set<string>()
  const lines: string[] = []
  for (const hit of hits) {
    if (lines.length >= MATCH_LIMIT) {
      break
    }
    const numbered = hit.name.match(NUMBERED_ICON)
    if (numbered && groups.has(numbered[1])) {
      const prefix = numbered[1]
      if (emittedPrefix.has(prefix)) {
        continue
      }
      emittedPrefix.add(prefix)
      const head = groups.get(prefix)![0]
      lines.push(formatHit(collapsedNumberedLabel(prefix, groups.get(prefix)!), head.icon, head.score.matchedTags))
      continue
    }
    lines.push(formatHit(hit.name, hit.icon, hit.score.matchedTags))
  }
  return lines.join('\n')
}

function numberedGroups(hits: Hit[]): Map<string, Hit[]> {
  const groups = new Map<string, Hit[]>()
  for (const hit of hits) {
    const numbered = hit.name.match(NUMBERED_ICON)
    if (!numbered) {
      continue
    }
    const list = groups.get(numbered[1]) ?? []
    list.push(hit)
    groups.set(numbered[1], list)
  }
  for (const [prefix, list] of [...groups]) {
    if (list.length < 2) {
      groups.delete(prefix)
      continue
    }
    list.sort((a, b) => numberedSuffix(a.name) - numberedSuffix(b.name))
    groups.set(prefix, list)
  }
  return groups
}

function numberedSuffix(name: string): number {
  return Number(name.match(NUMBERED_ICON)?.[2] ?? 0)
}

function collapsedNumberedLabel(prefix: string, list: Hit[]): string {
  const nums = list.map(hit => numberedSuffix(hit.name))
  const lo = Math.min(...nums)
  const hi = Math.max(...nums)
  return lo === hi ? `${prefix}-${lo}` : `${prefix}-${lo}…${prefix}-${hi}`
}

/** Exact name (the words are the query), then a name prefix, then a name word, then a tag. */
function matchIcon(name: string, tags: string[], aliases: string[], terms: string[]): Score | undefined {
  const words = name.split('-')
  if (terms.length === words.length && terms.every(term => words.includes(term)) && words.every(word => terms.includes(word))) {
    return { rank: 0, sum: 0, tagIndex: 0, matchedTags: [] }
  }
  let rank = 0
  let sum = 0
  let tagIndex = 0
  let tagged = false
  const matchedTags: string[] = []
  for (const term of terms) {
    const part = matchTerm(name, words, tags, aliases, term)
    if (!part) {
      return undefined
    }
    rank = Math.max(rank, part.rank)
    sum += part.rank
    if (part.tagIndex !== undefined) {
      tagIndex = tagged ? Math.max(tagIndex, part.tagIndex) : part.tagIndex
      tagged = true
    }
    if (part.rank >= 3 && part.matchedTag) {
      matchedTags.push(part.matchedTag)
    }
  }
  return { rank, sum, tagIndex, matchedTags: [...new Set(matchedTags)] }
}

function matchTerm(name: string, words: string[], tags: string[], aliases: string[], term: string): { rank: number; tagIndex?: number; matchedTag?: string } | undefined {
  if (name === term || aliases.includes(term)) {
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
    return { rank: 3, tagIndex: exact.tagIndex, matchedTag: exact.matchedTag }
  }
  const prefix = tagHit(tags, term, true)
  if (prefix) {
    return { rank: 4, tagIndex: prefix.tagIndex, matchedTag: prefix.matchedTag }
  }
  return undefined
}

function tagHit(tags: string[], term: string, prefix: boolean): { tagIndex: number; matchedTag: string } | undefined {
  for (let i = 0; i < tags.length; i++) {
    const parts = tags[i].toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    const word = prefix ? parts.find(part => part.startsWith(term)) : parts.find(part => part === term)
    if (word) {
      return { tagIndex: i, matchedTag: word }
    }
  }
  return undefined
}

function formatHit(name: string, icon: IconEntry, matchedTags: string[]): string {
  const parts: string[] = []
  if (icon.categories?.length) {
    parts.push(icon.categories.join(', '))
  }
  if (icon.use) {
    parts.push(icon.use)
  }
  let line = parts.length ? `${name}: ${parts.join(' — ')}` : name
  if (matchedTags.length) {
    line += ` · matched ${matchedTags.map(tag => `"${tag}"`).join(', ')}`
  }
  return line
}

function unknownName(name: string, names: string[]): string {
  const fromDistance = names
    .map(candidate => ({ candidate, distance: editDistance(name, candidate) }))
    .filter(item => item.distance > 0 && item.distance <= CLOSE_LIMIT)
    .sort((a, b) => a.distance - b.distance || (a.candidate < b.candidate ? -1 : 1))
    .map(item => item.candidate)
  const fromSearch = rankedHits(name.split('-')).map(hit => hit.name)
  const closest = [...new Set([...fromDistance, ...fromSearch])].slice(0, SUGGEST_LIMIT)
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
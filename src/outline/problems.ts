import fs from 'node:fs'
import path from 'node:path'
import type { DataImportSize } from '../export/viteConfig.js'
import type { CanvasOutline, ChartData, ConsoleEntry, ContrastHit, LinkInfo, MinFont, StagedOutline } from '../render/index.js'
import { SMALL_TEXT_PX } from '../render/index.js'
import { chartSummary, chartWarnings, labelCharLimit } from './charts.js'
import { paletteHint } from './paletteHint.js'

/** Inlined data above this makes the HTML slow to open (the runtime alone is about 1 MB). */
const DATA_BYTES_MAX = 1_000_000
const DATA_FILES_SHOWN = 4

export type SizeReport = { htmlBytes: number; data: DataImportSize[] }

/** What `check` reports from a render; each section's lines matter only when its count is non-zero. */
export type RenderProblems = {
  text: { lines: string[]; errors: number };
  small: { lines: string[]; warnings: number };
  /** Only charts with a ⚠, under a header. */
  data: { lines: string[]; warnings: number };
  size: { lines: string[]; warnings: number };
  console: { lines: string[]; errors: number; warnings: number };
  links: { lines: string[]; warnings: number };
  contrast: { lines: string[]; warnings: number }
}

/** `page` labels a `--page` subset with its real page number; `narrowed` subsets drop the targets of `#` links; `dir` (the canvas folder) shortens source paths. */
export function renderProblems(m: StagedOutline, opts: { page?: number; narrowed?: boolean; size: SizeReport; dir?: string }): RenderProblems {
  const pageNum = (p: number) => opts.page ?? p
  const count = (type: ConsoleEntry['type']) => m.console.filter(e => e.type === type).reduce((sum, e) => sum + e.count, 0)
  const size = formatSize(opts.size)
  const short = <T extends { lines: string[] }>(p: T): T => ({ ...p, lines: shortSrc(p.lines, opts.dir) })
  const charts = m.charts ?? []
  // One chart's category names can be cut by the SDK (characters) and clipped by the axis (pixels): one line names both limits.
  const clippedCategories = new Set(m.text.clipped.filter(c => c.category && c.src).map(c => c.src))
  const charLimits = new Map(charts.flatMap((c) => {
    const limit = labelCharLimit(c)
    return c.src && limit ? [[c.src, limit] as const] : []
  }))
  return {
    text: short(formatText(m, pageNum, charLimits)),
    small: short(formatSmall(m, pageNum)),
    data: short(formatFlaggedData(charts, pageNum, clippedCategories)),
    size: { lines: size, warnings: size.length - 1 },
    console: { lines: formatConsole(m.console), errors: count('error'), warnings: count('warning') },
    links: formatLinkProblems(m.links ?? [], pageNum, opts.narrowed ?? false),
    contrast: short(formatContrast(m.contrast, pageNum)),
  }
}

/** Each `(file:line:col)` a line quotes (cwd-relative or absolute) made relative to the canvas folder. */
function shortSrc(lines: string[], dir: string | undefined): string[] {
  if (!dir) {
    return lines
  }
  const real = (p: string) => (fs.existsSync(p) ? fs.realpathSync(p) : p)
  const base = real(dir)
  return lines.map(l => l.replace(/\(([^()"]+?):(\d+:\d+)\)/g, (_, file: string, at: string) => `(${path.relative(base, real(path.resolve(file)))}:${at})`))
}

const LINK_PROBLEMS_SHOWN = 10
const CONTRAST_SHOWN = 20
const IGNORE = /(\/\/|\/\*)\s*open-canvas-ignore\b/

/** The fix for each dead link, shared with `outline --links`. */
export const LINK_FIX: Record<NonNullable<LinkInfo['problem']>, string> = {
  empty: 'no href: link it or drop the <a>',
  javascript: 'javascript: URL does nothing in an export',
  anchor: 'no element has this id: add id to the target or fix the href',
  relative: 'relative path resolves nowhere in a PDF: use a full https:// URL',
}

const HREF_SHOWN_MAX = 80

/** React swaps a `javascript:` href for a long error string; long URLs only need their start. */
export function shortHref(href: string): string {
  if (/^javascript:/i.test(href)) {
    return 'javascript:…'
  }
  return href.length > HREF_SHOWN_MAX ? `${href.slice(0, HREF_SHOWN_MAX - 1)}…` : href
}

function formatLinkProblems(links: LinkInfo[], pageNum: (p: number) => number, narrowed: boolean): RenderProblems['links'] {
  const dead = links.filter(l => l.problem && !(narrowed && l.problem === 'anchor'))
  const body = dead.slice(0, LINK_PROBLEMS_SHOWN).map(l => `\t${atPage(pageNum)(l.page, l.y)}\t"${l.text}"${l.href ? ` → ${shortHref(l.href)}` : ''}: ${LINK_FIX[l.problem!]}`)
  if (dead.length > body.length) {
    body.push(`\t… ${dead.length - body.length} more (outline --links)`)
  }
  return { lines: [`LINKS · ${plural(dead.length, 'warning')}`, ...body], warnings: dead.length }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function formatText(m: CanvasOutline, pageNum: (p: number) => number, charLimits: Map<string, number>): RenderProblems['text'] {
  const { overlaps, overlapsTotal, clipped, clippedTotal, overflow } = m.text
  const at = atPage(pageNum)
  const total = overlapsTotal + clippedTotal + overflow.length
  const lines = [`TEXT · ${plural(total, 'error')}`]
  for (const o of overlaps) {
    lines.push(`\t${at(o.page, o.y)}\t${o.chart ? `${o.chart}: ` : ''}"${o.a}" overlaps "${o.b}" (${o.w}×${o.h}px)${overlapFix(o)}`)
  }
  if (overlapsTotal > overlaps.length) {
    lines.push(`\t… ${overlapsTotal - overlaps.length} more overlaps`)
  }
  for (const c of clipped) {
    const limit = c.src ? charLimits.get(c.src) : undefined
    const shorten = `shorten the category labels${limit ? ` to fit ${c.fitPx}px and ${limit} characters` : ''}`
    lines.push(c.ticks
      ? `\t${at(c.page, c.y)}\t${c.chart}: ${c.ticks === 1 ? 'y-axis tick' : `${c.ticks} y-axis ticks`} cut off up to ${c.px}px ("${c.text}"; ${c.fitPx}px fit): ${c.category ? shorten : 'move the unit from valueSuffix to the caption'}`
      : `\t${at(c.page, c.y)}\t${c.chart ? `${c.chart}: ` : ''}"${c.text}" cut off by ${c.px}px`)
  }
  if (clippedTotal > clipped.length) {
    lines.push(`\t… ${clippedTotal - clipped.length} more cut off`)
  }
  for (const o of overflow) {
    lines.push(`\t${at(o.page, o.y)}\t${o.label} ${o.px}px wider than its box (${o.scrolls ? 'scrolls; print cuts it' : 'clipped'})`)
  }
  return { lines, errors: total }
}

/** Small text stays readable, so it only warns; side-by-side copies of one drawing print once with ×N. */
function formatSmall(m: CanvasOutline, pageNum: (p: number) => number): RenderProblems['small'] {
  const at = atPage(pageNum)
  const rows = new Map<string, { where: string; what: string; n: number }>()
  for (const n of m.nodes) {
    const f = n.minFont
    if (f && f.px < SMALL_TEXT_PX) {
      const where = `\t${at(n.page, n.y)}\t${n.kind} ${n.w}×${n.h}`
      const what = smallText(f)
      const row = rows.get(where + what) ?? { where, what, n: 0 }
      row.n += 1
      rows.set(where + what, row)
    }
  }
  const body = [...rows.values()].map(r => `${r.where}${r.n > 1 ? ` ×${r.n}` : ''}: ${r.what}`)
  return { lines: [`SMALL TEXT · ${plural(body.length, 'warning')} (under ${SMALL_TEXT_PX}px)`, ...body], warnings: body.length }
}

/** `// open-canvas-ignore` on the source line or the line above, same as LINT. */
export function contrastIgnored(source: string, line: number): boolean {
  const lines = source.split('\n')
  return [lines[line - 1], lines[line - 2]].some(l => !!l && IGNORE.test(l))
}

/** Identical text and colors print once with ×N. So do labels on one `data-oc-src` line that share a color. `open-canvas-ignore` on that line drops the hit. */
function formatContrast(hits: ContrastHit[] | undefined, pageNum: (p: number) => number): RenderProblems['contrast'] {
  const at = atPage(pageNum)
  const cache = new Map<string, string>()
  const groups = new Map<string, { hit: ContrastHit; n: number }>()
  for (const h of hits ?? []) {
    if (sourceIgnored(h.src, cache)) {
      continue
    }
    // One cause, one line: a source line and its color, or the same color pair anywhere. Backgrounds vary across striped or toned rows.
    const key = h.src ? `${h.src}\0${h.literal ?? h.fg}\0${h.need}` : `${h.fg}\0${h.bg}\0${h.need}`
    const row = groups.get(key)
    if (row) {
      row.n += 1
      if (h.ratio < row.hit.ratio) {
        row.hit = h
      }
    } else {
      groups.set(key, { hit: h, n: 1 })
    }
  }
  const all = [...groups.values()]
  const body = all.slice(0, CONTRAST_SHOWN).map((r) => {
    const h = r.hit
    const src = h.src ? ` (${h.src})` : ''
    const times = r.n > 1 ? ` ×${r.n}` : ''
    const swap = paletteHint(h.literal, h.bg, h.need)
    const edit = swap ? `use ${swap} instead of ${h.literal}` : `${h.literal ? `change ${h.literal}` : 'use a stronger text tone'} to reach ${h.need}`
    return `\t${at(h.page, h.y)}\t"${h.text}"${src}${times} ${h.fg} → ${h.bg} is ${h.ratio}:1 → ${edit}`
  })
  if (all.length > body.length) {
    body.push(`\t… ${all.length - body.length} more`)
  }
  return { lines: [`CONTRAST · ${plural(all.length, 'warning')}`, ...body], warnings: all.length }
}

function sourceIgnored(src: string | undefined, cache: Map<string, string>): boolean {
  const parsed = parseSrc(src)
  if (!parsed) {
    return false
  }
  const file = path.isAbsolute(parsed.file) ? parsed.file : path.resolve(parsed.file)
  let source = cache.get(file)
  if (source === undefined) {
    source = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
    cache.set(file, source)
  }
  return source ? contrastIgnored(source, parsed.line) : false
}

/** `data-oc-src` is `file:line:col` (cwd-relative or absolute). */
function parseSrc(src: string | undefined): { file: string; line: number } | undefined {
  const m = src?.match(/^(.*):(\d+):\d+$/)
  if (!m?.[1] || !m[2]) {
    return undefined
  }
  return { file: m[1], line: Number(m[2]) }
}

/** `10 labels down to 7.2px ("0 %"), drawn ×0.72 → fontSize ≥ 11.5`: the one edit that clears them all. */
function smallText(f: MinFont): string {
  const labels = (f.smallCount ?? 1) > 1 ? `${f.smallCount} labels down to ` : ''
  const scaled = f.scale && f.viewBoxWidth && f.drawnWidth
  return `${labels}${f.px}px ("${f.sample}")${scaled ? `, viewBox drawn ×${f.scale}` : ''} → fontSize ≥ ${fontSizeNeeded(f)}`
}

/** The authored fontSize that paints at the floor, in half-pixel steps for a scaled viewBox. */
export function fontSizeNeeded(f: MinFont): number {
  const scaled = f.scale && f.viewBoxWidth && f.drawnWidth
  return scaled ? Math.ceil((SMALL_TEXT_PX / (f.scale ?? 1)) * 2) / 2 : SMALL_TEXT_PX
}

/** Value labels can only part by dropping them or giving the plot room; other text moves in the layout. */
function overlapFix(o: CanvasOutline['text']['overlaps'][number]): string {
  if (!o.values) {
    return ''
  }
  return o.needPx ? `: showValues={false} or height ≥ ${o.needPx}` : ': showValues={false} or a wider chart'
}

function atPage(pageNum: (p: number) => number) {
  return (page: number, y: number) => `page ${pageNum(page)}, ${y}px down`
}

function formatFlaggedData(charts: ChartData[], pageNum: (p: number) => number, clippedCategories: Set<string | undefined>): RenderProblems['data'] {
  const body: string[] = []
  for (const c of charts) {
    const warnings = chartWarnings(c, { skipLabelsCut: !!c.src && clippedCategories.has(c.src) })
    if (warnings.length) {
      body.push(
        `\t${atPage(pageNum)(c.page, c.y)}\t${c.kind}${c.label ? ` "${c.label}"` : ''}${c.src ? ` (${c.src})` : ''} · ${chartSummary(c)}`,
        ...warnings.map(w => `\t\t⚠ ${w}`),
      )
    }
  }
  const warnings = body.filter(l => l.startsWith('\t\t⚠')).length
  return { lines: [`DATA · ${plural(warnings, 'warning')}`, ...body], warnings }
}

function formatSize(size: SizeReport): string[] {
  const { htmlBytes, data } = size
  const dataBytes = data.reduce((sum, d) => sum + d.bytes, 0)
  const share = htmlBytes ? dataBytes / htmlBytes : 0
  const files = data.slice(0, DATA_FILES_SHOWN).map(d => `${d.file} ${bytes(d.bytes)}`)
  if (data.length > DATA_FILES_SHOWN) {
    files.push(`+${data.length - DATA_FILES_SHOWN} more`)
  }
  const lines = [[
    `SIZE · HTML ${bytes(htmlBytes)} (dev build, ~0.3 MB over generate's)`,
    data.length ? `data ${bytes(dataBytes)} (${Math.round(share * 100)}%): ${files.join(', ')}` : 'no data imports',
  ].join(' · ')]
  if (share > 0.5) {
    lines.push('\t⚠ data is over half the HTML: aggregate in the data script')
  }
  if (dataBytes > DATA_BYTES_MAX) {
    lines.push(`\t⚠ data over ${bytes(DATA_BYTES_MAX)}: slow to open; drop unused fields or rows`)
  }
  return lines
}

function bytes(n: number): string {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1)} MB`
  }
  return n >= 1000 ? `${Math.round(n / 1000)} kB` : `${n} B`
}

function formatConsole(entries: ConsoleEntry[]): string[] {
  const total = entries.reduce((sum, e) => sum + e.count, 0)
  return [
    `CONSOLE · ${plural(total, 'message')} (dev React; exports use production)`,
    ...entries.map(e => `\t${e.type}${e.count > 1 ? ` ×${e.count}` : ''}: ${e.text}`),
  ]
}

import fs from 'node:fs'
import path from 'node:path'
import { build } from 'vite'
import { resolveCanvasState } from '../canvas/stateSidecar.js'
import type { OutlineInput } from '../commands/outline.js'
import { buildExportViteConfig } from '../export/viteConfig.js'
import type { DataImportSize } from '../export/viteConfig.js'
import { resolveRenderOptions } from '../render/options.js'
import type { CanvasOutline, ChartData, ConsoleEntry, Narrowing, OutlineNode, SeriesStats, StagedOutline, TextLine } from '../render/index.js'
import { outlineReferenceDocPath } from '../util/paths.js'
import { isNarrowed, measureStagedExport, SMALL_TEXT_PX } from '../render/index.js'
import { canvasStem, parseSelectors, titleCaseFromStem } from '../util/index.js'

export const forTests = { formatOutline, diffTextLines, parseTextSnapshot, serializeTextSnapshot }

/** A measured canvas plus what `formatOutline` / `outlineSections` need to print it. */
export type OutlineRun = { measure: StagedOutline; format: FormatOpts }

/** Builds the outline bundle, measures it in Chromium, and updates the `--text` snapshot. */
export async function runOutline(opts: OutlineInput): Promise<OutlineRun> {
  const canvasPath = path.resolve(opts.canvas)
  if (!fs.existsSync(canvasPath)) {
    throw new Error(`canvas not found: ${canvasPath}`)
  }
  const canvasDir = path.dirname(canvasPath)
  const title = opts.title ?? titleCaseFromStem(canvasStem(canvasPath))
  const outDir = path.resolve(canvasDir, opts.out ?? 'out')
  const { theme, brand } = opts
  const options = resolveRenderOptions({
    theme,
    width: opts.width,
    minHeight: opts.minHeight,
    renderOptions: opts.renderOptions,
  })
  const minHeight = options.page.minHeight
  fs.mkdirSync(outDir, { recursive: true })
  const stagedHtml = path.join(outDir, '_build', 'index.html')
  const debug = process.env.OPEN_CANVAS_DEBUG === '1' || process.env.OPEN_CANVAS_DEBUG === 'true'
  let dataImports: DataImportSize[] = []
  await build({
    ...buildExportViteConfig({
      canvasPath,
      outDir,
      theme,
      brand,
      title,
      canvasState: resolveCanvasState(canvasPath, opts.state),
      basePath: process.env.BASE_PATH,
      reactDev: true,
      chartProbe: true,
      onDataImports: (sizes) => {
        dataImports = sizes
      },
    }),
    logLevel: debug ? 'info' : 'silent',
  })
  // `outline` uses a React dev bundle in a single HTML file; CSS purge rewrites `<style>` and
  // corrupts inlined scripts when it scans them (generate keeps production React and still purges).
  if (!fs.existsSync(stagedHtml)) {
    throw new Error('vite build did not produce _build/index.html')
  }
  const narrowing = { selectors: parseSelectors(opts.selector), page: opts.page }
  try {
    const measure = await measureStagedExport({
      htmlPath: stagedHtml,
      options,
      ...narrowing,
      minHeightPx: typeof minHeight === 'number' ? minHeight : undefined,
      uniformPageHeight: minHeight === 'max',
      maxNodes: Math.max(opts.maxLines, 1) * 2,
      slackPx: opts.slack,
      withText: opts.text,
    })
    const snapshot = opts.text && !isNarrowed(narrowing)
      ? path.join(outDir, `${canvasStem(canvasPath)}.outline.txt`)
      : undefined
    const previous = snapshot && fs.existsSync(snapshot) ? parseTextSnapshot(fs.readFileSync(snapshot, 'utf8')) : undefined
    if (snapshot && measure.textLines) {
      fs.writeFileSync(snapshot, serializeTextSnapshot(measure.textLines))
    }
    return {
      measure,
      format: {
        file: path.basename(canvasPath),
        maxLines: Math.max(opts.maxLines, 1),
        minHeight: minHeight === undefined ? undefined : String(opts.minHeight),
        ...narrowing,
        snapshot: snapshot && shortestPath(snapshot),
        previous,
        size: {
          htmlBytes: fs.statSync(stagedHtml).size,
          data: dataImports.map(d => ({ file: path.relative(canvasDir, d.file), bytes: d.bytes })),
        },
      },
    }
  } finally {
    fs.rmSync(path.join(outDir, '_build'), { recursive: true, force: true })
  }
}

function shortestPath(file: string): string {
  const rel = path.relative(process.cwd(), file)
  return rel.length < file.length ? rel : file
}

export type FormatOpts = Narrowing & {
  file: string;
  maxLines: number;
  minHeight?: string;
  /** `--text` snapshot path as shown; undefined when narrowed (the snapshot holds the full canvas). */
  snapshot?: string;
  /** Previous `--text` snapshot, when one existed. */
  previous?: TextLine[];
  /** Staged HTML bytes and the inlined data imports (paths relative to the canvas). */
  size?: { htmlBytes: number; data: DataImportSize[] }
}

type Measured = CanvasOutline & { console?: ConsoleEntry[] }

/** The outline's check sections with their problem counts (`check` prints only those with any). */
export type OutlineSections = {
  /** Present with a previous `--text` snapshot. */
  textChanges?: { lines: string[]; changes: number };
  text: { lines: string[]; problems: number };
  /** `flagged` keeps the header and only the charts with a ⚠. */
  data?: { lines: string[]; flagged: string[]; warnings: number };
  size?: { lines: string[]; warnings: number };
  console?: { lines: string[]; errors: number; warnings: number };
  pages?: string
}

export function outlineSections(m: Measured, opts: FormatOpts): OutlineSections {
  const pageNum = (p: number) => opts.page ?? p
  const sizeLines = opts.size && formatSize(opts.size)
  const changes = m.textLines && opts.previous && opts.snapshot ? diffTextLines(opts.previous, m.textLines) : undefined
  const count = (type: ConsoleEntry['type']) => (m.console ?? []).filter(e => e.type === type).reduce((sum, e) => sum + e.count, 0)
  return {
    textChanges: changes && opts.snapshot ? { lines: formatTextChanges(changes, opts.snapshot), changes: changes.length } : undefined,
    text: formatText(m, pageNum),
    data: m.charts && formatData(m.charts, pageNum),
    size: sizeLines && { lines: sizeLines, warnings: sizeLines.length - 1 },
    console: m.console && { lines: formatConsole(m.console), errors: count('error'), warnings: count('warning') },
    pages: opts.page ? undefined : pageHint(m, opts.minHeight),
  }
}

export function formatOutline(m: Measured, opts: FormatOpts): string {
  const pages = m.pageHeightsPx.length
  const pageNum = (p: number) => opts.page ?? p
  const sections = outlineSections(m, opts)
  const textView = m.textLines
  const lines = [
    `${opts.file} · print layout ${m.widthPx}px wide · ${opts.page ? `PDF page ${opts.page} only` : `${pages} PDF page${pages === 1 ? '' : 's'}`}`,
    textView
      ? 'Text: visible text per page in reading order · table row = cells joined by | · stat = value — label · a · b = blocks side by side · [svg] = labels of hand-drawn SVG (chart axes skipped; see DATA)'
      : 'Lines: +Y = px from page top · x=X = px right of the parent\'s left edge (omitted when ~0) · W×H px · indent = nesting · a › b = a wraps only b',
  ]
  const subset = [
    opts.page ? `--page ${opts.page}` : '',
    opts.selectors?.length ? `--selector ${opts.selectors.join(' · ')}` : '',
  ].filter(Boolean)
  if (subset.length) {
    lines.push(`Subset · ${subset.join(' · ')} (rerun the full canvas without them before export)`)
  }
  if (sections.textChanges) {
    lines.push('', ...sections.textChanges.lines)
  }
  let budget = opts.maxLines
  const runs = textView ? [] : compressRuns(withRelativeX(foldNodes(m.nodes)))
  for (let p = 1; p <= pages; p++) {
    lines.push('', pageHeader(m, p, pageNum(p), opts.minHeight))
    lines.push(...(textView ?? []).filter(l => l.page === p).map(l => `  ${l.text}`))
    for (const row of runs.filter(n => n.page === p)) {
      if (budget-- <= 0) {
        break
      }
      lines.push(formatNode(row))
    }
  }
  const hiddenLines = textView ? 0 : runs.length - opts.maxLines + m.nodesOmitted
  if (hiddenLines > 0) {
    lines.push(`… ${hiddenLines} more block line${hiddenLines === 1 ? '' : 's'} not shown (raise --max-lines)`)
  }
  lines.push('', ...sections.text.lines)
  for (const section of [sections.data, sections.size, sections.console]) {
    if (section) {
      lines.push('', ...section.lines)
    }
  }
  if (sections.pages) {
    lines.push('', sections.pages)
  }
  if (textView) {
    lines.push('', opts.snapshot
      ? `SNAPSHOT · text saved to ${opts.snapshot}; the next --text run lists lines that changed`
      : 'SNAPSHOT · not saved under --page/--selector (it holds the full canvas)')
  }
  lines.push('', `Edge cases and heuristics: ${outlineReferenceDocPath()}`)
  return lines.join('\n')
}

function pageHeader(m: CanvasOutline, p: number, label: number, minHeight: string | undefined): string {
  const pageH = m.pageHeightsPx[p - 1]
  const content = m.contentHeightsPx[p - 1] ?? pageH
  const fill = pageH > content
    ? `${content}px content + ${pageH - content}px blank from --min-height ${minHeight ?? ''}`.trim()
    : 'fully used'
  return `PAGE ${label} · ${pageH}px tall (${fill})`
}

const CONTAINER_KIND = /^(section|article|main|header|footer|aside|nav|form|div|card)/

/** Merges a container with its heading (same top) or with its only child, when the container has no label of its own. */
function foldNodes(nodes: OutlineNode[]): OutlineNode[] {
  const out: OutlineNode[] = []
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    const next = nodes[i + 1]
    const after = nodes[i + 2]
    const child = next && next.page === n.page && next.depth === n.depth + 1 ? next : undefined
    if (!child || n.label || n.slack || !CONTAINER_KIND.test(n.kind)) {
      out.push(n)
      continue
    }
    const heading = /^h[1-6]$/.test(child.kind) && Math.abs(child.y - n.y) <= 4
    const onlyChild = !after || after.page !== n.page || after.depth <= n.depth
    if (heading || onlyChild) {
      out.push({ ...n, kind: `${n.kind} › ${child.kind}`, label: child.label, note: child.note, minFont: child.minFont })
      i += 1
    } else {
      out.push(n)
    }
  }
  return out
}

/** Converts absolute x to px from the parent's left edge; padding-sized offsets read as 0. */
function withRelativeX(nodes: OutlineNode[]): OutlineNode[] {
  const lefts: number[] = []
  return nodes.map((n) => {
    lefts[n.depth] = n.x
    const rel = n.x - (n.depth > 0 ? lefts[n.depth - 1] ?? 0 : 0)
    return { ...n, x: rel > (n.depth > 0 ? 24 : 8) ? rel : 0 }
  })
}

type Run = OutlineNode & { run: number }

function compressRuns(nodes: OutlineNode[]): Run[] {
  const out: Run[] = []
  for (const n of nodes) {
    const prev = out[out.length - 1]
    if (prev && prev.page === n.page && prev.depth === n.depth && prev.kind === n.kind && prev.label === n.label && prev.w === n.w && prev.h === n.h) {
      prev.run += 1
    } else {
      out.push({ ...n, run: 1 })
    }
  }
  return out
}

function formatNode(n: Run): string {
  const pos = `+${n.y}`.padEnd(6)
  const parts = [`${'  '.repeat(n.depth + 1)}${pos} ${n.x ? `x=${n.x} ` : ''}${n.kind}${n.label ? ` "${n.label}"` : ''}  ${n.w}×${n.h}`]
  if (n.note) {
    parts.push(n.note)
  }
  if (n.minFont) {
    parts.push(`smallest text ${n.minFont.px}px${n.minFont.px < SMALL_TEXT_PX ? ' ⚠' : ''}`)
  }
  if (n.slack) {
    parts.push(`⚠ ${n.slack}px empty at the bottom`)
  }
  if (n.run > 1) {
    parts.push(`×${n.run} in a row`)
  }
  return parts.join(' · ')
}

function formatText(m: CanvasOutline, pageNum: (p: number) => number): { lines: string[]; problems: number } {
  const { overlaps, overlapsTotal, clipped, clippedTotal, overflow } = m.text
  const small = m.nodes.filter(n => n.minFont && n.minFont.px < SMALL_TEXT_PX)
  const total = overlapsTotal + clippedTotal + overflow.length + small.length
  if (!total) {
    return { lines: [`TEXT · no overlapping text, cut-off labels, overflowing boxes, or SVG text under ${SMALL_TEXT_PX}px`], problems: 0 }
  }
  const lines = [`TEXT · ${total} problem${total === 1 ? '' : 's'} to fix before exporting`]
  const at = (page: number, y: number) => `page ${pageNum(page)} +${y}`.padEnd(14)
  for (const o of overlaps) {
    lines.push(`  ${at(o.page, o.y)} "${o.a}" overlaps "${o.b}" by ${o.w}×${o.h}px`)
  }
  if (overlapsTotal > overlaps.length) {
    lines.push(`  … ${overlapsTotal - overlaps.length} more overlapping pairs`)
  }
  for (const c of clipped) {
    lines.push(`  ${at(c.page, c.y)} SVG label cut off by ${c.px}px at the edge of its box: "${c.text}"`)
  }
  if (clippedTotal > clipped.length) {
    lines.push(`  … ${clippedTotal - clipped.length} more cut-off labels`)
  }
  for (const o of overflow) {
    const why = o.scrolls ? 'scrolls, so print shows only the visible part' : 'the rest is clipped'
    lines.push(`  ${at(o.page, o.y)} content ${o.px}px wider than its box (${why}): ${o.label}`)
  }
  for (const s of small) {
    const fix = s.kind.endsWith('chart')
      ? 'chart value labels: pass showValues={false} or give the chart more room'
      : 'raise its fontSize, or draw the SVG wider / with a smaller viewBox'
    lines.push(`  ${at(s.page, s.y)} ${s.minFont?.px}px text like "${s.minFont?.sample}" in ${s.kind} ${s.w}×${s.h}, under ${SMALL_TEXT_PX}px is hard to read (${fix})`)
  }
  return { lines, problems: total }
}

const TEXT_CHANGES_MAX = 60
/** Above this many cells the diff falls back to "whole middle changed". */
const DIFF_CELLS_MAX = 4_000_000

type TextChange = { sign: '-' | '+'; line: TextLine }

/** Line diff on text only (page moves alone are not changes); `-` lines carry the old page. */
function diffTextLines(before: TextLine[], after: TextLine[]): TextChange[] {
  let start = 0
  while (start < before.length && start < after.length && before[start].text === after[start].text) {
    start++
  }
  let endA = before.length
  let endB = after.length
  while (endA > start && endB > start && before[endA - 1].text === after[endB - 1].text) {
    endA--
    endB--
  }
  const a = before.slice(start, endA)
  const b = after.slice(start, endB)
  const removed = (l: TextLine): TextChange => ({ sign: '-', line: l })
  const added = (l: TextLine): TextChange => ({ sign: '+', line: l })
  if (!a.length || !b.length || a.length * b.length > DIFF_CELLS_MAX) {
    return [...a.map(removed), ...b.map(added)]
  }
  const w = b.length + 1
  const lcs = new Uint32Array((a.length + 1) * w)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * w + j] = a[i].text === b[j].text ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1])
    }
  }
  const out: TextChange[] = []
  const pendingAdds: TextChange[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i].text === b[j].text) {
      out.push(...pendingAdds.splice(0))
      i++
      j++
    } else if (j >= b.length || (i < a.length && lcs[(i + 1) * w + j] >= lcs[i * w + j + 1])) {
      out.push(removed(a[i++]))
    } else {
      pendingAdds.push(added(b[j++]))
    }
  }
  out.push(...pendingAdds)
  return out
}

function formatTextChanges(changes: TextChange[], snapshot: string): string[] {
  if (!changes.length) {
    return [`TEXT CHANGES since last run · none (${snapshot})`]
  }
  const minus = changes.filter(c => c.sign === '-').length
  const lines = [`TEXT CHANGES since last run · -${minus} +${changes.length - minus} lines (vs ${snapshot}); check numbers the prose quotes`]
  for (const c of changes.slice(0, TEXT_CHANGES_MAX)) {
    lines.push(`  ${`page ${c.line.page}`.padEnd(8)} ${c.sign} ${c.line.text}`)
  }
  if (changes.length > TEXT_CHANGES_MAX) {
    lines.push(`  … ${changes.length - TEXT_CHANGES_MAX} more changed lines`)
  }
  return lines
}

const SNAPSHOT_PAGE = /^PAGE (\d+)$/

function serializeTextSnapshot(lines: TextLine[]): string {
  const out: string[] = []
  let page = 0
  for (const l of lines) {
    if (l.page !== page) {
      page = l.page
      out.push(`PAGE ${page}`)
    }
    out.push(l.text)
  }
  return `${out.join('\n')}\n`
}

function parseTextSnapshot(raw: string): TextLine[] {
  const out: TextLine[] = []
  let page = 1
  for (const text of raw.split('\n')) {
    const header = SNAPSHOT_PAGE.exec(text)
    if (header) {
      page = Number(header[1])
    } else if (text) {
      out.push({ page, text })
    }
  }
  return out
}

/** Series whose largest magnitudes differ by more than this share one axis badly. */
const MIXED_SCALE_RATIO = 20
const DATA_SERIES_SHOWN = 6

function formatData(charts: ChartData[], pageNum: (p: number) => number): NonNullable<OutlineSections['data']> {
  if (!charts.length) {
    const lines = ['DATA · no BarChart, LineChart, or PieChart on these pages']
    return { lines, flagged: lines, warnings: 0 }
  }
  const body: string[] = []
  const flagged: string[] = []
  let warnings = 0
  for (const c of charts) {
    const [one, many] = itemNames(c)
    const count = `${c.categories} ${c.categories === 1 ? one : many}`
    const shown = c.series.slice(0, DATA_SERIES_SHOWN).map(s => [s.name, range(s), s.axis && `(${s.axis} axis)`].filter(Boolean).join(' '))
    if (c.series.length > DATA_SERIES_SHOWN) {
      shown.push(`+${c.series.length - DATA_SERIES_SHOWN} more series`)
    }
    const lines = [
      [`  ${`page ${pageNum(c.page)} +${c.y}`.padEnd(14)} ${c.kind}${c.label ? ` "${c.label}"` : ''}`, count, ...shown].join(' · '),
      ...chartWarnings(c).map(w => `    ⚠ ${w}`),
    ]
    warnings += lines.length - 1
    body.push(...lines)
    if (lines.length > 1) {
      flagged.push(...lines)
    }
  }
  const head = `DATA · ${charts.length} chart${charts.length === 1 ? '' : 's'} (values from props: min–max per series)`
  const header = warnings ? `${head} · ${warnings} warning${warnings === 1 ? '' : 's'}` : head
  return { lines: [header, ...body], flagged: [header, ...flagged], warnings }
}

function range(s: SeriesStats): string {
  if (s.min === undefined || s.max === undefined) {
    return 'no numbers'
  }
  return s.min === s.max ? `flat ${num(s.min)}` : `${num(s.min)}–${num(s.max)}`
}

function num(v: number): string {
  return Math.abs(v) >= 100 ? String(Math.round(v)) : String(Number(v.toPrecision(3)))
}

function isPie(c: ChartData): boolean {
  return c.kind === 'pie chart' || c.kind === 'donut chart'
}

/** What a chart's `categories` count: pie slices, scatter points, or category-axis values. */
function itemNames(c: ChartData): [string, string] {
  return isPie(c) ? ['slice', 'slices'] : c.kind === 'scatter chart' ? ['point', 'points'] : ['category', 'categories']
}

function chartWarnings(c: ChartData): string[] {
  const out: string[] = []
  const pie = isPie(c)
  const [one, many] = itemNames(c)
  const named = (s: SeriesStats) => (s.name ? `"${s.name}"` : 'data')
  if (!c.categories) {
    out.push(`no ${many}: the chart draws empty (check the data import or filter)`)
  } else if (c.categories === 1) {
    out.push(`one ${one} only: a single value reads better as a Stat, or the data is filtered too hard`)
  }
  for (const s of c.series) {
    const bad = [
      s.nans && `${s.nans} NaN`,
      s.nulls && `${s.nulls} null`,
      s.undefs && `${s.undefs} undefined`,
    ].filter(Boolean)
    if (bad.length) {
      out.push(`${named(s)} has ${bad.join(', ')} of ${s.count} values: those points drop or draw as 0 (fix the data or the field name)`)
    }
    if (s.others) {
      out.push(`${named(s)} has ${s.others} non-number value${s.others === 1 ? '' : 's'} like ${s.otherSample}: chart data must be numbers`)
    }
    if (many === 'categories' && c.categories && s.count !== c.categories) {
      out.push(`${named(s)} has ${s.count} values for ${c.categories} categories: data aligns by index with categories`)
    }
    if (s.min === 0 && s.max === 0) {
      out.push(`${named(s)} is all zeros: empty filter, wrong field, or wrong unit?`)
    }
  }
  for (const axis of new Set(c.series.map(s => s.axis))) {
    const scaled = c.series
      .filter(s => s.axis === axis)
      .map(s => ({ s, mag: Math.max(Math.abs(s.min ?? 0), Math.abs(s.max ?? 0)) }))
      .filter(x => x.mag > 0)
      .sort((a, b) => b.mag - a.mag)
    if (!pie && scaled.length > 1) {
      const big = scaled[0]
      const small = scaled[scaled.length - 1]
      const ratio = big.mag / small.mag
      if (ratio > MIXED_SCALE_RATIO) {
        out.push(`series differ ${Math.round(ratio)}× in scale (${named(big.s)} up to ${num(big.mag)}, ${named(small.s)} up to ${num(small.mag)}): two units on one axis? split the chart or normalize`)
      }
    }
  }
  return out
}

/** Inlined data above this makes the HTML slow to open (the runtime alone is about 1 MB). */
const DATA_BYTES_MAX = 1_000_000
const DATA_FILES_SHOWN = 4

function formatSize(size: NonNullable<FormatOpts['size']>): string[] {
  const { htmlBytes, data } = size
  const dataBytes = data.reduce((sum, d) => sum + d.bytes, 0)
  const share = htmlBytes ? dataBytes / htmlBytes : 0
  const files = data.slice(0, DATA_FILES_SHOWN).map(d => `${d.file} ${bytes(d.bytes)}`)
  if (data.length > DATA_FILES_SHOWN) {
    files.push(`+${data.length - DATA_FILES_SHOWN} more`)
  }
  const lines = [[
    `SIZE · staged HTML ${bytes(htmlBytes)} (React development build, ~0.3 MB more than generate's)`,
    data.length ? `data imports ${bytes(dataBytes)} (${Math.round(share * 100)}%): ${files.join(', ')}` : 'no data imports',
  ].join(' · ')]
  if (share > 0.5) {
    lines.push('  ⚠ data is over half the HTML: aggregate in the data script and import only what the canvas shows')
  }
  if (dataBytes > DATA_BYTES_MAX) {
    lines.push(`  ⚠ data imports over ${bytes(DATA_BYTES_MAX)} on top of the ~1 MB runtime: slow to open and share; drop unused fields or rows`)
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
  if (!entries.length) {
    return ['CONSOLE · no errors or warnings (React development build)']
  }
  const total = entries.reduce((sum, e) => sum + e.count, 0)
  return [
    `CONSOLE · ${total} error/warning message${total === 1 ? '' : 's'} (React development build; exports use production React)`,
    ...entries.map(e => `  ${e.type}${e.count > 1 ? ` ×${e.count}` : ''}: ${e.text}`),
  ]
}

function pageHint(m: CanvasOutline, minHeight: string | undefined): string | undefined {
  const content = m.contentHeightsPx
  if (content.length === 1) {
    return content[0] > m.widthPx * 1.5
      ? `PAGES · one ${content[0]}px page. To split the PDF, put <div style={{ breakBefore: "page" }} /> between sections.`
      : undefined
  }
  if (minHeight !== undefined) {
    return undefined
  }
  const max = Math.max(...content)
  const min = Math.min(...content)
  const blank = content.reduce((sum, h) => sum + max - h, 0)
  const pct = Math.round((blank / (max * content.length)) * 100)
  return `PAGES · content is ${min}–${max}px per page. --min-height max makes every page ${max}px (+${blank}px blank, ${pct}% of the PDF); otherwise each page keeps its own height.`
}

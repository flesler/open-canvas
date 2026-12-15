import fs from 'node:fs'
import path from 'node:path'
import { build } from 'vite'
import { resolveCanvasState } from '../canvas/stateSidecar.js'
import type { OutlineInput, OutlineViewKey } from '../commands/outline.js'
import { allocateViteBuild, buildExportViteConfig, cleanupViteBuildDir, viteBuildDir } from '../export/viteConfig.js'
import type { DataImportSize } from '../export/viteConfig.js'
import { resolveRenderOptions } from '../render/options.js'
import type { CanvasOutline, ChartData, Narrowing, OutlineNode, StagedOutline } from '../render/index.js'
import type { InspectMatch, InspectResult } from '../render/inspectEval.js'
import { outlineReferenceDocPath } from '../util/paths.js'
import { isNarrowed, measureStagedExport, measureStagedInspect, SMALL_TEXT_PX } from '../render/index.js'
import { canvasStem, parseSelectors, titleCaseFromStem } from '../util/index.js'
import { chartSummary, chartWarnings } from './charts.js'
import { formatGrep } from './grep.js'
import type { GrepOpts } from './grep.js'
import { LINK_FIX, shortHref } from './problems.js'
import type { SizeReport } from './problems.js'
import { cachedOutlineRun, outlineBuildFingerprint, rememberOutlineRun } from './outlineRunCache.js'
import { outlineReactDev } from './reactDev.js'

export const DEFAULT_SLACK_PX = 80
export const DEFAULT_MAX_LINES = 200

/** `outline` flags; `check` renders with the defaults for the view-only ones. */
export type RunOutlineInput = Omit<OutlineInput, OutlineViewKey> & Partial<Pick<OutlineInput, 'maxLines' | 'slack' | 'text'>>

/** A measured canvas, what `formatOutline` needs to print it, and the staged HTML size for `check`. */
export type OutlineRun = { measure: StagedOutline; format: FormatOpts; size: SizeReport }

export type InspectRun = { measure: InspectResult; format: FormatInspectOpts }

export type RunInspectInput = Omit<OutlineInput, OutlineViewKey | 'selector' | 'text' | 'maxLines' | 'slack' | 'grep' | 'links'> & {
  inspect: string[];
  ink?: boolean
}

/** Staged build + in-place inspect (no outline block list). */
export async function runInspect(opts: RunInspectInput): Promise<InspectRun> {
  const canvasPath = path.resolve(opts.canvas)
  if (!fs.existsSync(canvasPath)) {
    throw new Error(`canvas not found: ${canvasPath}`)
  }
  const inspect = parseSelectors(opts.inspect)
  if (!inspect?.length) {
    throw new Error('--inspect requires a CSS selector')
  }
  const title = opts.title ?? titleCaseFromStem(canvasStem(canvasPath))
  const outDir = path.resolve(path.dirname(canvasPath), opts.out ?? 'out')
  const { theme, brand } = opts
  const options = resolveRenderOptions({
    theme,
    width: opts.width,
    minHeight: opts.minHeight,
    renderOptions: opts.renderOptions,
  })
  const minHeight = options.page.minHeight
  fs.mkdirSync(outDir, { recursive: true })
  const { buildDir, buildId } = allocateViteBuild(outDir, canvasPath)
  const stagedHtml = path.join(buildDir, 'index.html')
  const formatOpts: FormatInspectOpts = {
    file: path.basename(canvasPath),
    selectors: inspect,
    page: opts.page,
    ink: opts.ink,
  }
  const canvasState = resolveCanvasState(canvasPath, opts.state)
  const debug = process.env.OPEN_CANVAS_DEBUG === '1' || process.env.OPEN_CANVAS_DEBUG === 'true'
  try {
    await build({
      ...buildExportViteConfig({
        canvasPath,
        outDir,
        theme,
        brand,
        title,
        canvasState,
        basePath: process.env.BASE_PATH,
        reactDev: outlineReactDev(),
        chartProbe: true,
        buildId,
      }),
      logLevel: debug ? 'info' : 'silent',
    })
    if (!fs.existsSync(stagedHtml)) {
      throw new Error('vite build did not produce _build/index.html')
    }
    const measure = await measureStagedInspect({
      htmlPath: stagedHtml,
      options,
      page: opts.page,
      minHeightPx: typeof minHeight === 'number' ? minHeight : undefined,
      uniformPageHeight: minHeight === 'max',
      inspect,
    })
    return { measure, format: formatOpts }
  } finally {
    cleanupViteBuildDir(buildDir)
  }
}

export const forTests = { formatOutline, formatInspect }

/** Builds the outline bundle (React development build, chart probe) and measures it in Chromium. */
export async function runOutline(opts: RunOutlineInput): Promise<OutlineRun> {
  const canvasPath = path.resolve(opts.canvas)
  if (!fs.existsSync(canvasPath)) {
    throw new Error(`canvas not found: ${canvasPath}`)
  }
  const canvasDir = path.dirname(canvasPath)
  const title = opts.title ?? titleCaseFromStem(canvasStem(canvasPath))
  const outDir = path.resolve(canvasDir, opts.out ?? 'out')
  const maxLines = Math.max(opts.maxLines ?? DEFAULT_MAX_LINES, 1)
  const { theme, brand } = opts
  const options = resolveRenderOptions({
    theme,
    width: opts.width,
    minHeight: opts.minHeight,
    renderOptions: opts.renderOptions,
  })
  const minHeight = options.page.minHeight
  fs.mkdirSync(outDir, { recursive: true })
  const cacheDir = viteBuildDir(outDir, canvasPath)
  const { buildDir, buildId } = allocateViteBuild(outDir, canvasPath)
  const stagedHtml = path.join(buildDir, 'index.html')
  const narrowing = { selectors: parseSelectors(opts.selector), page: opts.page }
  const formatOpts = {
    file: path.basename(canvasPath),
    maxLines,
    minHeight: minHeight === undefined ? undefined : String(opts.minHeight),
    ...narrowing,
  }
  const canvasState = resolveCanvasState(canvasPath, opts.state)
  const fp = outlineBuildFingerprint(
    canvasPath,
    { theme, brand, title, state: opts.state, maxLines, slack: opts.slack, text: opts.text, selector: opts.selector, page: opts.page, width: opts.width, minHeight: opts.minHeight, renderOptions: opts.renderOptions },
    canvasState,
    process.env.BASE_PATH,
  )
  const hit = cachedOutlineRun(cacheDir, fp)
  if (hit) {
    return {
      measure: hit.measure,
      format: formatOpts,
      size: {
        htmlBytes: hit.htmlBytes,
        data: hit.dataImports.map(d => ({ file: path.relative(canvasDir, d.file), bytes: d.bytes })),
      },
    }
  }
  const debug = process.env.OPEN_CANVAS_DEBUG === '1' || process.env.OPEN_CANVAS_DEBUG === 'true'
  let dataImports: DataImportSize[] = []
  try {
    await build({
      ...buildExportViteConfig({
        canvasPath,
        outDir,
        theme,
        brand,
        title,
        canvasState,
        basePath: process.env.BASE_PATH,
        reactDev: outlineReactDev(),
        chartProbe: true,
        onDataImports: (sizes) => {
          dataImports = sizes
        },
        buildId,
      }),
      logLevel: debug ? 'info' : 'silent',
    })
    // `outline` uses a React dev bundle in a single HTML file; CSS purge rewrites `<style>` and
    // corrupts inlined scripts when it scans them (generate keeps production React and still purges).
    if (!fs.existsSync(stagedHtml)) {
      throw new Error('vite build did not produce _build/index.html')
    }
    const measure = await measureStagedExport({
      htmlPath: stagedHtml,
      options,
      ...narrowing,
      minHeightPx: typeof minHeight === 'number' ? minHeight : undefined,
      uniformPageHeight: minHeight === 'max',
      maxNodes: maxLines * 2,
      slackPx: opts.slack ?? DEFAULT_SLACK_PX,
      withText: opts.text,
    })
    const htmlBytes = fs.statSync(stagedHtml).size
    rememberOutlineRun(cacheDir, { fp, measure, dataImports, htmlBytes })
    return {
      measure,
      format: formatOpts,
      size: {
        htmlBytes,
        data: dataImports.map(d => ({ file: path.relative(canvasDir, d.file), bytes: d.bytes })),
      },
    }
  } finally {
    cleanupViteBuildDir(buildDir)
  }
}

export type FormatOpts = Narrowing & {
  file: string;
  maxLines: number;
  minHeight?: string;
  grep?: GrepOpts;
  links?: boolean
}

export type FormatInspectOpts = Narrowing & {
  file: string;
  selectors: string[];
  /** Print font, text ink, SVG ink, and contrast on every match. Default is one match only. */
  ink?: boolean
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The view: each page's blocks (chart DATA and ⚠ marks under their block), or its text with `--text`. */
export function formatOutline(m: CanvasOutline, opts: FormatOpts): string {
  const pages = m.pageHeightsPx.length
  const pageNum = (p: number) => opts.page ?? p
  const textView = m.textLines
  const lines = [
    `${opts.file} · print layout ${m.widthPx}px wide · ${opts.page ? `PDF page ${opts.page} only` : `${pages} PDF page${pages === 1 ? '' : 's'}`}`,
    textView
      ? 'Text: visible text per page in reading order · table row = cells joined by | · stat = value — label · a · b = blocks side by side · [svg] = labels of hand-drawn SVG (chart axes skipped; the block view shows chart DATA)'
      : 'Lines: +Y = px from page top · x=X = px right of the parent\'s left edge (omitted when ~0) · W×H px · gap N = px between this block and the previous sibling at the same depth · indent = nesting · a › b = a wraps only b · DATA = chart props (min–max per series)',
  ]
  const subset = [
    opts.page ? `--page ${opts.page}` : '',
    opts.selectors?.length ? `--selector ${opts.selectors.join(' · ')}` : '',
  ].filter(Boolean)
  if (subset.length) {
    lines.push(`Subset · ${subset.join(' · ')} (rerun the full canvas without them before export)`)
  }
  if (opts.grep) {
    lines[1] = 'Grep: p<page>:<line>: matching text (line = position in that page\'s --text view) · p<page>-<line>- context · -- between groups'
    const found = formatGrep(m.textLines ?? [], opts.grep, pageNum)
    const what = opts.grep.patterns.map(p => JSON.stringify(p)).join(' or ')
    lines.push('', ...found.lines, found.matches ? `${plural(found.matches, 'matching line')}` : `no lines ${opts.grep.invertMatch ? 'without' : 'match'} ${what}`)
    return lines.join('\n')
  }
  if (opts.links) {
    lines[1] = 'Links: +Y = px from page top · "text" → href · ⚠ = goes nowhere once exported'
    const links = m.links ?? []
    for (let p = 1; p <= pages; p++) {
      const own = links.filter(l => l.page === p)
      if (own.length) {
        lines.push('', `PAGE ${pageNum(p)} · ${plural(own.length, 'link')}`)
        lines.push(...own.map(l => `  ${`+${l.y}`.padEnd(6)} "${l.text}" → ${l.href ? shortHref(l.href) : '(none)'}${l.problem && !(isNarrowed(opts) && l.problem === 'anchor') ? `  ⚠ ${LINK_FIX[l.problem]}` : ''}`))
      }
    }
    if (!links.length) {
      lines.push('', 'No links.')
    }
    return lines.join('\n')
  }
  let budget = opts.maxLines
  const placed = textView ? { nodes: [], unplaced: [] } : placeCharts(m.nodes, m.charts ?? [])
  const runs = stackGaps(compressRuns(withRelativeX(foldNodes(placed.nodes))))
  for (let p = 1; p <= pages; p++) {
    lines.push('', pageHeader(m, p, pageNum(p), opts.minHeight))
    lines.push(...(textView ?? []).filter(l => l.page === p).map(l => `  ${l.text}`))
    for (const row of runs.filter(n => n.page === p)) {
      if (budget-- <= 0) {
        break
      }
      lines.push(...formatNode(row))
    }
  }
  const hiddenLines = textView ? 0 : runs.length - opts.maxLines + m.nodesOmitted
  if (hiddenLines > 0) {
    lines.push(`… ${hiddenLines} more block line${hiddenLines === 1 ? '' : 's'} not shown (raise --max-lines)`)
  }
  if (placed.unplaced.length) {
    lines.push('', 'DATA · charts without a block above')
    for (const c of placed.unplaced) {
      lines.push(`  ${`page ${pageNum(c.page)} +${c.y}`.padEnd(14)} ${c.kind}${c.label ? ` "${c.label}"` : ''} · ${chartSummary(c)}`)
      lines.push(...chartWarnings(c).map(w => `    ⚠ ${w}`))
    }
  }
  const hint = opts.page ? undefined : pageHint(m, opts.minHeight)
  if (hint) {
    lines.push('', hint)
  }
  lines.push('', `Edge cases and heuristics: ${outlineReferenceDocPath()}`)
  return lines.join('\n')
}

/** Inspect stdout: legend once, then each match and pairwise deltas (first vs the rest). */
export function formatInspect(result: InspectResult, opts: FormatInspectOpts): string {
  const several = result.matches.length > 1
  const showInk = opts.ink || !several
  const groups = selectorGroups(result.matches)
  const measured = groups.map(g => ({ ...g, gaps: neighborGaps(g.matches) }))
  const down = measured.some(g => g.gaps?.axis === 'y')
  const across = measured.some(g => g.gaps?.axis === 'x')
  const showPairs = result.pairs.length > 0 && measured.every(g => g.matches.length < 2 || !g.gaps)
  const lines = [
    `${opts.file} · inspect · print layout ${result.widthPx}px wide`,
    inspectLegend(several, down, across, showPairs),
  ]
  if (opts.page) {
    lines.push(`Scope · --page ${opts.page}`)
  }
  if (!several) {
    lines.push('', 'Matches')
    for (const m of result.matches) {
      lines.push('', `${m.selector} · ${m.label}${m.src ? ` · ${m.src}` : ''}`, ...inspectInkLines(m))
    }
  } else {
    let n = 0
    for (const group of measured) {
      lines.push('', `${group.selector} · ${group.matches.length} match${group.matches.length === 1 ? '' : 'es'}`)
      group.matches.forEach((m, i) => {
        n += 1
        const gap = group.gaps && i > 0 ? group.gaps.values[i - 1] : undefined
        lines.push(inspectMatchLine(n, m, group.gaps?.axis, gap))
        if (showInk) {
          lines.push(...inspectInkLines(m))
        }
      })
      if (group.gaps) {
        lines.push(gapsLine(group.gaps))
      }
    }
  }
  if (result.omitted) {
    lines.push('', `… ${result.omitted} more match${result.omitted === 1 ? '' : 'es'} not shown (cap 20)`)
  }
  if (showPairs) {
    lines.push('', 'Pairs · first match vs each other (not the gap between neighbors)')
    lines.push(...result.pairs.map(inspectPairLine))
  }
  lines.push('', `Deep measurements: ${outlineReferenceDocPath()}#inspect`)
  return lines.join('\n')
}

type Placed = OutlineNode & { chart?: ChartData }

/** A chart's probe host and its outline block start within this many px of each other. */
const CHART_MATCH_PX = 24

/** Attaches each probed chart to the nearest chart block starting inside its host; the rest are `unplaced`. */
function placeCharts(nodes: OutlineNode[], charts: ChartData[]): { nodes: Placed[]; unplaced: ChartData[] } {
  const out: Placed[] = nodes.map(n => ({ ...n }))
  const unplaced: ChartData[] = []
  for (const c of charts) {
    let best: Placed | undefined
    let bestDist = Infinity
    for (const n of out) {
      // A pie centers a smaller chart inside a full-width host, so x only has to fall within the host.
      const inside = n.x >= c.x - CHART_MATCH_PX && n.x < c.x + Math.max(c.w, CHART_MATCH_PX)
      const dist = Math.abs(n.y - c.y) + Math.abs(n.x - c.x)
      if (!n.chart && n.page === c.page && n.kind.endsWith('chart') && Math.abs(n.y - c.y) <= CHART_MATCH_PX && inside && dist < bestDist) {
        best = n
        bestDist = dist
      }
    }
    if (best) {
      best.chart = c
    } else {
      unplaced.push(c)
    }
  }
  return { nodes: out, unplaced }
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
function foldNodes(nodes: Placed[]): Placed[] {
  const out: Placed[] = []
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
      out.push({ ...n, kind: `${n.kind} › ${child.kind}`, label: child.label, note: child.note, minFont: child.minFont, chart: child.chart })
      i += 1
    } else {
      out.push(n)
    }
  }
  return out
}

/** Converts absolute x to px from the parent's left edge; padding-sized offsets read as 0. */
function withRelativeX(nodes: Placed[]): Placed[] {
  const lefts: number[] = []
  return nodes.map((n) => {
    lefts[n.depth] = n.x
    const rel = n.x - (n.depth > 0 ? lefts[n.depth - 1] ?? 0 : 0)
    return { ...n, x: rel > (n.depth > 0 ? 24 : 8) ? rel : 0 }
  })
}

type Run = Placed & { run: number }

function stackGaps(nodes: Run[]): Array<Run & { gap?: number }> {
  const prev = new Map<string, Run>()
  return nodes.map((n) => {
    for (const key of [...prev.keys()]) {
      const depth = Number(key.split(':')[1])
      if (key.startsWith(`${n.page}:`) && depth > n.depth) {
        prev.delete(key)
      }
    }
    const key = `${n.page}:${n.depth}`
    const before = prev.get(key)
    prev.set(key, n)
    if (!before || n.x !== before.x) {
      return n
    }
    const gap = n.y - (before.y + before.h)
    return gap >= 1 ? { ...n, gap } : n
  })
}

function compressRuns(nodes: Placed[]): Run[] {
  const out: Run[] = []
  for (const n of nodes) {
    const prev = out[out.length - 1]
    if (prev && !prev.chart && !n.chart && prev.page === n.page && prev.depth === n.depth && prev.kind === n.kind && prev.label === n.label && prev.w === n.w && prev.h === n.h) {
      prev.run += 1
    } else {
      out.push({ ...n, run: 1 })
    }
  }
  return out
}

/** The block line, then its chart's DATA line and ⚠ marks indented under it. */
function formatNode(n: Run & { gap?: number }): string[] {
  const indent = '  '.repeat(n.depth + 1)
  const pos = `+${n.y}`.padEnd(6)
  const parts = [`${indent}${pos} ${n.x ? `x=${n.x} ` : ''}${n.kind}${n.label ? ` "${n.label}"` : ''}  ${n.w}×${n.h}`]
  if (n.note) {
    parts.push(n.note)
  }
  if (n.minFont) {
    parts.push(`smallest text ${n.minFont.px}px${n.minFont.px < SMALL_TEXT_PX ? ' ⚠' : ''}`)
  }
  if (n.slack) {
    parts.push(`⚠ ${n.slack}px empty at the bottom`)
  }
  if (n.gap) {
    parts.push(`gap ${n.gap}`)
  }
  if (n.run > 1) {
    parts.push(`×${n.run} in a row`)
  }
  if (!n.chart) {
    return [parts.join(' · ')]
  }
  const under = `${indent}${' '.repeat(7)}`
  return [
    parts.join(' · '),
    `${under}DATA · ${chartSummary(n.chart)}`,
    ...chartWarnings(n.chart).map(w => `${under}⚠ ${w}`),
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
  const hint = `PAGES · content is ${min}–${max}px per page. --min-height max makes every page ${max}px (+${blank}px blank, ${pct}% of the PDF); otherwise each page keeps its own height.`
  return max > min * PAGE_SPREAD_MAX ? `${hint}\n${unevenHint(m, max, min)}` : hint
}

/** Pages taller than this many times the shortest read as unbalanced. */
const PAGE_SPREAD_MAX = 1.5

/** Names the tallest page and its last top-level block, the one to move or split. */
function unevenHint(m: CanvasOutline, max: number, min: number): string {
  const tall = m.contentHeightsPx.indexOf(max) + 1
  const short = m.contentHeightsPx.indexOf(min) + 1
  // Wrappers that span most of the page say nothing; the last block among the shallowest smaller ones does.
  const blocks = m.nodes.filter(n => n.page === tall && n.h <= max * 0.6)
  const depth = Math.min(...blocks.map(n => n.depth))
  const last = blocks.filter(n => n.depth === depth).sort((a, b) => a.y - b.y).at(-1)
  const label = last && last.label.length > 40 ? `${last.label.slice(0, 39)}…` : last?.label
  const what = last ? `; its last block is ${last.kind}${label ? ` "${label}"` : ''} at +${last.y}, ${last.h}px` : ''
  return `  ⚠ page ${tall} (${max}px) is over ${PAGE_SPREAD_MAX}x page ${short} (${min}px)${what}: move it to the next page or split the page.`
}

type NeighborGaps = { axis: 'x' | 'y'; values: number[]; even: boolean }

/** Spread at or under this still counts as one gap. Subpixel layout lands on 23.9 beside 24.0. */
const GAP_EVEN_SPREAD_PX = 0.5

function selectorGroups(matches: InspectMatch[]): Array<{ selector: string; matches: InspectMatch[] }> {
  const groups: Array<{ selector: string; matches: InspectMatch[] }> = []
  for (const m of matches) {
    const last = groups[groups.length - 1]
    if (last && last.selector === m.selector) {
      last.matches.push(m)
    } else {
      groups.push({ selector: m.selector, matches: [m] })
    }
  }
  return groups
}

function inspectLegend(several: boolean, down: boolean, across: boolean, showPairs: boolean): string {
  if (!several) {
    return 'Legend: box is the border box in page px · ink is painted text or SVG'
  }
  const box = across && !down
    ? 'left and w are the border box'
    : across
      ? 'top and h, or left and w, are the border box'
      : 'top and h are the border box'
  const parts = [`Legend: ${box}`]
  if (down || across) {
    parts.push('gap is the space before that match')
  }
  if (showPairs) {
    parts.push('pairs = first match vs each later match, not a neighbor gap')
  }
  parts.push('--ink adds text and SVG ink')
  return parts.join(' · ')
}

function inspectMatchLine(n: number, m: InspectMatch, axis: 'x' | 'y' | undefined, gap: number | undefined): string {
  const place = axis === 'x'
    ? `left ${inspectPx(m.box.left)}  w ${inspectPx(m.box.width)}`
    : `top ${inspectPx(m.box.top)}  h ${inspectPx(m.box.height)}`
  const gapText = gap === undefined ? '' : `  gap ${inspectPx(gap)}`
  return `  ${n}  ${m.label}${m.src ? ` · ${m.src}` : ''}  ${place}${gapText}`
}

function gapsLine(gaps: NeighborGaps): string {
  const way = gaps.axis === 'y' ? 'down' : 'across'
  const verdict = gaps.values.length < 2 ? '' : ` · ${gaps.even ? 'even' : 'not even'}`
  return `gaps ${way}: ${gaps.values.map(inspectPx).join(' · ')}${verdict}`
}

/** Gaps between neighbors when these matches share a parent and stack in one column or one row. */
function neighborGaps(matches: InspectMatch[]): NeighborGaps | undefined {
  if (matches.length < 2 || matches.some(m => m.parent === undefined) || matches.some(m => m.parent !== matches[0].parent)) {
    return undefined
  }
  if (matches.some(m => m.box.page !== matches[0].box.page)) {
    return undefined
  }
  const column = matches.every((m, i) => {
    if (!i) {
      return true
    }
    const prev = matches[i - 1].box
    const overlap = m.box.left < prev.left + prev.width - 1 && prev.left < m.box.left + m.box.width - 1
    return m.box.top >= prev.top + 4 && overlap
  })
  const row = matches.every((m, i) => {
    if (!i) {
      return true
    }
    const prev = matches[i - 1].box
    const overlapY = m.box.top < prev.top + prev.height - 1 && prev.top < m.box.top + m.box.height - 1
    return overlapY && m.box.left >= prev.left + 4
  })
  if (column === row) {
    return undefined
  }
  const values = matches.slice(1).map((m, i) => {
    const prev = matches[i].box
    const gap = column ? m.box.top - (prev.top + prev.height) : m.box.left - (prev.left + prev.width)
    return Math.round(gap * 10) / 10
  })
  const even = Math.max(...values) - Math.min(...values) <= GAP_EVEN_SPREAD_PX
  return { axis: column ? 'y' : 'x', values, even }
}

function inspectPx(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1)
}

function inspectInkLines(m: InspectMatch): string[] {
  return [
    ...inspectBoxLines(m),
    ...inspectTextLines(m),
    ...inspectSvgLines(m),
    ...(m.color ? [`  color ${m.color.fg} on ${m.color.bg} · ${inspectPx(m.color.ratio)}:1`] : []),
  ]
}

function inspectBoxLines(m: InspectMatch): string[] {
  const b = m.box
  return [
    `  box p${b.page} top ${inspectPx(b.top)} left ${inspectPx(b.left)} ${inspectPx(b.width)}×${inspectPx(b.height)}`,
    `    parent Δx ${inspectPx(b.parentDx)} Δy ${inspectPx(b.parentDy)} · padding ${b.padding} · margin ${b.margin}`,
  ]
}

function inspectTextLines(m: InspectMatch): string[] {
  if (!m.text) {
    return []
  }
  const t = m.text
  const family = t.renderedFamily ? ` rendered ${t.renderedFamily}` : ''
  const out = [
    `  text font ${t.font}${family} · ${inspectPx(t.sizePx)}px · weight ${t.weight} · line-height ${t.lineHeight} · letter-spacing ${t.letterSpacing}`,
  ]
  let runText = ''
  let run = 0
  const flush = () => {
    if (!run) {
      return
    }
    out.push(run > 1 ? `${runText} · ×${run}` : runText)
  }
  for (const line of t.lines) {
    const text = `    line top ${inspectPx(line.lineTop)} bottom ${inspectPx(line.lineBottom)} · cap ${inspectPx(line.capTop)} x-height ${inspectPx(line.xHeightTop)} baseline ${inspectPx(line.baseline)} desc ${inspectPx(line.descenderBottom)}`
    if (text === runText) {
      run += 1
    } else {
      flush()
      runText = text
      run = 1
    }
  }
  flush()
  if (t.extraLines) {
    out.push(`    +${t.extraLines} line${t.extraLines === 1 ? '' : 's'}`)
  }
  return out
}

function inspectSvgLines(m: InspectMatch): string[] {
  if (!m.svg) {
    return []
  }
  const s = m.svg
  const out = [
    `  svg viewBox ${s.viewBox} · scale ${inspectPx(s.scale)}`,
    `    ink union top ${inspectPx(s.union.top)} left ${inspectPx(s.union.left)} right ${inspectPx(s.union.right)} bottom ${inspectPx(s.union.bottom)}`,
  ]
  if (s.first) {
    out.push(`    first shape top ${inspectPx(s.first.top)} bottom ${inspectPx(s.first.bottom)}`)
  }
  if (s.largest && s.largest !== s.first) {
    out.push(`    tallest shape top ${inspectPx(s.largest.top)} bottom ${inspectPx(s.largest.bottom)}`)
  }
  return out
}

function inspectPairLine(p: InspectResult['pairs'][number]): string {
  const parts = [
    `top Δ${inspectPx(p.top)}`,
    p.capTop !== undefined ? `cap-top Δ${inspectPx(p.capTop)}` : '',
    p.baseline !== undefined ? `baseline Δ${inspectPx(p.baseline)}` : '',
    `v-center Δ${inspectPx(p.vCenter)}`,
    `bottom Δ${inspectPx(p.bottom)}`,
    `left Δ${inspectPx(p.left)}`,
    `right Δ${inspectPx(p.right)}`,
    `h-center Δ${inspectPx(p.hCenter)}`,
  ].filter(Boolean)
  return `  ${p.a} ↔ ${p.b}: ${parts.join(' · ')} (B−A, page px; ink edges when measured)`
}

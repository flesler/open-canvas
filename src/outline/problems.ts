import type { DataImportSize } from '../export/viteConfig.js'
import type { CanvasOutline, ChartData, ConsoleEntry, MinFont, StagedOutline } from '../render/index.js'
import { SMALL_TEXT_PX } from '../render/index.js'
import { chartSummary, chartWarnings } from './charts.js'

/** Inlined data above this makes the HTML slow to open (the runtime alone is about 1 MB). */
const DATA_BYTES_MAX = 1_000_000
const DATA_FILES_SHOWN = 4

export type SizeReport = { htmlBytes: number; data: DataImportSize[] }

/** What `check` reports from a render; each section's lines matter only when its count is non-zero. */
export type RenderProblems = {
  text: { lines: string[]; errors: number };
  /** Only charts with a ⚠, under a header. */
  data: { lines: string[]; warnings: number };
  size: { lines: string[]; warnings: number };
  console: { lines: string[]; errors: number; warnings: number }
}

/** `page` labels a `--page` subset with its real page number. */
export function renderProblems(m: StagedOutline, opts: { page?: number; size: SizeReport }): RenderProblems {
  const pageNum = (p: number) => opts.page ?? p
  const count = (type: ConsoleEntry['type']) => m.console.filter(e => e.type === type).reduce((sum, e) => sum + e.count, 0)
  const size = formatSize(opts.size)
  return {
    text: formatText(m, pageNum),
    data: formatFlaggedData(m.charts ?? [], pageNum),
    size: { lines: size, warnings: size.length - 1 },
    console: { lines: formatConsole(m.console), errors: count('error'), warnings: count('warning') },
  }
}

function formatText(m: CanvasOutline, pageNum: (p: number) => number): RenderProblems['text'] {
  const { overlaps, overlapsTotal, clipped, clippedTotal, overflow } = m.text
  const small = m.nodes.filter(n => n.minFont && n.minFont.px < SMALL_TEXT_PX)
  const lines: string[] = []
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
  // Side-by-side copies of one drawing repeat the same message; print it once with a count.
  const smallLines = new Map<string, number>()
  for (const s of small) {
    const f = s.minFont
    if (f) {
      const many = (f.smallCount ?? 1) > 1 ? ` (${f.smallCount} labels, fontSize up to ${f.smallMaxFontSize})` : ''
      const line = `  ${at(s.page, s.y)} ${f.px}px text like "${f.sample}"${many} in ${s.kind} ${s.w}×${s.h}, under ${SMALL_TEXT_PX}px is hard to read: ${smallTextFix(f)}`
      smallLines.set(line, (smallLines.get(line) ?? 0) + 1)
    }
  }
  for (const [line, n] of smallLines) {
    lines.push(n > 1 ? `${line} (×${n})` : line)
  }
  const total = overlapsTotal + clippedTotal + overflow.length + smallLines.size
  lines.unshift(`TEXT · ${total} problem${total === 1 ? '' : 's'} to fix before exporting (outline shows the blocks at these positions)`)
  return { lines, errors: total }
}

/** The exact edit that lifts the text to the minimum at this render width. */
function smallTextFix(f: MinFont): string {
  const every = (f.smallCount ?? 1) > 1 ? 'set each of them to' : 'use'
  if (!f.scale || !f.viewBoxWidth || !f.drawnWidth) {
    return `fontSize ${f.fontSize}; ${every} fontSize ≥ ${SMALL_TEXT_PX}`
  }
  const need = Math.ceil((SMALL_TEXT_PX / f.scale) * 2) / 2
  return `fontSize ${f.fontSize} in a viewBox ${f.viewBoxWidth} wide drawn at ${f.drawnWidth}px (×${f.scale}); ${every} fontSize ≥ ${need}`
}

function formatFlaggedData(charts: ChartData[], pageNum: (p: number) => number): RenderProblems['data'] {
  const body: string[] = []
  for (const c of charts) {
    const warnings = chartWarnings(c)
    if (warnings.length) {
      body.push(
        `  ${`page ${pageNum(c.page)} +${c.y}`.padEnd(14)} ${c.kind}${c.label ? ` "${c.label}"` : ''} · ${chartSummary(c)}`,
        ...warnings.map(w => `    ⚠ ${w}`),
      )
    }
  }
  const warnings = body.filter(l => l.startsWith('    ⚠')).length
  return { lines: [`DATA · ${warnings} chart warning${warnings === 1 ? '' : 's'} (values from props: min–max per series)`, ...body], warnings }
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
  const total = entries.reduce((sum, e) => sum + e.count, 0)
  return [
    `CONSOLE · ${total} error/warning message${total === 1 ? '' : 's'} (React development build; exports use production React)`,
    ...entries.map(e => `  ${e.type}${e.count > 1 ? ` ×${e.count}` : ''}: ${e.text}`),
  ]
}

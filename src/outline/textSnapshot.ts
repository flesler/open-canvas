import fs from 'node:fs'
import path from 'node:path'
import type { TextLine } from '../render/index.js'
import { canvasStem } from '../util/index.js'

const TEXT_CHANGES_MAX = 60
/** Above this many cells the diff falls back to "whole middle changed". */
const DIFF_CELLS_MAX = 4_000_000
const SNAPSHOT_PAGE = /^PAGE (\d+)$/

export type TextChange = { sign: '-' | '+'; line: TextLine }

/** `<out>/<stem>.text.txt`: the visible text `check` diffs against on its next run. */
export function textSnapshotPath(canvasPath: string, out: string): string {
  return path.join(path.resolve(path.dirname(canvasPath), out), `${canvasStem(canvasPath)}.text.txt`)
}

/** Reads the previous snapshot (if any), writes `lines` in its place, and returns the previous lines. */
export function replaceTextSnapshot(file: string, lines: TextLine[]): TextLine[] | undefined {
  const previous = fs.existsSync(file) ? parseTextSnapshot(fs.readFileSync(file, 'utf8')) : undefined
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, serializeTextSnapshot(lines))
  return previous
}

/** Line diff on text only (page moves alone are not changes); `-` lines carry the old page. */
export function diffTextLines(before: TextLine[], after: TextLine[]): TextChange[] {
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

export function formatTextChanges(changes: TextChange[], snapshot: string): string[] {
  const minus = changes.filter(c => c.sign === '-').length
  const lines = [`TEXT CHANGES since last check · -${minus} +${changes.length - minus} lines (vs ${snapshot}); check numbers the prose quotes`]
  for (const c of changes.slice(0, TEXT_CHANGES_MAX)) {
    lines.push(`  ${`page ${c.line.page}`.padEnd(8)} ${c.sign} ${c.line.text}`)
  }
  if (changes.length > TEXT_CHANGES_MAX) {
    lines.push(`  … ${changes.length - TEXT_CHANGES_MAX} more changed lines`)
  }
  return lines
}

export function serializeTextSnapshot(lines: TextLine[]): string {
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

export function parseTextSnapshot(raw: string): TextLine[] {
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

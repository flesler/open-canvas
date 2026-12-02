import fs from 'node:fs'
import path from 'node:path'
import type { TextLine } from '../render/index.js'
import { canvasStem } from '../util/index.js'

const TEXT_CHANGES_MAX = 60
/** Above this many cells the diff falls back to "whole middle changed". */
const DIFF_CELLS_MAX = 4_000_000
const SNAPSHOT_PAGE = /^PAGE (\d+)$/
const SNAPSHOT_DATA = /^DATA ([0-9a-f]+)$/
/** A removed and an added line sharing this share of their words are shown as one edited line. */
const PAIR_SIMILARITY = 0.5
/** Table cells and list rows join with these; a change in them alone is layout, not content. */
const SEPARATORS = /[\s|·•\u2013\u2014]+/g

export type TextChange = { sign: '-' | '+'; line: TextLine }

export type TextSnapshot = {
  lines: TextLine[];
  /** Fingerprint of the charts' data, when the canvas has charts. */
  data?: string
}

/** `<out>/<stem>.text.txt`: the visible text `check` diffs against on its next run. */
export function textSnapshotPath(canvasPath: string, out: string): string {
  return path.join(path.resolve(path.dirname(canvasPath), out), `${canvasStem(canvasPath)}.text.txt`)
}

/** Reads the previous snapshot (if any), writes `next` in its place, and returns the previous one. */
export function replaceTextSnapshot(file: string, next: TextSnapshot): TextSnapshot | undefined {
  const previous = fs.existsSync(file) ? parseTextSnapshot(fs.readFileSync(file, 'utf8')) : undefined
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, serializeTextSnapshot(next))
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
  const { rows, layoutOnly } = pairChanges(changes)
  const count = (sign: Row['sign']) => rows.filter(r => r.sign === sign).length
  const counts = [`-${count('-')}`, `+${count('+')}`, ...(count('~') ? [`~${count('~')}`] : [])].join(' ')
  const lines = [`TEXT CHANGES since last check · ${counts} lines (vs ${snapshot}); check numbers the prose quotes`]
  for (const r of rows.slice(0, TEXT_CHANGES_MAX)) {
    lines.push(`  ${`page ${r.page}`.padEnd(8)} ${r.sign} ${r.text}`)
  }
  if (rows.length > TEXT_CHANGES_MAX) {
    lines.push(`  … ${rows.length - TEXT_CHANGES_MAX} more changed lines`)
  }
  if (layoutOnly) {
    lines.push(`  … ${layoutOnly} line${layoutOnly === 1 ? '' : 's'} changed only in spacing or separators (not listed)`)
  }
  return lines
}

type Row = { sign: '-' | '+' | '~'; page: number; text: string }

/** Pairs each removed line with a later similar added line, in order, as one `~` line marking the changed words. */
function pairChanges(changes: TextChange[]): { rows: Row[]; layoutOnly: number } {
  const added = changes.filter(c => c.sign === '+')
  const partner = new Map<TextChange, TextChange>()
  const taken = new Set<TextChange>()
  let from = 0
  for (const c of changes) {
    if (c.sign !== '-') {
      continue
    }
    const at = added.findIndex((a, i) => i >= from && similarity(words(c.line.text), words(a.line.text)) >= PAIR_SIMILARITY)
    if (at >= 0) {
      partner.set(c, added[at])
      taken.add(added[at])
      from = at + 1
    }
  }
  const rows: Row[] = []
  let layoutOnly = 0
  for (const c of changes) {
    const next = partner.get(c)
    if (next) {
      if (c.line.text.replace(SEPARATORS, ' ').trim() === next.line.text.replace(SEPARATORS, ' ').trim()) {
        layoutOnly += 1
      } else {
        rows.push({ sign: '~', page: next.line.page, text: wordDiff(c.line.text, next.line.text) })
      }
    } else if (!taken.has(c)) {
      rows.push({ sign: c.sign, page: c.line.page, text: c.line.text })
    }
  }
  return { rows, layoutOnly }
}

function words(text: string): string[] {
  return text.split(SEPARATORS).filter(Boolean)
}

function similarity(a: string[], b: string[]): number {
  return Math.max(a.length, b.length) ? lcsTable(a, b)[0][0] / Math.max(a.length, b.length) : 1
}

function lcsTable(a: string[], b: string[]): number[][] {
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
    }
  }
  return t
}

/** The new line with each changed run of words marked `[old → new]`, `[-old]` or `[+new]`. */
function wordDiff(before: string, after: string): string {
  // Separators stay tokens so the line keeps its own spacing and `|` cells.
  const tokens = (text: string) => text.split(new RegExp(`(${SEPARATORS.source})`)).filter(Boolean)
  const a = tokens(before)
  const b = tokens(after)
  const t = lcsTable(a, b)
  const out: string[] = []
  let gone: string[] = []
  let come: string[] = []
  const flush = () => {
    const side = gone.length ? gone : come
    if (!(gone.length && come.length) && side[0]?.trim() === '') {
      out.push(side.shift() ?? '')
    }
    if (gone.length && come.length) {
      out.push(`[${gone.join('')} → ${come.join('')}]`)
    } else if (gone.length) {
      out.push(`[-${gone.join('')}]`)
    } else if (come.length) {
      out.push(`[+${come.join('')}]`)
    }
    gone = []
    come = []
  }
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      flush()
      out.push(a[i])
      i++
      j++
    } else if (j >= b.length || (i < a.length && t[i + 1][j] >= t[i][j + 1])) {
      gone.push(a[i++])
    } else {
      come.push(b[j++])
    }
  }
  flush()
  return out.join('')
}

export function serializeTextSnapshot({ lines, data }: TextSnapshot): string {
  const out: string[] = data ? [`DATA ${data}`] : []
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

export function parseTextSnapshot(raw: string): TextSnapshot {
  const rows = raw.split('\n')
  const data = SNAPSHOT_DATA.exec(rows[0] ?? '')?.[1]
  const lines: TextLine[] = []
  let page = 1
  for (const text of data ? rows.slice(1) : rows) {
    const header = SNAPSHOT_PAGE.exec(text)
    if (header) {
      page = Number(header[1])
    } else if (text) {
      lines.push({ page, text })
    }
  }
  return { lines, ...(data && { data }) }
}

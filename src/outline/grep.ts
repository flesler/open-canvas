import type { TextLine } from '../render/index.js'

/** `outline --grep` flags, named after their grep/rg counterparts. */
export type GrepOpts = {
  patterns: string[];
  ignoreCase?: boolean;
  smartCase?: boolean;
  fixedStrings?: boolean;
  wordRegexp?: boolean;
  invertMatch?: boolean;
  before?: number;
  after?: number
}

/** One regex for every pattern (any one matches), honoring `-i`, `-S`, `-F`, `-w` and a leading `(?i)`. */
export function grepMatcher(opts: GrepOpts): RegExp {
  let ignoreCase = opts.ignoreCase ?? false
  const sources = opts.patterns.map((raw) => {
    let p = raw
    if (p.startsWith('(?i)')) {
      p = p.slice(4)
      ignoreCase = true
    }
    p = opts.fixedStrings ? p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : p
    return opts.wordRegexp ? `(?<![\\p{L}\\p{N}_])(?:${p})(?![\\p{L}\\p{N}_])` : `(?:${p})`
  })
  if (opts.smartCase && !opts.patterns.some(p => /\p{Lu}/u.test(p.replace(/^\(\?i\)/, '')))) {
    ignoreCase = true
  }
  try {
    return new RegExp(sources.join('|'), `u${ignoreCase ? 'i' : ''}`)
  } catch (e) {
    throw new Error(`--grep: ${e instanceof Error ? e.message : String(e)} (use -F for a literal string)`, { cause: e })
  }
}

/**
 * rg-style lines: `p<page>:<line>: text` for a match and `p<page>-<line>- text` for context,
 * where line counts within the page's `--text` view; `--` separates groups that are not adjacent.
 */
export function formatGrep(lines: TextLine[], opts: GrepOpts, pageNum: (p: number) => number): { lines: string[]; matches: number } {
  const re = grepMatcher(opts)
  const lineNo: number[] = []
  const perPage = new Map<number, number>()
  for (const l of lines) {
    const n = (perPage.get(l.page) ?? 0) + 1
    perPage.set(l.page, n)
    lineNo.push(n)
  }
  const hit = lines.map(l => re.test(l.text) !== (opts.invertMatch ?? false))
  const before = opts.before ?? 0
  const after = opts.after ?? 0
  const out: string[] = []
  let last = -1
  for (let i = 0; i < lines.length; i++) {
    if (!hit[i]) {
      continue
    }
    const from = Math.max(i - before, last + 1)
    if (last >= 0 && from > last + 1 && (before || after)) {
      out.push('--')
    }
    let to = i
    for (let j = i + 1; j < lines.length && j <= to + after; j++) {
      if (hit[j]) {
        to = j
      }
    }
    to = Math.min(lines.length - 1, to + after)
    for (let j = from; j <= to; j++) {
      const sep = hit[j] ? ':' : '-'
      out.push(`p${pageNum(lines[j].page)}${sep}${lineNo[j]}${sep} ${lines[j].text}`)
    }
    last = to
    i = to
  }
  return { lines: out, matches: hit.filter(Boolean).length }
}

import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

export type ProseNumber = { file: string; line: number; col: number; numbers: string[]; snippet: string }

const IGNORE = /(\/\/|\/\*)\s*open-canvas-ignore\b/
/** `1,196`, `81.0%`, `1.5x`; not part of a word, id, path, time, version or `#123`. */
const NUMBER = /(?<![\p{L}\d_#./:-])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:%|x\b)?(?![\p{L}\d_/:-]|\.\d)/gu
/** `Dec 3`, and the end of a range like `Nov 16 to 29`. */
const MONTH_BEFORE = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:\d{1,2}\s*(?:to|through|and|-|\u2013)\s*)?$/i
/** Statistical conventions, not results: `95% intervals`, `p < 0.05`. */
const CONVENTION_AFTER = /^\s*(?:confidence |credible )?(?:intervals?|CI)\b/i
const CONVENTION_BEFORE = /\bp\s*(?:<|>|=|&lt;|&gt;|\u2264|\u2265)\s*$/i
const SNIPPET_MAX = 70

/** Single digits read as counts of things in the prose ("step 2", "Part 3"); years and dates are not data. */
function isData(n: string, before: string, after: string): boolean {
  if (/^\d$/.test(n) || MONTH_BEFORE.test(before) || CONVENTION_BEFORE.test(before) || CONVENTION_AFTER.test(after)) {
    return false
  }
  return !/^(?:19|20)\d\d$/.test(n)
}

/** Text a reader sees that is typed into the canvas's JSX: children, prose-like string props and template children. */
function proseParts(sf: ts.SourceFile): Array<{ node: ts.Node; text: string; offset: number }> {
  const out: Array<{ node: ts.Node; text: string; offset: number }> = []
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      out.push({ node, text: node.text, offset: 0 })
    } else if (ts.isStringLiteral(node) && node.parent && ts.isJsxAttribute(node.parent) && /\p{L}.*\s|\s.*\p{L}/u.test(node.text) && !/\w\(/.test(node.text)) {
      out.push({ node, text: node.text, offset: 1 })
    } else if ((ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) && node.parent && ts.isJsxExpression(node.parent)) {
      if (ts.isTemplateExpression(node)) {
        out.push({ node: node.head, text: node.head.text, offset: 1 })
        for (const span of node.templateSpans) {
          out.push({ node: span.literal, text: span.literal.text, offset: 1 })
        }
      } else {
        out.push({ node, text: node.text, offset: 1 })
      }
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return out
}

/** Numbers typed into the canvas's own prose, one entry per source line, honoring `// open-canvas-ignore`. */
export function proseNumbers(canvasPath: string): ProseNumber[] {
  const source = fs.readFileSync(canvasPath, 'utf8')
  const sf = ts.createSourceFile(canvasPath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const lines = source.split(/\r?\n/)
  const byLine = new Map<number, ProseNumber>()
  for (const { node, text, offset } of proseParts(sf)) {
    const start = node.getStart(sf) + offset
    for (const m of text.matchAll(NUMBER)) {
      const at = m.index ?? 0
      if (!isData(m[0], text.slice(Math.max(0, at - 20), at), text.slice(at + m[0].length, at + m[0].length + 24))) {
        continue
      }
      const pos = sf.getLineAndCharacterOfPosition(start + at)
      if (IGNORE.test(lines[pos.line] ?? '') || (pos.line > 0 && IGNORE.test(lines[pos.line - 1] ?? ''))) {
        continue
      }
      const hit = byLine.get(pos.line)
      if (hit) {
        hit.numbers.push(m[0])
        continue
      }
      byLine.set(pos.line, { file: canvasPath, line: pos.line + 1, col: pos.character + 1, numbers: [m[0]], snippet: around(text, at) })
    }
  }
  return [...byLine.values()]
}

function around(text: string, at: number): string {
  const flat = (s: string) => s.replace(/\s+/g, ' ')
  const from = Math.max(0, at - 30)
  const s = flat(text.slice(from, from + SNIPPET_MAX)).trim()
  return `${from > 0 ? '…' : ''}${s}${from + SNIPPET_MAX < text.length ? '…' : ''}`
}

const SHOWN_MAX = 15

/** `PROSE NUMBERS` lines, shown by `check` only when the canvas's data files changed since the last snapshot. */
export function formatProseNumbers(found: ProseNumber[], cwd = process.cwd()): string[] {
  if (!found.length) {
    return []
  }
  const total = found.reduce((sum, f) => sum + f.numbers.length, 0)
  const lines = [`PROSE NUMBERS · data files changed; ${total} number${total === 1 ? ' is' : 's are'} typed into the text, recheck or read them from data`]
  for (const f of found.slice(0, SHOWN_MAX)) {
    lines.push(`\t${path.relative(cwd, f.file)}:${f.line}:${f.col}\t${f.numbers.join(', ')}\t"${f.snippet}"`)
  }
  if (found.length > SHOWN_MAX) {
    lines.push(`\t… ${found.length - SHOWN_MAX} more lines`)
  }
  lines.push('\tignore: // open-canvas-ignore on the line above ({/* */} in JSX)')
  return lines
}

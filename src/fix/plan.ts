import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { horizontalLabelsHeight, MIN_DOT_GAP_PX } from '../outline/charts.js'
import { fontSizeNeeded } from '../outline/problems.js'
import type { StagedOutline } from '../render/index.js'
import { SMALL_TEXT_PX } from '../render/outlineEval.js'
import type { LintWarning } from '../typecheck/lint.js'

/** Replace `[start, end)` of `file` with `text`; an insert has `start === end`. */
export type Edit = { file: string; line: number; start: number; end: number; text: string; before: string }

type Source = { file: string; text: string; sf: ts.SourceFile }

/**
 * Edits that are fully determined by what `check` measured and lose no information. Anything built
 * from variables, spreads or templates is left to the hint: a guessed edit is worse than none.
 */
export function planFixes({ lint, measure }: { lint: LintWarning[]; measure?: StagedOutline }): Edit[] {
  const sources = new Map<string, Source | undefined>()
  const source = (file: string) => {
    const abs = path.resolve(file)
    if (!sources.has(abs)) {
      const text = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : undefined
      sources.set(abs, text === undefined ? undefined : { file: abs, text, sf: ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) })
    }
    return sources.get(abs)
  }
  const at = (src: string) => {
    const m = /^(.*):(\d+):(\d+)$/.exec(src)
    const s = m && source(m[1])
    const el = s && jsxAt(s.sf, s.sf.getPositionOfLineAndCharacter(Number(m[2]) - 1, Number(m[3]) - 1))
    return s && el ? { s, el } : undefined
  }
  const edits: Edit[] = []

  for (const w of lint) {
    const s = source(w.file)
    const node = s && nodeAt(s.sf, s.sf.getPositionOfLineAndCharacter(w.line - 1, w.col - 1))
    if (!s || !node) {
      continue
    }
    if (w.rule === 'json-cast') {
      const cast = ancestor(node, ts.isAsExpression)
      const inner = cast && stripParens(cast.expression)
      if (cast && inner && ts.isAsExpression(inner)) {
        edits.push(edit(s, cast.getStart(s.sf), cast.end, inner.expression.getText(s.sf)))
      }
    } else if (w.rule === 'pie-percent' && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) {
      const raw = s.text.slice(node.getStart(s.sf) + 1, node.end - 1)
      const label = raw.replace(PERCENT, '').replace(/\s{2,}/g, ' ').trim()
      if (label && label !== raw) {
        edits.push(edit(s, node.getStart(s.sf) + 1, node.end - 1, label))
      }
    }
  }

  const heights = new Map<string, number>()
  for (const o of measure?.text.overlaps ?? []) {
    if (o.values && o.needPx && o.src) {
      heights.set(o.src, Math.max(heights.get(o.src) ?? 0, o.needPx))
    }
  }
  for (const [src, need] of heights) {
    const hit = at(src)
    const from = hit && importOf(hit.s.sf, hit.el.tagName.getText(hit.s.sf))
    const name = from === 'cursor/canvas' ? 'height' : from === '@mantine/charts' ? 'h' : undefined
    if (hit) {
      edits.push(...numberAttr(hit.s, hit.el, ['height', 'h'], need, name))
    }
  }

  for (const c of measure?.charts ?? []) {
    const hit = c.src && c.labelsShown !== undefined && c.kind === 'horizontal bar chart' ? at(c.src) : undefined
    if (hit && importOf(hit.s.sf, hit.el.tagName.getText(hit.s.sf)) === 'cursor/canvas') {
      edits.push(...numberAttr(hit.s, hit.el, ['height'], horizontalLabelsHeight(c.categories), 'height'))
    }
  }

  for (const c of measure?.charts ?? []) {
    const hit = c.src && c.dotGapPx !== undefined && c.dotGapPx < MIN_DOT_GAP_PX ? at(c.src) : undefined
    if (hit && importOf(hit.s.sf, hit.el.tagName.getText(hit.s.sf)) === '@mantine/charts') {
      edits.push(...falseAttr(hit.s, hit.el, 'withDots'))
    }
  }

  for (const n of measure?.nodes ?? []) {
    const f = n.minFont
    const hit = f?.src && f.px < SMALL_TEXT_PX ? at(f.src) : undefined
    if (f && hit) {
      edits.push(...fontSizes(hit.s, hit.el, f.scale ?? 1, fontSizeNeeded(f)))
    }
  }

  for (const c of measure?.text.clipped ?? []) {
    if (!c.ticks || !c.src) {
      continue
    }
    const hit = at(c.src)
    if (!hit || importOf(hit.s.sf, hit.el.tagName.getText(hit.s.sf)) !== 'cursor/canvas') {
      continue
    }
    if (hasSpread(hit.el)) {
      continue
    }
    const suffixAttr = attrOf(hit.el, ['valueSuffix'])
    const suffix = suffixAttr && literalString(suffixAttr.initializer)
    if (!suffixAttr || suffix === undefined || !tickShowsSuffix(c.text, suffix)) {
      continue
    }
    const unit = suffix.trim()
    if (!unit) {
      continue
    }
    if (captionDocumentsUnit(hit.s.sf, hit.el, unit, suffix)) {
      edits.push(removeAttr(hit.s, suffixAttr))
    } else if (importsCanvas(hit.s.sf, 'Text')) {
      edits.push(...insertCaptionBefore(hit.s, hit.el, unit))
      edits.push(removeAttr(hit.s, suffixAttr))
    }
  }

  const seen = new Set<string>()
  return edits.filter((e) => {
    const key = `${e.file}:${e.start}:${e.end}`
    return !seen.has(key) && seen.add(key)
  })
}

/** Writes every edit (last first, so earlier offsets hold) and returns the original texts. */
export function applyEdits(edits: Edit[]): Map<string, string> {
  const originals = new Map<string, string>()
  for (const file of new Set(edits.map(e => e.file))) {
    let text = fs.readFileSync(file, 'utf8')
    originals.set(file, text)
    for (const e of edits.filter(x => x.file === file).sort((a, b) => b.start - a.start)) {
      text = text.slice(0, e.start) + e.text + text.slice(e.end)
    }
    fs.writeFileSync(file, text)
  }
  return originals
}

export function restoreFiles(originals: Map<string, string>): void {
  for (const [file, text] of originals) {
    fs.writeFileSync(file, text)
  }
}

/** `\tx.canvas.tsx:47\t{280} → {550}`, relative to `dir`, the canvas folder. */
export function formatEdits(edits: Edit[], dir = process.cwd()): string[] {
  const real = (p: string) => (fs.existsSync(p) ? fs.realpathSync(p) : p)
  return [...edits].sort((a, b) => a.file.localeCompare(b.file) || a.start - b.start).map((e) => {
    const where = `${path.relative(real(dir), real(e.file))}:${e.line}`
    return `\t${where}\t${e.before ? `${e.before} → ${e.text}` : `+${e.text}`}`
  })
}

/** `(40%)`, ` 40 %`, or a bare `%`, with the space before it. */
const PERCENT = /\s*\(\s*[-+]?\d[\d.,]*\s*%\s*\)|\s*[-+]?\d[\d.,]*\s*%|\s*%/g

type JsxTag = ts.JsxOpeningElement | ts.JsxSelfClosingElement

function edit(s: Source, start: number, end: number, text: string): Edit {
  return { file: s.file, line: s.sf.getLineAndCharacterOfPosition(start).line + 1, start, end, text, before: s.text.slice(start, end) }
}

/** The JSX tag whose `<` sits at `pos`. */
function jsxAt(sf: ts.SourceFile, pos: number): JsxTag | undefined {
  let found: JsxTag | undefined
  const visit = (n: ts.Node) => {
    if (found || pos < n.getStart(sf) || pos >= n.end) {
      return
    }
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.getStart(sf) === pos) {
      found = n
      return
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return found
}

function nodeAt(sf: ts.SourceFile, pos: number): ts.Node | undefined {
  let found: ts.Node | undefined
  const visit = (n: ts.Node) => {
    if (n.getStart(sf) <= pos && pos < n.end) {
      found = n
      ts.forEachChild(n, visit)
    }
  }
  visit(sf)
  return found
}

/** The outermost `T` that starts where `node` does. */
function ancestor<T extends ts.Node>(node: ts.Node, is: (n: ts.Node) => n is T): T | undefined {
  let best: T | undefined
  for (let n: ts.Node | undefined = node; n && n.getStart() === node.getStart(); n = n.parent) {
    if (is(n)) {
      best = n
    }
  }
  return best
}

function stripParens(e: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(e) ? stripParens(e.expression) : e
}

/** Module a JSX tag's identifier is imported from. */
function importOf(sf: ts.SourceFile, local: string): string | undefined {
  for (const stmt of sf.statements) {
    const bindings = ts.isImportDeclaration(stmt) ? stmt.importClause?.namedBindings : undefined
    if (bindings && ts.isNamedImports(bindings) && bindings.elements.some(el => el.name.text === local)) {
      return ((stmt as ts.ImportDeclaration).moduleSpecifier as ts.StringLiteral).text
    }
  }
  return undefined
}

function attrOf(el: JsxTag, names: string[]): ts.JsxAttribute | undefined {
  return el.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && names.includes(p.name.getText()))
}

/** A spread may already set the prop and would override an inserted one. */
function hasSpread(el: JsxTag): boolean {
  return el.attributes.properties.some(ts.isJsxSpreadAttribute)
}

/** `{280}` or `"280"`; undefined for anything computed. */
function literalNumber(init: ts.JsxAttributeValue | undefined): number | undefined {
  const e = init && ts.isJsxExpression(init) ? init.expression : init
  return e && (ts.isNumericLiteral(e) || ts.isStringLiteral(e)) && /^\d+(\.\d+)?$/.test(e.text) ? Number(e.text) : undefined
}

/** `" MiB"` etc.; undefined for templates, variables or `{expr}`. */
function literalString(init: ts.JsxAttributeValue | undefined): string | undefined {
  if (init && ts.isStringLiteral(init)) {
    return init.text
  }
  const e = init && ts.isJsxExpression(init) ? init.expression : undefined
  return e && (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) ? e.text : undefined
}

function removeAttr(s: Source, attr: ts.JsxAttribute): Edit {
  let start = attr.getStart(s.sf)
  const ws = s.text.slice(0, start).match(/[\t ]*$/)
  if (ws) {
    start -= ws[0].length
  }
  return edit(s, start, attr.end, '')
}

/** Clip sample should carry the suffix token on the tick, not unrelated cut-off. */
function tickShowsSuffix(tick: string, suffix: string): boolean {
  const unit = suffix.trim()
  return unit.length > 0 && (tick.includes(suffix) || tick.includes(unit))
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function documentUnit(text: string, unit: string, suffix: string): boolean {
  if (suffix.trim() && text.includes(suffix.trim())) {
    return true
  }
  if (/\([^)]*\)/.test(text) && new RegExp(`\\(\\s*${escapeRegExp(unit)}\\s*\\)`, 'i').test(text)) {
    return true
  }
  return new RegExp(`\\b${escapeRegExp(unit)}\\b`, 'i').test(text)
}

const CAPTION_TAGS = new Set(['Text', 'H2', 'H3', 'CardHeader', 'CardTitle'])

function jsxPlainText(node: ts.JsxElement | ts.JsxSelfClosingElement, sf: ts.SourceFile): string {
  const parts: string[] = []
  const walk = (kids: ts.NodeArray<ts.JsxChild>) => {
    for (const kid of kids) {
      if (ts.isJsxText(kid)) {
        parts.push(kid.getText(sf))
      } else if (ts.isJsxExpression(kid) && kid.expression) {
        if (ts.isStringLiteral(kid.expression) || ts.isNoSubstitutionTemplateLiteral(kid.expression)) {
          parts.push(kid.expression.text)
        }
      } else if (ts.isJsxElement(kid)) {
        walk(kid.children)
      }
    }
  }
  if (ts.isJsxElement(node)) {
    walk(node.children)
  }
  return parts.join(' ').replace(/\s+/g, ' ')
}

function sectionMentionsUnit(section: ts.JsxElement | ts.JsxFragment, sf: ts.SourceFile, unit: string, suffix: string): boolean {
  const kids = section.children
  for (const kid of kids) {
    if (!ts.isJsxElement(kid) && !ts.isJsxSelfClosingElement(kid)) {
      continue
    }
    const tag = (ts.isJsxElement(kid) ? kid.openingElement.tagName : kid.tagName).getText(sf)
    if (!CAPTION_TAGS.has(tag)) {
      continue
    }
    const text = jsxPlainText(kid, sf)
    if (text && documentUnit(text, unit, suffix)) {
      return true
    }
  }
  return false
}

function captionDocumentsUnit(sf: ts.SourceFile, el: JsxTag, unit: string, suffix: string): boolean {
  let node: ts.Node | undefined = el
  for (let depth = 0; depth < 5 && node; depth++) {
    const parent: ts.Node | undefined = node.parent
    if (parent && (ts.isJsxElement(parent) || ts.isJsxFragment(parent)) && sectionMentionsUnit(parent, sf, unit, suffix)) {
      return true
    }
    node = parent
  }
  return false
}

function importsCanvas(sf: ts.SourceFile, name: string): boolean {
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt)) {
      continue
    }
    const mod = stmt.moduleSpecifier
    if (!ts.isStringLiteral(mod) || mod.text !== 'cursor/canvas') {
      continue
    }
    const bindings = stmt.importClause?.namedBindings
    if (bindings && ts.isNamedImports(bindings) && bindings.elements.some(el => el.name.text === name)) {
      return true
    }
  }
  return false
}

function insertCaptionBefore(s: Source, el: JsxTag, unit: string): Edit[] {
  const start = el.getStart(s.sf)
  const { line } = s.sf.getLineAndCharacterOfPosition(start)
  const linePrefix = s.text.split('\n')[line]?.match(/^\s*/)?.[0] ?? ''
  const inner = `${linePrefix}  `
  const block = `${linePrefix}<Text tone="secondary" size="small">\n${inner}Y-axis: values in ${unit}\n${linePrefix}</Text>\n`
  return [edit(s, start, start, block)]
}

/** Raises a literal numeric attribute to `value`, or adds `insert={value}` when no listed attribute exists. */
function numberAttr(s: Source, el: JsxTag, names: string[], value: number, insert: string | undefined): Edit[] {
  const attr = attrOf(el, names)
  if (!attr) {
    return insert && !hasSpread(el) ? [edit(s, el.tagName.end, el.tagName.end, ` ${insert}={${value}}`)] : []
  }
  const current = literalNumber(attr.initializer)
  return attr.initializer && current !== undefined && current < value ? [edit(s, attr.initializer.getStart(s.sf), attr.initializer.end, `{${value}}`)] : []
}

function falseAttr(s: Source, el: JsxTag, name: string): Edit[] {
  const attr = attrOf(el, [name])
  if (!attr) {
    return hasSpread(el) ? [] : [edit(s, el.tagName.end, el.tagName.end, ` ${name}={false}`)]
  }
  if (!attr.initializer) {
    return [edit(s, attr.getStart(s.sf), attr.end, `${name}={false}`)]
  }
  const e = ts.isJsxExpression(attr.initializer) ? attr.initializer.expression : undefined
  return e?.kind === ts.SyntaxKind.TrueKeyword ? [edit(s, attr.initializer.getStart(s.sf), attr.initializer.end, '{false}')] : []
}

/** Every literal `fontSize` in the `<svg>` that paints under the floor at `scale` goes to `need`. */
function fontSizes(s: Source, el: JsxTag, scale: number, need: number): Edit[] {
  const root: ts.Node = ts.isJsxOpeningElement(el) ? el.parent : el
  const out: Edit[] = []
  const small = (v: number | undefined): v is number => v !== undefined && v * scale < SMALL_TEXT_PX && v < need
  const visit = (n: ts.Node) => {
    if (ts.isJsxAttribute(n) && n.name.getText() === 'fontSize' && n.initializer && small(literalNumber(n.initializer))) {
      out.push(edit(s, n.initializer.getStart(s.sf), n.initializer.end, `{${need}}`))
    } else if (ts.isPropertyAssignment(n) && n.name.getText() === 'fontSize' && ts.isNumericLiteral(n.initializer) && small(Number(n.initializer.text))) {
      out.push(edit(s, n.initializer.getStart(s.sf), n.initializer.end, String(need)))
    }
    ts.forEachChild(n, visit)
  }
  visit(root)
  return out
}

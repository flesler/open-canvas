import path from 'node:path'
import ts from 'typescript'

export type LintRule = 'color' | 'pie-percent' | 'json-cast'

export type LintWarning = {
  rule: LintRule;
  file: string;
  line: number;
  col: number;
  message: string
}

const FIXES: Record<LintRule, string> = {
  'color': 'useHostTheme().category.* or a tone, so it flips with the theme',
  'pie-percent': 'drop the %; the legend adds it',
  'json-cast': 'drop it; JSON imports are typed (rows are tuples)',
}

const IGNORE = /(\/\/|\/\*)\s*open-canvas-ignore\b/
const MAX_PER_RULE = 10

const HEX = /(?<![\w&#])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![\w])/gi
const LONG_HEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i
const COLOR_FN = /\b(?:rgba?|hsla?)\(\s*[\d.]/i
const COLOR_FN_ALL = /\b(?:rgba?|hsla?)\([^)]*\)/gi
const CSS_VAR = /\bvar\(\s*--/
/** White reads on any tinted fill and translucent black only darkens (shadows, scrims); neither ties a canvas to one theme. Opaque black vanishes on dark themes. */
const NEUTRAL = /^(?:#f{3,4}|#f{6}|#f{8}|#0{3}[0-9a-e]|#0{6}[0-9a-f][0-9a-e]|rgba?\(\s*255\s*,\s*255\s*,\s*255\s*(?:,[^)]*)?\)|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*(?:0?\.\d+|0)\s*\))$/i
const COLOR_NAME = /colou?r|fill|stroke|background|^bg|border|shadow|outline|palette|^stop/i

function nameText(name: ts.Node): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isPrivateIdentifier(name)) {
    return name.text
  }
  if (ts.isJsxNamespacedName(name)) {
    return name.name.text
  }
  return undefined
}

function snippet(text: string, max = 60): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

function stripParens(expr: ts.Expression): ts.Expression {
  let e = expr
  while (ts.isParenthesizedExpression(e)) {
    e = e.expression
  }
  return e
}

/** Literal text that can end up in a string-valued expression (no calls, no identifiers). */
function stringParts(expr: ts.Expression): ts.Node[] {
  const e = stripParens(expr)
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || ts.isTemplateExpression(e)) {
    return [e]
  }
  if (ts.isConditionalExpression(e)) {
    return [...stringParts(e.whenTrue), ...stringParts(e.whenFalse)]
  }
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return [...stringParts(e.left), ...stringParts(e.right)]
  }
  return []
}

function literalText(node: ts.Node): string {
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map(s => s.literal.text)].join('')
  }
  return ts.isStringLiteralLike(node) ? node.text : ''
}

type ColorContext = { inJsxAttr: boolean; colorName: boolean; inStyle: boolean }

function colorContext(node: ts.Node): ColorContext {
  const ctx: ColorContext = { inJsxAttr: false, colorName: false, inStyle: false }
  for (let p: ts.Node | undefined = node.parent; p && !ts.isBlock(p) && !ts.isSourceFile(p); p = p.parent) {
    let name: string | undefined
    if (ts.isJsxAttribute(p)) {
      ctx.inJsxAttr = true
      name = nameText(p.name)
    } else if (ts.isPropertyAssignment(p) || ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isPropertyDeclaration(p)) {
      name = nameText(p.name)
    }
    if (name === undefined) {
      continue
    }
    if (name === 'style') {
      ctx.inStyle = true
    } else if (COLOR_NAME.test(name)) {
      ctx.colorName = true
    }
  }
  return ctx
}

function hardCodedColors(node: ts.Node, text: string): string[] {
  if (CSS_VAR.test(text)) {
    return []
  }
  const hex = (text.match(HEX) ?? []).filter(c => !NEUTRAL.test(c))
  const fns = COLOR_FN.test(text) ? (text.match(COLOR_FN_ALL) ?? []).filter(c => !NEUTRAL.test(c)) : []
  if (hex.length === 0 && fns.length === 0) {
    return []
  }
  const ctx = colorContext(node)
  if (!ctx.inJsxAttr && !ctx.colorName && !ctx.inStyle) {
    return []
  }
  const whole = text.trim()
  const strong = ctx.colorName || ctx.inStyle
  const isWholeColor = hex.length + fns.length === 1 && (hex[0] === whole || fns[0] === whole)
  /** A bare `#abc` may be an issue number; require a color-ish name or a literal that is only the color. */
  return [
    ...hex.filter(h => LONG_HEX.test(h) ? strong || isWholeColor : strong && isWholeColor),
    ...fns.filter(() => strong || isWholeColor),
  ]
}

function pieChartNames(sf: ts.SourceFile): Set<string> {
  const names = new Set<string>()
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier) || stmt.moduleSpecifier.text !== 'cursor/canvas') {
      continue
    }
    const bindings = stmt.importClause?.namedBindings
    if (bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        if ((el.propertyName ?? el.name).text === 'PieChart') {
          names.add(el.name.text)
        }
      }
    }
  }
  return names
}

/** Default import of a relative `.json`, directly or through `const x = data.path` aliases. */
function isJsonDefaultImport(checker: ts.TypeChecker, id: ts.Identifier, hops = 3): boolean {
  const decl = checker.getSymbolAtLocation(id)?.declarations?.[0]
  if (decl && ts.isVariableDeclaration(decl) && decl.initializer && hops > 0
    && ts.isVariableDeclarationList(decl.parent) && decl.parent.flags & ts.NodeFlags.Const) {
    const root = rootIdentifier(decl.initializer)
    return root !== undefined && isJsonDefaultImport(checker, root, hops - 1)
  }
  if (!decl || !ts.isImportClause(decl) || !decl.name) {
    return false
  }
  const spec = decl.parent.moduleSpecifier
  return ts.isStringLiteral(spec) && spec.text.startsWith('.') && spec.text.toLowerCase().endsWith('.json')
}

function rootIdentifier(expr: ts.Expression): ts.Identifier | undefined {
  let e = stripParens(expr)
  while (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isNonNullExpression(e)) {
    e = stripParens(e.expression)
  }
  return ts.isIdentifier(e) ? e : undefined
}

/** Conservative style checks on a canvas source file; warnings never fail check. */
export function lintCanvas(program: ts.Program, fileName: string): LintWarning[] {
  const sf = program.getSourceFile(fileName)
  if (!sf) {
    return []
  }
  const checker = program.getTypeChecker()
  const lines = sf.getFullText().split(/\r?\n/)
  const pies = pieChartNames(sf)
  const warnings: LintWarning[] = []

  const ignoredAt = (line: number) => IGNORE.test(lines[line] ?? '') || line > 0 && IGNORE.test(lines[line - 1] ?? '')
  /** An ignore covers the node starting on its line or the next, whole: a multi-line object, array or statement. A JSX element's children stay checked. */
  const ignored = (node: ts.Node) => {
    for (let n: ts.Node | undefined = node; n && !ts.isSourceFile(n); n = n.parent) {
      if (!ts.isJsxElement(n) && !ts.isJsxFragment(n) && ignoredAt(sf.getLineAndCharacterOfPosition(n.getStart(sf)).line)) {
        return true
      }
    }
    return false
  }

  const warn = (rule: LintRule, node: ts.Node, message: string) => {
    const { line, character } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    if (ignored(node)) {
      return
    }
    warnings.push({ rule, file: fileName, line: line + 1, col: character + 1, message })
  }

  const checkPie = (tag: ts.JsxTagNameExpression, attrs: ts.JsxAttributes) => {
    if (!ts.isIdentifier(tag) || !pies.has(tag.text)) {
      return
    }
    for (const attr of attrs.properties) {
      if (!ts.isJsxAttribute(attr) || nameText(attr.name) !== 'data' || !attr.initializer || !ts.isJsxExpression(attr.initializer) || !attr.initializer.expression) {
        continue
      }
      const roots: ts.Node[] = [attr.initializer.expression]
      const expr = stripParens(attr.initializer.expression)
      if (ts.isIdentifier(expr)) {
        const decl = checker.getSymbolAtLocation(expr)?.valueDeclaration
        if (decl && ts.isVariableDeclaration(decl) && decl.initializer && decl.getSourceFile() === sf) {
          roots.push(decl.initializer)
        }
      }
      const visitData = (n: ts.Node) => {
        if (ts.isPropertyAssignment(n) && nameText(n.name) === 'label') {
          for (const part of stringParts(n.initializer)) {
            if (literalText(part).includes('%')) {
              warn('pie-percent', part, `PieChart label already has a percent: ${snippet(part.getText(sf))}`)
            }
          }
        }
        ts.forEachChild(n, visitData)
      }
      roots.forEach(visitData)
    }
  }

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      return
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      const colors = hardCodedColors(node, literalText(node))
      if (colors.length > 0) {
        warn('color', node, `hard-coded color ${colors.map(c => `'${c}'`).join(', ')}`)
      }
    }
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      checkPie(node.tagName, node.attributes)
    }
    if (ts.isAsExpression(node)) {
      const inner = stripParens(node.expression)
      if (ts.isAsExpression(inner) && inner.type.kind === ts.SyntaxKind.UnknownKeyword) {
        const root = rootIdentifier(inner.expression)
        if (root && isJsonDefaultImport(checker, root)) {
          const source = checker.getTypeAtLocation(inner.expression)
          const target = checker.getTypeFromTypeNode(node.type)
          if (checker.isTypeAssignableTo(source, target)) {
            warn('json-cast', node, `unneeded cast: ${snippet(`${inner.expression.getText(sf)} as unknown as ${node.type.getText(sf)}`, 80)}`)
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return warnings
}

/** `LINT` section (empty string when clean): warnings grouped by rule, one fix hint per rule. */
export function formatLint(warnings: LintWarning[], cwd = process.cwd()): string {
  if (warnings.length === 0) {
    return ''
  }
  const out = [`LINT · ${warnings.length} warning${warnings.length === 1 ? '' : 's'}`]
  for (const rule of Object.keys(FIXES) as LintRule[]) {
    const group = warnings.filter(w => w.rule === rule)
    if (group.length === 0) {
      continue
    }
    for (const w of group.slice(0, MAX_PER_RULE)) {
      out.push(`${path.relative(cwd, w.file)}:${w.line}:${w.col} - ${w.message}`)
    }
    if (group.length > MAX_PER_RULE) {
      out.push(`… +${group.length - MAX_PER_RULE} more ${rule}`)
    }
    out.push(`\tfix: ${FIXES[rule]}`)
  }
  out.push('ignore: // open-canvas-ignore above the line or the block ({/* */} in JSX)')
  return out.join('\n')
}

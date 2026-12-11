import path from 'node:path'
import { Node, Project, type Symbol as MorphSymbol, type Type } from 'ts-morph'
import { shimVendorDir } from './paths.js'

const TYPE_MAX = 100
const KEYS_MAX = 12

/** One line per `cursor/canvas` export: component props, hook signatures, and the shapes they take. */
export function apiSheet(indexPath = path.join(shimVendorDir(), 'canvas-sdk', 'index.d.ts')): string {
  const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { skipLibCheck: true, noEmit: true, strict: true } })
  const file = project.addSourceFileAtPath(indexPath)
  const components: string[] = []
  const hooks: string[] = []
  const shapes: string[] = []
  const names = [...file.getExportedDeclarations().entries()].sort(([a], [b]) => a.localeCompare(b))
  for (const [name, [decl]] of names) {
    if (!decl || !decl.getSourceFile().getFilePath().startsWith(path.dirname(file.getFilePath()))) {
      continue
    }
    if (Node.isFunctionDeclaration(decl)) {
      if (/^use[A-Z]/.test(name)) {
        const text = decl.getText()
        hooks.push(`- \`${name}${oneLine(text.slice(text.indexOf(name) + name.length).replace(/;$/, ''))}\``)
      } else if (/^[A-Z]/.test(name)) {
        const props = decl.getParameters()[0]?.getType()
        components.push(`- **${name}** ${props ? propsOf(props, decl) : '(no props)'}`)
      }
    } else if (Node.isInterfaceDeclaration(decl)) {
      shapes.push(`- \`${name}\` ${propsOf(decl.getType(), decl)}`)
    } else if (Node.isTypeAliasDeclaration(decl) && !name.endsWith('Props')) {
      const node = decl.getTypeNode()
      shapes.push(`- \`${name}\` ${node && Node.isTypeLiteral(node) ? propsOf(decl.getType(), decl) : `= ${clip(oneLine(node?.getText() ?? decl.getType().getText(decl)))}`}`)
    }
  }
  return [
    '# cursor/canvas API',
    '',
    'Generated from the shim\'s SDK `.d.ts` (`npx vitest -u src/util/apiSheet.test.ts`). `?` marks optional props; a `{a, b}` value is an object with those keys. On the web every component also forwards native attributes (`id`, `className`, `data-*`, `aria-*`); the IDE drops them. React\'s `useState`, `useEffect`, `useMemo`, `useRef` are re-exported too.',
    '',
    '## Components',
    '',
    ...components,
    '',
    '## Hooks',
    '',
    ...hooks,
    '',
    '## Shapes',
    '',
    ...shapes,
    '',
  ].join('\n')
}

function propsOf(type: Type, at: Node): string {
  const props = type.getProperties().map(p => ({ name: p.getName(), text: propText(p, at) }))
  if (!props.length) {
    return '(no props)'
  }
  const [first] = props
  const shared = first.text.slice(first.text.indexOf(': '))
  if (props.length > 3 && props.every(p => !p.text.startsWith(`${p.name}?`) && p.text.endsWith(shared) && p.text.length === p.name.length + shared.length)) {
    return `${keys(props.map(p => p.name))}, each${shared}`
  }
  return props.map(p => p.text).join(', ')
}

function propText(prop: MorphSymbol, at: Node): string {
  const decl = prop.getDeclarations()[0]
  const node = decl && (Node.isPropertySignature(decl) || Node.isParameterDeclaration(decl)) ? decl.getTypeNode() : undefined
  const optional = prop.isOptional() ? '?' : ''
  if (node && Node.isTypeLiteral(node)) {
    return `${prop.getName()}${optional}: ${keys(node.getMembers().flatMap(m => (Node.isPropertySignature(m) ? [m.getName()] : [])))}`
  }
  const text = node ? oneLine(node.getText()) : prop.getTypeAtLocation(at).getText(at)
  return `${prop.getName()}${optional}: ${clip(text.replace(/^React\./, ''))}`
}

function keys(names: string[]): string {
  return `{${names.slice(0, KEYS_MAX).join(', ')}${names.length > KEYS_MAX ? ', …' : ''}}`
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/;\s*}/g, ' }')
}

function clip(text: string): string {
  return text.length > TYPE_MAX ? `${text.slice(0, TYPE_MAX - 1)}…` : text
}

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { runTestCases } from '../test/utils.test.js'
import { emitCursorCanvas, formatCursorCanvasEmit, outputSlug, parseDataContent, parseFormats, parseJsonl, parseSelectors, titleCaseFromStem, titleSlug } from './index.js'

describe('parseJsonl', () => {
  runTestCases(parseJsonl, [
    { desc: 'one object per line', input: '{"a":1}\n{"a":2}\n', expected: [{ a: 1 }, { a: 2 }] },
    { desc: 'blank lines', input: '\n{"x":true}\n\n', expected: [{ x: true }] },
    { desc: 'bad line', input: 'not json\n', throws: 'invalid JSONL at line 1' },
  ])
})

describe('parseDataContent', () => {
  it('parses csv', () => {
    const rows = parseDataContent('.csv', 'a,b\n1,2\n') as Record<string, string>[]
    expect(rows[0].a).toBe('1')
  })

  it('returns txt, md, and svg as strings', () => {
    expect(parseDataContent('.txt', 'hello')).toBe('hello')
    expect(parseDataContent('.md', '# Title\n\nbody')).toBe('# Title\n\nbody')
    expect(parseDataContent('.svg', '<svg></svg>')).toBe('<svg></svg>')
  })
})

describe('outputSlug', () => {
  runTestCases(outputSlug, [
    { desc: '--name', input: { name: 'index', canvasStem: 'showcase', title: 'X' }, expected: 'index' },
    { desc: 'canvas stem default', input: { canvasStem: 'showcase', title: 'X' }, expected: 'showcase' },
    { desc: 'title slug fallback', input: { canvasStem: '', title: 'Open Canvas — SDK' }, expected: 'open-canvas-sdk' },
    { desc: 'path in name', input: { name: 'dark.html', canvasStem: 'a' }, throws: 'must be a slug' },
  ])
})

describe('titleSlug', () => {
  runTestCases(titleSlug, [
    { desc: 'kebab-case', input: 'My Report', expected: 'my-report' },
  ])
})

describe('parseFormats', () => {
  runTestCases(parseFormats, [
    { desc: 'comma list', input: 'html,png,cursor', expected: ['html', 'png', 'cursor'] },
    { desc: 'unknown format', input: 'gif', throws: 'unknown format' },
  ])
})

describe('parseSelectors', () => {
  runTestCases(parseSelectors, [
    { desc: 'commas and repeated flags', input: ['#a', '.b, .c'], expected: ['#a', '.b', '.c'] },
  ])
})

describe('titleCaseFromStem', () => {
  runTestCases(titleCaseFromStem, [
    { desc: 'hyphenated stem', input: 'build-plane', expected: 'Build Plane' },
  ])
})

describe('formatCursorCanvasEmit', () => {
  runTestCases(formatCursorCanvasEmit, [
    {
      desc: 'cursor import before inlines',
      input: {
        cursorImports: ["import { Stack } from 'cursor/canvas'"],
        inlines: ['const data = {"n":1}'],
        body: 'export default function T() { return <Stack /> }',
      },
      expected:
        "import { Stack } from 'cursor/canvas'\n\nconst data = {\"n\":1}\nexport default function T() { return <Stack /> }\n",
    },
    {
      desc: 'inlines then body',
      input: {
        cursorImports: [],
        inlines: ['const a = 1', 'const b = 2'],
        body: 'const c = 3',
      },
      expected: 'const a = 1\nconst b = 2\nconst c = 3\n',
    },
  ])
})

describe('emitCursorCanvas', () => {
  it('inlines svg as a string const', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-svg-'))
    fs.writeFileSync(path.join(dir, 'icon.svg'), '<svg><title>x</title></svg>')
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(canvas, 'import icon from \'./icon.svg\'\nexport default function Mini() { return icon }\n')
    const out = path.join(dir, 'mini-out.canvas.tsx')
    emitCursorCanvas(canvas, out)
    expect(fs.readFileSync(out, 'utf8')).toContain('const icon = "<svg><title>x</title></svg>"')
  })

  it('inlines svg?react as a one-line component', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-svg-react-'))
    fs.writeFileSync(
      path.join(dir, 'logo.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor"><path fill-rule="evenodd" d="M0 0h1v1H0z" /></svg>',
    )
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(canvas, 'import Logo from \'./logo.svg?react\'\nexport default function Mini() { return <Logo /> }\n')
    const out = path.join(dir, 'out.canvas.tsx')
    emitCursorCanvas(canvas, out)
    const text = fs.readFileSync(out, 'utf8')
    expect(text).toBe(
      'const Logo = (props: any) => <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" {...props}><path fillRule="evenodd" d="M0 0h1v1H0z" /></svg>;\nexport default function Mini() { return <Logo /> }\n',
    )
  })

  it('inlines png as a base64 img component', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-png-'))
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    )
    fs.writeFileSync(path.join(dir, 'logo.png'), png)
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(canvas, 'import Logo from \'./logo.png\'\nexport default function Mini() { return <Logo width={8} /> }\n')
    const out = path.join(dir, 'out.canvas.tsx')
    emitCursorCanvas(canvas, out)
    const text = fs.readFileSync(out, 'utf8')
    expect(text).toMatch(/^const Logo = \(props: any\) => <img src="data:image\/png;base64,/)
    expect(text).toContain('export default function Mini() { return <Logo width={8} /> }')
  })

  it('marks an inlined svg?react with hard-coded colors as ignored by LINT', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-svg-react-'))
    fs.writeFileSync(path.join(dir, 'brand.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#2B6CB0" d="M0 0h1v1H0z" /></svg>')
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(canvas, 'import Brand from \'./brand.svg?react\'\nexport default function Mini() { return <Brand /> }\n')
    const out = path.join(dir, 'out.canvas.tsx')
    emitCursorCanvas(canvas, out)
    expect(fs.readFileSync(out, 'utf8')).toMatch(/^\/\/ open-canvas-ignore: colors from brand\.svg\nconst Brand = /)
  })

  it('inlines md as a string const', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-'))
    fs.writeFileSync(path.join(dir, 'note.md'), '# Hi\n')
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(
      canvas,
      'import note from \'./note.md\'\nexport default function Mini() { return note }\n',
    )
    const out = path.join(dir, 'mini-out.canvas.tsx')
    emitCursorCanvas(canvas, out)
    expect(fs.readFileSync(out, 'utf8')).toContain('const note = "# Hi\\n"')
  })

  it('inlines json and places cursor import first', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-'))
    fs.writeFileSync(path.join(dir, 'nums.json'), '{"n":1}')
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(
      canvas,
      'import { Stack } from \'cursor/canvas\'\nimport nums from \'./nums.json\'\n\nexport default function Mini() { return <Stack /> }\n',
    )
    const out = path.join(dir, 'mini-out.canvas.tsx')
    emitCursorCanvas(canvas, out)
    expect(fs.readFileSync(out, 'utf8')).toBe(
      "import { Stack } from 'cursor/canvas'\n\nconst nums = {\"n\":1}\nexport default function Mini() { return <Stack /> }\n",
    )
  })

  it('inlines lucide-react icons, aliased or not, and rejects its non-icon exports', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-lucide-'))
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(canvas, 'import { Stack } from \'cursor/canvas\'\nimport { Clock, TriangleAlert as Warn, type LucideIcon } from \'lucide-react\'\nconst icons: LucideIcon[] = [Clock, Warn]\nexport default function Mini() { return <Stack><Clock size={12} /><Warn />{icons.length}</Stack> }\n')
    const out = path.join(dir, 'out.canvas.tsx')
    emitCursorCanvas(canvas, out)
    const text = fs.readFileSync(out, 'utf8')
    expect(text).not.toContain('lucide-react')
    expect(text).toMatch(/^import \{ Stack \} from 'cursor\/canvas'\n\nconst Clock = \(\{ size = 24,/)
    expect(text).toContain('const Warn = ({ size = 24,')
    expect(text).toContain('type LucideIcon = any;')
    fs.writeFileSync(canvas, 'import { createLucideIcon } from \'lucide-react\'\nexport default function Mini() { return createLucideIcon }\n')
    expect(() => emitCursorCanvas(canvas, out)).toThrow(/only icon components inline from lucide-react \(got createLucideIcon\)/)
    fs.writeFileSync(canvas, 'import * as icons from \'lucide-react\'\nexport default function Mini() { return icons }\n')
    expect(() => emitCursorCanvas(canvas, out)).toThrow(/import icons by name/)
  })

  it('refuses to write over the canvas it reads', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-'))
    const canvas = path.join(dir, 'mini.canvas.tsx')
    const source = 'export default function Mini() { return null }\n'
    fs.writeFileSync(canvas, source)
    expect(() => emitCursorCanvas(canvas, canvas)).toThrow(/would overwrite the canvas itself/)
    expect(fs.readFileSync(canvas, 'utf8')).toBe(source)
  })

  it('stubs type-only library imports as any and still rejects mixed ones', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-'))
    const canvas = path.join(dir, 'mini.canvas.tsx')
    const out = path.join(dir, 'out.canvas.tsx')
    fs.writeFileSync(canvas, 'import type { ReactNode, CSSProperties as Css } from \'react\'\nimport { type ComponentProps } from \'react\'\nimport { Stack } from \'cursor/canvas\'\nconst s: Css = {}\nexport default function Mini({ children }: { children: ReactNode }) { return <Stack style={s}>{children}</Stack> }\n')
    emitCursorCanvas(canvas, out)
    const text = fs.readFileSync(out, 'utf8')
    expect(text).not.toContain('from \'react\'')
    expect(text).toContain('type ReactNode = any;\ntype Css = any;\ntype ComponentProps = any;')
    fs.writeFileSync(canvas, 'import { useId, type ReactNode } from \'react\'\nexport default function Mini(): ReactNode { return useId() }\n')
    expect(() => emitCursorCanvas(canvas, out)).toThrow(/got react, a web-only library import/)
  })

  it('rejects web-only library prop on cursor/canvas components', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-'))
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(
      canvas,
      'import { LineChart } from \'cursor/canvas\'\nexport default function Mini() { return <LineChart categories={[]} series={[]} library={{ withDots: false }} /> }\n',
    )
    expect(() => emitCursorCanvas(canvas, path.join(dir, 'out.canvas.tsx'))).toThrow(/web-only `library`/)
  })

  it('rejects web-only library imports such as the shim /extend subpath', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-'))
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(
      canvas,
      'import { toneHex } from \'@flesler/cursor-canvas-web/extend\'\nexport default function Mini() { return toneHex.success }\n',
    )
    expect(() => emitCursorCanvas(canvas, path.join(dir, 'out.canvas.tsx'))).toThrow(/got @flesler\/cursor-canvas-web\/extend, a web-only library import/)
  })

  it('prepends state seed when inlineState is set', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-emit-'))
    const canvas = path.join(dir, 'mini.canvas.tsx')
    fs.writeFileSync(
      canvas,
      'import { Stack } from \'cursor/canvas\'\nexport default function Mini() { return <Stack /> }\n',
    )
    fs.writeFileSync(
      path.join(dir, 'mini.canvas.data.json'),
      '{ "tab": "table" }\n',
    )
    const out = path.join(dir, 'mini-out.canvas.tsx')
    emitCursorCanvas(canvas, out, { inlineState: true })
    const text = fs.readFileSync(out, 'utf8')
    expect(text).toContain('__canvasJsonState')
    expect(text).toContain('"tab":"table"')
    expect(text).toContain('getItem(storageKey) === null')
  })
})

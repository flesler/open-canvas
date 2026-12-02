import { describe, expect, it } from 'vitest'
import { pathInPkg } from '../util/paths.js'
import checkCommand, { forTests } from './check.js'
import type { OutlineSections } from '../outline/index.js'

const { formatCheck } = forTests

const clean: OutlineSections = { text: { lines: ['TEXT · none'], problems: 0 } }

describe('check', () => {
  it('prints only OK when nothing is wrong or changed', () => {
    expect(formatCheck({ typeErrors: [], lint: [], outline: { sections: clean } })).toEqual({ text: 'OK', errors: 0, warnings: 0 })
  })

  it('counts type errors, TEXT problems, and console errors as errors', () => {
    const result = formatCheck({
      typeErrors: ['x.canvas.tsx:1:1 - nope'],
      lint: [],
      outline: {
        sections: {
          text: { lines: ['TEXT · 2 problems to fix before exporting', '  a', '  b'], problems: 2 },
          console: { lines: ['CONSOLE · 3 error/warning messages', '  error ×2: boom', '  warning: meh'], errors: 2, warnings: 1 },
        },
      },
    })
    expect(result.errors).toBe(5)
    expect(result.warnings).toBe(1)
    expect(result.text).toContain('TYPES · 1 error\nx.canvas.tsx:1:1 - nope')
    expect(result.text).toContain('TEXT · 2 problems')
    expect(result.text).toContain('  error ×2: boom')
    expect(result.text.endsWith('\n\n6 problems (5 errors, 1 warning)')).toBe(true)
  })

  it('counts LINT, DATA ⚠ and SIZE ⚠ as warnings and shows only flagged charts', () => {
    const result = formatCheck({
      typeErrors: [],
      lint: [{ rule: 'color', file: pathInPkg('x.canvas.tsx'), line: 3, col: 5, message: 'hard-coded color "#fff"' }],
      outline: {
        sections: {
          ...clean,
          data: { lines: ['DATA · 2 charts · 1 warning', '  ok chart', '  bad chart', '    ⚠ all zeros'], flagged: ['DATA · 2 charts · 1 warning', '  bad chart', '    ⚠ all zeros'], warnings: 1 },
          size: { lines: ['SIZE · 3 MB', '  ⚠ data is over half the HTML'], warnings: 1 },
        },
      },
    })
    expect(result).toMatchObject({ errors: 0, warnings: 3 })
    expect(result.text).toContain('LINT (1 warning, not errors)')
    expect(result.text).toContain('  bad chart\n    ⚠ all zeros')
    expect(result.text).not.toContain('ok chart')
    expect(result.text).toContain('⚠ data is over half the HTML')
    expect(result.text).not.toContain('TEXT · none')
  })

  it('shows PAGES and TEXT CHANGES as information only', () => {
    const changed = formatCheck({
      typeErrors: [],
      lint: [],
      outline: {
        sections: {
          ...clean,
          pages: 'PAGES · content is 500–900px per page.',
          textChanges: { lines: ['TEXT CHANGES since last run · -1 +1 lines', '  page 1   - a', '  page 1   + b'], changes: 2 },
        },
      },
    })
    expect(changed.text).toBe('PAGES · content is 500–900px per page.\n\nTEXT CHANGES since last run · -1 +1 lines\n  page 1   - a\n  page 1   + b\n\nOK')
    const first = formatCheck({ typeErrors: [], lint: [], outline: { sections: clean, baseline: 'out/x.outline.txt' } })
    expect(first.text).toBe('TEXT CHANGES · baseline saved to out/x.outline.txt; the next check lists changed lines\n\nOK')
    const unchanged = formatCheck({
      typeErrors: [],
      lint: [],
      outline: { sections: { ...clean, textChanges: { lines: ['TEXT CHANGES since last run · none'], changes: 0 } } },
    })
    expect(unchanged.text).toBe('OK')
  })

  it('reports an outline failure as an error', () => {
    const result = formatCheck({ typeErrors: [], lint: [], outline: { failed: 'vite build did not produce _build/index.html' } })
    expect(result.errors).toBe(1)
    expect(result.text).toContain('OUTLINE · failed: vite build did not produce _build/index.html')
  })

  it('stops with the --pre output when it fails', async () => {
    const input = checkCommand.input.parse({ canvas: pathInPkg('example', 'showcase.canvas.tsx'), pre: 'echo rebuilding data; echo bad row >&2; exit 3' })
    await expect(checkCommand.run(input)).rejects.toThrow(/--pre failed \(exit 3\): echo rebuilding data.*\nrebuilding data\nbad row/s)
  })
})

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { closest, tolerateAgentArgv } from './agentTolerance.js'

const inputs = {
  check: z.object({
    canvas: z.string().meta({ positional: true }),
    fast: z.boolean().default(false),
    out: z.string().default('out').meta({ alias: 'o' }),
    theme: z.enum(['light', 'dark']).default('light').meta({ alias: 't' }),
    minHeight: z.string().optional(),
  }),
  generate: z.object({
    canvas: z.string().meta({ positional: true }),
    formats: z.string().optional().meta({ alias: 'f' }),
    page: z.string().optional(),
    quiet: z.boolean().default(false).meta({ alias: 'q' }),
  }),
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-tolerance-'))
fs.writeFileSync(path.join(dir, 'report.canvas.tsx'), '')

function run(argv: string[]) {
  const notes: string[] = []
  const out = tolerateAgentArgv(argv, inputs, { cwd: dir, note: m => notes.push(m) })
  return { out, notes }
}

describe('tolerateAgentArgv', () => {
  // Real-looking agent invocations and what each should become.
  const cases: [string[], string[]][] = [
    [['verify', 'x.canvas.tsx'], ['check', '--fast', 'x.canvas.tsx']],
    [['generat', 'x.canvas.tsx'], ['generate', 'x.canvas.tsx']],
    [['check', '-q', 'x.canvas.tsx'], ['check', 'x.canvas.tsx']],
    [['check', '--verbose', '--no-color', 'x.canvas.tsx'], ['check', 'x.canvas.tsx']],
    [['generate', '--format', 'png', 'x.canvas.tsx'], ['generate', '--formats', 'png', 'x.canvas.tsx']],
    [['generate', '--fromats=png', 'x.canvas.tsx'], ['generate', '--formats=png', 'x.canvas.tsx']],
    [['generate', '--pages', '2', 'x.canvas.tsx'], ['generate', '--page', '2', 'x.canvas.tsx']],
    [['check', '--output', '/tmp/x', 'x.canvas.tsx'], ['check', '--out', '/tmp/x', 'x.canvas.tsx']],
    [['check', '--min_height', 'a4', 'x.canvas.tsx'], ['check', '--min-height', 'a4', 'x.canvas.tsx']],
    [['check', '--minHeight=a4', 'x.canvas.tsx'], ['check', '--min-height=a4', 'x.canvas.tsx']],
    [['check', '--theme', 'Dark', 'x.canvas.tsx'], ['check', '--theme', 'dark', 'x.canvas.tsx']],
    [['check', '-t=DARK', 'x.canvas.tsx'], ['check', '-t=dark', 'x.canvas.tsx']],
    [['check', 'report'], ['check', 'report.canvas.tsx']],
  ]
  it.each(cases)('%j', (argv, expected) => {
    const { out, notes } = run(argv)
    expect(out).toEqual(expected)
    expect(notes.length).toBeGreaterThan(0)
  })

  it('leaves valid commands untouched and silent', () => {
    for (const argv of [
      ['generate', '-q', '-f', 'png', '--page', '2', 'x.canvas.tsx'],
      ['check', '--fast', '--theme', 'dark', '-o', 'out', 'x.canvas.tsx'],
      ['check', '--help'],
      ['--version'],
    ]) {
      expect(run(argv)).toEqual({ out: argv, notes: [] })
    }
  })

  it('does not treat a flag value as the canvas', () => {
    expect(run(['check', '--out', 'report', 'x.canvas.tsx']).out).toEqual(['check', '--out', 'report', 'x.canvas.tsx'])
  })

  it('leaves unknown or ambiguous input for the parser to reject', () => {
    expect(run(['check', '--zzzzzz', 'x.canvas.tsx'])).toEqual({ out: ['check', '--zzzzzz', 'x.canvas.tsx'], notes: [] })
    expect(run(['check', '--theme', 'blue', 'x.canvas.tsx']).out).toEqual(['check', '--theme', 'blue', 'x.canvas.tsx'])
    expect(run(['nope', 'x'])).toEqual({ out: ['nope', 'x'], notes: [] })
  })
})

describe('closest', () => {
  it('returns the single near match only', () => {
    expect(closest('--widht', ['--width', '--theme'])).toBe('--width')
    expect(closest('--pag', ['--page', '--pages'])).toBeUndefined()
    expect(closest('--abc', ['--xyz'])).toBeUndefined()
  })
})

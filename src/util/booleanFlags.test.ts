import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { bindArrayFlags, bindBooleanFlags } from './booleanFlags.js'

const inputs = {
  check: z.object({
    canvas: z.string(),
    fast: z.boolean().default(false),
    inlineState: z.boolean().optional(),
    quiet: z.boolean().default(false).describe('no stdout').meta({ alias: 'q' }),
    name: z.string().optional(),
  }),
}

describe('bindBooleanFlags', () => {
  it('binds bare boolean flags and aliases so the next argument stays positional', () => {
    expect(bindBooleanFlags(['check', '--fast', 'x.canvas.tsx', '-q', '--inline-state'], inputs))
      .toEqual(['check', '--fast=true', 'x.canvas.tsx', '--quiet=true', '--inline-state=true'])
  })

  it('negates --no-<flag>', () => {
    expect(bindBooleanFlags(['check', '--no-inline-state', 'x.canvas.tsx'], inputs)).toEqual(['check', '--inline-state=false', 'x.canvas.tsx'])
  })

  it('leaves explicit values, non-boolean options and other commands alone', () => {
    expect(bindBooleanFlags(['check', '--fast', 'false', '--name', 'make', 'x.canvas.tsx'], inputs))
      .toEqual(['check', '--fast', 'false', '--name', 'make', 'x.canvas.tsx'])
    expect(bindBooleanFlags(['generate', '--fast', 'x.canvas.tsx'], inputs)).toEqual(['generate', '--fast', 'x.canvas.tsx'])
  })
})

describe('bindArrayFlags', () => {
  const arrays = { outline: z.object({ canvas: z.string(), grep: z.array(z.string()).default([]).meta({ alias: 'e' }), selector: z.array(z.string()).default([]) }) }

  it('binds each array flag to the one value after it so the path stays positional', () => {
    expect(bindArrayFlags(['outline', '-e', 'a b', '--grep', '-x', '--selector', '#p', 'x.canvas.tsx'], arrays))
      .toEqual(['outline', '--grep=a b', '--grep=-x', '--selector=#p', 'x.canvas.tsx'])
  })

  it('leaves --flag=value, a trailing flag and other commands alone', () => {
    expect(bindArrayFlags(['outline', '--grep=a', 'x.canvas.tsx', '-e'], arrays)).toEqual(['outline', '--grep=a', 'x.canvas.tsx', '-e'])
    expect(bindArrayFlags(['check', '-e', 'a'], arrays)).toEqual(['check', '-e', 'a'])
  })
})

import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { bindBooleanFlags } from './booleanFlags.js'

const inputs = {
  check: z.object({
    canvas: z.string(),
    fast: z.boolean().default(false),
    inlineState: z.boolean().optional(),
    quiet: z.boolean().default(false).describe('no stdout').meta({ alias: 'q' }),
    pre: z.string().optional(),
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
    expect(bindBooleanFlags(['check', '--fast', 'false', '--pre', 'make', 'x.canvas.tsx'], inputs))
      .toEqual(['check', '--fast', 'false', '--pre', 'make', 'x.canvas.tsx'])
    expect(bindBooleanFlags(['generate', '--fast', 'x.canvas.tsx'], inputs)).toEqual(['generate', '--fast', 'x.canvas.tsx'])
  })
})

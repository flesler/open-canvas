import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { forTests } from './outlineRunCache.js'

const { fingerprint, clear } = forTests

describe('outlineRunCache', () => {
  it('fingerprint changes when the canvas source changes', () => {
    clear()
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-fp-'))
    const canvas = path.join(dir, 'x.canvas.tsx')
    fs.writeFileSync(canvas, 'export default () => null\n')
    const base = { theme: 'light' as const, brand: 'cursor' as const, maxLines: 200, text: true }
    const a = fingerprint(canvas, base, {}, undefined)
    fs.appendFileSync(canvas, '\n')
    const b = fingerprint(canvas, base, {}, undefined)
    expect(a).not.toBe(b)
  })
})
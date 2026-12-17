import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { cachedOutlineRun, outlineBuildFingerprint, rememberOutlineRun } from './outlineRunCache.js'

describe('outlineRunCache', () => {
  it('fingerprint changes when the canvas source changes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-fp-'))
    const canvas = path.join(dir, 'x.canvas.tsx')
    fs.writeFileSync(canvas, 'export default () => null\n')
    const base = { theme: 'light' as const, brand: 'cursor' as const, maxLines: 200, text: true }
    const a = outlineBuildFingerprint(canvas, base, {}, undefined)
    fs.appendFileSync(canvas, '\n')
    const b = outlineBuildFingerprint(canvas, base, {}, undefined)
    expect(a).not.toBe(b)
  })

  it('matches another copy of the same fixture and rewrites src paths', () => {
    const from = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'oc-fp-a-')), 'x.canvas.tsx')
    const to = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'oc-fp-b-')), 'x.canvas.tsx')
    fs.writeFileSync(from, 'export default () => null\n')
    fs.writeFileSync(to, fs.readFileSync(from))
    const fp = outlineBuildFingerprint(from, { theme: 'light', brand: 'cursor' }, {}, undefined)
    const measure = {
      widthPx: 1,
      scrollHeight: 1,
      paginate: false,
      pageHeightsPx: [],
      contentHeightsPx: [],
      nodes: [],
      nodesOmitted: 0,
      text: { overlaps: [{ page: 1, y: 0, a: 'a', b: 'b', w: 1, h: 1, src: `${from}:2:3` }], overlapsTotal: 1, clipped: [], clippedTotal: 0, overflow: [] },
      console: [],
    }
    rememberOutlineRun(fp, from, { measure, dataImports: [], htmlBytes: 1 })
    const hit = cachedOutlineRun(fp, to)
    expect(hit?.measure.text.overlaps[0].src).not.toBe(`${from}:2:3`)
    expect(path.resolve(hit!.measure.text.overlaps[0].src!.replace(/:\d+:\d+$/, ''))).toBe(to)
  })
})
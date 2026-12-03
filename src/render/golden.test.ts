import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import generateCommand from '../commands/generate.js'
import outlineCommand from '../commands/outline.js'
import { pathInPkg } from '../util/paths.js'

/**
 * Whole-output checks on a document-shaped canvas: any change to what md, `outline --text` or `outline --links`
 * prints shows up as a diff of the files beside it. After an intended change, rerun with `-u` and review the diff.
 */
const dir = pathInPkg('test', 'golden')
const canvas = path.join(dir, 'document.canvas.tsx')

/** The reference-doc line holds an absolute install path. */
const stable = (text: string) => `${text.replace(/\n\nEdge cases and heuristics: .*$/, '')}\n`

const LINK_ROW = /^\s{2}\+\d+\s{2,}/

function linkRows(text: string): { y: number; rest: string }[] {
  return text.split('\n').flatMap((line) => {
    const m = /^(\s{2}\+)(\d+)(\s{2,})(.+)$/.exec(line)
    return m ? [{ y: Number(m[2]), rest: m[4] }] : []
  })
}

function linksSansRows(text: string): string {
  return text.split('\n').filter(line => !LINK_ROW.test(line)).join('\n')
}

/**
 * `document.links.txt` keeps full `+Y` rows from a reference run. Measured Y still uses
 * `Math.round` in the browser; Mac and Linux Chromium often disagree by 1px on the same
 * link, so we pin text, href and ⚠ exactly and allow ±1 on Y.
 */
function expectLinksGolden(actual: string, expected: string) {
  const got = stable(actual).trimEnd()
  const want = expected.trimEnd()
  expect(linksSansRows(got)).toBe(linksSansRows(want))
  const a = linkRows(got)
  const w = linkRows(want)
  expect(a.map(r => r.rest)).toEqual(w.map(r => r.rest))
  a.forEach((r, i) => expect(Math.abs(r.y - w[i].y)).toBeLessThanOrEqual(1))
}

describe('golden document', () => {
  it('exports markdown', async () => {
    // Vite's single-file build duplicates scripts when NODE_ENV=test, so the page never mounts.
    const prev = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-golden-'))
    try {
      await generateCommand.run(generateCommand.input.parse({ canvas, formats: ['md'], out, quiet: true }))
      await expect(fs.readFileSync(path.join(out, 'document.md'), 'utf8')).toMatchFileSnapshot(path.join(dir, 'document.md'))
    } finally {
      if (prev === undefined) {
        delete process.env.NODE_ENV
      } else {
        process.env.NODE_ENV = prev
      }
    }
  }, 90_000)

  it('prints the text and the links per page', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-golden-'))
    const run = (flags: Record<string, unknown>) => outlineCommand.run(outlineCommand.input.parse({ canvas, out, ...flags }))
    await expect(stable(await run({ text: true }))).toMatchFileSnapshot(path.join(dir, 'document.text.txt'))
    expectLinksGolden(
      await run({ links: true }),
      fs.readFileSync(path.join(dir, 'document.links.txt'), 'utf8'),
    )
  }, 90_000)
})

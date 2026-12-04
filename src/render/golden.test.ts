import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import generateCommand from '../commands/generate.js'
import outlineCommand from '../commands/outline.js'
import { formatOutline, runOutline } from '../outline/index.js'
import { pathInPkg } from '../util/paths.js'

/**
 * Whole-output checks on a document-shaped canvas: any change to what md, `outline --text` or `outline --links`
 * prints shows up as a diff of the files beside it. After an intended change, rerun with `-u` and review the diff.
 */
const dir = pathInPkg('test', 'golden')
const canvas = path.join(dir, 'document.canvas.tsx')

/**
 * Pins text, reading order and links, not layout: fonts differ across OSes, so page heights, `+Y`
 * and the page-size hint (which can appear or not) are reduced to `#` or dropped before comparing.
 * The reference-doc line holds an absolute install path.
 */
const stable = (text: string) => `${text
  .replace(/\n\nEdge cases and heuristics: .*$/, '')
  .replace(/\n+PAGES · .*/g, '')
  .replace(/^(PAGE \d+) · \d+px tall.*$/gm, '$1')
  .replace(/^( {2}\+)\d+ +/gm, '$1# ')
  .trimEnd()}\n`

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
    const { measure, format } = await runOutline({ ...outlineCommand.input.parse({ canvas, out }), text: true })
    await expect(stable(formatOutline(measure, format))).toMatchFileSnapshot(path.join(dir, 'document.text.txt'))
    await expect(stable(formatOutline(measure, { ...format, links: true }))).toMatchFileSnapshot(path.join(dir, 'document.links.txt'))
  }, 90_000)
})

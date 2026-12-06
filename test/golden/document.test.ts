import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import generateCommand from '../../src/commands/generate.js'
import outlineCommand from '../../src/commands/outline.js'
import { formatOutline, runOutline } from '../../src/outline/index.js'
import { pathInPkg } from '../../src/util/paths.js'

const dir = pathInPkg('test', 'golden')
const canvas = path.join(dir, 'document.canvas.tsx')

/** Fonts differ across OSes, so page heights, `+Y` and the page-size hint are reduced before comparing. */
const stable = (text: string) => `${text
  .replace(/\n\nEdge cases and heuristics: .*$/, '')
  .replace(/\n+PAGES · .*/g, '')
  .replace(/^(PAGE \d+) · \d+px tall.*$/gm, '$1')
  .replace(/^( {2}\+)\d+ +/gm, '$1# ')
  .trimEnd()}\n`

describe('document golden exports', () => {
  it('pins md, outline text, and links', async () => {
    // Vite's single-file build duplicates scripts when NODE_ENV=test, so the page never mounts.
    const prev = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-golden-'))
    try {
      const { measure, format } = await runOutline({ ...outlineCommand.input.parse({ canvas, out }), text: true })
      await expect(stable(formatOutline(measure, format))).toMatchFileSnapshot(path.join(dir, 'document.text.txt'))
      await expect(stable(formatOutline(measure, { ...format, links: true }))).toMatchFileSnapshot(path.join(dir, 'document.links.txt'))

      await generateCommand.run(generateCommand.input.parse({ canvas, formats: ['md'], out, quiet: true }))
      await expect(fs.readFileSync(path.join(out, 'document.md'), 'utf8')).toMatchFileSnapshot(path.join(dir, 'document.md'))
    } finally {
      if (prev === undefined) {
        delete process.env.NODE_ENV
      } else {
        process.env.NODE_ENV = prev
      }
    }
  }, 120_000)
})
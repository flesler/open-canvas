import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { diffTextLines, formatTextChanges, parseTextSnapshot, replaceTextSnapshot, serializeTextSnapshot, textSnapshotPath } from './textSnapshot.js'

const textLines = [
  { page: 1, text: 'Report' },
  { page: 1, text: 'Signups rose to 4.6 per 1,000 visits.' },
  { page: 2, text: 'Pro | 40 min' },
]

describe('textSnapshot', () => {
  it('diffs text lines ignoring page moves and round-trips snapshots', () => {
    const moved = textLines.map(l => ({ ...l, page: l.page + 1 }))
    expect(diffTextLines(textLines, moved)).toEqual([])
    expect(diffTextLines([], textLines).map(c => c.sign)).toEqual(['+', '+', '+'])
    expect(parseTextSnapshot(serializeTextSnapshot(textLines))).toEqual(textLines)
    expect(serializeTextSnapshot(textLines)).toBe('PAGE 1\nReport\nSignups rose to 4.6 per 1,000 visits.\nPAGE 2\nPro | 40 min\n')
  })

  it('lists removed lines with their old page, then added lines', () => {
    const previous = [
      { page: 1, text: 'Report' },
      { page: 1, text: 'Signups rose to 6.4 per 1,000 visits.' },
      { page: 2, text: 'Removed line' },
      { page: 2, text: 'Pro | 40 min' },
    ]
    expect(formatTextChanges(diffTextLines(previous, textLines), 'out/demo.text.txt')).toEqual([
      'TEXT CHANGES since last check · -2 +1 lines (vs out/demo.text.txt); check numbers the prose quotes',
      '  page 1   - Signups rose to 6.4 per 1,000 visits.',
      '  page 2   - Removed line',
      '  page 1   + Signups rose to 4.6 per 1,000 visits.',
    ])
  })

  it('saves <out>/<stem>.text.txt and returns the snapshot it replaced', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-snapshot-'))
    const file = textSnapshotPath(path.join(dir, 'demo.canvas.tsx'), 'out')
    expect(file).toBe(path.join(dir, 'out', 'demo.text.txt'))
    expect(replaceTextSnapshot(file, textLines)).toBeUndefined()
    expect(replaceTextSnapshot(file, textLines.slice(1))).toEqual(textLines)
    expect(parseTextSnapshot(fs.readFileSync(file, 'utf8'))).toEqual(textLines.slice(1))
  })
})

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
    expect(parseTextSnapshot(serializeTextSnapshot({ lines: textLines }))).toEqual({ lines: textLines })
    expect(serializeTextSnapshot({ lines: textLines })).toBe('PAGE 1\nReport\nSignups rose to 4.6 per 1,000 visits.\nPAGE 2\nPro | 40 min\n')
    expect(parseTextSnapshot(serializeTextSnapshot({ lines: textLines, data: 'ab12' }))).toEqual({ lines: textLines, data: 'ab12' })
    expect(parseTextSnapshot('PAGE 1\nDATA ab12\n')).toEqual({ lines: [{ page: 1, text: 'DATA ab12' }] })
  })

  it('lists removed lines with their old page, then added lines, and marks changed words in edited lines', () => {
    const previous = [
      { page: 1, text: 'Report' },
      { page: 1, text: 'Signups rose to 6.4 per 1,000 visits.' },
      { page: 2, text: 'Removed line' },
      { page: 2, text: 'Pro | 40 min' },
    ]
    expect(formatTextChanges(diffTextLines(previous, textLines), 'out/demo.text.txt')).toEqual([
      'TEXT CHANGES since last check · -1 +0 ~1 lines (vs out/demo.text.txt); check numbers the prose quotes',
      '  page 1   ~ Signups rose to [6.4 → 4.6] per 1,000 visits.',
      '  page 2   - Removed line',
    ])
  })

  it('folds lines that changed only in spacing or separators', () => {
    const before = [{ page: 1, text: 'Pro | 40 min | 12' }, { page: 1, text: 'Team | 5 seats' }]
    const after = [{ page: 1, text: 'Pro · 40 min · 12' }, { page: 1, text: 'Team | 6 seats added' }]
    expect(formatTextChanges(diffTextLines(before, after), 'out/demo.text.txt')).toEqual([
      'TEXT CHANGES since last check · -0 +0 ~1 lines (vs out/demo.text.txt); check numbers the prose quotes',
      '  page 1   ~ Team | [5 → 6] seats [+added]',
      '  … 1 line changed only in spacing or separators (not listed)',
    ])
  })

  it('saves <out>/<stem>.text.txt and returns the snapshot it replaced', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-snapshot-'))
    const file = textSnapshotPath(path.join(dir, 'demo.canvas.tsx'), 'out')
    expect(file).toBe(path.join(dir, 'out', 'demo.text.txt'))
    expect(replaceTextSnapshot(file, { lines: textLines })).toBeUndefined()
    expect(replaceTextSnapshot(file, { lines: textLines.slice(1), data: 'ab12' })).toEqual({ lines: textLines })
    expect(parseTextSnapshot(fs.readFileSync(file, 'utf8'))).toEqual({ lines: textLines.slice(1), data: 'ab12' })
  })
})

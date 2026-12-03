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
    const both = { lines: textLines, data: 'ab12', imports: 'cd34' }
    expect(serializeTextSnapshot(both).startsWith('DATA ab12\nIMPORTS cd34\nPAGE 1\n')).toBe(true)
    expect(parseTextSnapshot(serializeTextSnapshot(both))).toEqual(both)
    expect(parseTextSnapshot('IMPORTS cd34\nPAGE 1\nx\n')).toEqual({ lines: [{ page: 1, text: 'x' }], imports: 'cd34' })
  })

  it('lists removed lines with their old page, then added lines, and marks changed words in edited lines', () => {
    const previous = [
      { page: 1, text: 'Report' },
      { page: 1, text: 'Signups rose to 6.4 per 1,000 visits.' },
      { page: 2, text: 'Removed line' },
      { page: 2, text: 'Pro | 40 min' },
    ]
    expect(formatTextChanges(diffTextLines(previous, textLines), 'out/demo.check.txt')).toEqual([
      'TEXT CHANGES · -1 +0 ~1 lines vs out/demo.check.txt: recheck prose that quotes them',
      '\tpage 1\t~ Signups rose to [6.4 → 4.6] per 1,000 visits.',
      '\tpage 2\t- Removed line',
    ])
  })

  it('folds lines that changed only in spacing or separators', () => {
    const before = [{ page: 1, text: 'Pro | 40 min | 12' }, { page: 1, text: 'Team | 5 seats' }]
    const after = [{ page: 1, text: 'Pro · 40 min · 12' }, { page: 1, text: 'Team | 6 seats added' }]
    expect(formatTextChanges(diffTextLines(before, after), 'out/demo.check.txt')).toEqual([
      'TEXT CHANGES · -0 +0 ~1 lines vs out/demo.check.txt: recheck prose that quotes them',
      '\tpage 1\t~ Team | [5 → 6] seats [+added]',
      '\t… 1 more with only spacing or separator changes',
    ])
  })

  it('folds a space added between glued words, even on a short line', () => {
    const before = [{ page: 1, text: 'Ann Lee↗' }, { page: 1, text: 'ready on32 of 59 days' }]
    const after = [{ page: 1, text: 'Ann Lee ↗' }, { page: 1, text: 'ready on 32 of 59 days' }]
    expect(formatTextChanges(diffTextLines(before, after), 'out/demo.check.txt')).toEqual([
      'TEXT CHANGES · none, 2 lines changed only in spacing or separators',
    ])
  })

  it('saves <out>/<stem>.check.txt and returns the snapshot it replaced', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-snapshot-'))
    const file = textSnapshotPath(path.join(dir, 'demo.canvas.tsx'), 'out')
    expect(file).toBe(path.join(dir, 'out', 'demo.check.txt'))
    expect(replaceTextSnapshot(file, { lines: textLines })).toBeUndefined()
    expect(replaceTextSnapshot(file, { lines: textLines.slice(1), data: 'ab12' })).toEqual({ lines: textLines })
    expect(parseTextSnapshot(fs.readFileSync(file, 'utf8'))).toEqual({ lines: textLines.slice(1), data: 'ab12' })
  })
})

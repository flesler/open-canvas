import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatProseNumbers, proseNumbers } from './proseNumbers.js'

function scan(source: string) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-prose-')), 'p.canvas.tsx')
  fs.writeFileSync(file, source)
  return proseNumbers(file)
}

describe('proseNumbers', () => {
  it('finds numbers typed into JSX text, prose props and template children', () => {
    const found = scan(`import data from './data/x.json'
export default () => (
  <div>
    <p>Opus found 81% fine against 80% here, from 1,196 rows at 1.5x speed.</p>
    <Callout title="Only 12 PRs moved" />
    <p>{\`About \${data.n} of 402\`}</p>
  </div>
)
`)
    expect(found.map(f => [f.line, f.numbers])).toEqual([[4, ['81%', '80%', '1,196', '1.5x']], [5, ['12']], [6, ['402']]])
  })

  it('skips single digits, years, dates, stats conventions, ids, links and CSS', () => {
    const found = scan(`export default () => (
  <div>
    <p>Step 2 of Part 3, shipped in 2025 on Dec 3 and Nov 16 to 29.</p>
    <p>Shares with 95% intervals; bold is p &lt; 0.05. See #4512, ABC-123, v12, 10:30, 3rd.</p>
    <a href="https://x.dev/pull/42">PR</a>
    <Grid columns="repeat(auto-fit, minmax(min(100%, 22rem), 1fr))" />
    <Stat value={42} />
  </div>
)
`)
    expect(found).toEqual([])
  })

  it('honors open-canvas-ignore on the line or the line above', () => {
    const found = scan(`export default () => (
  <div>
    {/* open-canvas-ignore */}
    <p>Capped at 15 PRs.</p>
    <p>Capped at 20 PRs.</p> {/* open-canvas-ignore */}
    <hr />
    <p>Capped at 30 PRs.</p>
  </div>
)
`)
    expect(found.map(f => f.numbers)).toEqual([['30']])
  })

  it('prints one line per source line with the numbers and a snippet', () => {
    const lines = formatProseNumbers([{ file: '/tmp/a.canvas.tsx', line: 4, col: 9, numbers: ['81%', '80%'], snippet: 'found 81% fine against 80% here' }], '/tmp')
    expect(lines).toEqual([
      'PROSE NUMBERS · data files changed; 2 numbers are typed into the text, recheck or read them from data',
      '\ta.canvas.tsx:4:9\t81%, 80%\t"found 81% fine against 80% here"',
      '\tignore: // open-canvas-ignore on the line above ({/* */} in JSX)',
    ])
    expect(formatProseNumbers([])).toEqual([])
  })
})

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathInPkg } from '../util/paths.js'
import checkCommand from './check.js'
import fixCommand from './fix.js'

const FIXTURES = pathInPkg('test', 'fix-fixtures')

export const FIX_CASES: { name: string; problems: RegExp[]; edits: number; fixed: string[] }[] = [
  { name: 'lint', problems: [/unneeded cast/, /already has a percent/], edits: 2, fixed: ['const rows = d.rows\n', "label: 'Done'"] },
  { name: 'value-labels', problems: [/line chart \(\S*x\.canvas\.tsx:5:\d+\): .* overlaps .*height ≥ \d+/], edits: 1, fixed: ['height={'] },
  { name: 'value-labels-default', problems: [/overlaps .*height ≥ \d+/], edits: 1, fixed: ['<LineChart height={'] },
  { name: 'bar-labels', problems: [/only 10 of 20 bar labels drawn, the rest skipped to fit: height ≥ 396/], edits: 1, fixed: ['height={396}'] },
  { name: 'dots', problems: [/dots .* apart smear together/], edits: 1, fixed: ['<Trend withDots={false}'] },
  { name: 'small-svg', problems: [/SMALL TEXT · 1 warning/, /fontSize ≥ 16/], edits: 2, fixed: ['fontSize={16}', 'fontSize: 16'] },
  { name: 'value-suffix-caption', problems: [/y-axis ticks cut off/, /valueSuffix to the caption/], edits: 1, fixed: ['median growth (MiB)'] },
  { name: 'value-suffix-insert', problems: [/y-axis ticks cut off/], edits: 2, fixed: ['Y-axis: values in MiB'] },
]

export function copyFixFixture(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `oc-fix-${name}-`))
  fs.cpSync(path.join(FIXTURES, name), dir, { recursive: true })
  return path.join(dir, 'x.canvas.tsx')
}

export const checkCanvas = (canvas: string) => checkCommand.run(checkCommand.input.parse({ canvas }))
export const fixCanvas = (canvas: string, stage = false) => fixCommand.run(fixCommand.input.parse({ canvas, stage }))
export const verdictLine = (text: string) => text.split('\n').at(-1)
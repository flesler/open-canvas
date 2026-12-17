/// <reference types="vitest" />

import path from 'node:path'
import { ensureChromium } from '../render/ensureChromium.js'

if (process.env.E2E === '1') {
  process.env.OPEN_CANVAS_OUTLINE_REACT_DEV = '0'
}
ensureChromium()
if (process.env.E2E === '1') {
  const { FIX_CASES } = await import('../commands/fixE2eHarness.js')
  const { default: checkCommand } = await import('../commands/check.js')
  const { runOutline } = await import('../outline/index.js')
  const { pathInPkg } = await import('../util/paths.js')
  const names = [...new Set([...FIX_CASES.map(c => c.name), 'manual'])]
  await Promise.all(names.map(async (name) => {
    const canvas = pathInPkg('test', 'fix-fixtures', name, 'x.canvas.tsx')
    const out = path.join(path.dirname(canvas), 'out')
    await runOutline(checkCommand.input.parse({ canvas, out }))
  }))
}
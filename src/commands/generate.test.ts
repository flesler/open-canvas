import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ExportTheme } from '../export/enums.js'
import { iconNodes } from '../icons/lucide.js'
import { pathInPkg } from '../util/paths.js'
import generateCommand from './generate.js'

/** Path `d` from Lucide's `clock` icon — only appears in html when `lucide-react` is bundled. */
const LUCIDE_CLOCK_PATH = iconNodes('clock').find(([tag]) => tag === 'path')?.[1].d ?? ''

describe('generate', () => {
  it('with --check rejects a broken canvas before artifacts', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-gen-check-'))
    const bad = path.join(dir, 'broken.canvas.tsx')
    fs.writeFileSync(
      bad,
      'import { Stack } from \'cursor/canvas\'\nexport default function Broken() { return <Stack> }\n',
    )
    await expect(
      generateCommand.run(
        generateCommand.input.parse({ canvas: bad, check: true, formats: ['html'] }),
      ),
    ).rejects.toThrow(/check --fast failed\nTYPES · /)
    expect(fs.existsSync(path.join(dir, 'out'))).toBe(false)
  })

  it('with --check accepts a valid canvas (cursor format)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-gen-check-ok-'))
    const canvas = path.join(dir, 'ok.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { Stack, Text } from 'cursor/canvas'
export default function Ok() {
  return <Stack><Text>ok</Text></Stack>
}
`,
    )
    const artifacts = await generateCommand.run(
      generateCommand.input.parse({ canvas, check: true, formats: ['cursor'], quiet: true }),
    )
    expect(artifacts.some(p => p.endsWith('.canvas.tsx'))).toBe(true)
  })
  it('inlines canvas state into html', async () => {
    if (!fs.existsSync(pathInPkg('dist', 'cli.js'))) {
      return
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-gen-'))
    const canvas = path.join(dir, 'label.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { Text, useCanvasState } from 'cursor/canvas'
export default function Label() {
  const [label] = useCanvasState('label', 'default-label')
  return <Text>{label}</Text>
}
`,
    )
    fs.writeFileSync(
      path.join(dir, 'label.canvas.data.json'),
      '{ "label": "from-sidecar" }\n',
    )
    await generateCommand.run(
      generateCommand.input.parse({
        canvas,
        formats: ['html'],
        theme: ExportTheme.Light,
      }),
    )
    const html = fs.readFileSync(path.join(dir, 'out', 'label.html'), 'utf8')
    expect(html).toContain('from-sidecar')
  }, 30_000)

  it('omits lucide-react from html when the canvas imports no icons', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-gen-lucide-'))
    const canvas = path.join(dir, 'plain.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { Stack, Text } from 'cursor/canvas'
export default function Plain() {
  return <Stack><Text>no icons</Text></Stack>
}
`,
    )
    await generateCommand.run(
      generateCommand.input.parse({ canvas, formats: ['html'], quiet: true }),
    )
    const html = fs.readFileSync(path.join(dir, 'out', 'plain.html'), 'utf8')
    expect(html).not.toContain(LUCIDE_CLOCK_PATH)
    expect(html).not.toContain('createLucideIcon')
  }, 30_000)

  it('bundles lucide-react into html only when the canvas imports icons', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-gen-lucide-icon-'))
    const canvas = path.join(dir, 'icon.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { Stack } from 'cursor/canvas'
import { Clock } from 'lucide-react'
export default function Icon() {
  return <Stack><Clock /></Stack>
}
`,
    )
    await generateCommand.run(
      generateCommand.input.parse({ canvas, formats: ['html'], quiet: true }),
    )
    expect(fs.readFileSync(path.join(dir, 'out', 'icon.html'), 'utf8')).toContain(LUCIDE_CLOCK_PATH)
  }, 30_000)

  it('bundles the shim /extend subpath into html', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-gen-extend-'))
    const canvas = path.join(dir, 'extend.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { toneHex } from '@flesler/cursor-canvas-web/extend'
import { Text } from 'cursor/canvas'
export default function Extend() {
  return <Text>tone-{toneHex.success}</Text>
}
`,
    )
    await generateCommand.run(
      generateCommand.input.parse({ canvas, formats: ['html'], quiet: true }),
    )
    expect(fs.readFileSync(path.join(dir, 'out', 'extend.html'), 'utf8')).toContain('tone-')
  }, 30_000)

  it('paginates fractional-height text without a blank page, and --page reproduces each page', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-gen-pages-'))
    const canvas = path.join(dir, 'pages.canvas.tsx')
    fs.writeFileSync(
      canvas,
      `import { H1, Stack, Text } from 'cursor/canvas'
export default function Pages() {
  return (
    <Stack gap={12}>
      <H1>Page one</H1>
      <Text>a</Text>
      <Text>b</Text>
      <div style={{ breakBefore: 'page' }} />
      <H1>Page two</H1>
      <Text>second</Text>
    </Stack>
  )
}
`,
    )
    const pdfHeights = (file: string) =>
      [...fs.readFileSync(file).toString('latin1').matchAll(/\/MediaBox\s*\[\s*[\d.]+\s+[\d.]+\s+[\d.]+\s+([\d.]+)\s*\]/g)]
        .map(m => Number(m[1]))
    const run = (name: string | undefined, page?: number | 'all') => generateCommand.run(
      generateCommand.input.parse({ canvas, formats: ['pdf'], name, page, quiet: true }),
    )
    try {
      await run('full')
      const full = pdfHeights(path.join(dir, 'out', 'full.pdf'))
      expect(full).toHaveLength(2)
      await run('p1', 1)
      expect(pdfHeights(path.join(dir, 'out', 'p1.pdf'))).toEqual([full[0]])
      const each = await run('each', 'all')
      expect(each.map(p => path.basename(p))).toEqual(['each-p1.pdf', 'each-p2.pdf'])
      expect(each.flatMap(pdfHeights)).toEqual(full)
      // Without --name a single page gets its own file instead of replacing the full export.
      const single = await run(undefined, 2)
      expect(single.map(p => path.basename(p))).toEqual(['pages-p2.pdf'])
      expect(fs.existsSync(path.join(dir, 'out', 'pages.pdf'))).toBe(false)
    } finally {
      vi.unstubAllEnvs()
    }
  }, 60_000)
})
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import openCanvas from './index.js'
import { pathInPkg, shimVendorDir } from './util/paths.js'

const bundledSkill = pathInPkg('src', 'vendor', 'skill-bundle', 'SKILL.md')

describe('index', () => {
  it('loads the published entry', async () => {
    expect(await openCanvas.check({ canvas: pathInPkg('example', 'showcase.canvas.tsx'), fast: true })).toEqual({ text: 'OK', errors: 0, warnings: 0 })
    expect(openCanvas.skill()).toBe(fs.readFileSync(bundledSkill, 'utf8'))
    expect(openCanvas.vendorPath()).toBe(path.resolve(shimVendorDir()))
  }, 30_000)
})
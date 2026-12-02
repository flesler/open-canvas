import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { pathInPkg, SHIM_EXTEND_SPEC, shimVendorDir, shimVerifyTypesPath, verifyTypeScriptPaths, viteResolveForCanvas } from './paths.js'

const SHOWCASE = pathInPkg('example', 'showcase.canvas.tsx')

describe('paths', () => {
  it('resolves bundled canvas packages from the open-canvas install', () => {
    const alias = viteResolveForCanvas(SHOWCASE).alias as Record<string, string>
    for (const spec of ['@mantine/core', '@mantine/hooks', '@mantine/charts', 'recharts', '@mantine/charts/styles.css']) {
      expect(fs.existsSync(alias[spec])).toBe(true)
    }
  })

  it('resolves the shim /extend subpath for verify and Vite', () => {
    const alias = viteResolveForCanvas(SHOWCASE).alias as Record<string, string>
    expect(fs.existsSync(alias[SHIM_EXTEND_SPEC])).toBe(true)
    expect(fs.existsSync(verifyTypeScriptPaths(SHOWCASE).paths[SHIM_EXTEND_SPEC][0])).toBe(true)
  })

  it('shimVendorDir contains canvas reference and SDK', () => {
    const vendor = path.resolve(shimVendorDir())
    expect(fs.existsSync(path.join(vendor, 'canvas', 'SKILL.md'))).toBe(true)
    expect(fs.existsSync(path.join(vendor, 'canvas-sdk', 'index.d.ts'))).toBe(true)
  })

  it('shimVerifyTypesPath resolves verify entry typings', () => {
    expect(fs.existsSync(shimVerifyTypesPath())).toBe(true)
  })
})
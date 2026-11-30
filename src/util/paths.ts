import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { pkgRoot } from '../pkg.js'

const require = createRequire(path.join(pkgRoot, 'package.json'))

export function pathInPkg(...segments: string[]): string {
  return path.join(pkgRoot, ...segments)
}

/** Bundled `references/outline.md` (also copied by `open-canvas skill <dir>`). */
export function outlineReferenceDocPath(): string {
  return pathInPkg('src', 'vendor', 'skill-bundle', 'references', 'outline.md')
}

/** `@flesler/cursor-canvas-web` install dir (hoisting-safe). */
export function cursorCanvasDir(): string {
  const entry = require.resolve('@flesler/cursor-canvas-web')
  return path.resolve(path.dirname(entry), '..')
}

/** `CURSOR_CANVAS_WEB_ROOT` points at a local shim checkout (runs its sources, not `dist`). */
function localShimRoot(): string | undefined {
  const root = process.env.CURSOR_CANVAS_WEB_ROOT
  return root ? path.resolve(root) : undefined
}

/** Shim package root (npm install or `CURSOR_CANVAS_WEB_ROOT`). */
function shimRoot(): string {
  return localShimRoot() ?? cursorCanvasDir()
}

/** Cursor `/canvas` reference + SDK `.d.ts` tree (`canvas/`, `canvas-sdk/`). */
export function shimVendorDir(): string {
  return path.join(shimRoot(), 'src', 'vendor')
}

/** Vendored Cursor `/canvas` skill. */
export function shimCanvasReferencePath(): string {
  return path.join(shimVendorDir(), 'canvas', 'SKILL.md')
}

/** Vendored `cursor/canvas` declarations. */
export function shimCanvasSdkDir(): string {
  return path.join(shimVendorDir(), 'canvas-sdk')
}

function typeRootsUpward(start: string): string[] {
  const roots: string[] = []
  let dir = start
  for (let depth = 0; depth < 6; depth++) {
    roots.push(path.join(dir, 'node_modules', '@types'))
    const parent = path.dirname(dir)
    if (parent === dir) {
      break
    }
    dir = parent
  }
  return roots
}

/** `cursor/canvas` typings: the shim's superset (SDK + `extra` props). */
export function canvasTypesPath(): string {
  return path.join(shimRoot(), 'src', 'superset', 'index.d.ts')
}

/** TypeScript `paths` / `typeRoots` for verify (canvas file may be anywhere). */
export function verifyTypeScriptPaths(_canvasPath: string): {
  baseUrl: string;
  typeRoots: string[];
  paths: Record<string, string[]>
} {
  const reactTypes = path.join(pkgRoot, 'node_modules', '@types', 'react')
  return {
    baseUrl: pkgRoot,
    typeRoots: typeRootsUpward(pkgRoot),
    paths: {
      'cursor/canvas': [canvasTypesPath()],
      react: [path.join(reactTypes, 'index.d.ts')],
      'react/jsx-runtime': [path.join(reactTypes, 'jsx-runtime.d.ts')],
      ...bundledImportMaps().verify,
    },
  }
}

/** Runtime entries for `cursor/canvas` and the shim host runtime. */
function shimSourceEntry(root: string): string {
  return path.join(root, 'src', 'shim', 'cursor-canvas.tsx')
}

function shimUsesSource(root: string): boolean {
  return fs.existsSync(shimSourceEntry(root))
}

function shimModulePaths(): { canvas: string; runtime: string; root: string } {
  const root = shimRoot()
  if (shimUsesSource(root)) {
    return {
      canvas: shimSourceEntry(root),
      runtime: path.join(root, 'src', 'runtime', 'index.tsx'),
      root,
    }
  }
  const cc = cursorCanvasDir()
  return {
    canvas: path.join(cc, 'dist', 'cursor-canvas.js'),
    runtime: path.join(cc, 'dist', 'runtime.js'),
    root: cc,
  }
}

/** Vite resolve when the canvas file is outside `src/shell`. */
export function viteResolveForCanvas(canvasPath: string) {
  const abs = path.resolve(canvasPath)
  const shim = shimModulePaths()
  const reactPkg = path.dirname(require.resolve('react/package.json'))
  const reactDomPkg = path.dirname(require.resolve('react-dom/package.json'))
  return {
    modules: [path.join(pkgRoot, 'node_modules'), 'node_modules'],
    alias: {
      react: reactPkg,
      'react-dom': reactDomPkg,
      'react/jsx-runtime': path.join(reactPkg, 'jsx-runtime.js'),
      'react-dom/client': path.join(reactDomPkg, 'client.js'),
      'react/jsx-dev-runtime': path.join(reactPkg, 'jsx-dev-runtime.js'),
      ...bundledImportMaps().vite,
      'cursor/canvas': shim.canvas,
      '@flesler/cursor-canvas-web/runtime': shim.runtime,
      '@open-canvas/user-canvas': abs,
    },
    fsAllow: [
      pkgRoot,
      path.dirname(abs),
      path.dirname(path.dirname(abs)),
      shim.root,
    ],
  }
}

/** Package root for a dependency of the open-canvas install. */
export function resolvePackageRoot(spec: string): string {
  let dir = path.dirname(require.resolve(spec))
  for (;;) {
    const metaPath = path.join(dir, 'package.json')
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { name?: string }
      if (meta.name === spec) {
        return dir
      }
    }
    const parent = path.dirname(dir)
    if (parent === dir) {
      throw new Error(`package root not found: ${spec}`)
    }
    dir = parent
  }
}

const bundledPackages = ['@mantine/core', '@mantine/hooks', '@mantine/charts', 'recharts']
const bundledStyles = ['@mantine/core/styles.css', '@mantine/charts/styles.css']

function bundledImportMaps(): { verify: Record<string, string[]>; vite: Record<string, string> } {
  const verify: Record<string, string[]> = {}
  const vite: Record<string, string> = {}
  for (const spec of bundledPackages) {
    const root = resolvePackageRoot(spec)
    const meta = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { types?: string }
    if (!meta.types) {
      throw new Error(`bundled package has no types: ${spec}`)
    }
    verify[spec] = [path.join(root, meta.types)]
    vite[spec] = root
  }
  for (const spec of bundledStyles) {
    const file = require.resolve(spec)
    verify[spec] = [file]
    vite[spec] = file
  }
  return { verify, vite }
}
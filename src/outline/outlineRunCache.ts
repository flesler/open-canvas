import { createHash } from 'node:crypto'
import fs from 'node:fs'
import type { CanvasStateSidecar } from '../canvas/stateSidecar.js'
import { canvasStateSidecarPath } from '../canvas/stateSidecar.js'
import type { DataImportSize } from '../export/viteConfig.js'
import type { StagedOutline } from '../render/index.js'
import { outlineReactDev } from './reactDev.js'

type FingerprintOpts = {
  theme?: 'light' | 'dark';
  brand?: 'cursor' | 'grok';
  title?: string;
  state?: string[];
  maxLines?: number;
  slack?: number;
  text?: boolean;
  selector?: string[];
  page?: number;
  width?: number;
  minHeight?: string | number | 'max';
  renderOptions?: string
}

export type OutlineRunCacheEntry = {
  fp: string;
  measure: StagedOutline;
  dataImports: DataImportSize[];
  htmlBytes: number
}

const runCache = new Map<string, OutlineRunCacheEntry>()

export function outlineRunCacheKey(buildDir: string): string {
  return buildDir
}

export function cachedOutlineRun(buildDir: string, fp: string): OutlineRunCacheEntry | undefined {
  const hit = runCache.get(outlineRunCacheKey(buildDir))
  if (!hit || hit.fp !== fp) {
    return undefined
  }
  return hit
}

export function rememberOutlineRun(buildDir: string, entry: OutlineRunCacheEntry): void {
  runCache.set(outlineRunCacheKey(buildDir), entry)
}

export function outlineBuildFingerprint(
  canvasPath: string,
  opts: FingerprintOpts,
  canvasState: CanvasStateSidecar,
  basePath: string | undefined,
): string {
  const h = createHash('sha256')
  const canvasStat = fs.statSync(canvasPath)
  h.update(canvasPath)
  h.update(String(canvasStat.mtimeMs))
  h.update(String(canvasStat.size))
  const sidecar = canvasStateSidecarPath(canvasPath)
  if (fs.existsSync(sidecar)) {
    const sidecarStat = fs.statSync(sidecar)
    h.update(sidecar)
    h.update(String(sidecarStat.mtimeMs))
    h.update(String(sidecarStat.size))
  }
  h.update(JSON.stringify(canvasState))
  h.update(opts.theme ?? 'light')
  h.update(opts.brand ?? 'cursor')
  h.update(opts.title ?? '')
  h.update(basePath ?? '')
  h.update(JSON.stringify({
    maxLines: opts.maxLines,
    slack: opts.slack,
    text: opts.text,
    selector: opts.selector,
    page: opts.page,
    width: opts.width,
    minHeight: opts.minHeight,
    renderOptions: opts.renderOptions,
  }))
  h.update(`reactDev:${outlineReactDev() ? 1 : 0} chartProbe:1`)
  return h.digest('hex')
}

export const forTests = {
  clear: () => runCache.clear(),
  fingerprint: outlineBuildFingerprint,
}
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { CanvasStateSidecar } from '../canvas/stateSidecar.js'
import { canvasStateSidecarPath } from '../canvas/stateSidecar.js'
import type { DataImportSize } from '../export/viteConfig.js'
import type { StagedOutline } from '../render/index.js'
import { outlineReactDev } from './reactDev.js'

export type OutlineRunCacheHit = {
  measure: StagedOutline;
  dataImports: DataImportSize[];
  htmlBytes: number
}

export function cachedOutlineRun(fp: string, canvasPath: string): OutlineRunCacheHit | undefined {
  const hit = runCache.get(fp)
  if (!hit) {
    return undefined
  }
  const abs = path.resolve(canvasPath)
  const measure = hit.canvasPath === abs ? hit.measure : remapMeasureSources(hit.measure, hit.canvasPath, abs)
  return { measure, dataImports: hit.dataImports, htmlBytes: hit.htmlBytes }
}

export function rememberOutlineRun(fp: string, canvasPath: string, entry: Omit<OutlineRunCacheEntry, 'canvasPath'>): void {
  runCache.set(fp, { canvasPath: path.resolve(canvasPath), ...entry })
}

export function outlineBuildFingerprint(
  canvasPath: string,
  opts: FingerprintOpts,
  canvasState: CanvasStateSidecar,
  basePath: string | undefined,
): string {
  const h = createHash('sha256')
  hashCanvasInputs(canvasPath, h)
  h.update(JSON.stringify(canvasState))
  h.update(opts.theme ?? 'light')
  h.update(opts.brand ?? 'cursor')
  h.update(opts.title ?? '')
  h.update(basePath ?? '')
  h.update(JSON.stringify({
    maxLines: opts.maxLines ?? DEFAULT_MAX_LINES,
    slack: opts.slack ?? DEFAULT_SLACK_PX,
    text: opts.text ?? false,
    selector: opts.selector ?? [],
    page: opts.page,
    width: opts.width ?? DEFAULT_WIDTH_PX,
    minHeight: opts.minHeight,
    renderOptions: opts.renderOptions,
  }))
  h.update(`reactDev:${outlineReactDev() ? 1 : 0} chartProbe:1`)
  return h.digest('hex')
}

const runCache = new Map<string, OutlineRunCacheEntry>()
const DEFAULT_MAX_LINES = 200
const DEFAULT_SLACK_PX = 80
const DEFAULT_WIDTH_PX = 1280
const DATA_SUFFIX = /\.(json|jsonl|csv|tsv|ya?ml|txt|md)$/i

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

type OutlineRunCacheEntry = {
  canvasPath: string;
  measure: StagedOutline;
  dataImports: DataImportSize[];
  htmlBytes: number
}

function remapMeasureSources(measure: StagedOutline, fromCanvas: string, toCanvas: string): StagedOutline {
  const map = (s?: string) => remapSrcRef(s, fromCanvas, toCanvas)
  return {
    ...measure,
    nodes: measure.nodes.map((n) => {
      if (!n.minFont) {
        return n
      }
      return { ...n, minFont: { ...n.minFont, src: map(n.minFont.src) } }
    }),
    text: {
      ...measure.text,
      overlaps: measure.text.overlaps.map(o => ({ ...o, src: map(o.src) })),
      clipped: measure.text.clipped.map(c => ({ ...c, src: map(c.src) })),
    },
    charts: measure.charts?.map(c => ({ ...c, src: map(c.src) })),
    contrast: measure.contrast?.map(c => ({ ...c, src: map(c.src) })),
  }
}

function remapSrcRef(src: string | undefined, fromCanvas: string, toCanvas: string): string | undefined {
  if (!src) {
    return undefined
  }
  const m = /^(.*):(\d+:\d+)$/.exec(src)
  if (!m) {
    return src
  }
  const from = path.resolve(fromCanvas)
  const to = path.resolve(toCanvas)
  if (path.resolve(m[1]) !== from) {
    return src
  }
  const rel = path.relative(process.cwd(), to)
  const file = rel && !rel.startsWith('..') ? rel : to
  return `${file}:${m[2]}`
}

function hashCanvasInputs(canvasPath: string, h: ReturnType<typeof createHash>): void {
  h.update(fs.readFileSync(canvasPath))
  const sidecar = canvasStateSidecarPath(canvasPath)
  if (fs.existsSync(sidecar)) {
    h.update(fs.readFileSync(sidecar))
  }
  const dir = path.dirname(canvasPath)
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name)
    if (name.startsWith('.') || !fs.statSync(file).isFile() || !DATA_SUFFIX.test(name)) {
      continue
    }
    h.update(name)
    h.update(fs.readFileSync(file))
  }
}
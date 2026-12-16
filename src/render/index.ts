import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import type { ConsoleMessage, Page } from 'playwright'
import { pathInPkg } from '../util/paths.js'
import { withChromiumPage } from './chromiumSession.js'
import { ensureChromium } from './ensureChromium.js'
import type { RenderOptions } from './options.js'
import { writeWovenAscii } from './ascii.js'
import { markdownEval, renderMarkdown } from './markdown.js'
import { CHART_PROBE, contrastEval, outlineEval, SMALL_TEXT_PX } from './outlineEval.js'
import type { CanvasOutline } from './outlineEval.js'
import type { InspectResult } from './inspectEval.js'

const require = createRequire(pathInPkg('package.json'))

/** Narrows what gets measured or exported: PDF page first, then selectors within it. */
export type Narrowing = {
  selectors?: string[];
  page?: number
}

export type RenderContext = Narrowing & {
  outDir: string;
  buildDir: string;
  stem: string;
  options: RenderOptions
}

export type ConsoleEntry = {
  type: 'error' | 'warning';
  text: string;
  count: number
}

export type StagedOutline = CanvasOutline & { console: ConsoleEntry[] }

export type RenderFormats = {
  png?: boolean;
  pdf?: boolean;
  jpg?: boolean;
  html?: boolean;
  /** Agent markdown from the rendered DOM plus chart probe data. */
  md?: boolean;
  ascii?: boolean
}

export type { CanvasOutline, ChartData, ContrastHit, MinFont, OutlineNode, SeriesStats, TextChecks, TextLine, LinkInfo } from './outlineEval.js'
export { SMALL_TEXT_PX } from './outlineEval.js'

export type StagedMeasureInput = Narrowing & {
  htmlPath: string;
  options: RenderOptions;
  minHeightPx?: number;
  uniformPageHeight?: boolean;
  maxNodes?: number;
  slackPx?: number;
  /** Also collect visible text per page (`outline --text`). */
  withText?: boolean
}

export type StagedInspectInput = Omit<Narrowing, 'selectors'> & {
  htmlPath: string;
  options: RenderOptions;
  minHeightPx?: number;
  uniformPageHeight?: boolean;
  inspect: string[]
}

export async function measureStagedInspect(input: StagedInspectInput): Promise<InspectResult> {
  if (!fs.existsSync(input.htmlPath)) {
    throw new Error(`HTML artifact missing: ${input.htmlPath}`)
  }
  if (!input.inspect.length) {
    throw new Error('--inspect requires a CSS selector')
  }
  return withChromiumPage(input.options.launch, input.options.page, async (page) => {
    const watch = watchPage(page)
    await loadCanvas(page, input.htmlPath, watch)
    await narrow(page, { page: input.page }, watch)
    await page.emulateMedia({ media: 'print' })
    const widthPx = input.options.page.viewport.width
    const layout = await page.evaluate(canvasPrintEval, {
      mode: 'layout' as const,
      widthPx,
      bodyPaddingFallback: 48,
      minHeightPx: input.minHeightPx,
      uniformPageHeight: input.uniformPageHeight,
    }) as PrintLayout
    const result = await runInspectEval(page, {
      selectors: input.inspect,
      bounds: layout.bounds,
      pageTopPadPx: layout.pageTopPadPx,
      widthPx,
    })
    if (!result.matches.length) {
      throw new Error(`selector not matched: ${input.inspect.join(', ')}`)
    }
    if (watch.errors.length) {
      throw new Error(watch.errors.join('\n'))
    }
    return result
  })
}

export async function measureStagedExport(input: StagedMeasureInput): Promise<StagedOutline> {
  if (!fs.existsSync(input.htmlPath)) {
    throw new Error(`HTML artifact missing: ${input.htmlPath}`)
  }
  return withChromiumPage(input.options.launch, input.options.page, async (page) => {
    const watch = watchPage(page)
    await loadCanvas(page, input.htmlPath, watch)
    await narrow(page, input, watch)
    await page.emulateMedia({ media: 'print' })
    const widthPx = input.options.page.viewport.width
    const layout = await page.evaluate(canvasPrintEval, {
      mode: 'layout' as const,
      widthPx,
      bodyPaddingFallback: 48,
      minHeightPx: input.minHeightPx,
      uniformPageHeight: input.uniformPageHeight,
    }) as PrintLayout
    const measured = await page.evaluate(outlineEval, {
      bounds: layout.bounds,
      pageTopPadPx: layout.pageTopPadPx,
      maxNodes: input.maxNodes ?? 400,
      slackPx: input.slackPx ?? 80,
      smallTextPx: SMALL_TEXT_PX,
      chartProbe: CHART_PROBE,
      withText: input.withText,
    })
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    const contrast = await page.evaluate(contrastEval, {
      bounds: layout.bounds,
      pageTopPadPx: layout.pageTopPadPx,
      smallTextPx: SMALL_TEXT_PX,
    })
    return {
      widthPx,
      scrollHeight: layout.scrollHeight,
      paginate: layout.paginate,
      pageHeightsPx: layout.pageHeightsPx,
      contentHeightsPx: layout.segmentHeightsPx,
      ...measured,
      contrast,
      console: await watch.console(),
    }
  })
}

type PrintLayout = {
  paginate: boolean;
  scrollHeight: number;
  sheetHeightPx: number;
  pageHeightsPx: number[];
  segmentHeightsPx: number[];
  bounds: number[];
  /** Chrome starts every page after a forced break below the body's top padding. */
  pageTopPadPx: number
}

export async function render(
  ctx: RenderContext,
  formats: RenderFormats,
): Promise<ConsoleEntry[]> {
  if (!formats.png && !formats.pdf && !formats.jpg && !formats.html && !formats.md && !formats.ascii) {
    return []
  }
  const html = htmlPath(ctx)
  if (!fs.existsSync(html)) {
    throw new Error(
      `HTML artifact missing: ${html} (run generate with html, png, pdf, or jpg)`,
    )
  }
  return withChromiumPage(ctx.options.launch, ctx.options.page, async (page) => {
    const watch = watchPage(page)
    await loadCanvas(page, html, watch)
    await narrow(page, ctx, watch)
    if (formats.png || formats.jpg || formats.ascii) {
      await fitViewportToContent(
        page,
        ctx.options.page.viewport.width,
        minHeightPx(ctx),
      )
    }
    const shot = {
      ...ctx.options.screenshot,
      fullPage: isNarrowed(ctx),
    }
    if (formats.html) {
      const out = path.join(ctx.outDir, `${ctx.stem}.html`)
      fs.writeFileSync(out, await page.content(), 'utf8')
    }
    let raster: Buffer | undefined
    if (formats.png || formats.ascii) {
      raster = await page.screenshot({ ...shot, type: 'png' })
      if (formats.png) {
        fs.writeFileSync(path.join(ctx.outDir, `${ctx.stem}.png`), raster)
      }
    }
    if (formats.jpg) {
      await page.screenshot({
        ...shot,
        path: path.join(ctx.outDir, `${ctx.stem}.jpg`),
        type: 'jpeg',
        quality: ctx.options.screenshot.quality ?? 90,
      })
    }
    if (formats.ascii) {
      if (raster === undefined) {
        raster = await page.screenshot({ ...shot, type: 'png' })
      }
      await writeWovenAscii(
        page,
        raster,
        path.join(ctx.outDir, `${ctx.stem}.ascii`),
        ctx.options.page.viewport.width,
      )
    }
    if (formats.pdf) {
      await writePdf(page, ctx, path.join(ctx.outDir, `${ctx.stem}.pdf`))
    }
    if (formats.md) {
      await writeMarkdown(page, ctx)
    }
    return await watch.console()
  })
}

/** PDF page count of a staged export (same breaks as `--page`). */
export async function countPages(ctx: RenderContext): Promise<number> {
  return withChromiumPage(ctx.options.launch, ctx.options.page, async (page) => {
    await loadCanvas(page, htmlPath(ctx), watchPage(page))
    return await isolatePageEval(page, 0)
  })
}

function minHeightPx(ctx: RenderContext): number | undefined {
  const { minHeight } = ctx.options.page
  return typeof minHeight === 'number' ? minHeight : undefined
}

async function fitViewportToContent(
  page: Page,
  width: number,
  minHeight?: number,
): Promise<void> {
  let height = await page.evaluate(() => {
    const root = document.getElementById('root')
    const doc = document.documentElement.scrollHeight
    const body = document.body?.scrollHeight ?? 0
    const rootH = root?.scrollHeight ?? 0
    return Math.ceil(Math.max(doc, body, rootH))
  })
  if (minHeight !== undefined) {
    height = Math.max(height, minHeight)
  }
  await page.setViewportSize({ width, height })
}

function canvasPrintEval(opts: {
  mode: 'layout' | 'pdf';
  widthPx: number;
  bodyPaddingFallback: number;
  minHeightPx?: number;
  uniformPageHeight?: boolean;
  namePages?: boolean
}) {
  function namePdfPages(pageHeightsPx: number[]): void {
    const breakTops: number[] = []
    const breakEls: HTMLElement[] = []
    for (const el of document.querySelectorAll('*')) {
      if (!(el instanceof HTMLElement)) {
        continue
      }
      const s = getComputedStyle(el)
      const isBreak =
        s.breakBefore === 'page'
        || s.breakAfter === 'page'
        || s.pageBreakBefore === 'always'
        || s.pageBreakAfter === 'always'
      if (!isBreak) {
        continue
      }
      breakEls.push(el)
      breakTops.push(Math.round(el.getBoundingClientRect().top + window.scrollY))
    }
    const sheetHeightPx = Math.max(...pageHeightsPx)
    const segmentOf = (el: Element) => {
      const top = Math.round(el.getBoundingClientRect().top + window.scrollY)
      return breakTops.filter(breakTop => breakTop <= top).length
    }
    const assign = (parent: Element) => {
      for (const child of Array.from(parent.children)) {
        if (!(child instanceof HTMLElement || child instanceof SVGElement)) {
          continue
        }
        const spansBreak = breakEls.some(mark => mark !== child && child.contains(mark))
        child.style.setProperty('page', `oc-page-${segmentOf(child)}`)
        if (spansBreak) {
          assign(child)
        }
      }
    }
    document.body.style.setProperty('page', 'oc-page-0')
    assign(document.body)
    const style = document.createElement('style')
    style.textContent = [
      `@page { size: ${opts.widthPx}px ${sheetHeightPx}px; margin: 0 }`,
      ...pageHeightsPx.map(
        (height, i) => `@page oc-page-${i} { size: ${opts.widthPx}px ${height}px; margin: 0 }`,
      ),
    ].join('\n')
    document.head.appendChild(style)
  }
  const { bodyPaddingFallback } = opts
  let padTop = bodyPaddingFallback / 2
  let padBottom = bodyPaddingFallback / 2
  if (document.body instanceof HTMLElement) {
    const pad = getComputedStyle(document.body)
    const top = parseFloat(pad.paddingTop)
    const bottom = parseFloat(pad.paddingBottom)
    padTop = Number.isNaN(top) ? padTop : top
    padBottom = Number.isNaN(bottom) ? padBottom : bottom
  }
  for (const el of document.querySelectorAll<HTMLElement>('[style]')) {
    if (el.style.minHeight.includes('vh')) {
      el.style.minHeight = '0'
    }
  }
  // Chrome quantizes page sizes and can lose ~0.5px, enough to push the last line onto a blank page.
  const fitPx = (px: number) => Math.ceil(px) + 1
  const scrollHeight = Math.ceil(document.documentElement.getBoundingClientRect().height)
  const breakTops: number[] = []
  for (const el of document.querySelectorAll('*')) {
    if (!(el instanceof HTMLElement)) {
      continue
    }
    const s = getComputedStyle(el)
    if (
      s.breakBefore === 'page'
      || s.breakAfter === 'page'
      || s.pageBreakBefore === 'always'
      || s.pageBreakAfter === 'always'
    ) {
      breakTops.push(el.getBoundingClientRect().top + window.scrollY)
    }
  }
  const paginate = breakTops.length > 0
  const floor = opts.minHeightPx ?? 0
  const segmentHeightsPx: number[] = []
  let bounds: number[]
  let pageHeightsPx: number[] = []
  if (!paginate) {
    segmentHeightsPx.push(fitPx(scrollHeight))
    pageHeightsPx.push(Math.max(floor, fitPx(scrollHeight)))
    bounds = [0, scrollHeight]
  } else {
    breakTops.sort((a, b) => a - b)
    const endMarker = document.createElement('div')
    document.body.appendChild(endMarker)
    const contentBottom = endMarker.getBoundingClientRect().top + window.scrollY + padBottom
    endMarker.remove()
    bounds = [0, ...breakTops, Math.min(scrollHeight, contentBottom)]
    const pageCount = bounds.length - 1
    for (let i = 0; i < pageCount; i++) {
      const seg = bounds[i + 1] - bounds[i]
      const isFirst = i === 0
      const isLast = i === pageCount - 1
      let extraPad = padTop + padBottom
      if (isFirst) {
        extraPad = padBottom
      } else if (isLast) {
        extraPad = padTop
      }
      segmentHeightsPx.push(fitPx(seg + extraPad))
      pageHeightsPx.push(Math.max(floor, fitPx(seg + extraPad)))
    }
  }
  if (opts.uniformPageHeight && pageHeightsPx.length) {
    const uniform = Math.max(...pageHeightsPx)
    pageHeightsPx = pageHeightsPx.map(() => uniform)
  }
  const sheetHeightPx = Math.max(...pageHeightsPx)
  if (opts.mode === 'pdf' && opts.namePages) {
    if (paginate) {
      namePdfPages(pageHeightsPx)
    } else {
      const style = document.createElement('style')
      style.textContent = `@page { size: ${opts.widthPx}px ${sheetHeightPx}px; margin: 0 }`
      document.head.appendChild(style)
    }
  }
  return { paginate, scrollHeight, sheetHeightPx, pageHeightsPx, segmentHeightsPx, bounds, pageTopPadPx: padTop }
}

async function writeMarkdown(page: Page, ctx: RenderContext): Promise<void> {
  await page.emulateMedia({ media: 'print' })
  const widthPx = ctx.options.page.viewport.width
  const layout = await page.evaluate(canvasPrintEval, {
    mode: 'layout' as const,
    widthPx,
    bodyPaddingFallback: 48,
    minHeightPx: minHeightPx(ctx),
  }) as PrintLayout
  const pieces = await page.evaluate(markdownEval, {
    bounds: layout.bounds,
    pageTopPadPx: layout.pageTopPadPx,
    chartProbe: CHART_PROBE,
  })
  fs.writeFileSync(path.join(ctx.outDir, `${ctx.stem}.md`), renderMarkdown(pieces))
}

/** Count pages in a PDF buffer (reads the root Pages /Count). */
export function pdfPageCount(buf: Buffer): number {
  const match = buf.toString('latin1').match(/\/Count\s+(\d+)/)
  if (!match) {
    throw new Error('PDF page count not found')
  }
  return Number(match[1])
}

async function writePdf(
  page: Page,
  ctx: RenderContext,
  outPath: string,
): Promise<void> {
  const widthPx = ctx.options.page.viewport.width
  await page.emulateMedia({ media: 'print' })
  const pdf = { ...ctx.options.pdf }
  const uniform = ctx.options.page.minHeight === 'max'
  const namePages = !uniform && !pdf.width && !pdf.height && !pdf.format
  const layout = await page.evaluate(canvasPrintEval, {
    mode: 'pdf' as const,
    widthPx,
    bodyPaddingFallback: 48,
    minHeightPx: minHeightPx(ctx),
    namePages,
  }) as PrintLayout
  if (namePages) {
    pdf.preferCSSPageSize = true
  } else {
    if (!pdf.width) {
      pdf.width = `${widthPx}px`
    }
    if (!pdf.height) {
      pdf.height = `${layout.sheetHeightPx}px`
    }
  }
  await page.pdf({ ...pdf, path: outPath })
}

function htmlPath(ctx: RenderContext): string {
  return path.join(ctx.buildDir, 'index.html')
}

type PageWatch = {
  errors: string[];
  console: () => Promise<ConsoleEntry[]>;
  /** Drops later messages matching `re`, e.g. warnings caused by hiding nodes on purpose. */
  mute: (re: RegExp) => void
}

/** Recharts `ResponsiveContainer` warns when a chart is hidden with `display: none`. */
const HIDDEN_CHART_WARNING = /of chart should be greater than 0/

function watchPage(page: Page): PageWatch {
  const errors: string[] = []
  const pending: Promise<{ type: ConsoleEntry['type']; text: string; muted: boolean }>[] = []
  let muted: RegExp | undefined
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', (msg) => {
    const type = msg.type()
    if (type === 'error' || type === 'warning') {
      const re = muted
      pending.push(consoleText(msg).then(text => ({ type, text, muted: Boolean(re?.test(text)) })))
    }
  })
  return {
    errors,
    mute: (re) => {
      muted = re
    },
    console: async () => {
      const counts = new Map<string, ConsoleEntry>()
      for (const { type, text, muted } of await Promise.all(pending)) {
        if (muted) {
          continue
        }
        const key = `${type}\n${text}`
        const entry = counts.get(key)
        if (entry) {
          entry.count++
        } else {
          counts.set(key, { type, text, count: 1 })
        }
      }
      return [...counts.values()]
    },
  }
}

const CONSOLE_TEXT_MAX = 240

/** Applies `%s`-style substitutions (React dev warnings) and keeps the first line. */
async function consoleText(msg: ConsoleMessage): Promise<string> {
  const args = await Promise.all(
    msg.args().map(arg => arg.jsonValue().catch(() => undefined) as Promise<unknown>),
  )
  let text = msg.text()
  if (typeof args[0] === 'string') {
    const rest = args.slice(1)
    text = args[0].replace(/%[sdifoOc]/g, () => (rest.length ? String(rest.shift()) : ''))
  }
  const line = text.trim().split('\n')[0]
  return line.length > CONSOLE_TEXT_MAX ? `${line.slice(0, CONSOLE_TEXT_MAX - 1)}…` : line
}

async function loadCanvas(page: Page, htmlFile: string, watch: PageWatch): Promise<void> {
  await page.goto(`file://${htmlFile}`, { waitUntil: 'networkidle' })
  await page.waitForFunction(
    () => (document.getElementById('root')?.childElementCount ?? 0) > 0,
    { timeout: 15_000 },
  )
  if (watch.errors.length) {
    throw new Error(watch.errors.join('\n'))
  }
}

export function isNarrowed(n: Narrowing): boolean {
  return Boolean(n.selectors?.length || n.page)
}

/** Single entry point for `--page` and `--selector`, shared by outline and every export format. */
async function narrow(page: Page, n: Narrowing, watch?: PageWatch): Promise<void> {
  if (isNarrowed(n)) {
    watch?.mute(HIDDEN_CHART_WARNING)
  }
  if (n.page) {
    await isolatePage(page, n.page)
  }
  if (n.selectors?.length) {
    await isolateSelectors(page, n.selectors)
  }
}

const OFF_PAGE_ATTR = 'data-oc-off-page'

/** Hides everything outside PDF page `n` (1-based, same breaks as the PDF) and drops the breaks. */
async function isolatePage(page: Page, n: number): Promise<void> {
  const pageCount = await isolatePageEval(page, n)
  if (n > pageCount) {
    throw new Error(`--page ${n} out of range: canvas has ${pageCount} page${pageCount === 1 ? '' : 's'}`)
  }
}

/** Returns the page count; hides everything outside page `n` only when `n` is in range. */
async function isolatePageEval(page: Page, n: number): Promise<number> {
  await page.emulateMedia({ media: 'print' })
  const pageCount = await page.evaluate(({ n, attr }) => {
    const isBreak = (el: HTMLElement) => {
      const s = getComputedStyle(el)
      return s.breakBefore === 'page'
        || s.breakAfter === 'page'
        || s.pageBreakBefore === 'always'
        || s.pageBreakAfter === 'always'
    }
    const topOf = (el: Element) => Math.round(el.getBoundingClientRect().top + window.scrollY)
    const breakEls = Array.from(document.querySelectorAll('*'))
      .filter((el): el is HTMLElement => el instanceof HTMLElement && isBreak(el))
    const breakTops = breakEls.map(topOf)
    const total = breakEls.length + 1
    if (n < 1 || n > total) {
      return total
    }
    const segmentOf = (el: Element) => breakTops.filter(top => top <= topOf(el)).length
    const off: (HTMLElement | SVGElement)[] = []
    const assign = (parent: Element) => {
      for (const child of Array.from(parent.children)) {
        if (!(child instanceof HTMLElement || child instanceof SVGElement)) {
          continue
        }
        if (breakEls.some(mark => mark !== child && child.contains(mark))) {
          assign(child)
        } else if (segmentOf(child) !== n - 1) {
          off.push(child)
        }
      }
    }
    assign(document.body)
    // The next page's break stays as an empty spacer so the gap before it still ends this page.
    const endTop = [...breakTops].sort((a, b) => a - b)[n - 1]
    const nextBreaks = breakEls.filter(el => topOf(el) === endTop)
    for (const el of nextBreaks.filter(el => !nextBreaks.some(outer => outer !== el && outer.contains(el)))) {
      const spacer = document.createElement('div')
      spacer.style.cssText = 'height:0;margin:0;padding:0;border:0'
      el.before(spacer)
    }
    for (const el of off) {
      el.setAttribute(attr, '')
      el.style.setProperty('display', 'none', 'important')
    }
    for (const el of breakEls) {
      for (const prop of ['break-before', 'break-after', 'page-break-before', 'page-break-after']) {
        el.style.setProperty(prop, 'auto', 'important')
      }
    }
    return total
  }, { n, attr: OFF_PAGE_ATTR })
  await page.emulateMedia({ media: null })
  return pageCount
}

async function isolateSelectors(
  page: Page,
  selectors: string[],
): Promise<void> {
  const found = await page.evaluate(({ sels, offAttr }) => {
    const seen = new Set<Element>()
    const nodes: Element[] = []
    // A shape alone does not render outside its <svg>, so a match inside one exports the outermost <svg>.
    const exportable = (el: Element): Element | null => {
      if (el instanceof HTMLElement) {
        return el
      }
      if (!(el instanceof SVGElement)) {
        return null
      }
      let svg = el instanceof SVGSVGElement ? el : el.ownerSVGElement
      while (svg?.ownerSVGElement) {
        svg = svg.ownerSVGElement
      }
      return svg
    }
    for (const sel of sels) {
      for (const match of document.querySelectorAll(sel)) {
        const el = exportable(match)
        if (el && !seen.has(el) && !el.closest(`[${offAttr}]`)) {
          seen.add(el)
          nodes.push(el)
        }
      }
    }
    if (nodes.length === 0) {
      return false
    }
    nodes.sort((a, b) => {
      const pos = a.compareDocumentPosition(b)
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
        return -1
      }
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
        return 1
      }
      return 0
    })
    // Mantine renders its CSS variables in a <style> inside the React tree; keep it when body is replaced.
    for (const sheet of document.body.querySelectorAll('style, link[rel="stylesheet"]')) {
      if (!nodes.some(n => n.contains(sheet))) {
        document.head.appendChild(sheet)
      }
    }
    for (const node of nodes) {
      node.remove()
    }
    const root = document.createElement('div')
    root.style.display = 'flex'
    root.style.flexDirection = 'column'
    root.style.gap = '16px'
    for (const node of nodes) {
      root.appendChild(node)
    }
    document.body.replaceChildren(root)
    document.body.style.margin = '0'
    document.body.style.padding = '16px'
    document.body.style.boxSizing = 'border-box'
    document.documentElement.style.height = 'auto'
    return true
  }, { sels: selectors, offAttr: OFF_PAGE_ATTR })
  if (!found) {
    throw new Error(`selector not matched: ${selectors.join(', ')}`)
  }
}

export const forTests = {
  ensureChromium,
  isolatePageEval,
  isolateSelectors,
  narrow,
  watchPage,
  writePdf,
  runInspectEval,
}

const INSPECT_LOADED = '__ocInspectEvalLoaded'

let inspectBundleJs: string | undefined
let inspectBundlePromise: Promise<string> | undefined

async function runInspectEval(
  page: Page,
  opts: { selectors: string[]; bounds: number[]; pageTopPadPx: number; widthPx: number },
): Promise<InspectResult> {
  const loaded = await page.evaluate(flag => Boolean((globalThis as Record<string, unknown>)[flag]), INSPECT_LOADED)
  if (!loaded) {
    await page.addScriptTag({ content: await loadInspectBrowserBundle() })
    await page.evaluate((flag) => {
      (globalThis as Record<string, unknown>)[flag] = true
    }, INSPECT_LOADED)
  }
  return page.evaluate(async (input) => {
    const fn = (globalThis as typeof globalThis & { __ocInspectEval?: (o: typeof input) => Promise<InspectResult> }).__ocInspectEval
    if (!fn) {
      throw new Error('inspect eval bundle missing')
    }
    return await fn(input)
  }, opts)
}

function loadInspectBrowserBundle(): Promise<string> {
  if (inspectBundleJs) {
    return Promise.resolve(inspectBundleJs)
  }
  if (!inspectBundlePromise) {
    inspectBundlePromise = readOrBuildInspectBrowserBundle()
  }
  return inspectBundlePromise
}

async function readOrBuildInspectBrowserBundle(): Promise<string> {
  const outFile = pathInPkg('dist', 'inspectEval.browser.js')
  if (!fs.existsSync(outFile)) {
    const { writeInspectBrowserBundle } = await import('./buildInspectBundle.js')
    await writeInspectBrowserBundle(path.dirname(outFile))
  }
  inspectBundleJs = fs.readFileSync(outFile, 'utf8')
  return inspectBundleJs
}
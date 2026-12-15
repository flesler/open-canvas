export type InspectMatch = {
  selector: string;
  label: string;
  src?: string;
  /** Same number for matches that share a parent element. */
  parent?: number;
  box: InspectBox;
  text?: {
    font: string;
    renderedFamily?: string;
    sizePx: number;
    weight: string;
    lineHeight: string;
    letterSpacing: string;
    lines: InspectTextLine[];
    extraLines?: number
  };
  svg?: {
    viewBox: string;
    scale: number;
    union: InspectInkRect;
    first?: InspectInkRect;
    largest?: InspectInkRect
  };
  color?: { fg: string; bg: string; ratio: number }
}

export type InspectResult = {
  widthPx: number;
  contentLeft: number;
  matches: InspectMatch[];
  omitted: number;
  pairs: InspectPairDelta[]
}

/** In-page measurements. Node loads the vite-built IIFE (`dist/inspectEval.browser.js`, see `buildInspectBundle.ts`). */
export async function inspectEval(opts: {
  selectors: string[];
  bounds: number[];
  pageTopPadPx: number;
  widthPx: number
}): Promise<InspectResult> {
  if (document.fonts?.ready) {
    await document.fonts.ready
  }
  const { selectors, bounds, pageTopPadPx, widthPx } = opts
  const host = document.getElementById('root') ?? document.body
  const contentLeft = host.getBoundingClientRect().left
  const { place, pageTop } = pagePlace(bounds, pageTopPadPx)
  const offAttr = 'data-oc-off-page'

  const measureCanvas = document.createElement('canvas')
  const measureCtx = measureCanvas.getContext('2d')

  const seen = new Set<Element>()
  const picked: { el: Element; selector: string }[] = []
  for (const sel of selectors) {
    let matches: Element[]
    try {
      matches = [...document.querySelectorAll(sel)]
    } catch {
      matches = []
    }
    for (const el of matches) {
      if (!(el instanceof Element) || seen.has(el) || el.closest(`[${offAttr}]`)) {
        continue
      }
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height || hidden(el)) {
        continue
      }
      seen.add(el)
      picked.push({ el, selector: sel })
    }
  }
  const omitted = Math.max(0, picked.length - INSPECT_MAX)
  const elements = picked.slice(0, INSPECT_MAX)

  const labelOf = (el: Element): string => {
    if (el instanceof SVGSVGElement) {
      const title = el.getAttribute('aria-label') || el.querySelector(':scope > title')?.textContent
      return title ? `svg "${clean(title)}"` : 'svg'
    }
    if (el instanceof HTMLElement) {
      const tag = el.tagName.toLowerCase()
      if (/^h[1-6]$/.test(tag)) {
        return `${tag} "${clean(el.innerText)}"`
      }
      if (tag === 'button' || tag === 'a') {
        return `${tag} "${clean(el.innerText)}"`
      }
      const id = el.id ? `#${el.id}` : ''
      const text = clean(el.innerText, 40)
      return text ? `${tag}${id} "${text}"` : `${tag}${id}`
    }
    return el.tagName.toLowerCase()
  }

  const parseBoxSides = (s: string): [number, number, number, number] => {
    const parts = s.split(/\s+/).map(p => parseFloat(p) || 0)
    if (parts.length === 1) {
      return [parts[0], parts[0], parts[0], parts[0]]
    }
    if (parts.length === 2) {
      return [parts[0], parts[1], parts[0], parts[1]]
    }
    if (parts.length === 3) {
      return [parts[0], parts[1], parts[2], parts[1]]
    }
    return [parts[0], parts[1], parts[2], parts[3]]
  }

  const pageCoords = (r: DOMRect) => {
    const pt = pageTop(r)
    return {
      top: round1(pt),
      left: round1(r.left - contentLeft),
      right: round1(r.right - contentLeft),
      bottom: round1(pt + r.height),
      width: round1(r.width),
      height: round1(r.height),
    }
  }

  const rectInk = (r: DOMRect) => {
    const c = pageCoords(r)
    return { top: c.top, left: c.left, right: c.right, bottom: c.bottom }
  }

  const mergeRects = (rects: InspectInkRect[]): InspectInkRect | undefined => {
    if (!rects.length) {
      return undefined
    }
    let top = Infinity
    let left = Infinity
    let right = -Infinity
    let bottom = -Infinity
    for (const r of rects) {
      top = Math.min(top, r.top)
      left = Math.min(left, r.left)
      right = Math.max(right, r.right)
      bottom = Math.max(bottom, r.bottom)
    }
    return { top: round1(top), left: round1(left), right: round1(right), bottom: round1(bottom) }
  }

  const vpToPageY = (y: number) => pageTop({ top: y, bottom: y, left: 0, right: 0, width: 0, height: 0, x: 0, y } as DOMRect)

  const lineMetrics = (
    text: string,
    font: string,
    lineRect: DOMRect,
    lineHeightPx: number,
    fontSizePx: number,
  ): InspectTextLine => {
    const lineTop = vpToPageY(lineRect.top)
    const lineBottom = vpToPageY(lineRect.bottom)
    if (!measureCtx || !text.trim()) {
      return {
        lineTop: round1(lineTop),
        lineBottom: round1(lineBottom),
        capTop: round1(lineTop),
        xHeightTop: round1(lineTop),
        baseline: round1(lineBottom),
        descenderBottom: round1(lineBottom),
      }
    }
    measureCtx.font = font
    const m = measureCtx.measureText(text)
    const ascent = m.fontBoundingBoxAscent ?? fontSizePx * 0.88
    const descent = m.fontBoundingBoxDescent ?? fontSizePx * 0.12
    const capChar = text.trim().match(/\p{Lu}/u)?.[0] ?? text.trim().charAt(0) ?? 'M'
    const cap = measureCtx.measureText(capChar).actualBoundingBoxAscent ?? m.actualBoundingBoxAscent ?? ascent * 0.72
    const xAsc = (m as TextMetrics & { emHeightAscent?: number }).emHeightAscent ?? cap * 0.82
    const leading = Math.max(0, lineHeightPx - (ascent + descent))
    const baselineVp = lineRect.top + leading / 2 + ascent
    const base = vpToPageY(baselineVp)
    const capTop = vpToPageY(baselineVp - cap)
    const xHeightTop = vpToPageY(baselineVp - xAsc)
    const descenderBottom = vpToPageY(baselineVp + (m.actualBoundingBoxDescent ?? descent))
    return {
      lineTop: round1(lineTop),
      lineBottom: round1(lineBottom),
      capTop: round1(capTop),
      xHeightTop: round1(xHeightTop),
      baseline: round1(base),
      descenderBottom: round1(descenderBottom),
    }
  }

  const detectRenderedFamily = (sample: string, font: string): string | undefined => {
    if (!measureCtx) {
      return undefined
    }
    const families = font.match(/,\s*([^,]+)$/)?.[1]?.trim()
    const primary = font.match(/^\d[\w.]+\s+[\d.]+\w*px\s+([^,]+)/)?.[1]?.trim()
    if (!primary) {
      return undefined
    }
    measureCtx.font = font
    const w = measureCtx.measureText(sample).width
    measureCtx.font = font.replace(primary, 'monospace')
    const mono = measureCtx.measureText(sample).width
    if (Math.abs(w - mono) < 0.01) {
      return families ?? primary
    }
    measureCtx.font = font.replace(primary, 'serif')
    const serif = measureCtx.measureText(sample).width
    return Math.abs(w - serif) < 0.01 ? 'serif fallback' : primary.replace(/^["']|["']$/g, '')
  }

  const textLinesOf = (el: HTMLElement) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0)
    const lines: { rect: DOMRect; text: string }[] = []
    for (const rect of rects) {
      let chunk = ''
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n as Text
        if (!t.textContent?.trim()) {
          continue
        }
        const tr = document.createRange()
        tr.selectNodeContents(t)
        const tops = [...tr.getClientRects()].map(x => x.top)
        if (tops.some(tTop => Math.abs(tTop - rect.top) < 2)) {
          chunk += t.textContent
        }
      }
      lines.push({ rect, text: chunk.trim() || el.innerText.trim() })
    }
    if (!lines.length) {
      const r = el.getBoundingClientRect()
      lines.push({ rect: r, text: el.innerText.trim() })
    }
    const cs = getComputedStyle(el)
    const font = cs.font
    const fontSizePx = parseFloat(cs.fontSize)
    const lineHeightPx = Number.isNaN(parseFloat(cs.lineHeight))
      ? fontSizePx * 1.2
      : cs.lineHeight.endsWith('px')
        ? parseFloat(cs.lineHeight)
        : fontSizePx * parseFloat(cs.lineHeight)
    const renderedFamily = detectRenderedFamily(el.innerText.slice(0, 40) || 'Mg', font)
    const mapped = lines.slice(0, LINE_CAP).map(({ rect, text }) => lineMetrics(text, font, rect, lineHeightPx, fontSizePx))
    return {
      font,
      ...(renderedFamily ? { renderedFamily } : {}),
      sizePx: round1(parseFloat(cs.fontSize)),
      weight: cs.fontWeight,
      lineHeight: cs.lineHeight,
      letterSpacing: cs.letterSpacing,
      lines: mapped,
      extraLines: Math.max(0, lines.length - LINE_CAP),
    }
  }

  const svgInkOf = (svg: SVGSVGElement) => {
    const vb = svg.viewBox?.baseVal
    const drawn = svg.getBoundingClientRect()
    const scale = vb && vb.width > 0 && drawn.width > 0 ? drawn.width / vb.width : 1
    const shapes = [...svg.querySelectorAll(PAINTED_SHAPE)].filter((shape) => {
      if (hidden(shape)) {
        return false
      }
      if (shape instanceof SVGTextElement) {
        return Boolean(clean(svgTextOf(shape)))
      }
      const s = getComputedStyle(shape)
      const fill = s.fill
      const stroke = s.stroke
      const filled = fill && fill !== 'none' && parseFloat(s.fillOpacity) > 0
      const stroked = stroke && stroke !== 'none' && parseFloat(s.strokeOpacity) > 0 && parseFloat(s.strokeWidth) > 0
      return filled || stroked
    })
    const rects = shapes.map(s => rectInk(s.getBoundingClientRect()))
    const union = mergeRects(rects)
    const first = rects[0]
    let largest = rects[0]
    for (const r of rects) {
      const h = r.bottom - r.top
      const lh = largest.bottom - largest.top
      if (h > lh) {
        largest = r
      }
    }
    return {
      viewBox: vb ? `${vb.x} ${vb.y} ${vb.width} ${vb.height}` : 'none',
      scale: round1(scale),
      union: union ?? rectInk(drawn),
      ...(first && (first.top !== largest.top || first.bottom !== largest.bottom) ? { first, largest } : {}),
    }
  }

  const boxOf = (el: Element): InspectBox => {
    const r = el.getBoundingClientRect()
    const { page } = place(r)
    const pc = pageCoords(r)
    const parent = el.parentElement
    let parentDx = 0
    let parentDy = 0
    if (parent) {
      const pr = parent.getBoundingClientRect()
      const ps = getComputedStyle(parent)
      const [pt, , , pl] = parseBoxSides(ps.padding)
      parentDx = round1(r.left - (pr.left + pl))
      parentDy = round1(r.top - (pr.top + pt))
    }
    const cs = getComputedStyle(el)
    const pad = `${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`
    const mar = `${cs.marginTop} ${cs.marginRight} ${cs.marginBottom} ${cs.marginLeft}`
    return {
      page,
      top: pc.top,
      left: pc.left,
      width: pc.width,
      height: pc.height,
      parentDx,
      parentDy,
      padding: pad,
      margin: mar,
    }
  }

  const colorOf = (el: Element) => {
    const fg = el instanceof SVGSVGElement
      ? svgForeground(el)
      : (textForeground(el) ?? solidFill(el))
    const bg = solidBackground(el)
    if (!fg || !bg) {
      return undefined
    }
    return { fg, bg, ratio: round1(ratioOf(fg, bg)) }
  }

  const parents: Element[] = []
  const parentOf = (el: Element): number => {
    const p = el.parentElement ?? el
    let i = parents.indexOf(p)
    if (i < 0) {
      parents.push(p)
      i = parents.length - 1
    }
    return i
  }

  const matches: InspectMatch[] = elements.map(({ el, selector }) => {
    const base: InspectMatch = {
      selector,
      label: labelOf(el),
      ...(srcOf(el) ? { src: srcOf(el) } : {}),
      parent: parentOf(el),
      box: boxOf(el),
    }
    if (el instanceof SVGSVGElement) {
      base.svg = svgInkOf(el)
    } else if (el instanceof HTMLElement && clean(el.innerText)) {
      const t = textLinesOf(el)
      base.text = {
        font: t.font,
        ...(t.renderedFamily ? { renderedFamily: t.renderedFamily } : {}),
        sizePx: t.sizePx,
        weight: t.weight,
        lineHeight: t.lineHeight,
        letterSpacing: t.letterSpacing,
        lines: t.lines,
        ...(t.extraLines ? { extraLines: t.extraLines } : {}),
      }
    }
    const c = colorOf(el)
    if (c) {
      base.color = c
    }
    return base
  })

  type EdgeSet = {
    top: number;
    capTop?: number;
    baseline?: number;
    bottom: number;
    left: number;
    right: number
  }

  const edgesOf = (m: InspectMatch): EdgeSet => {
    const line = m.text?.lines[0]
    const shape = m.svg?.largest ?? m.svg?.first ?? m.svg?.union
    const top = line?.lineTop ?? shape?.top ?? m.box.top
    const bottom = line?.lineBottom ?? shape?.bottom ?? m.box.top + m.box.height
    const left = shape?.left ?? m.box.left
    const right = shape?.right ?? m.box.left + m.box.width
    const capTop = line?.capTop ?? shape?.top
    const baseline = line?.baseline ?? shape?.bottom
    return {
      top,
      ...(capTop !== undefined ? { capTop } : {}),
      ...(baseline !== undefined ? { baseline } : {}),
      bottom,
      left,
      right,
    }
  }

  const pairs: InspectPairDelta[] = []
  if (matches.length >= 2) {
    const first = matches[0]
    const ea = edgesOf(first)
    const aName = first.label
    for (let i = 1; i < matches.length; i++) {
      const b = matches[i]
      const eb = edgesOf(b)
      const vCenterA = (ea.top + ea.bottom) / 2
      const vCenterB = (eb.top + eb.bottom) / 2
      const hCenterA = (ea.left + ea.right) / 2
      const hCenterB = (eb.left + eb.right) / 2
      pairs.push({
        a: aName,
        b: b.label,
        top: round1(eb.top - ea.top),
        ...(ea.capTop !== undefined && eb.capTop !== undefined ? { capTop: round1(eb.capTop - ea.capTop) } : {}),
        ...(ea.baseline !== undefined && eb.baseline !== undefined ? { baseline: round1(eb.baseline - ea.baseline) } : {}),
        vCenter: round1(vCenterB - vCenterA),
        bottom: round1(eb.bottom - ea.bottom),
        left: round1(eb.left - ea.left),
        right: round1(eb.right - ea.right),
        hCenter: round1(hCenterB - hCenterA),
      })
    }
  }

  return {
    widthPx,
    contentLeft: round1(contentLeft),
    matches,
    omitted,
    pairs,
  }
}

type InspectTextLine = {
  lineTop: number;
  lineBottom: number;
  capTop: number;
  xHeightTop: number;
  baseline: number;
  descenderBottom: number
}

type InspectBox = {
  page: number;
  top: number;
  left: number;
  width: number;
  height: number;
  parentDx: number;
  parentDy: number;
  padding: string;
  margin: string
}

type InspectInkRect = {
  top: number;
  left: number;
  right: number;
  bottom: number
}

type InspectPairDelta = {
  a: string;
  b: string;
  top: number;
  capTop?: number;
  baseline?: number;
  vCenter: number;
  bottom: number;
  left: number;
  right: number;
  hCenter: number
}

const INSPECT_MAX = 20
const LINE_CAP = 3
const PAINTED_SHAPE = 'path,rect,circle,ellipse,line,polyline,polygon,text,use'

const round1 = (n: number) => Math.round(n * 10) / 10

function clean(s: string | null | undefined, max = 60): string {
  const t = (s || '').replace(/\s*\n\s*/g, ' · ').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

function hidden(el: Element): boolean {
  const s = getComputedStyle(el)
  return s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0'
}

function svgTextOf(t: Element): string {
  return Array.from(t.childNodes)
    .filter(n => n.nodeName.toLowerCase() !== 'title')
    .map(n => n.textContent || '')
    .join(' ')
}

function srcOf(el: Element): string | undefined {
  // An ancestor stamp (the component root) is the same line for every child, so it names the wrong element.
  return el.getAttribute('data-oc-src') || undefined
}

function pagePlace(bounds: number[], pageTopPadPx: number) {
  const pageIndex = (docTop: number): number => {
    const last = bounds.length - 2
    for (let i = 0; i <= last; i++) {
      if (docTop >= bounds[i] && (i === last || docTop < bounds[i + 1])) {
        return i
      }
    }
    return Math.max(0, last)
  }
  const place = (r: DOMRect) => {
    const top = r.top + window.scrollY
    const i = pageIndex(top)
    return { page: i + 1, y: Math.max(0, Math.round(top - bounds[i] + (i > 0 ? pageTopPadPx : 0))) }
  }
  const pageTop = (r: DOMRect): number => {
    const top = r.top + window.scrollY
    const i = pageIndex(top)
    return top - bounds[i] + (i > 0 ? pageTopPadPx : 0)
  }
  return { pageIndex, place, pageTop }
}

type Rgb = [number, number, number, number]

function parseRgb(color: string): Rgb | undefined {
  const m = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:(?:[,\s/]+)([\d.]+%?))?\s*\)/i)
  if (!m) {
    return undefined
  }
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
  return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), a]
}

function hex(rgb: Rgb): string {
  return `#${rgb.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join('')}`
}

function asHex(color: string): string | undefined {
  const t = color.trim()
  if (/^#[0-9a-f]{6}$/i.test(t)) {
    return t.toLowerCase()
  }
  if (/^#[0-9a-f]{3}$/i.test(t)) {
    return `#${[...t.slice(1)].map(c => c + c).join('')}`.toLowerCase()
  }
  const rgb = parseRgb(t)
  return rgb ? hex(rgb) : undefined
}

function ratioOf(fg: string, bg: string): number {
  const channel = (c: number): number => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const luminance = (rgb: Rgb): number => 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
  const a = parseRgb(`rgb(${parseInt(fg.slice(1, 3), 16)}, ${parseInt(fg.slice(3, 5), 16)}, ${parseInt(fg.slice(5, 7), 16)})`)
  const b = parseRgb(`rgb(${parseInt(bg.slice(1, 3), 16)}, ${parseInt(bg.slice(3, 5), 16)}, ${parseInt(bg.slice(5, 7), 16)})`)
  if (!a || !b) {
    return 1
  }
  const hi = Math.max(luminance(a), luminance(b))
  const lo = Math.min(luminance(a), luminance(b))
  return (hi + 0.05) / (lo + 0.05)
}

function solidFill(el: Element): string | undefined {
  const fill = getComputedStyle(el).fill
  if (!fill || fill === 'none' || fill.startsWith('url')) {
    return undefined
  }
  const rgb = parseRgb(fill)
  return rgb && rgb[3] >= 0.99 ? hex(rgb) : undefined
}

function solidBackground(el: Element): string | undefined {
  let n: Element | null = el
  while (n) {
    const s = getComputedStyle(n)
    if (s.backgroundImage && s.backgroundImage !== 'none') {
      return undefined
    }
    const bg = parseRgb(s.backgroundColor)
    if (bg && bg[3] >= 0.99) {
      return hex(bg)
    }
    if (bg && bg[3] > 0.02) {
      return undefined
    }
    n = n.parentElement
  }
  return undefined
}

function textForeground(el: Element): string | undefined {
  return asHex(getComputedStyle(el).color)
}

function svgForeground(svg: SVGSVGElement): string | undefined {
  for (const shape of svg.querySelectorAll('path,rect,circle,text')) {
    const fg = shape instanceof SVGTextElement ? solidFill(shape) : asHex(getComputedStyle(shape).fill)
    if (fg) {
      return fg
    }
  }
  return undefined
}
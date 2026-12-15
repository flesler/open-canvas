/** One visible block in print layout. `y` is px from the top of its PDF page; `x` from the content's left edge (absolute). */
export type OutlineNode = {
  depth: number;
  page: number;
  y: number;
  x: number;
  kind: string;
  label: string;
  w: number;
  h: number;
  /** Extra facts: row count, selected tab, link target, fixed position. */
  note?: string;
  /** Empty px below the last child, when at least the slack threshold. */
  slack?: number;
  /** Smallest SVG text as painted (after viewBox scaling), with an example string at that size. */
  minFont?: MinFont
}

/** Smallest painted SVG text; `scale` and the widths are set when a viewBox scales the drawing. */
export type MinFont = {
  px: number;
  sample: string;
  /** The font size as authored, before viewBox scaling. */
  fontSize: number;
  scale?: number;
  viewBoxWidth?: number;
  drawnWidth?: number;
  /** Texts in this SVG painted under the minimum, and the largest authored fontSize among them. */
  smallCount?: number;
  smallMaxFontSize?: number;
  /** `file:line:col` of the `<svg>` JSX in the canvas's own files. */
  src?: string
}

export type TextChecks = {
  /** `chart`: the chart both texts sit in; `values`: both are value labels; `needPx`: chart height that separates them vertically. */
  overlaps: Array<{ page: number; y: number; a: string; b: string; w: number; h: number; chart?: string; values?: boolean; needPx?: number; src?: string }>;
  overlapsTotal: number;
  /** Cut-off y-axis ticks of one chart merge into one entry: `ticks` counts them, `text`/`px` are the worst, `fitPx` is the room they had. */
  clipped: Array<{ page: number; y: number; text: string; px: number; chart?: string; ticks?: number; fitPx?: number; src?: string; category?: boolean }>;
  clippedTotal: number;
  overflow: Array<{ page: number; y: number; label: string; px: number; scrolls: boolean }>
}

/** Value counts of one chart series, from the props the canvas passed (not the drawn SVG). */
export type SeriesStats = {
  name: string;
  count: number;
  /** Finite numbers only; undefined when there are none. */
  min?: number;
  max?: number;
  nulls: number;
  nans: number;
  undefs: number;
  /** Values that are not numbers at all, e.g. numeric strings. */
  others: number;
  otherSample?: string;
  /** Value axis other than the default one (library charts with a second Y axis). */
  axis?: string
}

export type ChartData = {
  page: number;
  y: number;
  /** px from the content's left edge and width of the chart's host, to match its outline block. */
  x: number;
  w: number;
  kind: string;
  /** Nearest preceding heading or card header. */
  label: string;
  categories: number;
  series: SeriesStats[];
  /** Median painted bar thickness (width, or height when horizontal), when the chart draws bars. */
  barPx?: number;
  /** Smallest median gap between neighboring dots of one series, when the chart draws dots. */
  dotGapPx?: number;
  /** Bar charts: category labels the axis drew, when it skipped some to fit. */
  labelsShown?: number;
  /** Bar charts: category labels cut short with `…`. */
  labelsCut?: { count: number; sample: string };
  /** A `cursor/canvas` chart (not a library one), so hints stick to SDK props. */
  sdk?: boolean;
  /** Bare reference-line labels (no chip behind them) that a series line or a bar runs through. */
  covered?: Array<{ label: string; on: string }>;
  /** Repeated category-axis labels (line/bar charts mis-render). */
  categoryDupes?: string[];
  stacked?: boolean;
  normalized?: boolean;
  /** `file:line:col` of the chart's JSX in the canvas's own files. */
  src?: string
}

/** One line of visible text in reading order (`outline --text`). */
export type TextLine = { page: number; text: string }

/**
 * A visible link. `problem`: why it goes nowhere once exported: no href, a `javascript:` URL,
 * a `#id` with no element, or a relative path (nothing to resolve it against in a PDF).
 */
export type LinkInfo = { page: number; y: number; text: string; href: string; problem?: 'empty' | 'javascript' | 'anchor' | 'relative' }

/** Painted text under 3:1. `need` is `3:1`. `literal` is an inline color or fill. */
export type ContrastHit = {
  page: number;
  y: number;
  text: string;
  fg: string;
  bg: string;
  ratio: number;
  need: string;
  literal?: string;
  /** `file:line:col` from `data-oc-src` on the nearest tagged chart or svg. */
  src?: string
}

export type CanvasOutline = {
  widthPx: number;
  scrollHeight: number;
  paginate: boolean;
  pageHeightsPx: number[];
  contentHeightsPx: number[];
  nodes: OutlineNode[];
  nodesOmitted: number;
  text: TextChecks;
  /** Charts on the measured pages; present when the build used the chart probe. */
  charts?: ChartData[];
  /** Visible text per page; present when requested. */
  textLines?: TextLine[];
  links?: LinkInfo[];
  /** Low-contrast text. Absent when contrast was not measured (axe not injected). */
  contrast?: ContrastHit[]
}

/** SVG text painted smaller than this is reported as hard to read. */
export const SMALL_TEXT_PX = 8

/** Window global and host attribute the outline build's chart probe writes (see `chartProbePlugin`). */
export const CHART_PROBE = { global: '__ocCharts', attr: 'data-oc-chart' }

/**
 * Runs in the page (Playwright `evaluate`), after print media and pagination are applied.
 * Must stay self-contained: no imports or outer references at runtime.
 */
export function outlineEval(opts: {
  bounds: number[];
  pageTopPadPx: number;
  maxNodes: number;
  slackPx: number;
  smallTextPx: number;
  /** Window global and host attribute written by the chart probe build. */
  chartProbe?: { global: string; attr: string };
  withText?: boolean
}) {
  const { bounds, pageTopPadPx, maxNodes, slackPx, smallTextPx } = opts
  const LABEL_MAX = 60
  const LIST_MAX = 20
  const host = document.getElementById('root') ?? document.body
  const contentLeft = host.getBoundingClientRect().left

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
  const clean = (s: string | null | undefined, max = LABEL_MAX): string => {
    const t = (s || '').replace(/\s*\n\s*/g, ' · ').replace(/\s+/g, ' ').trim()
    return t.length > max ? `${t.slice(0, max - 1)}…` : t
  }
  const textOf = (el: Element): string => (el instanceof HTMLElement ? el.innerText : el.textContent) || ''
  const svgTextOf = (t: Element): string =>
    Array.from(t.childNodes)
      .filter(n => n.nodeName.toLowerCase() !== 'title')
      .map(n => n.textContent || '')
      .join(' ')
  const isNoiseId = (id: string) => /^(mantine-|recharts|:r|radix-)/i.test(id)
  const hidden = (el: Element) => {
    const s = getComputedStyle(el)
    return s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0'
  }
  const median = (xs: number[]): number | undefined => (xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1] : undefined)

  function minFont(svg: SVGSVGElement): MinFont | undefined {
    const r = svg.getBoundingClientRect()
    const vb = svg.viewBox?.baseVal
    const scale = vb && vb.width > 0 && vb.height > 0 ? Math.min(r.width / vb.width, r.height / vb.height) : 1
    const scaled = Math.abs(scale - 1) > 0.01 && vb
      ? { scale: Math.round(scale * 100) / 100, viewBoxWidth: Math.round(vb.width), drawnWidth: Math.round(r.width) }
      : {}
    let min: MinFont | undefined
    let smallCount = 0
    let smallMaxFontSize = 0
    for (const t of svg.querySelectorAll('text')) {
      const text = svgTextOf(t).trim()
      const fontSize = parseFloat(getComputedStyle(t).fontSize)
      const size = fontSize * scale
      if (!text || hidden(t) || Number.isNaN(size)) {
        continue
      }
      if (size < smallTextPx) {
        smallCount += 1
        smallMaxFontSize = Math.max(smallMaxFontSize, fontSize)
      }
      if (!min || size < min.px) {
        min = { px: Math.round(size * 10) / 10, sample: clean(text, 24), fontSize: Math.round(fontSize * 10) / 10, ...scaled, ...withSrc(svg.getAttribute('data-oc-src') ?? undefined) }
      }
    }
    return min && smallCount ? { ...min, smallCount, smallMaxFontSize: Math.round(smallMaxFontSize * 10) / 10 } : min
  }

  type Desc = { kind: string; label: string; note?: string; leaf?: boolean; minFont?: MinFont }

  function chart(container: HTMLElement): Desc {
    const types = ['line', 'bar', 'area', 'pie', 'scatter', 'radar', 'funnel'].filter(t => container.querySelector(`.recharts-${t}`))
    const series = Array.from(container.querySelectorAll('.recharts-legend-item-text')).map(s => clean(s.textContent, 24))
    const svg = container.querySelector('svg.recharts-surface')
    return {
      kind: types.length ? `${types.join('+')} chart` : 'chart',
      label: series.join(', '),
      leaf: true,
      minFont: svg instanceof SVGSVGElement ? minFont(svg) : undefined,
    }
  }

  function describe(el: HTMLElement): Desc | undefined {
    const tag = el.tagName.toLowerCase()
    const role = el.getAttribute('role')
    const first = el.firstElementChild
    if (/^h[1-6]$/.test(tag)) {
      return { kind: tag, label: clean(textOf(el)), leaf: true }
    }
    if (el.classList.contains('mantine-Card-root')) {
      const head = el.children.length > 1 ? first : null
      return { kind: 'card', label: head ? clean(textOf(head)) : '' }
    }
    if (first?.hasAttribute('data-canvas-stat-value') && el.children.length === 2) {
      return { kind: 'stat', label: `${clean(first.textContent, 32)} — ${clean(textOf(el.children[1]))}`, leaf: true }
    }
    if (el.classList.contains('mantine-Alert-root')) {
      return { kind: 'callout', label: clean(textOf(el)), leaf: true }
    }
    if (Array.from(el.classList).some(c => c.includes('recharts-responsive-container'))) {
      return chart(el)
    }
    if (tag === 'table') {
      const headers = Array.from(el.querySelectorAll('thead th')).map(th => clean(th.textContent, 24))
      const rows = el.querySelectorAll('tbody tr').length
      return { kind: 'table', label: clean(headers.join(', '), 90), note: `${rows} row${rows === 1 ? '' : 's'}`, leaf: true }
    }
    if (role === 'tab') {
      return { kind: 'tab', label: clean(textOf(el), 40), note: el.getAttribute('aria-selected') === 'true' ? 'selected' : undefined, leaf: true }
    }
    if (tag === 'button') {
      return { kind: 'button', label: clean(textOf(el)), leaf: true }
    }
    if (tag === 'a') {
      const href = el.getAttribute('href')
      return { kind: 'link', label: clean(textOf(el)), note: href ? `→ ${href.slice(0, 100)}` : undefined, leaf: true }
    }
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      const kind = el instanceof HTMLInputElement ? `input[${el.type || 'text'}]` : tag
      const placeholder = 'placeholder' in el ? el.placeholder : ''
      return { kind, label: clean(el.value || placeholder || el.getAttribute('aria-label'), 40), leaf: true }
    }
    if (tag === 'pre') {
      const lines = (el.textContent || '').split('\n').filter(l => l.trim())
      if (!lines.length) {
        return undefined
      }
      return { kind: 'code block', label: clean(lines[0], 50), note: `${lines.length} line${lines.length === 1 ? '' : 's'}`, leaf: true }
    }
    if (tag === 'code') {
      return { kind: 'code', label: clean(el.textContent, 40), leaf: true }
    }
    if (tag === 'img') {
      return { kind: 'img', label: clean(el.getAttribute('alt'), 40), leaf: true }
    }
    const id = el.id && !isNoiseId(el.id) ? `#${el.id}` : ''
    if (['section', 'main', 'article', 'header', 'footer', 'nav', 'form', 'aside'].includes(tag) || role === 'region' || role === 'dialog') {
      return { kind: `${tag}${id}`, label: '' }
    }
    if (id) {
      const text = clean(textOf(el), 40)
      return { kind: `${tag}${id}`, label: el.getBoundingClientRect().height < 48 ? text : '' }
    }
    return undefined
  }

  function emptyBelow(el: HTMLElement): number {
    const box = el.getBoundingClientRect()
    let bottom = box.top
    let any = false
    for (const child of el.children) {
      if (hidden(child)) {
        continue
      }
      const r = child.getBoundingClientRect()
      if (r.height >= 1) {
        bottom = Math.max(bottom, r.bottom)
        any = true
      }
    }
    return any ? Math.max(0, Math.floor(box.bottom - bottom)) : 0
  }

  const nodes: OutlineNode[] = []
  let nodesOmitted = 0
  const seen = new WeakSet<Element>()
  const push = (r: DOMRect, depth: number, d: Desc, extra: Partial<OutlineNode> = {}) => {
    if (nodes.length >= maxNodes) {
      nodesOmitted += 1
      return
    }
    nodes.push({
      depth,
      ...place(r),
      x: Math.max(0, Math.round(r.left - contentLeft)),
      kind: d.kind,
      label: d.label,
      w: Math.round(r.width),
      h: Math.round(r.height),
      note: d.note,
      minFont: d.minFont,
      ...extra,
    })
  }
  /** Full-width children stacked in one column. The outline lists these even when they are plain divs. */
  function sectionChildren(el: HTMLElement): HTMLElement[] | undefined {
    const kids = [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !hidden(c))
    if (kids.length < 2) {
      return undefined
    }
    const box = el.getBoundingClientRect()
    if (box.width < 200) {
      return undefined
    }
    const rects = kids.map(c => c.getBoundingClientRect())
    const maxW = Math.max(...rects.map(r => r.width))
    if (maxW < box.width * 0.6) {
      return undefined
    }
    const full = kids.filter((c, i) => rects[i].height >= 48 && rects[i].width >= maxW - 8)
    if (full.length < 2) {
      return undefined
    }
    const stacked = full.every((c, i) => i === 0 || c.getBoundingClientRect().top >= full[i - 1].getBoundingClientRect().top + 8)
    return stacked ? full : undefined
  }

  const walk = (el: Element, depth: number, inSection = false) => {
    if (el instanceof SVGSVGElement) {
      const r = el.getBoundingClientRect()
      const texts = Array.from(el.querySelectorAll('text'), svgTextOf).map(t => t.trim()).filter(Boolean)
      const font = texts.length ? minFont(el) : undefined
      const tooSmall = font !== undefined && font.px < smallTextPx
      const title = el.getAttribute('aria-label') || el.querySelector(':scope > title')?.textContent
      const named = Boolean(title?.trim())
      if ((named || tooSmall || (r.width >= 48 && r.height >= 48)) && r.width > 0 && r.height > 0 && !hidden(el)) {
        const label = named ? clean(title) : texts.length ? clean(`text: ${texts.slice(0, 4).join(' · ')}${texts.length > 4 ? ` +${texts.length - 4}` : ''}`) : ''
        push(r, depth, { kind: 'svg', label, minFont: font })
      }
      return
    }
    if (!(el instanceof HTMLElement) || ['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName) || hidden(el)) {
      return
    }
    if (seen.has(el)) {
      for (const child of el.children) {
        walk(child, depth + 1, true)
      }
      return
    }
    const r = el.getBoundingClientRect()
    let d = describe(el)
    const slack = d?.leaf ? 0 : emptyBelow(el)
    const flagged = slack >= slackPx
    if (!d && flagged && r.width >= 200) {
      d = { kind: el.tagName.toLowerCase(), label: clean(textOf(el), 40) }
    }
    if (d) {
      const position = getComputedStyle(el).position
      const pinned = position === 'fixed' || position === 'sticky' ? position : undefined
      push(r, depth, d, {
        slack: flagged ? slack : undefined,
        note: [d.note, pinned].filter(Boolean).join(' · ') || undefined,
      })
      if (d.leaf) {
        return
      }
    }
    const sections = inSection ? undefined : sectionChildren(el)
    if (sections) {
      const childDepth = d ? depth + 1 : depth
      for (const child of el.children) {
        if (child instanceof HTMLElement && sections.includes(child)) {
          const cr = child.getBoundingClientRect()
          const described = describe(child)
          const childSlack = described?.leaf ? 0 : emptyBelow(child)
          const childFlagged = childSlack >= slackPx
          push(cr, childDepth, described ?? { kind: child.tagName.toLowerCase(), label: clean(textOf(child), 40) }, {
            slack: childFlagged ? childSlack : undefined,
          })
          seen.add(child)
        }
        walk(child, childDepth, true)
      }
      return
    }
    for (const child of el.children) {
      walk(child, d ? depth + 1 : depth, inSection)
    }
  }
  for (const child of host.children) {
    walk(child, 0)
  }

  return { nodes, nodesOmitted, text: textChecks(), charts: chartData(), textLines: opts.withText ? readingText() : undefined, links: links() }

  /** Visible `<a>` elements in document order, with what makes each one dead in an exported file. */
  function links(): LinkInfo[] {
    const out: LinkInfo[] = []
    for (const a of host.querySelectorAll('a')) {
      const r = a.getBoundingClientRect()
      if (!r.width || !r.height || hidden(a)) {
        continue
      }
      const href = (a.getAttribute('href') ?? '').trim()
      let problem: LinkInfo['problem']
      if (!href || href === '#') {
        problem = 'empty'
      } else if (/^javascript:/i.test(href)) {
        problem = 'javascript'
      } else if (href.startsWith('#') && !document.getElementById(decodeURIComponent(href.slice(1)))) {
        problem = 'anchor'
      } else if (!href.startsWith('#') && !/^[a-z][a-z\d+.-]*:/i.test(href)) {
        problem = 'relative'
      }
      out.push({ ...place(r), text: clean(textOf(a)) || clean(a.getAttribute('aria-label')) || '(no text)', href, ...(problem ? { problem } : {}) })
    }
    return out
  }

  /**
   * Text in document order, one line per block. Table rows, stats and callouts are one line each;
   * blocks side by side on one visual line (flex rows) join with ` · `. Chart SVG text is skipped.
   */
  function readingText(): TextLine[] {
    const SVG_TEXTS_MAX = 12
    /** Blocks on one visual line join only inside a short container (a wrapped legend, not columns). */
    const ROW_LINES_MAX = 4
    const ROW_PX_MAX = 100
    const HEADING_SIDE_MAX = 12
    /** Row separators drawn as their own element (`a <span>·</span> b`); the join adds its own. */
    const SEPARATOR_ONLY = /^[·•|]+$/
    /** A list number drawn as its own element joins its item with a space (`1. Ship it?`). */
    const LIST_MARK = /^\d+[.)]$/
    const out: TextLine[] = []
    type Cur = { page: number; text: string; block: Element; top: number; bottom: number; right: number }
    let cur: Cur | undefined
    const flush = () => {
      const text = cur?.text.replace(/\s+/g, ' ').trim()
      if (cur && text) {
        out.push({ page: cur.page, text })
      }
      cur = undefined
    }
    const line = (el: Element, text: string) => {
      flush()
      const t = text.replace(/\s+/g, ' ').trim()
      const r = el.getBoundingClientRect()
      if (t) {
        out.push({ page: place(r).page, text: t })
      }
    }
    const flat = (el: Element) => textOf(el).split('\n').map(s => s.trim()).filter(Boolean).join(' · ')
    const blockOf = (el: Element): Element => {
      for (let e: Element | null = el; e && e !== host; e = e.parentElement) {
        const d = getComputedStyle(e).display
        if (!d.startsWith('inline') && d !== 'contents') {
          return e
        }
      }
      return host
    }
    const range = document.createRange()
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (!(n instanceof Element)) {
          return NodeFilter.FILTER_ACCEPT
        }
        const boxless = !n.getClientRects().length && getComputedStyle(n).display !== 'contents'
        if (['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(n.tagName) || boxless) {
          return NodeFilter.FILTER_REJECT
        }
        return NodeFilter.FILTER_ACCEPT
      },
    })
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n instanceof SVGSVGElement) {
        if (!n.closest('.recharts-wrapper')) {
          const texts = Array.from(n.querySelectorAll('text'), svgTextOf).map(t => t.trim()).filter(Boolean)
          const more = texts.length > SVG_TEXTS_MAX ? ` +${texts.length - SVG_TEXTS_MAX} more` : ''
          if (texts.length) {
            line(n, `[svg] ${texts.slice(0, SVG_TEXTS_MAX).join(' · ')}${more}`)
          }
        }
        walker.currentNode = lastDescendant(n)
        continue
      }
      if (n instanceof HTMLElement) {
        const first = n.firstElementChild
        let whole: string | undefined
        if (n.tagName === 'TR') {
          whole = Array.from(n.children, c => flat(c)).join(' | ')
        } else if (first?.hasAttribute('data-canvas-stat-value') && n.children.length === 2) {
          whole = `${flat(first)} — ${flat(n.children[1])}`
        } else if (n.classList.contains('mantine-Alert-root')) {
          whole = flat(n)
        }
        if (whole !== undefined) {
          line(n, whole)
          walker.currentNode = lastDescendant(n)
        }
        continue
      }
      const owner = n.parentElement
      const raw = n.textContent || ''
      if (owner && raw && !raw.trim() && cur && blockOf(owner) === cur.block) {
        // React renders JSX `{" "}` as its own text node; dropping it glues the words around it.
        cur.text += ' '
        continue
      }
      if (!owner || !raw.trim() || getComputedStyle(owner).visibility === 'hidden') {
        continue
      }
      range.selectNodeContents(n)
      const rects = Array.from(range.getClientRects()).filter(r => r.width >= 1 && r.height >= 1)
      if (!rects.length) {
        continue
      }
      const first = rects[0]
      const last = rects[rects.length - 1]
      const block = blockOf(owner)
      if (cur && cur.block !== block) {
        const overlap = Math.min(cur.bottom, first.bottom) - Math.max(cur.top, first.top)
        const isHeading = (b: Element) => /^H[1-6]$/.test(b.tagName)
        const heading = isHeading(cur.block) || isHeading(block)
        let common: Element | null = block.parentElement
        while (common && !common.contains(cur.block)) {
          common = common.parentElement
        }
        const oneRow = !!common && common.getBoundingClientRect().height < Math.max(ROW_LINES_MAX * first.height, ROW_PX_MAX)
        // A heading keeps its own line, except for a step number or a status word beside it.
        const side = isHeading(block) ? (isHeading(cur.block) ? '' : cur.text) : raw
        const besideHeading = heading && side.trim().length > 0 && side.trim().length <= HEADING_SIDE_MAX
        const sameLine = (!heading || besideHeading) && oneRow && first.left >= cur.right - 1 && overlap >= 0.5 * Math.min(cur.bottom - cur.top, first.height)
        if (sameLine && SEPARATOR_ONLY.test(raw.trim())) {
          cur.right = last.right
          continue
        }
        if (sameLine) {
          cur.text += LIST_MARK.test(cur.text.trim()) ? ' ' : ' · '
          cur.block = block
        } else {
          flush()
        }
      }
      if (!cur) {
        cur = { page: place(first).page, text: '', block, top: first.top, bottom: first.bottom, right: first.right }
      }
      cur.text += raw
      cur.top = last.top
      cur.bottom = last.bottom
      cur.right = last.right
    }
    flush()
    return out

    function lastDescendant(el: Node): Node {
      let n = el
      while (n.lastChild) {
        n = n.lastChild
      }
      return n
    }
  }

  function chartData(): ChartData[] | undefined {
    type Rec = {
      type: string;
      categories?: unknown[];
      series?: Array<{ name?: unknown; data?: unknown[]; axis?: unknown }>;
      data?: Array<{ label?: unknown; value?: unknown }>;
      flags: { fill: boolean; donut: boolean; horizontal: boolean; stacked?: boolean; normalized?: boolean };
      sdk?: boolean
    }
    const probe = opts.chartProbe
    const store = probe ? (window as unknown as Record<string, Record<string, Rec> | undefined>)[probe.global] : undefined
    if (!probe || !store) {
      return undefined
    }
    const stats = (name: string, values: unknown[]): SeriesStats => {
      const s: SeriesStats = { name, count: values.length, nulls: 0, nans: 0, undefs: 0, others: 0 }
      // Index loop so sparse holes count as undefined.
      for (let i = 0; i < values.length; i++) {
        const v = values[i]
        if (v === null) {
          s.nulls += 1
        } else if (v === undefined) {
          s.undefs += 1
        } else if (Array.isArray(v) && v.length && v.every(x => typeof x === 'number' && Number.isFinite(x))) {
          // A range value such as an uncertainty band's [low, high].
          s.min = Math.min(s.min ?? Infinity, ...v)
          s.max = Math.max(s.max ?? -Infinity, ...v)
        } else if (typeof v !== 'number') {
          s.others += 1
          s.otherSample ??= clean(JSON.stringify(v), 16)
        } else if (!Number.isFinite(v)) {
          s.nans += 1
        } else {
          s.min = s.min === undefined ? v : Math.min(s.min, v)
          s.max = s.max === undefined ? v : Math.max(s.max, v)
        }
      }
      return s
    }
    const visible = (el: Element) => el.getClientRects().length > 0
    // A short bold line (`<Text weight="medium">`) titles the chart below it as much as an `<H3>` does.
    const boldLine = (el: Element) => !el.children.length && !el.closest('.mantine-Card-root, table, svg, .recharts-wrapper')
      && /\p{L}/u.test(el.textContent ?? '') && (el.textContent ?? '').trim().length <= 80 && Number(getComputedStyle(el).fontWeight) >= 500
    const labels = Array.from(host.querySelectorAll('h1, h2, h3, h4, h5, h6, .mantine-Card-root, p, span, div, strong, b'))
      .filter(el => /^H\d$/.test(el.tagName) || el.classList.contains('mantine-Card-root') || boldLine(el))
      .map(el => (el.classList.contains('mantine-Card-root') ? (el.children.length > 1 ? el.firstElementChild : null) : el))
      .filter((el): el is Element => el !== null && visible(el))
    const out: ChartData[] = []
    const recorded = (el: Element | null | undefined) => (el ? store[el.getAttribute(probe.attr) ?? ''] : undefined)
    for (const el of host.querySelectorAll(`[${probe.attr}]`)) {
      const rec = recorded(el)
      // One visible chart is often probed at several layers (SDK → Mantine → recharts); keep the outermost.
      if (!rec || !visible(el) || recorded(el.parentElement?.closest(`[${probe.attr}]`))) {
        continue
      }
      const before = labels.filter(l => !l.contains(el) && l.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
      const head = before[before.length - 1]
      const { type, flags } = rec
      const kind = type === 'pie'
        ? (flags.donut ? 'donut chart' : 'pie chart')
        : type === 'line'
          ? (flags.fill ? 'area chart' : 'line chart')
          : type === 'bar'
            ? (flags.horizontal ? 'horizontal bar chart' : 'bar chart')
            : `${type} chart`
      const series = type === 'pie'
        ? [stats('', Array.isArray(rec.data) ? rec.data.map(d => d?.value) : [])]
        : (Array.isArray(rec.series) ? rec.series : []).map((s, i) => ({
          ...stats(clean(String(s?.name ?? `series ${i + 1}`), 32), Array.isArray(s?.data) ? s.data : []),
          ...(typeof s?.axis === 'string' ? { axis: s.axis } : {}),
        }))
      const rect = el.getBoundingClientRect()
      const barPx = median([...el.querySelectorAll('.recharts-bar-rectangle')]
        .map(b => b.getBoundingClientRect())
        .map(r => (flags.horizontal ? r.height : r.width))
        .filter(v => v > 0))
      // A bar's label names it, so count the category labels the axis drew and how many it cut short.
      const categoryCount = Array.isArray(rec.categories) ? rec.categories.length : 0
      const axisName = flags.horizontal ? 'yAxis' : 'xAxis'
      // Dates, weeks and numbers thin out like a time axis; named bars need every label.
      const timeLike = !flags.horizontal && (rec.categories ?? [])
        .every(c => /^(\d|q\d|w(ee)?k?\s?\d|(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?|mon(day)?|tue(s(day)?)?|wed(nesday)?|thu(rs(day)?)?|fri(day)?|sat(urday)?|sun(day)?)\b)/i.test(String(c).trim()))
      const drawn = type === 'bar' && categoryCount
        ? [...new Set(el.querySelectorAll(`.recharts-${axisName}-tick-labels text, .recharts-${axisName} .recharts-cartesian-axis-tick text`))]
          .map(t => [...t.childNodes].filter(n => n.nodeName !== 'title').map(n => n.textContent ?? '').join('').trim())
          .filter(Boolean)
        : []
      const cut = drawn.filter(t => t.endsWith('…'))
      const gaps = [...el.querySelectorAll('.recharts-line-dots, .recharts-area-dots')]
        .map(g => [...g.querySelectorAll('circle')]
          .filter(c => !hidden(c))
          .map(c => c.getBoundingClientRect())
          .map(r => r.left + r.width / 2)
          .sort((a, b) => a - b))
        .map(xs => median(xs.slice(1).map((x, i) => x - xs[i])))
        .filter((g): g is number => g !== undefined)
      const covers = coveredData(el)
      const catList = type !== 'pie' && type !== 'scatter' && Array.isArray(rec.categories)
        ? rec.categories.map(c => String(c))
        : []
      const dupes = categoryDupes(catList, type)
      out.push({
        ...place(rect),
        x: Math.max(0, Math.round(rect.left - contentLeft)),
        w: Math.round(rect.width),
        kind,
        label: head ? clean(textOf(head)) : '',
        categories: type === 'pie' || type === 'scatter'
          ? series.reduce((sum, s) => sum + s.count, 0)
          : catList.length,
        series,
        ...(barPx !== undefined && { barPx: Math.round(barPx * 10) / 10 }),
        ...(gaps.length && { dotGapPx: Math.round(Math.min(...gaps) * 10) / 10 }),
        ...(drawn.length && drawn.length < categoryCount && !timeLike && { labelsShown: drawn.length }),
        ...(cut.length && { labelsCut: { count: cut.length, sample: cut[0] } }),
        ...(covers.length && { covered: covers }),
        ...(dupes?.length && { categoryDupes: dupes }),
        ...(rec.flags.stacked && { stacked: true }),
        ...(rec.flags.normalized && { normalized: true }),
        ...(rec.sdk && { sdk: true }),
        ...withSrc(chartSource(el)),
      })
    }
    return out
  }

  function withSrc(src: string | undefined) {
    return src ? { src } : {}
  }

  /** Whether `el` sits inside a `cursor/canvas` chart. */
  function inSdkChart(el: Element): boolean {
    const probe = opts.chartProbe
    const store = probe && (window as unknown as Record<string, Record<string, { sdk?: boolean }> | undefined>)[probe.global]
    for (let e = probe && store ? el.closest(`[${probe.attr}]`) : null; e; e = e.parentElement?.closest(`[${probe!.attr}]`) ?? null) {
      if (store?.[e.getAttribute(probe!.attr) ?? '']?.sdk) {
        return true
      }
    }
    return false
  }

  /** The nearest probed chart around (or else inside) `el` that knows its JSX line. */
  function chartSource(el: Element): string | undefined {
    const probe = opts.chartProbe
    const store = probe && (window as unknown as Record<string, Record<string, { src?: string }> | undefined>)[probe.global]
    if (!probe || !store) {
      return undefined
    }
    const srcOf = (e: Element) => store[e.getAttribute(probe.attr) ?? '']?.src
    for (let e = el.closest(`[${probe.attr}]`); e; e = e.parentElement?.closest(`[${probe.attr}]`) ?? null) {
      const src = srcOf(e)
      if (src) {
        return src
      }
    }
    for (const e of el.querySelectorAll(`[${probe.attr}]`)) {
      const src = srcOf(e)
      if (src) {
        return src
      }
    }
    return undefined
  }

  /** Labels that repeat on the category axis; Recharts collapses them and series lines connect wrong. */
  function categoryDupes(labels: string[], type: string): string[] | undefined {
    if (labels.length < 2 || type === 'scatter' || type === 'pie') {
      return undefined
    }
    const seen = new Map<string, number>()
    for (const label of labels) {
      seen.set(label, (seen.get(label) ?? 0) + 1)
    }
    const dupes = [...seen.entries()].filter(([, n]) => n > 1).map(([label]) => label)
    return dupes.length ? dupes.slice(0, 6) : undefined
  }

  /**
   * Bare reference-line labels that a series line or a bar runs through. SDK halo or filled chip labels
   * stay readable; value labels sit on their bar or by their point by design.
   */
  function coveredData(chartEl: Element): NonNullable<ChartData['covered']> {
    const onChip = (t: Element) => {
      const stroke = t.getAttribute('stroke')
      const strokeW = parseFloat(t.getAttribute('stroke-width') ?? '0')
      if (stroke && stroke !== 'none' && strokeW >= 3 && t.getAttribute('paint-order') === 'stroke') {
        return true
      }
      const r = t.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      return [...(t.parentElement?.querySelectorAll('rect') ?? [])].some((rect) => {
        const s = getComputedStyle(rect)
        const b = rect.getBoundingClientRect()
        return s.fill !== 'none' && Number(s.fillOpacity) > 0 && !hidden(rect) && cx > b.left && cx < b.right && cy > b.top && cy < b.bottom
      })
    }
    // Recharts 3 portals `label` props into a z-index layer; bar value labels stay in `.recharts-label-list`.
    const labels = [...chartEl.querySelectorAll('.recharts-reference-line text, text.recharts-label')]
      .filter(t => !t.closest('.recharts-label-list') && !hidden(t) && clean(svgTextOf(t)) && !onChip(t))
    if (!labels.length) {
      return []
    }
    const marks: Array<{ on: string; hit: (r: DOMRect) => boolean }> = []
    for (const p of chartEl.querySelectorAll<SVGPathElement>('path.recharts-line-curve, path.recharts-area-curve')) {
      const s = getComputedStyle(p)
      const m = p.getScreenCTM()
      const len = p.getTotalLength()
      if (!m || !len || hidden(p) || s.stroke === 'none' || Number(s.strokeOpacity) === 0 || parseFloat(s.strokeWidth) === 0) {
        continue
      }
      const points: DOMPoint[] = []
      for (let d = 0; d <= len; d += 2) {
        points.push(p.getPointAtLength(d).matrixTransform(m))
      }
      const name = p.getAttribute('name')?.replaceAll('\u2024', '.')
      marks.push({
        on: name ? `the "${clean(name, 32)}" line` : 'a series line',
        hit: r => points.some(q => q.x > r.left && q.x < r.right && q.y > r.top && q.y < r.bottom),
      })
    }
    for (const b of chartEl.querySelectorAll('.recharts-bar-rectangle')) {
      const br = b.getBoundingClientRect()
      if (br.width >= 1 && br.height >= 1) {
        marks.push({
          on: 'a bar',
          hit: r => Math.min(r.right, br.right) - Math.max(r.left, br.left) >= 2 && Math.min(r.bottom, br.bottom) - Math.max(r.top, br.top) >= r.height / 2,
        })
      }
    }
    const out: NonNullable<ChartData['covered']> = []
    for (const t of labels) {
      const full = t.getBoundingClientRect()
      // Glyph boxes carry ascent and descent padding; a line grazing that padding still reads fine.
      const r = new DOMRect(full.left + 1, full.top + full.height * 0.2, full.width - 2, full.height * 0.6)
      const mark = marks.find(k => k.hit(r))
      if (mark && out.length < LIST_MAX) {
        out.push({ label: clean(svgTextOf(t), 40), on: mark.on })
      }
    }
    return out
  }

  function textChecks(): TextChecks {
    type Box = { l: number; t: number; r: number; b: number; text: string; owner: Element }
    const boxes: Box[] = []
    const toBox = (rect: DOMRect, text: string, owner: Element): Box => ({
      l: rect.left,
      t: rect.top + window.scrollY,
      r: rect.right,
      b: rect.bottom + window.scrollY,
      text,
      owner,
    })
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const owner = node.parentElement
      const text = clean(node.textContent, 40)
      if (!owner || !text || owner.closest('svg, style, script') || getComputedStyle(owner).visibility === 'hidden') {
        continue
      }
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) {
        if (rect.width >= 1 && rect.height >= 1) {
          boxes.push(toBox(rect, text, owner))
        }
      }
    }
    const clipped: TextChecks['clipped'] = []
    const tickAxes = new Map<Element, TextChecks['clipped'][number]>()
    let clippedTotal = 0
    for (const t of host.querySelectorAll('svg text')) {
      const text = clean(svgTextOf(t), 40)
      const rect = t.getBoundingClientRect()
      if (!text || rect.width < 1 || rect.height < 1 || hidden(t)) {
        continue
      }
      boxes.push(toBox(rect, text, t))
      let clip: Element | null = (t as SVGTextElement).ownerSVGElement
      while (clip && clip !== document.body) {
        const s = getComputedStyle(clip)
        if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
          break
        }
        clip = clip.parentElement
      }
      // The IDE centers the last x label on the last point, 12px from the edge, so most date labels
      // overhang it there too; SDK charts have no prop to change that.
      if (!clip || clip === document.body || (t.closest('.recharts-xAxis-tick-labels, .recharts-xAxis') && inSdkChart(t))) {
        continue
      }
      const c = clip.getBoundingClientRect()
      const out = Math.max(c.left - rect.left, rect.right - c.right, c.top - rect.top, rect.bottom - c.bottom)
      // Short labels ("8") lose a quarter of their glyphs well before 3px.
      if (out > Math.max(1.5, Math.min(3, rect.width / 4))) {
        const axis = t.closest('.recharts-yAxis-tick-labels')
        const merged = axis && tickAxes.get(axis)
        if (merged) {
          merged.ticks = (merged.ticks ?? 1) + 1
          if (out > merged.px) {
            Object.assign(merged, { text, px: Math.round(out) })
          }
          continue
        }
        if (axis) {
          const chartSrc = chartSource(axis)
          const entry = {
            ...place(rect),
            text,
            px: Math.round(out),
            chart: chartName(axis) ?? 'chart',
            ticks: 1,
            fitPx: Math.round(rect.width - out),
            ...(chartSrc ? { src: chartSrc } : {}),
            // A horizontal bar chart's y axis holds category names, which carry no unit to move.
            ...(!/\d/.test(text) || text.endsWith('…') ? { category: true } : {}),
          }
          tickAxes.set(axis, entry)
          clippedTotal += 1
          if (clipped.length < LIST_MAX) {
            clipped.push(entry)
          }
          continue
        }
        clippedTotal += 1
        if (clipped.length < LIST_MAX) {
          const inChart = chartName(t)
          clipped.push({ ...place(rect), text, px: Math.round(out), ...(inChart ? { chart: inChart } : {}) })
        }
      }
    }
    boxes.sort((p, q) => p.t - q.t)
    const overlaps: TextChecks['overlaps'] = []
    const seen = new Set<string>()
    let overlapsTotal = 0
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i]
      for (let j = i + 1; j < boxes.length && boxes[j].t < a.b; j++) {
        const b = boxes[j]
        if (a.owner === b.owner || a.owner.contains(b.owner) || b.owner.contains(a.owner)) {
          continue
        }
        // The first Y tick and the first X tick meet at the plot's corner; both stay readable.
        const axisA = a.owner.closest('.recharts-cartesian-axis')
        const axisB = b.owner.closest('.recharts-cartesian-axis')
        if (axisA && axisB && axisA !== axisB) {
          continue
        }
        const w = Math.min(a.r, b.r) - Math.max(a.l, b.l)
        const h = Math.min(a.b, b.b) - Math.max(a.t, b.t)
        // Glyph boxes carry side bearings: a few px of box overlap still leaves the glyphs apart.
        if (w < 4 || h < 0.25 * Math.min(a.b - a.t, b.b - b.t)) {
          continue
        }
        const key = `${a.text}\u0000${b.text}`
        if (seen.has(key)) {
          continue
        }
        seen.add(key)
        overlapsTotal += 1
        if (overlaps.length < LIST_MAX) {
          const at = place(new DOMRect(a.l, a.t - window.scrollY, a.r - a.l, a.b - a.t))
          overlaps.push({ ...at, a: a.text, b: b.text, w: Math.round(w), h: Math.round(h), ...chartOverlap(a, b) })
        }
      }
    }
    const overflow: TextChecks['overflow'] = []
    const overflowEls: HTMLElement[] = []
    for (const el of host.querySelectorAll('*')) {
      if (!(el instanceof HTMLElement) || overflow.length >= LIST_MAX || el.clientWidth === 0) {
        continue
      }
      const px = el.scrollWidth - el.clientWidth
      const style = px > 3 ? getComputedStyle(el) : undefined
      const ox = style?.overflowX ?? 'visible'
      // `text-overflow: ellipsis` is a deliberate, visible truncation, not lost content. Browsers
      // only draw the ellipsis for inline content; a block child is still cut with no marker.
      const ellipsis = style?.textOverflow === 'ellipsis' && ox !== 'auto' && ox !== 'scroll'
        && [...el.children].every(c => getComputedStyle(c).display.startsWith('inline'))
      if (ox === 'visible' || ellipsis || overflowEls.some(o => o.contains(el))) {
        continue
      }
      overflowEls.push(el)
      const d = describe(el)
      overflow.push({
        ...place(el.getBoundingClientRect()),
        label: `${d?.kind ?? el.tagName.toLowerCase()} "${clean(textOf(el), 40)}"`,
        px,
        scrolls: ox === 'auto' || ox === 'scroll',
      })
    }
    return { overlaps, overlapsTotal, clipped, clippedTotal, overflow }
  }

  function chartBox(el: Element): HTMLElement | undefined {
    const host = el.closest('[class*="recharts-responsive-container"]')
    return host instanceof HTMLElement ? host : undefined
  }

  /** The canvas's own `<svg>` around `el`, tagged with its JSX line. */
  function ownSvg(el: Element): Element | undefined {
    return el.closest('svg[data-oc-src]') ?? undefined
  }

  /** `line chart "A, B" (x.canvas.tsx:42:9)` for text inside a chart, `svg (x.canvas.tsx:80:7)` inside a hand-drawn one. */
  function chartName(el: Element): string | undefined {
    const host = chartBox(el)
    if (!host) {
      const svg = ownSvg(el)
      return svg ? `svg (${svg.getAttribute('data-oc-src')})` : undefined
    }
    const d = chart(host)
    const src = chartSource(host)
    return `${d.kind}${d.label ? ` "${d.label}"` : ''}${src ? ` (${src})` : ''}`
  }

  function chartOverlap(a: { t: number; b: number; owner: Element }, b: { t: number; b: number; owner: Element }) {
    const host = chartBox(a.owner)
    const name = chartName(a.owner)
    if (!host) {
      const svg = ownSvg(a.owner)
      return svg && name && svg === ownSvg(b.owner) ? { chart: name } : {}
    }
    if (!name || host !== chartBox(b.owner)) {
      return {}
    }
    const values = Boolean(a.owner.closest('.recharts-label-list') && b.owner.closest('.recharts-label-list'))
    // Label gaps grow with the plot area, not the axes and legend; side-by-side labels (no vertical gap) need width, not height.
    const dy = Math.abs((a.t + a.b) / 2 - (b.t + b.b) / 2)
    const labelH = Math.max(a.b - a.t, b.b - b.t) + 2
    const height = host.getBoundingClientRect().height
    const plot = host.querySelector('.recharts-cartesian-grid')?.getBoundingClientRect().height || height
    const needPx = values && dy >= 2 && dy < labelH ? Math.ceil((height + plot * (labelH / dy - 1)) / 10) * 10 : undefined
    return { chart: name, ...withSrc(chartSource(host)), ...(values ? { values } : {}), ...(needPx ? { needPx } : {}) }
  }
}

/**
 * Runs in the page (Playwright `evaluate`) after axe-core is injected.
 * HTML text is axe's `color-contrast` violations only. SVG `<text>` is measured here when an
 * ancestor background is solid, against the filled shape painted under it if any. A fill with
 * alpha is composited onto that background, the way axe composites HTML color (palette colors such as `#0D855AE0`). An SVG's fill is its color, not a
 * parent's theme `color`. Skipped: text under `smallTextPx`
 * (SMALL TEXT), ellipsis, gradients, images, SVG text inside a chart, and the SDK's own colors on
 * the page surface (text ramp, stat tones, links, buttons). A tinted background still counts.
 * Must stay self-contained: no imports or outer references at runtime.
 */
export async function contrastEval(opts: {
  bounds: number[];
  pageTopPadPx: number;
  smallTextPx: number
}): Promise<ContrastHit[]> {
  const { bounds, pageTopPadPx, smallTextPx } = opts
  const HITS_MAX = 200
  // Bold strokes stay legible at lower contrast; white bold labels on mid-tone fills read fine.
  const minRatio = (el: Element): number => (parseInt(getComputedStyle(el).fontWeight, 10) >= 600 ? 2.5 : 3)
  const host = document.getElementById('root') ?? document.body
  const hits: ContrastHit[] = []
  const seen = new Set<Element>()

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
  const clean = (s: string): string => {
    const t = s.replace(/\s*\n\s*/g, ' · ').replace(/\s+/g, ' ').trim()
    return t.length > 40 ? `${t.slice(0, 39)}…` : t
  }

  type Rgb = [number, number, number, number]
  const parseRgb = (color: string): Rgb | undefined => {
    const m = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:(?:[,\s/]+)([\d.]+%?))?\s*\)/i)
    if (!m) {
      return undefined
    }
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
    return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), a]
  }
  const hex = (rgb: Rgb): string => `#${rgb.slice(0, 3).map(n => Math.round(n).toString(16).padStart(2, '0')).join('')}`
  const asHex = (color: string): string | undefined => {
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
  const channel = (c: number): number => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const luminance = (rgb: Rgb): number => 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
  const ratioOf = (fg: string, bg: string): number => {
    const a = parseRgb(`rgb(${parseInt(fg.slice(1, 3), 16)}, ${parseInt(fg.slice(3, 5), 16)}, ${parseInt(fg.slice(5, 7), 16)})`)
    const b = parseRgb(`rgb(${parseInt(bg.slice(1, 3), 16)}, ${parseInt(bg.slice(3, 5), 16)}, ${parseInt(bg.slice(5, 7), 16)})`)
    if (!a || !b) {
      return 1
    }
    const hi = Math.max(luminance(a), luminance(b))
    const lo = Math.min(luminance(a), luminance(b))
    return (hi + 0.05) / (lo + 0.05)
  }

  const hiddenDeep = (el: Element): boolean => {
    let n: Element | null = el
    while (n) {
      const s = getComputedStyle(n)
      if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') {
        return true
      }
      n = n.parentElement
    }
    return false
  }
  const ellipsis = (el: Element): boolean => {
    let n: Element | null = el
    while (n) {
      const s = getComputedStyle(n)
      const ox = s.overflowX
      if (s.textOverflow === 'ellipsis' && ox !== 'visible' && ox !== 'auto' && ox !== 'scroll') {
        return true
      }
      n = n.parentElement
    }
    return false
  }
  const imageBackground = (el: Element): boolean => {
    let n: Element | null = el
    while (n) {
      const img = getComputedStyle(n).backgroundImage
      if (img && img !== 'none') {
        return true
      }
      n = n.parentElement
    }
    return false
  }
  const paintedPx = (el: Element): number => {
    const px = parseFloat(getComputedStyle(el).fontSize)
    if (!px) {
      return 0
    }
    const svg = el instanceof SVGElement ? el.ownerSVGElement : null
    const vb = svg?.viewBox?.baseVal
    const drawn = svg?.getBoundingClientRect().width ?? 0
    const scale = vb && vb.width > 0 && drawn > 0 ? drawn / vb.width : 1
    return px * scale
  }
  const fillRgb = (el: Element): Rgb | undefined => {
    const fill = getComputedStyle(el).fill
    if (!fill || fill === 'none' || fill.startsWith('url')) {
      return undefined
    }
    return parseRgb(fill)
  }
  const composite = (fg: Rgb, bg: Rgb): Rgb => {
    const a = fg[3]
    return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1]
  }
  /** Opaque fill as-is, or a translucent fill painted on `bg`. */
  const paintedFill = (el: Element, bg: string): string | undefined => {
    const rgb = fillRgb(el)
    if (!rgb || rgb[3] <= 0.02) {
      return undefined
    }
    if (rgb[3] >= 0.99) {
      return hex(rgb)
    }
    const base = parseRgb(`rgb(${parseInt(bg.slice(1, 3), 16)}, ${parseInt(bg.slice(3, 5), 16)}, ${parseInt(bg.slice(5, 7), 16)})`)
    return base ? hex(composite(rgb, base)) : undefined
  }
  /** First opaque CSS background. A gradient or image on the way up is not a solid color. */
  const solidBackground = (el: Element): string | undefined => {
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
  /** Topmost filled shape under the text's center, painted before it in the same svg. */
  const shapeBehind = (t: Element): SVGGeometryElement | undefined => {
    const svg = t instanceof SVGElement ? t.ownerSVGElement : null
    if (!svg) {
      return undefined
    }
    const r = t.getBoundingClientRect()
    const center = new DOMPoint(r.left + r.width / 2, r.top + r.height / 2)
    let found: SVGGeometryElement | undefined
    for (const s of svg.querySelectorAll('rect, circle, ellipse, path, polygon')) {
      if (!(s instanceof SVGGeometryElement) || !(s.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        continue
      }
      const fill = getComputedStyle(s).fill
      if (!fill || fill === 'none' || s.closest('defs, clipPath, mask, marker, pattern') || hiddenDeep(s)) {
        continue
      }
      const m = s.getScreenCTM()
      if (m && s.isPointInFill(center.matrixTransform(m.inverse()))) {
        found = s
      }
    }
    return found
  }
  /** What the text is painted on: the shape under it composited onto the page, else the page. Gradient: unknown. */
  const backdrop = (t: Element, page: string): string | undefined => {
    const s = shapeBehind(t)
    if (!s) {
      return page
    }
    const cs = getComputedStyle(s)
    if (cs.fill.startsWith('url')) {
      return undefined
    }
    const rgb = parseRgb(cs.fill)
    if (!rgb) {
      return undefined
    }
    const fillOpacity = parseFloat(cs.fillOpacity)
    let alpha = rgb[3] * (Number.isNaN(fillOpacity) ? 1 : fillOpacity)
    const stop = s.ownerSVGElement?.parentElement
    for (let n: Element | null = s; n && n !== stop; n = n.parentElement) {
      alpha *= parseFloat(getComputedStyle(n).opacity)
    }
    const base = parseRgb(`rgb(${parseInt(page.slice(1, 3), 16)}, ${parseInt(page.slice(3, 5), 16)}, ${parseInt(page.slice(5, 7), 16)})`)
    return base ? hex(composite([rgb[0], rgb[1], rgb[2], alpha], base)) : undefined
  }
  const literalColor = (el: Element): string | undefined => {
    const styled = (el.getAttribute('style') || '').match(/(?:^|;)\s*(?:color|fill)\s*:\s*([^;]+)/i)?.[1]?.trim()
    if (styled && /^(#|rgb|hsl)/i.test(styled)) {
      // React writes `#2b6cb0` back as `rgb(43, 108, 176)`; hex is what the source has.
      const rgb = parseRgb(styled)
      return !rgb ? styled : rgb[3] >= 0.99 ? hex(rgb) : `${hex(rgb)}${Math.round(rgb[3] * 255).toString(16).padStart(2, '0')}`
    }
    for (const attr of ['fill', 'color']) {
      const v = el.getAttribute(attr)
      if (v && /^(#|rgb|hsl)/i.test(v)) {
        return v
      }
    }
    return undefined
  }
  /** SVG text: its tagged `<svg>`. HTML text: the nearest tagged element whose inline style sets a color or background. */
  const colorSource = (el: Element): Element | undefined => {
    if (el.closest('svg')) {
      return el.closest('[data-oc-src]') ?? undefined
    }
    for (let n: Element | null = el; n; n = n.parentElement) {
      if (n.hasAttribute('data-oc-src') && /(?:^|;)\s*(?:color|background(?:-color)?)\s*:/i.test(n.getAttribute('style') || '')) {
        return n
      }
    }
    return undefined
  }
  const snippet = (el: Element): string => {
    const raw = el instanceof HTMLElement ? el.innerText : el.textContent || ''
    return clean(raw)
  }
  const chartSvg = (el: Element): boolean => !!el.closest('svg') && !!el.closest('[data-oc-chart], .recharts-wrapper')
  // Stat / diff tones from the shim (`toneHex`). On the page surface they are the design.
  const TONE = new Set(['#1f8a65', '#cf2d56', '#e8a33d', '#2e79b5', '#8888a8', '#5a6cc0'])
  const neutralSurface = (hexColor: string): boolean => {
    const n = parseInt(hexColor.slice(1), 16)
    const r = (n >> 16) & 255
    const g = (n >> 8) & 255
    const b = n & 255
    const chroma = Math.max(r, g, b) - Math.min(r, g, b)
    const light = (r + g + b) / 3
    return chroma <= 12 && (light >= 236 || light <= 28)
  }
  /** `theme.text.*` is a near-black or near-white at an alpha. That ramp is the caption scale. */
  const rampColor = (color: string): boolean => {
    const rgb = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i)
    if (rgb) {
      const r = parseFloat(rgb[1])
      const g = parseFloat(rgb[2])
      const b = parseFloat(rgb[3])
      const a = rgb[4] === undefined ? 1 : parseFloat(rgb[4])
      const light = (r + g + b) / 3
      return a < 0.99 && Math.max(r, g, b) - Math.min(r, g, b) <= 12 && (light >= 230 || light <= 30)
    }
    const hex8 = color.match(/^#([0-9a-f]{8})$/i)
    if (!hex8) {
      return false
    }
    const n = parseInt(hex8[1], 16)
    const r = (n >> 24) & 255
    const g = (n >> 16) & 255
    const b = (n >> 8) & 255
    const a = n & 255
    const light = (r + g + b) / 3
    return a < 255 && Math.max(r, g, b) - Math.min(r, g, b) <= 12 && (light >= 230 || light <= 30)
  }
  const themeRamp = (el: Element): boolean => {
    // SVG text is painted with `fill`. HTML text uses the nearest inline `color`.
    if (el.namespaceURI === 'http://www.w3.org/2000/svg') {
      return rampColor(getComputedStyle(el).fill)
    }
    let n: Element | null = el
    while (n) {
      const m = (n.getAttribute('style') || '').match(/(?:^|;)\s*color\s*:\s*([^;]+)/i)
      if (m) {
        return rampColor(m[1].trim())
      }
      n = n.parentElement
    }
    return false
  }
  const designed = (el: Element, fg: string, bg: string): boolean => {
    if (el.closest('a, button')) {
      return true
    }
    return neutralSurface(bg) && (themeRamp(el) || TONE.has(fg))
  }
  const push = (el: Element, fg: string, bg: string, ratio: number, need: string) => {
    if (hits.length >= HITS_MAX) {
      return
    }
    const rect = el.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) {
      return
    }
    const text = snippet(el)
    if (!text) {
      return
    }
    const source = colorSource(el)
    const literal = literalColor(el) ?? (source && !el.closest('svg') ? literalColor(source) : undefined)
    const src = source?.getAttribute('data-oc-src') || undefined
    hits.push({
      ...place(rect),
      text,
      fg,
      bg,
      ratio,
      need,
      ...(literal ? { literal } : {}),
      ...(src ? { src } : {}),
    })
  }
  const fromTarget = (target: unknown): Element | null => {
    const last = Array.isArray(target) ? target[target.length - 1] : target
    const sel = Array.isArray(last) ? last[last.length - 1] : last
    if (typeof sel !== 'string') {
      return null
    }
    try {
      return document.querySelector(sel)
    } catch {
      return null
    }
  }

  type AxeData = { fgColor?: string; bgColor?: string; contrastRatio?: number; expectedContrastRatio?: string }
  type AxeNode = {
    element?: Element;
    target?: unknown;
    any?: Array<{ data?: AxeData }>;
    all?: Array<{ data?: AxeData }>;
    none?: Array<{ data?: AxeData }>
  }
  const axe = (window as unknown as {
    axe?: { run: (ctx: Element, options: unknown) => Promise<{ violations?: Array<{ nodes?: AxeNode[] }> }> }
  }).axe
  if (axe) {
    const result = await axe.run(host, {
      runOnly: ['color-contrast'],
      resultTypes: ['violations'],
      elementRef: true,
    })
    for (const node of result.violations?.flatMap(v => v.nodes ?? []) ?? []) {
      const el = node.element ?? fromTarget(node.target)
      // axe measures SVG text against CSS backgrounds only; the SVG pass below sees shapes under it.
      if (!el || seen.has(el) || el.closest('svg')) {
        continue
      }
      seen.add(el)
      if (hiddenDeep(el) || ellipsis(el) || imageBackground(el) || paintedPx(el) < smallTextPx) {
        continue
      }
      const data = [...(node.any ?? []), ...(node.all ?? []), ...(node.none ?? [])].find(c => c.data?.fgColor && c.data.bgColor)?.data
      if (!data?.fgColor || !data.bgColor || typeof data.contrastRatio !== 'number') {
        continue
      }
      const fg = asHex(data.fgColor)
      const bg = asHex(data.bgColor)
      const need = minRatio(el)
      if (!fg || !bg || designed(el, fg, bg) || data.contrastRatio >= need) {
        continue
      }
      push(el, fg, bg, data.contrastRatio, `${need}:1`)
    }
  }

  for (const t of host.querySelectorAll('svg text')) {
    if (seen.has(t) || hits.length >= HITS_MAX || chartSvg(t) || hiddenDeep(t) || ellipsis(t) || paintedPx(t) < smallTextPx) {
      continue
    }
    const page = solidBackground(t)
    const bg = page ? backdrop(t, page) : undefined
    const fg = bg ? paintedFill(t, bg) : undefined
    if (!fg || !bg || imageBackground(t)) {
      continue
    }
    let n: Element | null = t
    let faded = false
    while (n) {
      if (parseFloat(getComputedStyle(n).opacity) < 0.99) {
        faded = true
        break
      }
      n = n.parentElement
    }
    if (faded) {
      continue
    }
    const ratio = Math.floor(ratioOf(fg, bg) * 100) / 100
    const need = minRatio(t)
    if (ratio >= need || designed(t, fg, bg)) {
      continue
    }
    seen.add(t)
    push(t, fg, bg, ratio, `${need}:1`)
  }
  return hits
}

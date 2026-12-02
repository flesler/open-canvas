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
  minFont?: { px: number; sample: string }
}

export type TextChecks = {
  overlaps: Array<{ page: number; y: number; a: string; b: string; w: number; h: number }>;
  overlapsTotal: number;
  clipped: Array<{ page: number; y: number; text: string; px: number }>;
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
  series: SeriesStats[]
}

/** One line of visible text in reading order (`outline --text`). */
export type TextLine = { page: number; text: string }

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
  textLines?: TextLine[]
}

/** SVG text painted smaller than this is reported as hard to read. */
export const SMALL_TEXT_PX = 9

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

  function minFont(svg: SVGSVGElement): { px: number; sample: string } | undefined {
    const r = svg.getBoundingClientRect()
    const vb = svg.viewBox?.baseVal
    const scale = vb && vb.width > 0 && vb.height > 0 ? Math.min(r.width / vb.width, r.height / vb.height) : 1
    let min: { px: number; sample: string } | undefined
    for (const t of svg.querySelectorAll('text')) {
      const text = svgTextOf(t).trim()
      const size = parseFloat(getComputedStyle(t).fontSize) * scale
      if (text && !hidden(t) && !Number.isNaN(size) && (!min || size < min.px)) {
        min = { px: Math.round(size * 10) / 10, sample: clean(text, 24) }
      }
    }
    return min
  }

  type Desc = { kind: string; label: string; note?: string; leaf?: boolean; minFont?: { px: number; sample: string } }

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
  const walk = (el: Element, depth: number) => {
    if (el instanceof SVGSVGElement) {
      const r = el.getBoundingClientRect()
      const texts = Array.from(el.querySelectorAll('text'), svgTextOf).map(t => t.trim()).filter(Boolean)
      const font = texts.length ? minFont(el) : undefined
      const tooSmall = font !== undefined && font.px < smallTextPx
      if ((tooSmall || (r.width >= 48 && r.height >= 48)) && r.width > 0 && !hidden(el)) {
        const title = el.getAttribute('aria-label') || el.querySelector(':scope > title')?.textContent
        const label = title ? clean(title) : texts.length ? clean(`text: ${texts.slice(0, 4).join(' · ')}${texts.length > 4 ? ` +${texts.length - 4}` : ''}`) : ''
        push(r, depth, { kind: 'svg', label, minFont: font })
      }
      return
    }
    if (!(el instanceof HTMLElement) || ['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName) || hidden(el)) {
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
    for (const child of el.children) {
      walk(child, d ? depth + 1 : depth)
    }
  }
  for (const child of host.children) {
    walk(child, 0)
  }

  return { nodes, nodesOmitted, text: textChecks(), charts: chartData(), textLines: opts.withText ? readingText() : undefined }

  /**
   * Text in document order, one line per block. Table rows, stats and callouts are one line each;
   * blocks side by side on one visual line (flex rows) join with ` · `. Chart SVG text is skipped.
   */
  function readingText(): TextLine[] {
    const SVG_TEXTS_MAX = 12
    /** Blocks on one visual line join only inside a short container (a wrapped legend, not columns). */
    const ROW_LINES_MAX = 4
    const ROW_PX_MAX = 100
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
        const heading = [cur.block, block].some(b => /^H[1-6]$/.test(b.tagName))
        let common: Element | null = block.parentElement
        while (common && !common.contains(cur.block)) {
          common = common.parentElement
        }
        const oneRow = !!common && common.getBoundingClientRect().height < Math.max(ROW_LINES_MAX * first.height, ROW_PX_MAX)
        const sameLine = !heading && oneRow && first.left >= cur.right - 1 && overlap >= 0.5 * Math.min(cur.bottom - cur.top, first.height)
        if (sameLine) {
          cur.text += ' · '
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
      flags: { fill: boolean; donut: boolean; horizontal: boolean }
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
    const labels = Array.from(host.querySelectorAll('h1, h2, h3, h4, h5, h6, .mantine-Card-root'))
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
      out.push({
        ...place(rect),
        x: Math.max(0, Math.round(rect.left - contentLeft)),
        w: Math.round(rect.width),
        kind,
        label: head ? clean(textOf(head)) : '',
        categories: type === 'pie' || type === 'scatter'
          ? series.reduce((sum, s) => sum + s.count, 0)
          : Array.isArray(rec.categories) ? rec.categories.length : 0,
        series,
      })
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
      if (!clip || clip === document.body) {
        continue
      }
      const c = clip.getBoundingClientRect()
      const out = Math.max(c.left - rect.left, rect.right - c.right, c.top - rect.top, rect.bottom - c.bottom)
      // Short labels ("8") lose a quarter of their glyphs well before 3px.
      if (out > Math.max(1.5, Math.min(3, rect.width / 4))) {
        clippedTotal += 1
        if (clipped.length < LIST_MAX) {
          clipped.push({ ...place(rect), text, px: Math.round(out) })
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
        const w = Math.min(a.r, b.r) - Math.max(a.l, b.l)
        const h = Math.min(a.b, b.b) - Math.max(a.t, b.t)
        if (w < 2 || h < 0.25 * Math.min(a.b - a.t, b.b - b.t)) {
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
          overlaps.push({ ...at, a: a.text, b: b.text, w: Math.round(w), h: Math.round(h) })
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
}

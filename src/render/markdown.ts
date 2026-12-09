/**
 * Markdown of a rendered canvas: headings, tables, callouts, stats, and chart
 * data from the probe. Not the `check` text snapshot (that one is a line diff).
 */

export type MarkdownChart = {
  type?: string;
  categories?: unknown[];
  series?: Array<{ name?: unknown; data?: unknown[]; axis?: unknown }>;
  data?: Array<{ label?: unknown; name?: unknown; value?: unknown }>;
  flags?: { fill?: boolean; donut?: boolean; horizontal?: boolean };
  /** Reference lines recorded by the chart probe. */
  guides?: Array<{ label?: unknown; value?: unknown }>;
  /** `valuePrefix` / `valueSuffix` from the chart, already trimmed. */
  prefix?: string;
  suffix?: string
}

export type MarkdownPiece = {
  page: number;
  y: number;
  /** Consecutive stats on one row collapse to a single line. */
  join?: 'stat';
  markdown?: string;
  chart?: { title: string; rec: MarkdownChart; shown?: string; note?: string; guides?: string }
}

export function renderMarkdown(pieces: MarkdownPiece[]): string {
  const merged = mergeRows(mergeStats(attachCaptions(pieces)))
  const multi = new Set(merged.map(p => p.page)).size > 1
  const out: string[] = []
  let page = 0
  for (const piece of merged) {
    if (multi && piece.page !== page) {
      page = piece.page
      if (out.length) {
        out.push('')
      }
      out.push(`<!-- page:${page} -->`, '')
    }
    const md = piece.chart
      ? formatChartMarkdown(piece.chart.title, piece.chart.rec, piece.chart.shown, piece.chart.note, piece.chart.guides)
      : piece.markdown && wrapDots(piece.markdown)
    if (md?.trim()) {
      out.push(md.trim(), '')
    }
  }
  return `${out.join('\n').trim()}\n`
}

/**
 * Runs in the page. Self-contained: Playwright serializes this function alone.
 */
export function markdownEval(opts: {
  bounds: number[];
  pageTopPadPx: number;
  chartProbe?: { global: string; attr: string }
}): MarkdownPiece[] {
  const SVG_LABELS_MAX = 24
  /** Same cap idea as `ROW_MERGE_MAX_JOINED` in `mergeRows` (eval is serialized alone). */
  const rowJoinCap = 200
  const svgTextMarkdown = (svg: SVGSVGElement): string | undefined => {
    const aria = svg.getAttribute('aria-label')?.trim()
    const clustered = clusterSvgLabels(svg)
    if (aria && clustered) {
      return `${aria}\n\n${clustered}`
    }
    if (aria) {
      return aria
    }
    return clustered
  }
  const clusterSvgLabels = (svg: SVGSVGElement): string | undefined => {
    const nodes = [...svg.querySelectorAll('text')]
      .filter(n => !n.closest('[data-oc-md="skip"]'))
      .map((n) => {
        const t = (n.textContent || '').replace(/\s+/g, ' ').trim()
        if (!t) {
          return undefined
        }
        const box = n.getBoundingClientRect()
        return { t, x: box.x, y: box.y }
      })
      .filter((n): n is { t: string; x: number; y: number } => Boolean(n))
    if (!nodes.length) {
      return undefined
    }
    const bucketPx = 8
    const buckets = new Map<number, Array<{ t: string; x: number }>>()
    for (const n of nodes) {
      const key = Math.round(n.y / bucketPx) * bucketPx
      const row = buckets.get(key) ?? []
      row.push(n)
      buckets.set(key, row)
    }
    const rows = [...buckets.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, items]) => items.sort((a, b) => a.x - b.x).map(i => i.t).join(' · '))
    const joined = rows.join('\n')
    if (rows.length === 1 && rows[0].split(' · ').length > SVG_LABELS_MAX) {
      return undefined
    }
    if (joined.length > rowJoinCap * 2) {
      return undefined
    }
    return joined
  }
  const host = document.getElementById('root') ?? document.body
  const probe = opts.chartProbe
  const store = probe
    ? (window as unknown as Record<string, Record<string, MarkdownChart> | undefined>)[probe.global]
    : undefined
  const pieces: MarkdownPiece[] = []

  const pageOf = (el: Element): { page: number; y: number } => {
    const top = el.getBoundingClientRect().top + window.scrollY
    const bounds = opts.bounds
    let i = 0
    const last = Math.max(0, bounds.length - 2)
    for (; i <= last; i++) {
      if (top >= bounds[i] && (i === last || top < bounds[i + 1])) {
        break
      }
    }
    if (i > last) {
      i = last
    }
    return { page: i + 1, y: Math.max(0, Math.round(top - (bounds[i] ?? 0))) }
  }
  const hidden = (el: Element): boolean => {
    const s = getComputedStyle(el)
    return s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0'
  }
  /** Visible text, with external links as `[text](url)` (swapped into the live DOM for `innerText`, then restored). */
  const external = (a: Element) => /^(https?:|mailto:)/i.test(a.getAttribute('href') ?? '') && Boolean((a.textContent || '').trim())
  const linkText = (text: string) => text.replace(/[[\]]/g, '\\$&')
  const plain = (el: Element, lines = ' '): string => {
    const bolds = [...el.querySelectorAll('b, strong')]
      .filter(b => !b.parentElement?.closest('b, strong') && !b.querySelector('a[href]') && (b.textContent || '').trim())
    const boldKept = bolds.map(b => [...b.childNodes])
    bolds.forEach((b) => {
      b.replaceChildren(document.createTextNode(`**${(b.textContent || '').replace(/\s+/g, ' ').trim()}**`))
    })
    const links = [...el.querySelectorAll('a[href]')].filter(external)
    const kept = links.map(a => [...a.childNodes])
    links.forEach((a) => {
      const text = linkText((a.textContent || '').replace(/\s+/g, ' ').trim())
      a.replaceChildren(document.createTextNode(`[${text}](${a.getAttribute('href')})`))
    })
    const text = (el instanceof HTMLElement ? el.innerText : el.textContent || '').trim().replace(/\s*\n\s*/g, lines).replace(/\s+/g, ' ')
    links.forEach((a, i) => a.replaceChildren(...kept[i]))
    bolds.forEach((b, i) => b.replaceChildren(...boldKept[i]))
    return text
  }
  /** Text typed directly into a container next to its children (`Name <a>↗</a>`) would be lost walking only the children. */
  const ownText = (el: Element): boolean => [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim())
  const push = (el: Element, markdown: string, join?: 'stat') => {
    const text = markdown.trim()
    if (!text) {
      return
    }
    const at = pageOf(el)
    pieces.push({ ...at, markdown: text, ...(join ? { join } : {}) })
  }
  const recorded = (el: Element): MarkdownChart | undefined => {
    if (!probe || !store) {
      return undefined
    }
    return store[el.getAttribute(probe.attr) ?? '']
  }
  const isChart = (el: Element): boolean => {
    const rec = recorded(el)
    if (!rec || !probe) {
      return false
    }
    const outer = el.parentElement?.closest(`[${probe.attr}]`)
    return !outer || !recorded(outer)
  }
  const shownOf = (el: Element): string => {
    const labels = [...new Set([...el.querySelectorAll('*')]
      .filter(n => n.childElementCount === 0 && !n.closest('svg'))
      .map(n => (n.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(t => t.length > 1 && !/^\d+(\.\d+)?$/.test(t)))]
    const kept = labels.filter(t => !labels.some(other => other !== t && (other.startsWith(`${t} `) || other.startsWith(`${t}%`))))
    return kept.slice(0, 8).join(' · ')
  }
  const guidesOf = (el: Element, rec: MarkdownChart): string => {
    const cats = (rec.categories ?? []).map(c => String(c).trim()).filter(Boolean)
    const names = (rec.series ?? []).map(s => String(s.name ?? '').trim()).filter(Boolean)
    const known = (label: string) => [...cats, ...names].some(c => c && (label === c || label.includes(c)))
    const labels = [...el.querySelectorAll('svg text')]
      .filter(n => n.parentElement?.tagName.toLowerCase() !== 'text')
      .map(n => (n.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(t => /[A-Za-z]{3,}/.test(t) && !/^[$€£\d]/.test(t) && !known(t) && !/total/i.test(t) && !t.includes('…'))
    return [...new Set(labels)].slice(0, 6).join(' · ')
  }

  const visit = (el: Element) => {
    if (!(el instanceof HTMLElement) && !(el instanceof SVGSVGElement)) {
      return
    }
    if (hidden(el)) {
      return
    }
    if (el instanceof HTMLElement && el.closest('[data-oc-md="skip"]')) {
      return
    }
    if (el instanceof SVGSVGElement) {
      if (probe && el.closest(`[${probe.attr}]`)) {
        return
      }
      const svgMd = svgTextMarkdown(el)
      if (svgMd) {
        push(el, svgMd)
      }
      return
    }
    const diffMd = diffMarkdown(el)
    if (diffMd) {
      push(el, diffMd)
      return
    }
    const todoMd = todoMarkdown(el)
    if (todoMd) {
      push(el, todoMd)
      return
    }
    if (isChart(el)) {
      const card = el.closest('.mantine-Card-root')
      const header = card?.firstElementChild
      const title = header && header !== el && !header.contains(el) ? plain(header) : ''
      const at = pageOf(el)
      const shown = shownOf(el)
      const guides = guidesOf(el, recorded(el) ?? {})
      pieces.push({
        ...at,
        chart: {
          title,
          rec: recorded(el) ?? {},
          ...(shown ? { shown } : {}),
          ...(guides ? { guides } : {}),
        },
      })
      return
    }
    const tag = el.tagName
    if (tag === 'A' && external(el) && !el.querySelector('table, h1, h2, h3, h4, h5, h6, svg')) {
      // A whole card can be one link (a quote with its source); its children would drop the href.
      push(el, `[${linkText(plain(el, ' · '))}](${el.getAttribute('href')})`)
      return
    }
    if (tag === 'TABLE') {
      push(el, tableMarkdown(el))
      return
    }
    if (/^H[1-6]$/.test(tag)) {
      const level = Number(tag[1])
      push(el, `${'#'.repeat(level)} ${plain(el)}`)
      return
    }
    if (el.classList.contains('mantine-Alert-root')) {
      const title = el.querySelector('.mantine-Alert-title')
      const message = el.querySelector('.mantine-Alert-message, .mantine-Alert-body')
      const head = title ? plain(title) : ''
      let body = message ? plain(message) : plain(el)
      if (head && body.startsWith(head)) {
        body = body.slice(head.length).replace(/^[\s:·—–-]+/, '').trim()
      }
      if (head && body) {
        push(el, `> **${head}** — ${body}`)
      } else if (head) {
        push(el, `> **${head}**`)
      } else if (body) {
        push(el, `> ${body}`)
      }
      return
    }
    const first = el.firstElementChild
    if (first?.hasAttribute('data-canvas-stat-value') && el.children.length === 2) {
      push(el, `**${plain(first)}** ${plain(el.children[1])}`, 'stat')
      return
    }
    if (tag === 'PRE') {
      const code = (el.textContent || '').replace(/\s+$/, '')
      if (code.trim()) {
        push(el, `\`\`\`\n${code}\n\`\`\``)
      }
      return
    }
    if (tag === 'UL' || tag === 'OL') {
      const items = [...el.children].filter(c => c.tagName === 'LI' && !hidden(c))
      items.forEach((li, i) => {
        push(li, tag === 'OL' ? `${i + 1}. ${plain(li)}` : `- ${plain(li)}`)
      })
      return
    }
    const kids = [...el.children].filter(c => !hidden(c))
    const isStat = (k: Element) => Boolean(k.firstElementChild?.hasAttribute('data-canvas-stat-value')) && k.children.length === 2
    const statHost = kids.find(isStat)
    // A row of stats is not one stat with hints; each stat prints on its own and they join as a row.
    if (statHost && kids.length <= 3 && kids.every(k => k === statHost || (!isStat(k) && k.querySelector('table, h1, h2, [data-oc-chart], [data-canvas-stat-value]') === null))) {
      const hints = kids.filter(k => k !== statHost).map(k => plain(k)).filter(Boolean)
      const line = [`**${plain(statHost.children[0])}** ${plain(statHost.children[1])}`, ...hints].join(' — ')
      push(el, line, 'stat')
      return
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      const control = el as HTMLInputElement
      const value = control.type === 'checkbox' || control.type === 'radio' ? (control.checked ? 'yes' : 'no') : control.value
      if (value) {
        const name = control.getAttribute('aria-label')
        push(el, name ? `${name}: ${value}` : value)
      }
      return
    }
    if (kids.length >= 2 && kids.every(k => k.classList.contains('mantine-Badge-root'))) {
      const bits = kids.map((k) => {
        const name = plain(k)
        return k.getAttribute('data-variant') === 'filled' ? `${name} (selected)` : name
      })
      push(el, bits.join(' · '))
      return
    }
    if (
      el.classList.contains('mantine-Card-root')
      && !el.querySelector('table, .mantine-Alert-root, [data-canvas-stat-value], h1, h2, h3')
      && !(probe && el.querySelector(`[${probe.attr}]`))
    ) {
      const bits: string[] = []
      const gather = (node: Element) => {
        if (hidden(node)) {
          return
        }
        if (node.classList.contains('mantine-Badge-root') || node.childElementCount === 0) {
          const text = plain(node)
          if (text) {
            bits.push(text)
          }
          return
        }
        for (const child of node.children) {
          gather(child)
        }
      }
      gather(el)
      if (bits.length && bits.length <= 6) {
        push(el, bits.join(' — '))
        return
      }
    }
    if (probe && el.classList.contains('mantine-Card-root') && el.querySelector(`[${probe.attr}]`)) {
      // The chart block carries the header. Walk the rest for captions.
      for (const child of kids.slice(1)) {
        visit(child)
      }
      return
    }
    if (el.classList.contains('mantine-Card-root') && kids[0] && !el.querySelector('[data-canvas-stat-value]')) {
      const header = kids[0]
      const headerText = plain(header)
      // CardHeader is a shallow row. CardBody wraps the whole story and must be walked.
      if (headerText && header.querySelector('p, div, ul, ol, table') === null && !/^H[1-6]$/.test(header.tagName)) {
        push(header, `**${headerText}**`)
        for (const child of kids.slice(1)) {
          visit(child)
        }
        return
      }
    }
    if (!kids.length) {
      push(el, plain(el))
      return
    }
    const prose = tag === 'P' || tag === 'BUTTON' || tag === 'LI' || tag === 'LABEL'
    if ((prose || ownText(el)) && !el.querySelector('table, h1, h2, h3, h4, h5, h6, svg, .mantine-Alert-root, [data-canvas-stat-value]')) {
      // Lines inside a container (a card's title over its meta) stay apart; a paragraph's inline badges do not.
      push(el, plain(el, prose ? ' ' : ' · '))
      return
    }
    for (const child of kids) {
      visit(child)
    }
  }

  for (const child of host.children) {
    visit(child)
  }
  return pieces

  /** A unified diff is one fence. Each row is a sign span (`+`, `-`, or a space) plus one `<pre>`. */
  function diffMarkdown(el: Element): string | undefined {
    const rows = [...el.children].filter(row => !hidden(row))
    if (rows.length < 2) {
      return undefined
    }
    const lines: string[] = []
    for (const row of rows) {
      const pres = [...row.children].filter(child => child.tagName === 'PRE')
      if (pres.length !== 1) {
        return undefined
      }
      let sign: '+' | '-' | ' ' | undefined
      for (const child of row.children) {
        if (child.tagName === 'PRE') {
          continue
        }
        const raw = child.textContent ?? ''
        const compact = raw.replace(/\s+/g, '')
        if (compact === '+' || compact === '-') {
          sign = compact
        } else if (compact === '' && raw.includes(' ')) {
          sign = ' '
        } else if (compact !== '' && !/^\d+$/.test(compact)) {
          return undefined
        }
      }
      if (!sign) {
        return undefined
      }
      lines.push(`${sign}${(pres[0].textContent ?? '').replace(/\n$/, '')}`)
    }
    return `\`\`\`\n${lines.join('\n')}\n\`\`\``
  }

  /** Todo rows: a button, a status circle, and a label. The mark is the icon the PNG draws. */
  function todoMarkdown(el: Element): string | undefined {
    const rows = [...el.children].filter(row => !hidden(row))
    if (rows.length < 2 || rows.some(row => row.tagName !== 'BUTTON')) {
      return undefined
    }
    const items: string[] = []
    for (const row of rows) {
      const svg = row.querySelector('svg')
      if (!svg?.querySelector('circle')) {
        return undefined
      }
      const box = svg.getBoundingClientRect()
      if (box.width > 16 || box.height > 16) {
        return undefined
      }
      const label = [...row.querySelectorAll('span')].map(span => plain(span)).filter(Boolean).join(' ')
      if (!label) {
        return undefined
      }
      const paths = [...svg.querySelectorAll('path')].map(path => path.getAttribute('d') ?? '')
      const mark = paths.some(d => (d.match(/M/g) ?? []).length >= 2)
        ? '[-]'
        : paths.length
          ? '[x]'
          : [...svg.querySelectorAll('circle')].some((c) => {
            const fill = c.getAttribute('fill')
            return Boolean(fill && fill !== 'none')
          })
            ? '[~]'
            : '[ ]'
      items.push(`- ${mark} ${label}`)
    }
    return items.join('\n')
  }

  /** SDK table tones are a background on the row. Same five colors, many canvases. */
  function rowMark(tr: Element): string {
    const raw = getComputedStyle(tr).backgroundColor
    const match = raw.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/)
    if (!match) {
      return ''
    }
    const key = `${Number(match[1])},${Number(match[2])},${Number(match[3])}`
    const tones: Record<string, string> = {
      '31,138,101': 'success',
      '207,45,86': 'danger',
      '232,163,61': 'warning',
      '46,121,181': 'info',
      '136,136,168': 'neutral',
    }
    return tones[key] ?? ''
  }

  function tableMarkdown(table: HTMLElement): string {
    const trs = [...table.querySelectorAll('tr')]
    const marks = trs.map(rowMark)
    const tinted = marks.some(Boolean)
    const rows = trs.map((tr, i) => {
      const cells = [...tr.children].map(cell => plain(cell))
      return tinted ? [marks[i], ...cells] : cells
    }).filter(r => r.some(Boolean))
    if (!rows.length) {
      return ''
    }
    const width = Math.max(...rows.map(r => r.length))
    const head = rows[0].concat(Array(Math.max(0, width - rows[0].length)).fill(''))
    if (tinted) {
      head[0] = 'tone'
    }
    const sep = head.map(() => '---')
    const body = rows.slice(1)
    const line = (r: string[]) => `|${r.map(c => c.replace(/\|/g, '\\|')).join('|')}|`
    return [line(head), line(sep), ...body.map(r => line(r.concat(Array(Math.max(0, width - r.length)).fill(''))))].join('\n')
  }
}

/** A row of many short labels is one unscannable line. A section row of this length stays one line. */
const DOT_ROW = 12

function wrapDots(text: string): string {
  if (text.includes('\n') || text.startsWith('|') || text.startsWith('```') || text.startsWith('#')) {
    return text
  }
  const parts = text.split(' · ')
  if (parts.length <= DOT_ROW) {
    return text
  }
  const rows: string[] = []
  for (let i = 0; i < parts.length; i += DOT_ROW) {
    rows.push(parts.slice(i, i + DOT_ROW).join(' · '))
  }
  return rows.join('\n')
}

/** Separators drawn as their own element between row items (`a <span>·</span> b`). */
const SEPARATOR_ONLY = /^[·•|]+$/
/** A list number or bullet drawn as its own element beside the item. */
const LIST_MARK = /^(?:\d+[.)]|•)$/
/** A kicker has no lowercase (`PART 1 · FOR REVIEWERS`, a step number); body copy beside a heading is not one. */
const KICKER = /^[^\p{Ll}]+$/u
/** Longer blocks side by side are columns of prose, not one row. */
const ROW_PIECE_MAX = 100
/** Same-row merge stops before legend or axis tick soup (incoming piece only). */
const ROW_MERGE_MAX_JOINED = ROW_PIECE_MAX * 2
const ROW_MERGE_SOUP_SEGMENTS = 6

/**
 * Short blocks on one visual row stay on one line, the way a layout dump keeps columns together.
 * A kicker beside or above-adjacent a heading joins the heading, and a list mark joins its item.
 */
function mergeRows(pieces: MarkdownPiece[]): MarkdownPiece[] {
  const out: MarkdownPiece[] = []
  const lastLen = new WeakMap<MarkdownPiece, number>()
  for (const piece of pieces) {
    if (piece.markdown && SEPARATOR_ONLY.test(piece.markdown)) {
      continue
    }
    const prev = out[out.length - 1]
    const sameRow = prev && prev.page === piece.page && Math.abs(prev.y - piece.y) < 24 && !prev.chart && !piece.chart
    if (sameRow && prev.markdown && piece.markdown && LIST_MARK.test(prev.markdown)) {
      prev.markdown = prev.markdown === '•' ? `- ${piece.markdown}` : `${prev.markdown} ${piece.markdown}`
      continue
    }
    const heading = piece.markdown?.match(/^(#+)\s+/)
    if (sameRow && heading && prev.markdown && KICKER.test(prev.markdown) && !prev.markdown.startsWith('#') && prev.markdown.length <= ROW_PIECE_MAX && !/^[|>]/.test(prev.markdown)) {
      prev.markdown = `${heading[1]} ${prev.markdown} · ${piece.markdown?.slice(heading[0].length)}`
      continue
    }
    const row = piece.markdown && prev?.markdown && !piece.chart && !prev.chart
      && prev.page === piece.page
      && Math.abs(prev.y - piece.y) < 24
      && !prev.markdown.includes('\n') && !piece.markdown.includes('\n')
      && !prev.markdown.startsWith('|') && !piece.markdown.startsWith('|')
      && !prev.markdown.startsWith('>') && !piece.markdown.startsWith('>')
      && !piece.markdown.startsWith('#')
      && (lastLen.get(prev) ?? prev.markdown.length) <= ROW_PIECE_MAX && piece.markdown.length <= ROW_PIECE_MAX
    if (row && prev.markdown && piece.markdown) {
      const segments = (s: string) => (s.match(/·/g) ?? []).length
      const mark = prev.markdown.match(/^(#+)\s+/)
      const left = mark ? prev.markdown.slice(mark[0].length) : prev.markdown
      const joined = mark ? `${mark[1]} ${left} · ${piece.markdown}` : `${prev.markdown} · ${piece.markdown}`
      if (
        segments(piece.markdown) >= ROW_MERGE_SOUP_SEGMENTS
        || joined.length > ROW_MERGE_MAX_JOINED
      ) {
        out.push({ ...piece })
        continue
      }
      prev.markdown = joined
      lastLen.set(prev, piece.markdown.length)
      continue
    }
    out.push({ ...piece })
  }
  return out
}

function mergeStats(pieces: MarkdownPiece[]): MarkdownPiece[] {
  const out: MarkdownPiece[] = []
  for (const piece of pieces) {
    const prev = out[out.length - 1]
    if (piece.join === 'stat' && piece.markdown && prev?.join === 'stat' && prev.markdown && prev.page === piece.page && Math.abs(prev.y - piece.y) < 24) {
      prev.markdown = `${prev.markdown} · ${piece.markdown}`
      continue
    }
    out.push({ ...piece })
  }
  return out
}

/** A short line just above a chart is its axis caption; one just below stays with that chart. */
function attachCaptions(pieces: MarkdownPiece[]): MarkdownPiece[] {
  const out: MarkdownPiece[] = []
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i]
    const next = pieces[i + 1]
    if (isCaption(piece) && next?.chart && next.y >= piece.y && next.y - piece.y < 72) {
      out.push({ ...next, chart: { ...next.chart, note: piece.markdown } })
      i += 1
      continue
    }
    const prev = out[out.length - 1]
    if (isCaption(piece) && prev?.chart && piece.y > prev.y) {
      prev.chart = { ...prev.chart, note: [prev.chart.note, piece.markdown].filter(Boolean).join('\n') }
      continue
    }
    out.push({ ...piece })
  }
  return out
}

function isCaption(piece: MarkdownPiece): piece is MarkdownPiece & { markdown: string } {
  return Boolean(
    piece.markdown
    && !piece.chart
    && piece.markdown.length < 80
    && !piece.markdown.startsWith('#')
    && !piece.markdown.startsWith('>')
    && !piece.markdown.startsWith('|')
    && !piece.markdown.startsWith('**')
    && !piece.markdown.startsWith('- ')
    && !piece.markdown.includes(' · ')
    && !piece.markdown.includes('\n'),
  )
}

function formatChartMarkdown(title: string, rec: MarkdownChart, shown?: string, note?: string, guides?: string): string {
  const kind = chartKind(rec)
  // Untitled charts usually sit under a heading already; the kind rides on the caption instead of a line of its own.
  const lines = title
    ? [`**${title.replace(/\s+/g, ' ').trim()}** — ${kind}`, ...(note ? [note] : [])]
    : [note ? `${note} (${kind})` : `(${kind})`]
  const legend = legendBeyondTable(shown, rec)
  if (legend) {
    lines.push(legend)
  }
  const marks = referenceLineText(rec)
  const scraped = guides?.split(' · ').filter(part => !marks?.includes(part)).join(' · ')
  if (marks) {
    lines.push(marks)
  }
  if (scraped) {
    lines.push(scraped)
  }
  const unit = unitText(rec, `${title}\n${note ?? ''}`)
  if (unit) {
    lines.push(unit)
  }
  const table = chartTable(rec)
  if (table) {
    lines.push('', table)
  }
  // A legend is one line of middots; the table below must not keep wrapDots from seeing it.
  return lines.join('\n').split('\n').map(wrapDots).join('\n')
}

/** Legend text the series table does not already name, such as a pie's "Passing 75%". */
function legendBeyondTable(shown: string | undefined, rec: MarkdownChart): string | undefined {
  if (!shown) {
    return undefined
  }
  const known = new Set(
    [...(rec.categories ?? []), ...(rec.series ?? []).map(s => s.name)].map(v => String(v ?? '').trim()).filter(Boolean),
  )
  const extra = shown.split(' · ').map(part => part.trim()).filter(part => part && !known.has(part))
  return extra.length ? extra.join(' · ') : undefined
}

/** `unit %`, or `unit $…s` when the chart has both a prefix and a suffix. */
function unitText(rec: MarkdownChart, hay: string): string | undefined {
  const parts = [rec.prefix, rec.suffix]
    .map(part => part?.trim() ?? '')
    .filter(part => part && !mentionsUnit(hay, part))
  return parts.length ? `unit ${parts.join('…')}` : undefined
}

/** `%` and `$` match anywhere. `s` matches a token, so a caption that says "seconds" does not hide it. */
function mentionsUnit(hay: string, unit: string): boolean {
  if (/^[^A-Za-z0-9]+$/.test(unit)) {
    return hay.includes(unit)
  }
  return hay.split(/[^A-Za-z0-9]+/).includes(unit)
}

/** `SLO 99.9`. The label alone is what the SVG scrape used to keep. */
function referenceLineText(rec: MarkdownChart): string | undefined {
  const lines = (rec.guides ?? []).flatMap((guide) => {
    const label = guide.label == null ? '' : String(guide.label).trim()
    const value = guide.value == null || guide.value === '' ? '' : String(guide.value).trim()
    const named = value !== '' && new RegExp(`(^|[^\\d.])${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\d.])`).test(label)
    const text = label && value && !named ? `${label} ${value}` : label || value
    return text ? [text] : []
  })
  return lines.length ? lines.join(' · ') : undefined
}

function chartKind(rec: MarkdownChart): string {
  const type = rec.type ?? 'chart'
  const flags = rec.flags ?? {}
  if (type === 'pie') {
    return flags.donut ? 'donut chart' : 'pie chart'
  }
  if (type === 'line') {
    return flags.fill ? 'area chart' : 'line chart'
  }
  if (type === 'bar') {
    return flags.horizontal ? 'horizontal bar chart' : 'bar chart'
  }
  if (type === 'area') {
    return 'area chart'
  }
  if (type === 'composed') {
    return 'composed chart'
  }
  if (type === 'scatter') {
    return 'scatter chart'
  }
  return type === 'chart' ? 'chart' : `${type} chart`
}

const COLS_MAX = 40

function seriesLabel(s: { name?: unknown; axis?: unknown }): string {
  const name = String(s.name ?? '')
  const axis = s.axis == null || s.axis === '' || s.axis === 'left' ? '' : ` (${s.axis})`
  return `${name}${axis}`
}

function chartTable(rec: MarkdownChart): string | undefined {
  const pies = Array.isArray(rec.data) ? rec.data.filter(d => d && (d.label != null || d.name != null || d.value != null)) : []
  const series = Array.isArray(rec.series) ? rec.series.filter(s => Array.isArray(s.data) && s.data.length) : []
  if (!series.length && pies.length) {
    const rows = pies.map(d => [d.label ?? d.name ?? '', d.value])
    const nums = pies.map(d => Number(d.value))
    if (nums.every(n => Number.isFinite(n))) {
      rows.push(['Total', nums.reduce((sum, n) => sum + n, 0)])
    }
    return mdTable([indexHeader(rec, true), 'value'], rows)
  }
  if (!series.length) {
    return undefined
  }
  const categories = Array.isArray(rec.categories) ? rec.categories : []
  const width = Math.min(COLS_MAX, Math.max(categories.length, ...series.map(s => s.data?.length ?? 0)))
  const cats = Array.from({ length: width }, (_, i) => categories[i] ?? i + 1)
  const tall = width > 8 && width > series.length
  const headers = tall ? [indexHeader(rec), ...series.map(seriesLabel)] : [indexHeader(rec), ...cats]
  const rows = tall
    ? cats.map((cat, i) => [cat, ...series.map(s => s.data?.[i] ?? '')])
    : series.map(s => [seriesLabel(s), ...(s.data ?? []).slice(0, width)])
  const extra = Math.max(categories.length, ...series.map(s => s.data?.length ?? 0)) - width
  const note = extra > 0 ? `\n\n… ${extra} more ${tall ? 'rows' : 'columns'}` : ''
  return mdTable(headers, rows) + note
}

function mdTable(headers: unknown[], rows: unknown[][]): string {
  const line = (r: unknown[]) => `|${r.map(c => cell(c)).join('|')}|`
  const sep = `|${headers.map(() => '---').join('|')}|`
  return [line(headers), sep, ...rows.map(r => line(headers.map((_, i) => r[i] ?? '')))].join('\n')
}

function cell(value: unknown): string {
  if (value == null) {
    return ''
  }
  return String(value).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim()
}

function indexHeader(rec: MarkdownChart, pie = false): string {
  if (pie) {
    return 'label'
  }
  const cats = (rec.categories ?? []).map(c => String(c).trim()).filter(Boolean)
  return cats.length ? 'category' : 'series'
}

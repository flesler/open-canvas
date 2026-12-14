import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import type { Browser } from 'playwright'
import { beforeAll, describe, expect, it } from 'vitest'
import { pathInPkg } from '../util/paths.js'
import { sharedBrowser } from './chromiumSession.js'
import { forTests } from './index.js'
import { CHART_PROBE, contrastEval, outlineEval } from './outlineEval.js'

const require = createRequire(pathInPkg('package.json'))

const { isolatePageEval, isolateSelectors, narrow, watchPage, writePdf } = forTests

const HEADROOM_PX = 1

function pdfPageCount(buf: Buffer): number {
  const match = buf.toString('latin1').match(/\/Count\s+(\d+)/)
  if (!match) {
    throw new Error('PDF page count not found')
  }
  return Number(match[1])
}

function pdfPageMediaBoxHeights(buf: Buffer): number[] {
  const text = buf.toString('latin1')
  const heights: number[] = []
  for (const match of text.matchAll(
    /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g,
  )) {
    heights.push(Number(match[4]))
  }
  if (heights.length === 0) {
    throw new Error('PDF MediaBox heights not found')
  }
  return heights
}

let browser: Browser

beforeAll(async () => {
  browser = await sharedBrowser()
})

describe('writePdf', () => {
  it('fits a 100vh root with padding on one page', async () => {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
    await page.setContent(`
      <body style="margin:0">
        <div style="min-height:100vh;padding:28px 32px 40px">
          <div style="height:1500px">tall content</div>
        </div>
      </body>
    `)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-pdf-'))
    const out = path.join(dir, 'out.pdf')
    await writePdf(page, {
      outDir: dir,
      buildDir: dir,
      stem: 'out',
      options: {
        page: { viewport: { width: 800, height: 600 } },
        screenshot: {},
        pdf: { printBackground: true },
      },
    }, out)
    expect(pdfPageCount(fs.readFileSync(out))).toBe(1)
    await page.close()
  })

  function pxToPt(px: number): number {
    return Math.round((px * 72) / 96)
  }

  it('sizes short multi-page canvases to their content, not an A4 sheet', async () => {
    const widthPx = 1280
    const a4SheetPx = Math.round(widthPx * (297 / 210))
    const breakHtml = '<div style="break-before:page;height:0"></div>'
    const page = await browser.newPage({ viewport: { width: widthPx, height: 600 } })
    await page.setContent(`
      <style>@media print { body { box-decoration-break: clone; } }</style>
      <body style="margin:0;padding:24px 32px">
        <p>P1</p>${breakHtml}<p>P2</p>${breakHtml}<p>P3</p>${breakHtml}
        <p>P4</p>${breakHtml}<p>P5</p>
      </body>
    `)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-pdf-'))
    const out = path.join(dir, 'probe.pdf')
    await writePdf(page, {
      outDir: dir,
      buildDir: dir,
      stem: 'probe',
      options: {
        page: { viewport: { width: widthPx, height: 600 } },
        screenshot: {},
        pdf: { printBackground: true },
      },
    }, out)
    const heights = pdfPageMediaBoxHeights(fs.readFileSync(out))
    expect(pdfPageCount(fs.readFileSync(out))).toBe(5)
    for (const h of heights) {
      expect(h).toBeLessThan(pxToPt(a4SheetPx) / 4)
    }
    await page.close()
  })

  it('raises paginated PDF sheet height when min-height exceeds content', async () => {
    const widthPx = 1280
    const minHeightPx = 2000
    const breakHtml = '<div style="break-before:page;height:0"></div>'
    const page = await browser.newPage({ viewport: { width: widthPx, height: 600 } })
    await page.setContent(`
      <style>@media print { body { box-decoration-break: clone; } }</style>
      <body style="margin:0;padding:24px 32px">
        <p>P1</p>${breakHtml}<p>P2</p>${breakHtml}<p>P3</p>
      </body>
    `)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-pdf-'))
    const out = path.join(dir, 'min-h.pdf')
    await writePdf(page, {
      outDir: dir,
      buildDir: dir,
      stem: 'min-h',
      options: {
        page: { viewport: { width: widthPx, height: 600 }, minHeight: minHeightPx },
        screenshot: {},
        pdf: { printBackground: true },
      },
    }, out)
    const heights = pdfPageMediaBoxHeights(fs.readFileSync(out))
    const targetPt = pxToPt(minHeightPx)
    for (const h of heights) {
      expect(Math.round(h)).toBe(targetPt)
    }
    await page.close()
  })

  it('does not add full vertical body padding twice on the first segment', async () => {
    const widthPx = 800
    const pad = 24
    const block = 1200
    const page = await browser.newPage({ viewport: { width: widthPx, height: 600 } })
    await page.setContent(`
      <style>@media print { body { box-decoration-break: clone; } }</style>
      <body style="margin:0;padding:${pad}px 32px">
        <div style="height:${block}px">big</div>
        <div style="break-before:page;height:0"></div>
        <p>tail</p>
      </body>
    `)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-pdf-'))
    const out = path.join(dir, 'first-seg.pdf')
    await writePdf(page, {
      outDir: dir,
      buildDir: dir,
      stem: 'first-seg',
      options: {
        page: { viewport: { width: widthPx, height: 600 } },
        screenshot: {},
        pdf: { printBackground: true },
      },
    }, out)
    const heights = pdfPageMediaBoxHeights(fs.readFileSync(out))
    const sheetPx = block + pad + pad + HEADROOM_PX
    const expectedPt = pxToPt(sheetPx)
    const doubleCountPt = pxToPt(block + pad + pad + pad)
    expect(Math.round(heights[0])).toBe(expectedPt)
    expect(Math.round(heights[0])).not.toBe(doubleCountPt)
    await page.close()
  })

  it('paginates when break-before markers exist', async () => {
    const widthPx = 800
    const page = await browser.newPage({ viewport: { width: widthPx, height: 600 } })
    await page.setContent(`
      <body style="margin:0">
        <section style="height:220px">A</section>
        <div style="break-before:page;height:0"></div>
        <section style="height:480px">B</section>
      </body>
    `)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-pdf-'))
    const out = path.join(dir, 'p.pdf')
    await writePdf(page, {
      outDir: dir,
      buildDir: dir,
      stem: 'p',
      options: {
        page: { viewport: { width: widthPx, height: 600 } },
        screenshot: {},
        pdf: { printBackground: true },
      },
    }, out)
    const bytes = fs.readFileSync(out)
    expect(pdfPageCount(bytes)).toBe(2)
    const heights = pdfPageMediaBoxHeights(bytes).map(Math.round)
    expect(heights).toEqual([pxToPt(220 + HEADROOM_PX), pxToPt(480 + HEADROOM_PX)])
    await page.close()
  })

  it('gives every page the tallest page height with min-height max', async () => {
    const widthPx = 800
    const page = await browser.newPage({ viewport: { width: widthPx, height: 600 } })
    await page.setContent(`
      <body style="margin:0">
        <section style="height:220px">A</section>
        <div style="break-before:page;height:0"></div>
        <section style="height:480px">B</section>
      </body>
    `)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-pdf-'))
    const out = path.join(dir, 'max.pdf')
    await writePdf(page, {
      outDir: dir,
      buildDir: dir,
      stem: 'max',
      options: {
        page: { viewport: { width: widthPx, height: 600 }, minHeight: 'max' },
        screenshot: {},
        pdf: { printBackground: true },
      },
    }, out)
    const bytes = fs.readFileSync(out)
    expect(pdfPageCount(bytes)).toBe(2)
    const heights = pdfPageMediaBoxHeights(bytes).map(Math.round)
    expect(heights).toEqual([pxToPt(480 + HEADROOM_PX), pxToPt(480 + HEADROOM_PX)])
    await page.close()
  })

  it('sizes pages inside a wrapper with SVG children without blank pages', async () => {
    const widthPx = 800
    const page = await browser.newPage({ viewport: { width: widthPx, height: 600 } })
    await page.setContent(`
      <body style="margin:0">
        <main style="display:flex;flex-direction:column">
          <section style="height:120px">A</section>
          <svg width="800" height="200" style="display:block"></svg>
          <div style="break-before:page;height:0"></div>
          <svg width="800" height="300" style="display:block"></svg>
          <section style="height:100px">B</section>
        </main>
      </body>
    `)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-pdf-'))
    const out = path.join(dir, 'svg.pdf')
    await writePdf(page, {
      outDir: dir,
      buildDir: dir,
      stem: 'svg',
      options: {
        page: { viewport: { width: widthPx, height: 600 } },
        screenshot: {},
        pdf: { printBackground: true },
      },
    }, out)
    const bytes = fs.readFileSync(out)
    expect(pdfPageCount(bytes)).toBe(2)
    const heights = pdfPageMediaBoxHeights(bytes).map(Math.round)
    expect(heights).toEqual([pxToPt(320 + HEADROOM_PX), pxToPt(400 + HEADROOM_PX)])
    await page.close()
  })

  it('keeps one tall page without break markers', async () => {
    const widthPx = 800
    const page = await browser.newPage({ viewport: { width: widthPx, height: 600 } })
    await page.setContent(`
      <body style="margin:0">
        <section style="height:400px">only</section>
      </body>
    `)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-canvas-pdf-'))
    const out = path.join(dir, 'single.pdf')
    await writePdf(page, {
      outDir: dir,
      buildDir: dir,
      stem: 'single',
      options: {
        page: { viewport: { width: widthPx, height: 600 } },
        screenshot: {},
        pdf: { printBackground: true },
      },
    }, out)
    expect(pdfPageCount(fs.readFileSync(out))).toBe(1)
    await page.close()
  })
})

describe('isolateSelectors', () => {
  it('leaves only the matched subtree on body', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <head><style>body { font-family: sans-serif; }</style></head>
      <body>
        <div id="root">
          <header>nav</header>
          <main id="target"><p>keep</p></main>
          <footer>foot</footer>
        </div>
      </body>
    `)
    await isolateSelectors(page, ['#target'])
    const bodyHtml = await page.evaluate(() => document.body.innerHTML)
    expect(bodyHtml).toContain('keep')
    expect(bodyHtml).not.toContain('nav')
    expect(bodyHtml).not.toContain('foot')
    await page.close()
  })

  it('keeps stylesheets that live in body, like the CSS variables Mantine renders there', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body>
        <div id="root">
          <style>:root { --tone: rgb(232, 163, 61); }</style>
          <p id="target" style="color: var(--tone)">keep</p>
        </div>
      </body>
    `)
    await isolateSelectors(page, ['#target'])
    const color = await page.evaluate(() => getComputedStyle(document.getElementById('target')!).color)
    expect(color).toBe('rgb(232, 163, 61)')
    await page.close()
  })

  it('includes every match for a class selector', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body>
        <div id="root">
          <p class="bit">one</p>
          <p class="bit">two</p>
          <p>three</p>
        </div>
      </body>
    `)
    await isolateSelectors(page, ['.bit'])
    const text = await page.evaluate(() => document.body.innerText)
    expect(text).toContain('one')
    expect(text).toContain('two')
    expect(text).not.toContain('three')
    await page.close()
  })

  it('merges multiple selectors in document order', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body>
        <div id="root">
          <div id="a">A</div>
          <div id="b">B</div>
          <div id="c">C</div>
        </div>
      </body>
    `)
    await isolateSelectors(page, ['#c', '#a'])
    const order = await page.evaluate(() =>
      Array.from(document.body.querySelectorAll('#a,#b,#c')).map(
        el => el.id,
      ),
    )
    expect(order).toEqual(['a', 'c'])
    await page.close()
  })

  it('keeps a matched svg', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body>
        <div id="root">
          <p>drop</p>
          <svg role="img" aria-label="chart" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" /></svg>
        </div>
      </body>
    `)
    await isolateSelectors(page, ['svg[role=img]'])
    const html = await page.evaluate(() => document.body.innerHTML)
    expect(html).toContain('aria-label="chart"')
    expect(html).not.toContain('drop')
    await page.close()
  })

  it('lifts a match inside an svg to its outer svg', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body>
        <div id="root">
          <p>drop</p>
          <svg id="outer" viewBox="0 0 10 10"><g><circle cx="3" cy="3" r="2" /><circle cx="7" cy="7" r="2" /></g></svg>
        </div>
      </body>
    `)
    await isolateSelectors(page, ['circle'])
    const ids = await page.evaluate(() => Array.from(document.body.querySelectorAll('svg')).map(el => el.id))
    expect(ids).toEqual(['outer'])
    await page.close()
  })

  it('throws when nothing matches', async () => {
    const page = await browser.newPage()
    await page.setContent('<body><div id="root">x</div></body>')
    await expect(isolateSelectors(page, ['#missing'])).rejects.toThrow(
      /selector not matched/,
    )
    await page.close()
  })
})

describe('narrow', () => {
  const threePages = `
    <body>
      <div id="root">
        <section id="p1"><p class="x">one</p></section>
        <div style="break-before: page"></div>
        <section id="p2"><p class="x">two</p><p id="only2">deep</p></section>
        <div style="break-before: page"></div>
        <section id="p3"><p class="x">three</p></section>
      </div>
    </body>
  `

  const visibleText = (page: Awaited<ReturnType<typeof browser.newPage>>) =>
    page.evaluate(() => document.body.innerText.trim().split(/\s+/))

  it('keeps only the requested PDF page and removes its breaks', async () => {
    const page = await browser.newPage()
    await page.setContent(threePages)
    await narrow(page, { page: 2 })
    expect(await visibleText(page)).toEqual(['two', 'deep'])
    const breaks = await page.evaluate(() =>
      Array.from(document.querySelectorAll('div')).filter(el => getComputedStyle(el).breakBefore === 'page').length,
    )
    expect(breaks).toBe(0)
    await page.close()
  })

  it('applies selectors within the page only', async () => {
    const page = await browser.newPage()
    await page.setContent(threePages)
    await narrow(page, { page: 3, selectors: ['.x'] })
    expect(await visibleText(page)).toEqual(['three'])
    await page.close()
  })

  it('throws when the selector only matches other pages', async () => {
    const page = await browser.newPage()
    await page.setContent(threePages)
    await expect(narrow(page, { page: 1, selectors: ['#only2'] })).rejects.toThrow(/selector not matched/)
    await page.close()
  })

  it('mutes hidden-chart warnings only once narrowing starts', async () => {
    const page = await browser.newPage()
    const watch = watchPage(page)
    await page.setContent(threePages)
    const warn = 'The width(0) and height(0) of chart should be greater than 0'
    await page.evaluate(w => console.warn(w), warn)
    await narrow(page, { page: 2 }, watch)
    await page.evaluate(w => console.warn(w), warn)
    await page.evaluate(() => console.warn('unrelated'))
    expect(await watch.console()).toEqual([
      { type: 'warning', text: warn, count: 1 },
      { type: 'warning', text: 'unrelated', count: 1 },
    ])
    await page.close()
  })

  it('counts pages without hiding anything', async () => {
    const page = await browser.newPage()
    await page.setContent(threePages)
    expect(await isolatePageEval(page, 0)).toBe(3)
    expect(await visibleText(page)).toEqual(['one', 'two', 'deep', 'three'])
    await page.close()
  })

  it('throws when the page is out of range', async () => {
    const page = await browser.newPage()
    await page.setContent(threePages)
    await expect(narrow(page, { page: 4 })).rejects.toThrow(/--page 4 out of range: canvas has 3 pages/)
    await page.close()
  })
})

describe('outlineEval charts', () => {

  it('maps probed chart props to their node, page, and nearest heading', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body style="margin:0">
        <div id="root">
          <h2>Deploys per week</h2>
          <div data-oc-chart="a" style="height:100px"></div>
          <div class="mantine-Card-root"><div>Mix</div><div data-oc-chart="b" style="height:50px"></div></div>
          <div data-oc-chart="hidden" style="display:none"></div>
        </div>
      </body>
    `)
    await page.evaluate(() => {
      const sparse: unknown[] = [1]
      sparse[2] = 3
      Object.assign(window, {
        __ocCharts: {
          a: { type: 'bar', categories: ['x', 'y', 'z'], series: [{ name: 'A', data: [1, Number.NaN, null] }, { name: 'B', data: sparse }], flags: { fill: false, donut: false, horizontal: false } },
          b: { type: 'pie', data: [{ label: 'p', value: 4 }, { label: 'q', value: '6' }], flags: { fill: false, donut: true, horizontal: false } },
          hidden: { type: 'line', categories: [], series: [], flags: { fill: false, donut: false, horizontal: false } },
        },
      })
    })
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    const { charts } = await page.evaluate(outlineEval, {
      bounds: [0, height],
      pageTopPadPx: 0,
      maxNodes: 100,
      slackPx: 80,
      smallTextPx: 9,
      chartProbe: CHART_PROBE,
    })
    expect(charts).toEqual([
      {
        page: 1,
        y: expect.any(Number),
        x: 0,
        w: expect.any(Number),
        kind: 'bar chart',
        label: 'Deploys per week',
        categories: 3,
        series: [
          { name: 'A', count: 3, min: 1, max: 1, nulls: 1, nans: 1, undefs: 0, others: 0 },
          { name: 'B', count: 3, min: 1, max: 3, nulls: 0, nans: 0, undefs: 1, others: 0 },
        ],
      },
      {
        page: 1,
        y: expect.any(Number),
        x: 0,
        w: expect.any(Number),
        kind: 'donut chart',
        label: 'Mix',
        categories: 2,
        series: [{ name: '', count: 2, min: 4, max: 4, nulls: 0, nans: 0, undefs: 0, others: 1, otherSample: '"6"' }],
      },
    ])
    await page.close()
  })

  it('reports no contrast when axe is not loaded', async () => {
    const page = await browser.newPage()
    await page.setContent('<div id="root"><p style="color:#777777;background:#fff">Muted label</p></div>')
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    expect(await page.evaluate(contrastEval, { bounds: [0, height], pageTopPadPx: 0, smallTextPx: 8 })).toEqual([])
    await page.close()
  })

  it('flags text under 3:1, including translucent SVG fill, and skips small, ellipsis, gradient, and chart-mark text', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body style="margin:0;background:#fff">
        <div id="root">
          <p style="color:#111111;background:#fff">Readable title</p>
          <p style="color:#999999;background:#fff">Muted label</p>
          <p style="color:rgba(20, 20, 20, 0.54);background:#fff">Tertiary caption</p>
          <p style="color:rgba(240, 240, 240, 0.36);background:#181818">Dark quaternary</p>
          <p style="color:#ffffff;background:#8eb4f0">White on tint</p>
          <a style="color:#3685bf" href="https://example.com">Brand link</a>
          <p style="color:#777777;background:#fff;font-size:20px;font-weight:700">Bold muted</p>
          <p style="color:#777777;background:#fff;font-size:6px">Tiny muted</p>
          <p style="color:#777777;background:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:48px">Ellipsis label that is cut</p>
          <p style="color:#777777;background-image:linear-gradient(#fff,#eee)">Faded wash</p>
          <div style="color:rgba(20, 20, 20, 0.54);background:#fff">
            <svg width="420" height="70" data-oc-src="hand.tsx:12:3" style="background:#fff">
              <text x="4" y="24" fill="#111111" font-size="16">Clear svg</text>
              <text x="100" y="24" fill="#999999" font-size="16">Dim svg</text>
              <text x="200" y="24" fill="rgba(20, 20, 20, 0.74)" font-size="14">0 pts</text>
              <text x="4" y="52" fill="#999999E0" font-size="14" font-weight="600">+2.40 pts</text>
            </svg>
          </div>
          <div class="recharts-wrapper">
            <svg width="200" height="40" style="background:#fff">
              <g class="recharts-cartesian-axis-tick"><text x="8" y="24" fill="#0D855AE0" font-size="12" font-weight="600">tick</text></g>
              <g class="recharts-tooltip"><text x="40" y="24" fill="#0D855AE0" font-size="12">tip</text></g>
              <g class="recharts-label-list"><text x="80" y="24" fill="#0D855AE0" font-size="12">5</text></g>
            </svg>
          </div>
          <div data-oc-chart="bars">
            <svg width="200" height="40" style="background:#fff">
              <rect x="0" y="0" width="90" height="40" fill="#111111"/>
              <text x="8" y="24" fill="#777777" font-size="16">On bar</text>
            </svg>
          </div>
        </div>
      </body>
    `)
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    const contrast = await page.evaluate(contrastEval, { bounds: [0, height], pageTopPadPx: 0, smallTextPx: 8 })
    expect(contrast.map(c => c.text).sort()).toEqual(['+2.40 pts', 'Dim svg', 'Muted label', 'White on tint'])
    const muted = contrast.find(c => c.text === 'Muted label')
    expect(muted).toMatchObject({ fg: '#999999', bg: '#ffffff', need: '3:1', literal: '#999999' })
    expect(muted && muted.ratio).toBeLessThanOrEqual(3)
    const gain = contrast.find(c => c.text === '+2.40 pts')
    expect(gain).toMatchObject({ need: '2.5:1', literal: '#999999E0', src: 'hand.tsx:12:3' })
    expect(gain && gain.ratio).toBeLessThanOrEqual(3)
    await page.close()
  })

  it('measures SVG text against the filled shape under it, compositing its alpha, and lets bold text pass at 2.5:1', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body style="margin:0;background:#fff">
        <div id="root">
          <svg width="420" height="40" style="background:#fff">
            <circle cx="20" cy="20" r="14" fill="#0D855AE0"/>
            <text x="20" y="25" text-anchor="middle" fill="#fff" font-size="12" font-weight="700">1</text>
            <rect x="60" y="0" width="60" height="40" fill="#F0A040"/>
            <text x="90" y="25" text-anchor="middle" fill="#fff" font-size="12">2</text>
            <rect x="140" y="0" width="60" height="40" fill="#111" opacity="0.05"/>
            <text x="170" y="25" text-anchor="middle" fill="#fff" font-size="12">3</text>
            <text x="260" y="25" fill="#111" font-size="12">After</text>
            <rect x="250" y="0" width="80" height="40" fill="#111"/>
            <rect x="340" y="0" width="60" height="40" fill="#5fab91"/>
            <text x="345" y="16" fill="#fff" font-size="12" font-weight="700">Bold</text>
            <text x="345" y="34" fill="#fff" font-size="12">Thin</text>
          </svg>
        </div>
      </body>
    `)
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    const contrast = await page.evaluate(contrastEval, { bounds: [0, height], pageTopPadPx: 0, smallTextPx: 8 })
    expect(contrast.map(c => c.text).sort()).toEqual(['2', '3', 'Thin'])
    expect(contrast.find(c => c.text === '2')).toMatchObject({ fg: '#ffffff', bg: '#f0a040' })
    expect(contrast.find(c => c.text === '3')?.bg).toMatch(/^#f[0-9a-f]/)
    await page.close()
  })

  it('ignores the corner where two axes meet but not overlapping ticks on one axis', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body style="margin:0">
        <div id="root"><svg width="300" height="100">
          <g class="recharts-cartesian-axis recharts-yAxis"><text x="10" y="80" font-size="12">0 %</text></g>
          <g class="recharts-cartesian-axis recharts-xAxis"><text x="22" y="84" font-size="12">08-20</text>
            <text x="120" y="84" font-size="12">09-01</text><text x="130" y="84" font-size="12">09-02</text></g>
        </svg></div>
      </body>
    `)
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    const { text } = await page.evaluate(outlineEval, { bounds: [0, height], pageTopPadPx: 0, maxNodes: 100, slackPx: 80, smallTextPx: 9 })
    expect(text.overlaps.map(o => [o.a, o.b])).toEqual([['09-01', '09-02']])
    await page.close()
  })

  it('measures bar thickness, dot gaps, and reference labels drawn over a line', async () => {
    const page = await browser.newPage()
    const bars = Array.from({ length: 5 }, (_, i) => `<g class="recharts-bar-rectangle"><rect x="${10 + i * 4}" y="20" width="1.5" height="60" /></g>`).join('')
    const dots = Array.from({ length: 5 }, (_, i) => `<circle cx="${10 + i * 3}" cy="50" r="2" />`).join('')
    await page.setContent(`
      <body style="margin:0">
        <div id="root">
          <h2>Dense</h2>
          <div data-oc-chart="bars"><svg class="recharts-surface" width="300" height="100">${bars}</svg></div>
          <h2>Ref</h2>
          <div data-oc-chart="line"><svg class="recharts-surface" width="300" height="100">
            <path class="recharts-curve recharts-line-curve" name="Rate" d="M0,50 L300,50" stroke="#000" stroke-width="2" fill="none" />
            <g class="recharts-line-dots">${dots}</g>
            <g class="recharts-reference-line"><text x="250" y="55" font-size="12" text-anchor="end">old rule</text><text x="250" y="20" font-size="12">clear</text></g>
            <g class="recharts-reference-line"><g><rect x="90" y="42" width="60" height="16" fill="#fff" /><text x="100" y="55" font-size="12">on chip</text></g></g>
            <g class="recharts-zIndex-layer_2000"><text class="recharts-text recharts-label" x="20" y="55" font-size="12">portaled</text></g>
            <g class="recharts-label-list"><text class="recharts-text recharts-label" x="60" y="55" font-size="12">5</text></g>
          </svg></div>
        </div>
      </body>
    `)
    await page.evaluate(() => {
      const flags = { fill: false, donut: false, horizontal: false }
      Object.assign(window, {
        __ocCharts: {
          bars: { type: 'bar', categories: ['a', 'b', 'c', 'd', 'e'], series: [{ name: 'A', data: [1, 2, 3, 4, 5] }], flags },
          line: { type: 'line', categories: ['a', 'b', 'c', 'd', 'e'], series: [{ name: 'Rate', data: [1, 1, 1, 1, 1] }], flags },
        },
      })
    })
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    const { charts } = await page.evaluate(outlineEval, { bounds: [0, height], pageTopPadPx: 0, maxNodes: 100, slackPx: 80, smallTextPx: 9, chartProbe: CHART_PROBE })
    expect(charts?.map(c => ({ barPx: c.barPx, dotGapPx: c.dotGapPx, covered: c.covered }))).toEqual([
      { barPx: 1.5, dotGapPx: undefined, covered: undefined },
      { barPx: undefined, dotGapPx: 3, covered: [{ label: 'old rule', on: 'the "Rate" line' }, { label: 'portaled', on: 'the "Rate" line' }] },
    ])
    await page.close()
  })

  it('keeps only the outermost probed chart and reads range values, scatter points, and axes', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body style="margin:0">
        <div id="root">
          <h2>Band</h2>
          <div data-oc-chart="sdk" style="height:100px"><div data-oc-chart="mantine"><div data-oc-chart="recharts" style="height:90px"></div></div></div>
          <div data-oc-chart="scatter" style="height:50px"></div>
        </div>
      </body>
    `)
    await page.evaluate(() => {
      const flags = { fill: false, donut: false, horizontal: false }
      Object.assign(window, {
        __ocCharts: {
          sdk: { type: 'composed', categories: ['a', 'b'], series: [{ name: 'range', data: [[1, 4], [2, 9]] }, { name: 'n', data: [3, 5], axis: 'right' }], flags },
          mantine: { type: 'line', categories: [], series: [], flags },
          recharts: { type: 'line', categories: [], series: [], flags },
          scatter: { type: 'scatter', series: [{ name: 'S', data: [1, 2, 3] }, { name: 'T', data: [4] }], flags },
        },
      })
    })
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    const { charts } = await page.evaluate(outlineEval, { bounds: [0, height], pageTopPadPx: 0, maxNodes: 100, slackPx: 80, smallTextPx: 9, chartProbe: CHART_PROBE })
    const clean = { nulls: 0, nans: 0, undefs: 0, others: 0 }
    expect(charts).toEqual([
      {
        page: 1,
        y: expect.any(Number),
        x: 0,
        w: expect.any(Number),
        kind: 'composed chart',
        label: 'Band',
        categories: 2,
        series: [
          { name: 'range', count: 2, min: 1, max: 9, ...clean },
          { name: 'n', count: 2, min: 3, max: 5, ...clean, axis: 'right' },
        ],
      },
      {
        page: 1,
        y: expect.any(Number),
        x: 0,
        w: expect.any(Number),
        kind: 'scatter chart',
        label: 'Band',
        categories: 4,
        series: [{ name: 'S', count: 3, min: 1, max: 3, ...clean }, { name: 'T', count: 1, min: 4, max: 4, ...clean }],
      },
    ])
    await page.close()
  })

  it('returns no chart data without the probe', async () => {
    const page = await browser.newPage()
    await page.setContent('<body><div id="root"><p>x</p></div></body>')
    const { charts } = await page.evaluate(outlineEval, { bounds: [0, 100], pageTopPadPx: 0, maxNodes: 10, slackPx: 80, smallTextPx: 9, chartProbe: CHART_PROBE })
    expect(charts).toBeUndefined()
    await page.close()
  })
})

describe('outlineEval text', () => {
  it('lists visible text per page in reading order with rows, stats, and legends on one line', async () => {
    const page = await browser.newPage()
    await page.setContent(`
      <body style="margin:0;font:16px sans-serif">
        <div id="root">
          <h1>Report</h1>
          <p>Signups rose to <b>4.6</b> per 1,000 visits.</p>
          <div><div data-canvas-stat-value>6.8%</div><div>Conversion rate</div></div>
          <div style="display:flex;gap:12px"><span style="display:flex;gap:4px"><i style="display:block;width:8px;height:8px"></i><p style="margin:0">Low 56%</p></span><span style="display:flex;gap:4px"><i style="display:block;width:8px;height:8px"></i><p style="margin:0">High 1%</p></span></div>
          <div style="display:grid;grid-template-columns:1fr 1fr"><h3>Left</h3><h3>Right</h3></div>
          <p style="display:none">hidden</p>
          <div style="break-before:page"></div>
          <table><thead><tr><th>Plan</th><th>Time</th></tr></thead><tbody><tr><td>Pro</td><td>40 min</td></tr></tbody></table>
          <svg width="200" height="60"><text x="0" y="20">Launch day</text></svg>
          <div class="recharts-wrapper"><svg width="200" height="60"><text x="0" y="20">axis tick</text></svg></div>
        </div>
      </body>
    `)
    const breakTop = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('div')).find(d => d.style.breakBefore === 'page')
      return el ? el.getBoundingClientRect().top + window.scrollY : 0
    })
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    const { textLines } = await page.evaluate(outlineEval, {
      bounds: [0, breakTop, height],
      pageTopPadPx: 0,
      maxNodes: 100,
      slackPx: 80,
      smallTextPx: 9,
      withText: true,
    })
    expect(textLines).toEqual([
      { page: 1, text: 'Report' },
      { page: 1, text: 'Signups rose to 4.6 per 1,000 visits.' },
      { page: 1, text: '6.8% — Conversion rate' },
      { page: 1, text: 'Low 56% · High 1%' },
      { page: 1, text: 'Left' },
      { page: 1, text: 'Right' },
      { page: 2, text: 'Plan | Time' },
      { page: 2, text: 'Pro | 40 min' },
      { page: 2, text: '[svg] Launch day' },
    ])
    await page.close()
  })

  it('keeps a space that is its own text node, as React renders JSX {" "}', async () => {
    const page = await browser.newPage()
    await page.setContent('<body style="margin:0;font:16px sans-serif"><div id="root"><p id="p"></p></div></body>')
    await page.evaluate(() => document.getElementById('p')?.append('found', ' ', '81%', ' against', ' ', '80%', 'from the first'))
    const { textLines } = await page.evaluate(outlineEval, { bounds: [0, 200], pageTopPadPx: 0, maxNodes: 10, slackPx: 80, smallTextPx: 9, withText: true })
    expect(textLines).toEqual([{ page: 1, text: 'found 81% against 80%from the first' }])
    await page.close()
  })

  it('lists visible links with what makes each one dead once exported', async () => {
    const page = await browser.newPage()
    await page.setContent(`<body style="margin:0;font:16px sans-serif"><div id="root">
      <h2 id="plan">Plan</h2>
      <a href="https://x.dev/a">full</a> <a href="#plan">jump</a> <a href="#gone">lost</a>
      <a href="">blank</a> <a href="javascript:void(0)">js</a> <a href="docs/a.md">rel</a> <a href="mailto:a@x.dev">mail</a>
      <a href="https://x.dev/hidden" style="display:none">hidden</a>
    </div></body>`)
    const { links } = await page.evaluate(outlineEval, { bounds: [0, 400], pageTopPadPx: 0, maxNodes: 50, slackPx: 80, smallTextPx: 9 })
    expect(links?.map(l => [l.text, l.problem ?? 'ok'])).toEqual([
      ['full', 'ok'], ['jump', 'ok'], ['lost', 'anchor'], ['blank', 'empty'], ['js', 'javascript'], ['rel', 'relative'], ['mail', 'ok'],
    ])
    await page.close()
  })

  it('collects no text unless asked', async () => {
    const page = await browser.newPage()
    await page.setContent('<body><div id="root"><p>x</p></div></body>')
    const { textLines } = await page.evaluate(outlineEval, { bounds: [0, 100], pageTopPadPx: 0, maxNodes: 10, slackPx: 80, smallTextPx: 9 })
    expect(textLines).toBeUndefined()
    await page.close()
  })
})

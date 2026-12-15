import type { Browser } from 'playwright'
import { beforeAll, describe, expect, it } from 'vitest'
import { sharedBrowser } from './chromiumSession.js'
import { forTests } from './index.js'
import { outlineEval } from './outlineEval.js'

const { isolateSelectors, runInspectEval } = forTests

let browser: Browser

beforeAll(async () => {
  browser = await sharedBrowser()
})

describe('outline sections', () => {
  it('lists full-width stacked divs that have no heading or id', async () => {
    const page = await browser.newPage()
    await page.setContent(`<body style="margin:0"><div id="root" style="width:800px">
      <div>
        <div style="height:80px">Header block</div>
        <div style="height:120px;margin-top:16px">Body block</div>
      </div>
    </div></body>`)
    const { nodes } = await page.evaluate(outlineEval, {
      bounds: [0, 400],
      pageTopPadPx: 0,
      maxNodes: 50,
      slackPx: 80,
      smallTextPx: 8,
    })
    expect(nodes.map(n => n.label)).toEqual(['Header block', 'Body block'])
    expect(nodes.map(n => n.h)).toEqual([80, 120])
    expect(nodes[1].y - (nodes[0].y + nodes[0].h)).toBeGreaterThanOrEqual(15)
    await page.close()
  })
})

describe('outline named svg', () => {
  it('lists small svgs with aria-label and skips unnamed icons', async () => {
    const page = await browser.newPage()
    await page.setContent(`<body><div id="root" style="padding:16px">
      <svg width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6"/></svg>
      <svg width="20" height="20" aria-label="Logo" viewBox="0 0 20 20"><rect width="20" height="20"/></svg>
    </div></body>`)
    const { nodes } = await page.evaluate(outlineEval, {
      bounds: [0, 400],
      pageTopPadPx: 0,
      maxNodes: 50,
      slackPx: 80,
      smallTextPx: 8,
    })
    expect(nodes.filter(n => n.kind === 'svg').map(n => n.label)).toEqual(['Logo'])
    await page.close()
  })
})

describe('inspectEval', () => {
  it('matches svg elements and measures text ink inside line box', async () => {
    const page = await browser.newPage({ viewport: { width: 400, height: 200 } })
    await page.setContent(`<body><div id="root" style="padding:0;margin:0">
      <h1 style="margin:0;font:600 24px/30px Georgia,serif">Title</h1>
      <svg aria-label="Mark" width="40" height="24" viewBox="0 0 40 24" style="display:block">
        <path d="M0 8 L40 8 L40 22 L0 22 Z" fill="#06f"/>
      </svg>
    </div></body>`)
    const result = await runInspectEval(page, {
      selectors: ['h1', 'svg'],
      bounds: [0, 200],
      pageTopPadPx: 0,
      widthPx: 400,
    })
    expect(result.matches).toHaveLength(2)
    expect(result.matches[1].label).toBe('svg "Mark"')
    const line = result.matches[0].text?.lines[0]
    expect(line).toBeDefined()
    expect(line!.capTop).toBeLessThan(line!.baseline)
    expect(line!.capTop).toBeGreaterThanOrEqual(line!.lineTop - 1)
    expect(line!.descenderBottom).toBeLessThanOrEqual(line!.lineBottom + 1)
    await page.close()
  })

  it('measures layout positions in place without re-parenting', async () => {
    const page = await browser.newPage({ viewport: { width: 600, height: 500 } })
    await page.setContent(`<body style="margin:0"><div id="root">
      <div id="row" style="display:flex;align-items:flex-start;gap:8px;padding:16px">
        <h1 style="margin:0;font:600 24px/30px Georgia,serif">Hi</h1>
        <svg aria-label="Logo" width="30" height="20" viewBox="0 0 30 20"><rect y="4" width="30" height="12" fill="#00f"/></svg>
      </div>
    </div></body>`)
    const full = await runInspectEval(page, {
      selectors: ['#row h1', 'svg[aria-label=Logo]'],
      bounds: [0, 500],
      pageTopPadPx: 0,
      widthPx: 600,
    })
    expect(full.matches).toHaveLength(2)
    expect(full.matches[1].box.left).toBeGreaterThan(full.matches[0].box.left + 20)
    await isolateSelectors(page, ['#row'])
    const isolated = await runInspectEval(page, {
      selectors: ['#row h1', 'svg[aria-label=Logo]'],
      bounds: [0, 500],
      pageTopPadPx: 0,
      widthPx: 600,
    })
    expect(isolated.matches[0].box.left).not.toEqual(full.matches[0].box.left)
    await page.close()
  })

  it('keeps data-oc-src only when it is on the matched element', async () => {
    const page = await browser.newPage()
    await page.setContent(`<body><div id="root" data-oc-src="page.tsx:10:1">
      <h1 style="margin:0">Hi</h1>
      <svg data-oc-src="icon.tsx:4:2" aria-label="Mark" width="10" height="10"></svg>
    </div></body>`)
    const result = await runInspectEval(page, {
      selectors: ['h1', 'svg'],
      bounds: [0, 200],
      pageTopPadPx: 0,
      widthPx: 400,
    })
    expect(result.matches[0].src).toBeUndefined()
    expect(result.matches[1].src).toBe('icon.tsx:4:2')
    await page.close()
  })

  it('assigns one parent to stacked siblings', async () => {
    const page = await browser.newPage()
    await page.setContent(`<body style="margin:0"><div id="root" style="display:flex;flex-direction:column;gap:16px">
      <div style="height:40px">One</div>
      <div style="height:40px">Two</div>
      <div style="height:40px">Three</div>
    </div></body>`)
    const result = await runInspectEval(page, {
      selectors: ['#root > div'],
      bounds: [0, 400],
      pageTopPadPx: 0,
      widthPx: 400,
    })
    expect(result.matches).toHaveLength(3)
    expect(new Set(result.matches.map(m => m.parent)).size).toBe(1)
    const [a, b] = result.matches
    expect(b.box.top - (a.box.top + a.box.height)).toBeCloseTo(16, 0)
    await page.close()
  })

  it('reports pairwise deltas', async () => {
    const page = await browser.newPage()
    await page.setContent(`<body><div id="root" style="margin:0;padding:0">
      <h1 style="margin:0;font:20px/24px sans-serif">A</h1>
      <h1 style="margin:0;font:20px/24px sans-serif;margin-top:2px">B</h1>
    </div></body>`)
    const result = await runInspectEval(page, {
      selectors: ['h1'],
      bounds: [0, 200],
      pageTopPadPx: 0,
      widthPx: 400,
    })
    expect(result.pairs).toHaveLength(1)
    expect(result.pairs[0].top).toBeGreaterThan(0)
    await page.close()
  })
})
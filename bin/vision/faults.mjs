#!/usr/bin/env node
/**
 * Can the viewer see a fault, not just describe a clean page?
 * Fixtures are the same canvases `check` / `fix` already fail.
 * Usage: node bin/vision/faults.mjs [--skip-export] [--thinking medium] [--model NAME]
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const outDir = path.join(root, '.cache/vision/faults')
const gold = JSON.parse(fs.readFileSync(path.join(root, 'bin/vision/gold.json'), 'utf8'))
const skipExport = process.argv.includes('--skip-export')
const thinkingFlag = process.argv.indexOf('--thinking')
const thinking = thinkingFlag >= 0 ? process.argv[thinkingFlag + 1] : ''
const modelFlag = process.argv.indexOf('--model')
const model = modelFlag >= 0 ? process.argv[modelFlag + 1] : gold.model
const base = process.env.LLAMACPP_URL || 'http://127.0.0.1:58261'
const decider = 'vllm-d3-mini-VL-Q4_K_M'

const cases = [
  {
    id: 'overlap',
    canvas: 'test/fix-fixtures/value-labels/x.canvas.tsx',
    check: 'value labels overlap',
    expect: { overlap: true, clipped: false, tiny: false },
  },
  {
    id: 'tiny',
    canvas: 'test/fix-fixtures/small-svg/x.canvas.tsx',
    check: 'SMALL TEXT under 8px',
    expect: { overlap: false, clipped: false, tiny: true },
  },
  {
    id: 'clipped',
    canvas: 'test/fix-fixtures/value-suffix-caption/x.canvas.tsx',
    check: 'y-axis ticks cut off',
    expect: { overlap: false, clipped: true, tiny: false },
  },
  {
    id: 'clean',
    canvas: 'example/showcase.canvas.tsx',
    selector: '#section-stats',
    check: 'none',
    expect: { overlap: false, clipped: false, tiny: false },
  },
]

const questions = {
  overlap: {
    type: 'noul',
    instructions: 'Do two labels sit on the same spot?',
    criteria: { false: 'no', true: 'yes' },
  },
  clipped: {
    type: 'noul',
    instructions: 'Is any label missing characters?',
    criteria: { false: 'no', true: 'yes' },
  },
  tiny: {
    type: 'noul',
    instructions: 'Is any label too small to read comfortably?',
    criteria: { false: 'no', true: 'yes' },
  },
}

const state = 'Screenshot. overlap = two labels sit on the same spot. clipped = a label is missing characters. tiny = a label is too small to read comfortably. Judge only those.'

const prompts = {
  scan: 'Look only for visual problems: overlapping text, text cut off at an edge, or type too small to read. Name each problem you see in one line. If the image has none of these, reply with the single word none.',
  read: 'Quote every text label you can see. Then decide: do two labels sit on the same spot, is any label missing characters at an edge, is any label too small to read? End with one line in the form overlap=yes/no clipped=yes/no tiny=yes/no.',
}

const words = {
  overlap: /overlap|on top of|collid|stacked on/i,
  clipped: /cut off|clipped|truncat|cropped/i,
  tiny: /too small|tiny|unread|illegib|hard to read/i,
}

function exportPng(row) {
  const cli = path.join(root, 'bin/open-canvas.js')
  const cmd = [cli, 'generate', path.join(root, row.canvas), '-f', 'png', '-o', outDir, '-n', row.id, '-q', '--theme', 'light', '-w', '1280']
  if (row.selector) cmd.push('--selector', row.selector)
  execFileSync(process.execPath, cmd, { stdio: 'inherit', cwd: root })
  const png = path.join(outDir, `${row.id}.png`)
  if (!fs.existsSync(png)) throw new Error(`missing ${png}`)
  return png
}

function dataUrl(png) {
  return `data:image/png;base64,${fs.readFileSync(png).toString('base64')}`
}

async function post(pathname, body) {
  const res = await fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(`${pathname} ${res.status}: ${data.error?.message || JSON.stringify(data)}`)
  return data
}

async function caption(png, prompt) {
  const body = {
    model,
    seed: gold.seed,
    temperature: 0,
    max_tokens: thinking ? 900 : 400,
    chat_template_kwargs: { enable_thinking: Boolean(thinking) },
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: dataUrl(png) } },
      ],
    }],
  }
  if (thinking) {
    body.reasoning_effort = thinking
    body.reasoning_budget_tokens = 512
  }
  const data = await post('/v1/chat/completions', body)
  const message = data.choices?.[0]?.message ?? {}
  return { text: message.content ?? '', thought: message.reasoning_content ?? '' }
}

async function decide(png) {
  const data = await post('/v1/systemone', {
    model: decider,
    state,
    images: [dataUrl(png)],
    questions,
  })
  const out = {}
  for (const key of Object.keys(questions)) {
    out[key] = data.answers?.[key]?.noul
  }
  return out
}

function saw(text) {
  const line = text.match(/overlap=(yes|no).+clipped=(yes|no).+tiny=(yes|no)/i)
  if (line) {
    return {
      overlap: line[1].toLowerCase() === 'yes',
      clipped: line[2].toLowerCase() === 'yes',
      tiny: line[3].toLowerCase() === 'yes',
    }
  }
  const none = /^\s*none\b/i.test(text.trim())
  return {
    overlap: !none && words.overlap.test(text),
    clipped: !none && words.clipped.test(text),
    tiny: !none && words.tiny.test(text),
  }
}

function mark(got, expect) {
  return Object.keys(expect).map((key) => `${key} ${got[key] === expect[key] ? 'ok' : 'MISS'}`).join('  ')
}

fs.mkdirSync(outDir, { recursive: true })
const pngs = new Map()
for (const row of cases) {
  const png = path.join(outDir, `${row.id}.png`)
  if (!skipExport || !fs.existsSync(png)) exportPng(row)
  pngs.set(row.id, png)
}

const captions = new Map()
for (const [name, prompt] of Object.entries(prompts)) {
  const byId = new Map()
  for (const row of cases) byId.set(row.id, await caption(pngs.get(row.id), prompt))
  captions.set(name, byId)
}

const decisions = new Map()
if (!thinking && model === gold.model) {
  for (const row of cases) decisions.set(row.id, await decide(pngs.get(row.id)))
}

const report = []
for (const row of cases) {
  const noul = decisions.get(row.id)
  const caption = {}
  for (const name of Object.keys(prompts)) {
    const { text, thought } = captions.get(name).get(row.id)
    caption[name] = { text, thought: thought.length, hit: mark(saw(text), row.expect) }
  }
  const item = { id: row.id, check: row.check, expect: row.expect, caption, thinking: thinking || 'off' }
  if (noul) {
    const fromNoul = Object.fromEntries(Object.entries(noul).map(([key, score]) => [key, score >= 0.5]))
    item.noul = noul
    item.systemoneHit = mark(fromNoul, row.expect)
  }
  report.push(item)
  console.log(`\n## ${row.id}  check: ${row.check}`)
  for (const [name, part] of Object.entries(caption)) {
    console.log(`caption ${name}  ${part.hit}  thought ${part.thought}`)
    console.log(part.text)
  }
  if (item.systemoneHit) {
    console.log(`systemone ${item.systemoneHit}`)
    console.log(Object.entries(noul).map(([key, score]) => `${key}=${Number(score).toFixed(2)}`).join('  '))
  }
}

const dest = path.join(outDir, model === gold.model
  ? (thinking ? `report-thinking-${thinking}.json` : 'report.json')
  : `report-${model}${thinking ? `-thinking-${thinking}` : ''}.json`)
fs.writeFileSync(dest, JSON.stringify({ caption: gold.model, decider, seed: gold.seed, report }, null, 2))
console.log(`\nwrote ${dest}`)

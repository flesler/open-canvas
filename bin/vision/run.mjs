#!/usr/bin/env node
/**
 * Export showcase crops and ask the local llama.cpp VLM about them.
 * Usage: node bin/vision/run.mjs [--export-only] [--skip-export]
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const outDir = path.join(root, '.cache/vision')
const goldPath = path.join(root, 'bin/vision/gold.json')
const gold = JSON.parse(fs.readFileSync(goldPath, 'utf8'))
const args = process.argv.slice(2)
const exportOnly = args.includes('--export-only')
const skipExport = args.includes('--skip-export')
const base = process.env.LLAMACPP_URL || 'http://127.0.0.1:58261'

function exportCrop(crop) {
  const name = crop.id
  const cli = path.join(root, 'bin/open-canvas.js')
  const cmd = [
    cli,
    'generate',
    path.join(root, 'example/showcase.canvas.tsx'),
    '-f', 'png',
    '-o', outDir,
    '-n', name,
    '-q',
    '--theme', 'light',
    '-w', '1280',
  ]
  if (crop.page) cmd.push('--page', String(crop.page))
  if (crop.selector) cmd.push('--selector', crop.selector)
  execFileSync(process.execPath, cmd, { stdio: 'inherit', cwd: root })
  const png = path.join(outDir, `${name}.png`)
  if (!fs.existsSync(png)) throw new Error(`missing ${png}`)
  return png
}

function hits(text, must) {
  const hay = text.toLowerCase()
  return must.map((needle) => ({
    needle,
    ok: hay.includes(needle.toLowerCase()),
  }))
}

async function ask(png) {
  const b64 = fs.readFileSync(png).toString('base64')
  const res = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: gold.model,
      seed: gold.seed,
      temperature: 0,
      max_tokens: 700,
      chat_template_kwargs: { enable_thinking: false },
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: gold.prompt },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } },
        ],
      }],
    }),
  })
  const data = await res.json()
  if (data.error) throw new Error(data.error.message || JSON.stringify(data.error))
  return data.choices?.[0]?.message?.content ?? ''
}

fs.mkdirSync(outDir, { recursive: true })
const report = []
for (const crop of gold.crops) {
  const png = path.join(outDir, `${crop.id}.png`)
  if (!skipExport || !fs.existsSync(png)) exportCrop(crop)
  if (exportOnly) {
    console.log(png)
    continue
  }
  const text = await ask(png)
  const scored = hits(text, crop.must)
  const missed = scored.filter((row) => !row.ok).map((row) => row.needle)
  report.push({ id: crop.id, missed, text })
  console.log(`\n## ${crop.id}${missed.length ? ` MISS ${missed.join(', ')}` : ' OK'}\n${text}`)
}

if (!exportOnly) {
  const dest = path.join(outDir, 'report.json')
  fs.writeFileSync(dest, JSON.stringify({ model: gold.model, seed: gold.seed, report }, null, 2))
  console.log(`\nwrote ${dest}`)
}

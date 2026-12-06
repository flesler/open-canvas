import type { Browser, LaunchOptions, Page } from 'playwright'
import { ensureChromium } from './ensureChromium.js'

let shared: Browser | undefined
let sharedLaunch: string | undefined

async function browser(launch?: LaunchOptions): Promise<Browser> {
  ensureChromium()
  const { chromium } = await import('playwright')
  const key = JSON.stringify(launch ?? {})
  if (!shared || sharedLaunch !== key) {
    await shared?.close().catch(() => undefined)
    shared = await chromium.launch(launch ?? {})
    sharedLaunch = key
  }
  return shared
}

export async function withChromiumPage<T>(
  launch: LaunchOptions | undefined,
  pageOptions: Parameters<Browser['newPage']>[0],
  run: (page: Page) => Promise<T>,
): Promise<T> {
  const page = await (await browser(launch)).newPage(pageOptions)
  try {
    return await run(page)
  } finally {
    await page.close()
  }
}

/** One browser per process; vitest and CLI measurement share it. */
export async function sharedBrowser(launch?: LaunchOptions): Promise<Browser> {
  return browser(launch)
}

export async function closeChromiumSession(): Promise<void> {
  if (!shared) {
    return
  }
  await shared.close().catch(() => undefined)
  shared = undefined
  sharedLaunch = undefined
}
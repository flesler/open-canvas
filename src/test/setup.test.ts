/// <reference types="vitest" />

import { ensureChromium } from '../render/ensureChromium.js'

if (process.env.E2E === '1') {
  process.env.OPEN_CANVAS_OUTLINE_REACT_DEV = '0'
}
ensureChromium()

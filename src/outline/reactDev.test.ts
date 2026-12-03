import { afterEach, describe, expect, it } from 'vitest'
import { outlineReactDev } from './reactDev.js'

describe('outlineReactDev', () => {
  afterEach(() => {
    delete process.env.OPEN_CANVAS_OUTLINE_REACT_DEV
  })

  it('defaults to development React', () => {
    expect(outlineReactDev()).toBe(true)
  })

  it('uses production React when OPEN_CANVAS_OUTLINE_REACT_DEV=0', () => {
    process.env.OPEN_CANVAS_OUTLINE_REACT_DEV = '0'
    expect(outlineReactDev()).toBe(false)
  })
})
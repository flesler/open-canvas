import { describe, expect, it } from 'vitest'
import { jsonToTypedExpression, tupleRowType } from './jsonTypes.js'

describe('tupleRowType', () => {
  it('types uniform rows as tuples', () => {
    expect(tupleRowType([['2026-11-01', 3, 5], ['2026-11-02', 4, 6]])).toBe('[string, number, number][]')
    expect(tupleRowType([[true, null]])).toBe('[boolean, null][]')
  })

  it('rejects ragged, mixed, nested, or empty rows', () => {
    expect(tupleRowType([['a', 1], ['b']])).toBeUndefined()
    expect(tupleRowType([['a', 1], [2, 1]])).toBeUndefined()
    expect(tupleRowType([['a', 1], ['b', null]])).toBeUndefined()
    expect(tupleRowType([[['a']]])).toBeUndefined()
    expect(tupleRowType([[{ a: 1 }]])).toBeUndefined()
    expect(tupleRowType([[]])).toBeUndefined()
    expect(tupleRowType([])).toBeUndefined()
    expect(tupleRowType([1, 2])).toBeUndefined()
  })
})

describe('jsonToTypedExpression', () => {
  it('returns undefined when nothing is tuple-shaped', () => {
    expect(jsonToTypedExpression({ a: [1, 2], b: [{ c: 'x' }] })).toBeUndefined()
    expect(jsonToTypedExpression('text')).toBeUndefined()
  })

  it('asserts tuple arrays recursively inside objects and arrays', () => {
    expect(jsonToTypedExpression({ meta: { rows: [['a', 1]] }, list: [{ p: [[1, 2]] }], n: 1 })).toBe(
      '{"meta": {"rows": ([["a",1]] as [string, number][])}, "list": [{"p": ([[1,2]] as [number, number][])}], "n": 1}',
    )
  })
})

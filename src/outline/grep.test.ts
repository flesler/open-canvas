import { describe, expect, it } from 'vitest'
import { formatGrep, grepMatcher } from './grep.js'

const lines = [
  { page: 1, text: 'Report' },
  { page: 1, text: 'Signups rose to 4.6 per 1,000 visits.' },
  { page: 1, text: 'Churn fell' },
  { page: 2, text: 'Plan | Time' },
  { page: 2, text: 'Pro | 40 min' },
  { page: 2, text: 'Signup form' },
]
const same = (p: number) => p

describe('grep', () => {
  it('prints matches as p<page>:<line> with the line counted within its page', () => {
    expect(formatGrep(lines, { patterns: ['Signup'] }, same)).toEqual({
      lines: ['p1:2: Signups rose to 4.6 per 1,000 visits.', 'p2:3: Signup form'],
      matches: 2,
    })
  })

  it('adds context lines with - and separates distant groups with --', () => {
    expect(formatGrep(lines, { patterns: ['Report', 'Signup form'], after: 1 }, same).lines).toEqual([
      'p1:1: Report',
      'p1-2- Signups rose to 4.6 per 1,000 visits.',
      '--',
      'p2:3: Signup form',
    ])
    expect(formatGrep(lines, { patterns: ['Churn'], before: 1, after: 1 }, same).lines).toEqual([
      'p1-2- Signups rose to 4.6 per 1,000 visits.',
      'p1:3: Churn fell',
      'p2-1- Plan | Time',
    ])
  })

  it('supports -i, (?i), -S, -F, -w and -v', () => {
    const texts = (opts: Parameters<typeof formatGrep>[1]) => formatGrep(lines, opts, same).lines.map(l => l.replace(/^p\d[:-]\d[:-] /, ''))
    expect(texts({ patterns: ['report'], ignoreCase: true })).toEqual(['Report'])
    expect(texts({ patterns: ['(?i)REPORT'] })).toEqual(['Report'])
    expect(texts({ patterns: ['report'], smartCase: true })).toEqual(['Report'])
    expect(texts({ patterns: ['Report'.toLowerCase().replace('r', 'R')], smartCase: true })).toEqual(['Report'])
    expect(texts({ patterns: ['4.6'], fixedStrings: true })).toEqual(['Signups rose to 4.6 per 1,000 visits.'])
    expect(texts({ patterns: ['Pro | 40'], fixedStrings: true })).toEqual(['Pro | 40 min'])
    expect(texts({ patterns: ['Signup'], wordRegexp: true })).toEqual(['Signup form'])
    expect(texts({ patterns: ['\\|'], invertMatch: true })).toEqual(['Report', 'Signups rose to 4.6 per 1,000 visits.', 'Churn fell', 'Signup form'])
  })

  it('labels a --page subset with the real page number', () => {
    expect(formatGrep([{ page: 1, text: 'x' }], { patterns: ['x'] }, () => 4).lines).toEqual(['p4:1: x'])
  })

  it('names the flag in a bad regex error', () => {
    expect(() => grepMatcher({ patterns: ['(unclosed'] })).toThrow(/^--grep: .*use -F for a literal string/)
  })
})

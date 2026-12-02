import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { unwrap } from './booleanFlags.js'

/**
 * Agent tolerance: absorbs the small, random variations AI agents make when they write commands
 * (a near-miss flag name, a habit flag from other CLIs, a command from older docs, `Dark` for
 * `dark`). None of this is part of the documented interface and none of it shows up in `--help`:
 * docs keep one spelling per flag so agents' context stays small. Each rewrite prints one `note:`
 * line to stderr so the agent learns the real spelling. Anything ambiguous is left untouched, so
 * the parser's normal error still fires.
 */

/** Commands agents remember from older docs, mapped to today's equivalent argv. */
const RENAMED_COMMANDS: Record<string, string[]> = {
  verify: ['check', '--fast'],
}

/** Flags agents add out of habit from other CLIs; dropped when the command does not define them. */
const HABIT_FLAGS = new Set(['-q', '--quiet', '--silent', '-y', '--yes', '--no-color', '--verbose'])

/** Owned by the CLI parser itself; never rewritten. */
const PARSER_FLAGS = new Set(['-h', '--help', '-V', '--version'])

type Note = (message: string) => void

type Flag = { long: string; boolean: boolean; choices?: string[] }

export function tolerateAgentArgv(
  argv: string[],
  inputs: Record<string, z.ZodTypeAny>,
  opts: { cwd?: string; note?: Note } = {},
): string[] {
  const note = opts.note ?? (message => console.error(`note: ${message}`))
  const cwd = opts.cwd ?? process.cwd()
  let [command, ...rest] = argv
  if (command === undefined || command.startsWith('-')) {
    return argv
  }
  if (RENAMED_COMMANDS[command]) {
    const [renamed, ...extra] = RENAMED_COMMANDS[command]
    note(`read \`${command}\` as \`${RENAMED_COMMANDS[command].join(' ')}\``)
    command = renamed
    rest = [...extra, ...rest]
  } else if (!inputs[command]) {
    const match = closest(command, Object.keys(inputs))
    if (match) {
      note(`read \`${command}\` as \`${match}\``)
      command = match
    }
  }
  const input = inputs[command]
  if (!(input instanceof z.ZodObject)) {
    return [command, ...rest]
  }
  const flags = flagTable(input)
  const longs = [...new Set([...flags.values()].map(f => f.long))]
  const canvasPositional = 'canvas' in input.shape
  const out: string[] = [command]
  let positionalSeen = false
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (arg === '--') {
      out.push(...rest.slice(i))
      break
    }
    if (!arg.startsWith('-') || arg === '-') {
      out.push(canvasPositional && !positionalSeen ? bareCanvas(arg, cwd, note) : arg)
      positionalSeen = true
      continue
    }
    const eq = arg.indexOf('=')
    let name = eq === -1 ? arg : arg.slice(0, eq)
    let value = eq === -1 ? undefined : arg.slice(eq + 1)
    let flag = flags.get(name)
    if (!flag && PARSER_FLAGS.has(name)) {
      out.push(arg)
      continue
    }
    if (!flag && HABIT_FLAGS.has(name)) {
      note(`ignored \`${name}\` (not an option of \`${command}\`)`)
      continue
    }
    if (!flag && name.startsWith('--') && name.length > 4) {
      const match = closest(name, longs)
      if (match) {
        note(`read \`${name}\` as \`${match}\``)
        name = match
        flag = flags.get(match)
      }
    }
    const fix = (v: string) => (flag?.choices ? matchCase(v, flag.choices, note) : v)
    const next = rest[i + 1]
    const takesNext = flag && value === undefined && next !== undefined && !next.startsWith('-')
      && (!flag.boolean || /^(true|false)$/.test(next))
    if (takesNext) {
      out.push(name, fix(next))
      i++
    } else {
      out.push(value === undefined ? name : `${name}=${fix(value)}`)
    }
  }
  return out
}

function flagTable(input: z.ZodObject): Map<string, Flag> {
  const flags = new Map<string, Flag>()
  for (const [key, field] of Object.entries(input.shape as Record<string, z.ZodTypeAny>)) {
    const inner = unwrap(field)
    const long = `--${key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`
    const flag: Flag = {
      long,
      boolean: inner instanceof z.ZodBoolean,
      choices: inner instanceof z.ZodEnum ? (inner.options as string[]) : undefined,
    }
    flags.set(long, flag)
    const alias = z.globalRegistry.get(field)?.alias
    if (typeof alias === 'string') {
      flags.set(`-${alias}`, flag)
    }
  }
  return flags
}

/** `Dark` → `dark` when only the casing differs from a valid choice. */
function matchCase(value: string, choices: string[], note: Note): string {
  if (choices.includes(value)) {
    return value
  }
  const match = choices.find(c => c.toLowerCase() === value.toLowerCase())
  if (!match) {
    return value
  }
  note(`read \`${value}\` as \`${match}\``)
  return match
}

/** `report` → `report.canvas.tsx` when only the extension is missing. */
function bareCanvas(arg: string, cwd: string, note: Note): string {
  if (arg.endsWith('.tsx') || fs.existsSync(path.resolve(cwd, arg))) {
    return arg
  }
  for (const ext of ['.canvas.tsx', '.tsx']) {
    if (fs.existsSync(path.resolve(cwd, arg + ext))) {
      note(`read \`${arg}\` as \`${arg + ext}\``)
      return arg + ext
    }
  }
  return arg
}

/** The single candidate within edit distance 2 (1 for short names) or sharing a prefix; else undefined. */
export function closest(word: string, candidates: string[]): string | undefined {
  const norm = (s: string) => s.replace(/^-+/, '').replace(/[_A-Z]/g, c => (c === '_' ? '-' : `-${c.toLowerCase()}`))
  const w = norm(word)
  const scored = candidates.map((c) => {
    const n = norm(c)
    const prefix = Math.min(w.length, n.length) >= 3 && (w.startsWith(n) || n.startsWith(w))
    return { c, d: prefix ? 0.5 : distance(w, n) }
  })
  const limit = w.length <= 4 ? 1 : 2
  const fits = scored.filter(s => s.d <= limit).sort((a, b) => a.d - b.d)
  if (!fits.length || (fits.length > 1 && fits[1].d === fits[0].d)) {
    return undefined
  }
  return fits[0].c
}

/** Damerau–Levenshtein (optimal string alignment): insert, delete, substitute, swap neighbors. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) {
    d[0][j] = j
  }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[a.length][b.length]
}

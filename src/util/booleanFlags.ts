import { z } from 'zod'

/**
 * trpc-cli declares every boolean as `--flag [boolean]`, so in `check --fast x.canvas.tsx` the path
 * would be read as the flag's value. Rewrites a bare boolean flag (or its alias) of the invoked
 * subcommand to `--flag=true`, and `--no-flag` to `--flag=false`; an explicit `true`/`false` after it is left alone.
 */
export function bindBooleanFlags(argv: string[], inputs: Record<string, z.ZodTypeAny>): string[] {
  const input = inputs[argv[0] ?? '']
  if (!(input instanceof z.ZodObject)) {
    return argv
  }
  const flags = new Map<string, string>()
  for (const [key, field] of Object.entries(input.shape as Record<string, z.ZodTypeAny>)) {
    if (!(unwrap(field) instanceof z.ZodBoolean)) {
      continue
    }
    const long = `--${key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`
    flags.set(long, long)
    flags.set(`--no-${long.slice(2)}`, `!${long}`)
    const alias = z.globalRegistry.get(field)?.alias
    if (typeof alias === 'string') {
      flags.set(`-${alias}`, long)
    }
  }
  return argv.map((arg, i) => {
    const long = flags.get(arg)
    if (long?.startsWith('!')) {
      return `${long.slice(1)}=false`
    }
    return long && !/^(true|false)$/.test(argv[i + 1] ?? '') ? `${long}=true` : arg
  })
}

/**
 * trpc-cli declares arrays as variadic `--flag [values...]`, so `outline -e foo x.canvas.tsx` would read
 * the path as a second pattern. Binds each array flag (or its alias) to only the value after it, as
 * `--flag=value`; repeat the flag for more values.
 */
export function bindArrayFlags(argv: string[], inputs: Record<string, z.ZodTypeAny>): string[] {
  const input = inputs[argv[0] ?? '']
  if (!(input instanceof z.ZodObject)) {
    return argv
  }
  const flags = new Map<string, string>()
  for (const [key, field] of Object.entries(input.shape as Record<string, z.ZodTypeAny>)) {
    if (!(unwrap(field) instanceof z.ZodArray)) {
      continue
    }
    const long = `--${key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`
    flags.set(long, long)
    const alias = z.globalRegistry.get(field)?.alias
    if (typeof alias === 'string') {
      flags.set(`-${alias}`, long)
    }
  }
  const out: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const long = flags.get(argv[i])
    const value = argv[i + 1]
    if (long && value !== undefined) {
      out.push(`${long}=${value}`)
      i++
    } else {
      out.push(argv[i])
    }
  }
  return out
}

export function unwrap(field: z.ZodTypeAny): z.ZodTypeAny {
  let inner = field
  while (inner instanceof z.ZodDefault || inner instanceof z.ZodOptional) {
    inner = inner.unwrap() as z.ZodTypeAny
  }
  return inner
}

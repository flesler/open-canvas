import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ts from 'typescript'

type Primitive = 'string' | 'number' | 'boolean' | 'null'

function primitiveOf(value: unknown): Primitive | undefined {
  if (value === null) {
    return 'null'
  }
  const t = typeof value
  return t === 'string' || t === 'number' || t === 'boolean' ? t : undefined
}

/** `[string, number][]` when every row is an array of the same length with one primitive kind per position. */
export function tupleRowType(value: unknown[]): string | undefined {
  const first = value[0]
  if (!Array.isArray(first) || first.length === 0) {
    return undefined
  }
  const kinds = first.map(primitiveOf)
  if (kinds.some(k => k === undefined)) {
    return undefined
  }
  for (const row of value) {
    if (!Array.isArray(row) || row.length !== kinds.length) {
      return undefined
    }
    for (let i = 0; i < row.length; i++) {
      if (primitiveOf(row[i]) !== kinds[i]) {
        return undefined
      }
    }
  }
  return `[${kinds.join(', ')}][]`
}

/**
 * TS expression for a JSON value that types like the JSON itself, except tuple-shaped
 * arrays of arrays get an `as [..][]` assertion. Undefined when nothing is tuple-shaped.
 */
export function jsonToTypedExpression(data: unknown): string | undefined {
  let tuples = 0
  const emit = (value: unknown): string => {
    if (Array.isArray(value)) {
      const rowType = tupleRowType(value)
      if (rowType) {
        tuples++
        return `(${JSON.stringify(value)} as ${rowType})`
      }
      return `[${value.map(emit).join(', ')}]`
    }
    if (value !== null && typeof value === 'object') {
      const entries = Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${emit(v)}`)
      return `{${entries.join(', ')}}`
    }
    return JSON.stringify(value)
  }
  const expr = emit(data)
  return tuples > 0 ? expr : undefined
}

const virtualRoot = path.join(os.tmpdir(), 'open-canvas-typecheck-json')

function virtualPathFor(jsonPath: string): string {
  const hash = createHash('sha1').update(jsonPath).digest('hex').slice(0, 12)
  return path.join(virtualRoot, hash, `${path.basename(jsonPath)}.ts`)
}

function isRelativeJson(spec: string): boolean {
  return (spec.startsWith('./') || spec.startsWith('../')) && spec.toLowerCase().endsWith('.json')
}

/**
 * Compiler host where relative `.json` imports resolve to in-memory `.ts` modules with tuple types.
 * Nothing is written to disk; JSON without tuple-shaped arrays keeps TypeScript's own inference.
 */
export function createTupleJsonHost(options: ts.CompilerOptions): ts.CompilerHost {
  const host = ts.createCompilerHost(options)
  const virtual = new Map<string, string>()
  const cache = ts.createModuleResolutionCache(host.getCurrentDirectory(), f => host.getCanonicalFileName(f), options)

  const synthesize = (jsonPath: string): string | undefined => {
    let data: unknown
    try {
      data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
    } catch {
      return undefined
    }
    const expr = jsonToTypedExpression(data)
    if (!expr) {
      return undefined
    }
    const file = virtualPathFor(jsonPath)
    virtual.set(file, `export default ${expr}\n`)
    return file
  }

  host.resolveModuleNameLiterals = (literals, containingFile, redirectedReference, opts) =>
    literals.map((lit) => {
      const spec = lit.text
      if (isRelativeJson(spec) && !containingFile.includes(`${path.sep}node_modules${path.sep}`) && !virtual.has(containingFile)) {
        const jsonPath = path.resolve(path.dirname(containingFile), spec)
        const file = fs.existsSync(jsonPath) ? synthesize(jsonPath) : undefined
        if (file) {
          return { resolvedModule: { resolvedFileName: file, extension: ts.Extension.Ts, isExternalLibraryImport: false } }
        }
      }
      return ts.resolveModuleName(spec, containingFile, opts, host, cache, redirectedReference)
    })

  const { fileExists, readFile, getSourceFile } = host
  host.fileExists = f => virtual.has(f) || fileExists.call(host, f)
  host.readFile = f => virtual.get(f) ?? readFile.call(host, f)
  host.getSourceFile = (fileName, languageVersion, onError, shouldCreate) => {
    const text = virtual.get(fileName)
    if (text !== undefined) {
      return ts.createSourceFile(fileName, text, languageVersion, true, ts.ScriptKind.TS)
    }
    return getSourceFile.call(host, fileName, languageVersion, onError, shouldCreate)
  }
  return host
}

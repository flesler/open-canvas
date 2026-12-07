import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { pathInPkg, typecheckPaths } from '../util/paths.js'
import { createTupleJsonHost } from './jsonTypes.js'
import { lintCanvas } from './lint.js'
import type { LintWarning } from './lint.js'

const ambientTypes = pathInPkg('src', 'types', 'ambient.d.ts')

export type CanvasTypecheck = {
  /** `file:line:col - message`, paths relative to the cwd. */
  errors: string[];
  lint: LintWarning[]
}

/** Type errors and LINT warnings for a canvas (`check`, `check --fast`, `generate --check`). */
export function typecheckCanvas(canvas: string): CanvasTypecheck {
  const abs = path.resolve(canvas)
  if (!fs.existsSync(abs)) {
    throw new Error(`canvas not found: ${abs}`)
  }
  if (!abs.endsWith('.canvas.tsx')) {
    throw new Error('canvas must end with .canvas.tsx')
  }
  if (!fs.existsSync(ambientTypes)) {
    throw new Error('package types missing (src/types/ambient.d.ts)')
  }

  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    strict: true,
    skipLibCheck: true,
    isolatedModules: true,
    resolveJsonModule: true,
    noEmit: true,
    ...typecheckPaths(abs),
  }

  const program = ts.createProgram([ambientTypes, abs], options, createTupleJsonHost(options))
  const diagnostics = ts.getPreEmitDiagnostics(program).filter(d => d.category === ts.DiagnosticCategory.Error)
  const errors = diagnostics.map((d) => {
    const msg = ts.flattenDiagnosticMessageText(d.messageText, '\n')
    if (d.file && d.start !== undefined) {
      const { line, character } = d.file.getLineAndCharacterOfPosition(d.start)
      const rel = path.relative(path.dirname(abs), d.file.fileName)
      return `${rel}:${line + 1}:${character + 1} - ${msg}`
    }
    return msg
  })
  return { errors, lint: lintCanvas(program, abs) }
}

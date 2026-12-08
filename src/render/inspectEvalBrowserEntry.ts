import { inspectEval } from './inspectEval.js'

;(globalThis as typeof globalThis & { __ocInspectEval?: typeof inspectEval }).__ocInspectEval = inspectEval
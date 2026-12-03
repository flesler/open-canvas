import { spawnSync } from 'node:child_process'

/** Runs `--pre` (usually the data script); throws with its output when it fails, so stale data never renders. */
export function runPre(command: string, commandName: string): void {
  const res = spawnSync(command, { shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (res.status === 0) {
    return
  }
  const output = `${res.stdout ?? ''}${res.stderr ?? ''}`.trimEnd()
  const why = res.error ? res.error.message : res.signal ? `killed by ${res.signal}` : `exit ${res.status}`
  throw new Error(`${commandName}: --pre failed (${why}): ${command}${output ? `\n${output}` : ''}`)
}

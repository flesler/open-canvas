import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { escapeInlinedScriptClosers } from './singleFileScriptEscape.js'

describe('escapeInlinedScriptClosers', () => {
  const tmpDir = path.join(os.tmpdir(), 'oc-script-escape')

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('escapes literal </style> inside inlined script bodies', () => {
    fs.mkdirSync(tmpDir, { recursive: true })
    const htmlPath = path.join(tmpDir, 'index.html')
    fs.writeFileSync(
      htmlPath,
      '<html><script>warn("</style>");</script></html>',
      'utf8',
    )
    escapeInlinedScriptClosers(htmlPath)
    const out = fs.readFileSync(htmlPath, 'utf8')
    expect(out).toContain('warn("<\\/style>");')
    expect(out).not.toContain('warn("</style>");')
  })
})
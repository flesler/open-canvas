import fs from 'node:fs'

/** React dev warnings can contain literal `</style>`; inlined into HTML that truncates the script. */
export function escapeInlinedScriptClosers(htmlPath: string): void {
  const html = fs.readFileSync(htmlPath, 'utf8')
  const patched = html.replace(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
    (_match, attrs: string, body: string) =>
      `<script${attrs}>${body.replace(/<\/(style|script)>/gi, '<\\/$1>')}</script>`,
  )
  if (patched !== html) {
    fs.writeFileSync(htmlPath, patched)
  }
}
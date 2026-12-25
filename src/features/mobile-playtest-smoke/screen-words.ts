// The words a player can read, out of a source file: string pieces that look like speech rather than an id, a style sheet,
// a shader or a path. The same reading as docs/ip-audit/scan.mjs, which writes its findings into the repository and so
// cannot run in a test.
import ts from 'typescript'

export interface Said {
  line: number
  text: string
}

function spoken(s: string): boolean {
  const css = /\{[^}]*:[^}]*\}|@media/.test(s)
  const shader = /\b(?:vec[234]|float|uniform|mat3)\b/.test(s)
  const path = /^\.{0,2}\/|\.(?:ts|glb|json)$/.test(s)
  if (css || shader || path) return false
  // (a list a parser matches with | is no speech)
  return /<(?:p|div|b|span|button)\b/.test(s) || (!/[|_]/.test(s) && (/\s/.test(s) || /^[A-Z][a-z]+$/.test(s)))
}

export function wordsOfSource(file: string, code: string): Said[] {
  const out: Said[] = []
  const src = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true)
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return
    if ((ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) && spoken(n.text)) {
      const line = src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1
      // (of a piece of markup only what it shows, not the names in its tags)
      for (const text of /<\w/.test(n.text) ? wordsOfPage(n.text) : [n.text]) out.push({ line, text })
    }
    ts.forEachChild(n, visit)
  }
  visit(src)
  return out
}

/** The text of a page, and what it says in the attributes that are read out or shown. */
export function wordsOfPage(html: string): string[] {
  const bare = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/g, ' ')
  return [...[...bare.matchAll(/\b(?:title|alt|aria-label|placeholder|content)="([^"]*)"/g)].map((m) => m[1]), ...bare.replace(/<[^>]*>/g, '\n').split('\n').map((t) => t.trim()).filter(Boolean)]
}

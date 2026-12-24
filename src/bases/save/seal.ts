// A text with a check over it, so that a damaged one is told from a good one. Pure. It stops no cheating.

/** Two FNV-1a sums, 14 letters and digits. */
export function checkOf(text: string): string {
  let a = 2166136261
  let b = 3339675911
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 16777619) >>> 0
    b = Math.imul(b ^ c, 16777619) >>> 0
  }
  return a.toString(36).padStart(7, '0') + b.toString(36).padStart(7, '0')
}

export const seal = (body: string): string => `${checkOf(body)}.${body}`

/** What was sealed, and whether it is still whole. */
export function unseal(text: string): { body: string; whole: boolean } {
  const dot = text.indexOf('.')
  const body = text.slice(dot + 1)
  return { body, whole: dot > 0 && text.slice(0, dot) === checkOf(body) }
}

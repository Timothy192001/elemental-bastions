// The fire's cards (src/game/plume-visuals.ts, `eb-plume`) stand on the ground. A tongue of flame is laid out from three tenths of
// its length, but its height over the ground was reckoned from the middle: a fifth of its length too low. So the lowest fifth was
// taken for buried and cut off in one straight line. Two places of the shader's text are put right, and one gives a flame a foot.
import type { ShaderMaterial } from 'three'

export const FOOT = {
  /** where a flame's card is held: this share of its length lies below its place (the game's own number) */
  held: 0.3,
  /** over this many of its own widths above the ground a flame is torn into tongues, and by how much of its body: all of them,
   *  and as the noise has it */
  tall: 0.45,
  thin: 0.1,
  tear: 1.5,
  /** a card wider than this (m) has no taller foot */
  most: 2.5,
  /** what is left of it goes out between these heights (m) */
  from: -0.03,
  to: 0.05,
} as const

const n = (v: number): string => v.toFixed(3)

/** What is replaced, each once: the shader it is in, the game's line, and ours. */
export const LINES: readonly { readonly in: 'vertexShader' | 'fragmentShader'; readonly old: string; readonly now: string }[] = [
  {
    in: 'vertexShader',
    old: 'across * wide * 0.5 + ax * (along - 0.5) * l, (viewMatrix',
    now: `across * wide * 0.5 + ax * (along - (kind < 0.5 ? ${n(FOOT.held)} : 0.5)) * l, (viewMatrix`,
  },
  {
    in: 'fragmentShader',
    old: 'body *= smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.75, abs(vQ.x));',
    now: `body *= smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.75, abs(vQ.x));
      float ebFoot = clamp(1.0 - vMore.y / (${n(FOOT.tall)} * clamp(vS.w, 0.1, ${n(FOOT.most)})), 0.0, 1.0);
      body -= ebFoot * ebFoot * (${n(FOOT.thin)} + ${n(FOOT.tear)} * (m.g * 0.6 + f.r * 0.4));`,
  },
  {
    in: 'fragmentShader',
    old: 'a *= smoothstep(-0.12, 0.12, vMore.y);',
    now: `a *= smoothstep(${n(FOOT.from)}, ${n(FOOT.to)}, vMore.y);`,
  },
]

const once = (text: string, part: string): boolean => text.indexOf(part) >= 0 && text.indexOf(part) === text.lastIndexOf(part)

/**
 * Stands the flames of these cards on the ground; what it returns undoes it. Null, and nothing changed, for a shader that is not
 * the one these lines were written for. The material's name for its program stays as it is (three.js tells programs apart by their
 * text too): others find the cards by it. Only our own lines are put back, so whoever has patched the shader since keeps theirs.
 */
export function plant(mat: ShaderMaterial): (() => void) | null {
  if (!LINES.every((l) => once(mat[l.in], l.old))) return null
  for (const l of LINES) mat[l.in] = mat[l.in].replace(l.old, l.now)
  mat.needsUpdate = true
  return () => {
    for (const l of LINES) mat[l.in] = mat[l.in].replace(l.now, l.old)
    mat.needsUpdate = true
  }
}

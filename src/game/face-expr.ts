// Pure face expressions for the captains: brow and lid shapes, and which one a captain wears.
// The bones that show them live in captain.ts (FaceRig). Tests in face-expr.test.ts.

import { COMBO_LAST } from './combo.ts'

export type FaceExpr = 'neutral' | 'effort' | 'wince' | 'shout' | 'dead'
export interface ExprShape {
  knit: number // brow turn: + lowers the inner ends (anger / effort), - lifts them (pain)
  lift: number // brow height (m)
  narrow: number // 0 = open, 1 = shut; negative = wide
}
export const EXPRESSIONS: Record<FaceExpr, ExprShape> = {
  neutral: { knit: 0, lift: 0, narrow: 0 },
  effort: { knit: 0.07, lift: -0.002, narrow: 0.3 },
  wince: { knit: -0.06, lift: 0.0015, narrow: 0.65 },
  shout: { knit: 0.1, lift: -0.003, narrow: -0.1 },
  dead: { knit: 0, lift: 0, narrow: 1 },
}

/** The expression for a captain's state. */
export function pickExpression(s: { alive: boolean; hurt: boolean; stunned: boolean; comboStep: number; charging: boolean }, casting: boolean): FaceExpr {
  if (!s.alive) return 'dead'
  if (s.hurt || s.stunned) return 'wince'
  if (s.comboStep >= COMBO_LAST || casting) return 'shout'
  if (s.charging || s.comboStep >= 2) return 'effort'
  return 'neutral'
}

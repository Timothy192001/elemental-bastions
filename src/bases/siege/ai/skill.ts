// How good a commander is, from trophies alone. It judges, notices and reacts better; it never hits harder.
import { clamp } from '../../core/index.ts'

export interface AiSkill {
  /** Seconds between two looks at the siege. */
  think: number
  /** How far off its estimate of a plan can be, either way; a plan is worth about -1 to 1. */
  error: number
  /** Chance that it minds the finer points: screening a breach (once a plan), focusing a squad and moving guards (each look). */
  care: number
  /** Share of the army it wants at the wall before it channels a breach. */
  gather: number
}

/** Commanders stop getting better here, where AI bases stop growing (EB 2.11). */
export const TOP_TROPHIES = 4000

const NOVICE: Readonly<AiSkill> = { think: 5, error: 0.9, care: 0.25, gather: 0.2 }
const MASTER: Readonly<AiSkill> = { think: 0.8, error: 0.02, care: 1, gather: 0.75 }

export function aiSkill(trophies: number): AiSkill {
  const t = Number.isFinite(trophies) ? clamp(trophies / TOP_TROPHIES, 0, 1) : 0
  const mix = (k: keyof AiSkill): number => NOVICE[k] + (MASTER[k] - NOVICE[k]) * t
  return { think: mix('think'), error: mix('error'), care: mix('care'), gather: mix('gather') }
}

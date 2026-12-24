// How a wall cannon kicks (pure): the pose of barrel and carriage by the seconds since it fired.

export const RECOIL = {
  /** Seconds to run back, to hang there, and to run out again. */
  back: 0.055,
  hold: 0.06,
  out: 0.85,
  /** At a kick of 1: the barrel's way back (m), its mouth's jump (rad), the carriage's hop back (m) and rock (rad). */
  slide: 0.6,
  jump: 0.13,
  hop: 0.09,
  rock: 0.035,
  /** Seconds the mouth stays hot. */
  heat: 2.2,
} as const

export interface RecoilPose {
  /** Metres back along the bore. */
  slide: number
  /** Radians the mouth is thrown up. */
  jump: number
  /** Metres the carriage is shoved back, radians it rocks. */
  hop: number
  rock: number
  /** 1 as it fires, 0 cold. */
  heat: number
}

const smooth = (u: number): number => u * u * (3 - 2 * u)

export function recoilPose(since: number, kick = 1, out: RecoilPose = { slide: 0, jump: 0, hop: 0, rock: 0, heat: 0 }): RecoilPose {
  const R = RECOIL
  const t = since
  out.slide = out.jump = out.hop = out.rock = out.heat = 0
  if (!(t >= 0) || t >= R.heat) return out
  out.heat = (1 - t / R.heat) ** 2
  // back hard, held by the buffer, then run out with a soft stop
  const s = t < R.back ? Math.sin((t / R.back) * Math.PI * 0.5) : 1 - smooth(Math.min(1, Math.max(0, (t - R.back - R.hold) / R.out)))
  out.slide = R.slide * kick * s
  // the mouth is up a moment later than the barrel is back, and nods once as it settles
  const settle = Math.max(0, 1 - t / (R.back + R.hold + R.out))
  const rise = Math.min(1, t / (R.back * 1.6))
  out.jump = R.jump * kick * rise * Math.exp(-t * 6) * Math.cos(t * 9) * settle
  out.hop = R.hop * kick * rise * Math.exp(-t * 7) * settle
  out.rock = R.rock * kick * rise * Math.exp(-t * 6.5) * Math.cos(t * 24) * settle
  return out
}

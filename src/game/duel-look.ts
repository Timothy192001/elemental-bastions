// Duel mode's look (Tim 13 Dec: "the 1v1 arena ... really exaggerate the fighting moments and the graphics ...
// add kicks, very exaggerated elements when bending"). Pure numbers; game.ts reads them in a duel only.
export const DUEL_LOOK = {
  /** element particles (move-power.ts setPowerBoost) */
  count: 1.7,
  /** element blasts' size */
  blast: 1.4,
  /** the punch / kick burst's particles */
  burst: 2,
  /** a blast where each combo hit lands, by hit (0..3); kicks are bigger */
  hit: [0.45, 0.5, 0.65, 1.15] as readonly number[],
  /** a melee blast's flash ball (share): small, so the two fighters are never hidden */
  hitFlash: 0.4,
  kick: 1.35,
  /** a heavy's blast */
  heavy: 1.5,
}

/** The blast size for combo hit `step` (a kick if `kick`). */
export function hitBlast(step: number, kick: boolean): number {
  const h = DUEL_LOOK.hit[Math.max(0, Math.min(DUEL_LOOK.hit.length - 1, step))]
  return h * (kick ? DUEL_LOOK.kick : 1)
}

// Extra captain clips (realism stage 7): pure table, read by captain.ts. The clips come from Quaternius's
// Universal Animation Library 2 (CC0), copied unchanged onto the captains' skeleton by
// tools/models/extra_anims.py and packed by tools/models/pack_anims.py into one small optional file.
// A captain plays without it (the old moves stand in), so a slow or failed load never breaks a match.

export const EXTRA_CLIPS = {
  /** served path, loaded with captain_anims.glb */
  file: './models/rigged/captain_extra.glb',
  /** every clip the file holds (the test checks the file against this list) */
  names: ['LayToIdle'],
  /**
   * The get-up after a knockdown (react.ts `downPhase` 'rise'): from lying on the back to standing.
   * `from` / `to`: seconds of the clip played (before 0.35 s it lies still, which `REACT.down.lie` already does;
   * the last frame is at 1.533 s). It is squeezed into `REACT.down.rise`.
   */
  getup: { clip: 'LayToIdle', from: 0.35, to: 1.55 },
} as const

/** How fast the get-up plays so that it fits `riseSeconds`. */
export function getupPace(riseSeconds: number): number {
  const { from, to } = EXTRA_CLIPS.getup
  return riseSeconds > 0 ? (to - from) / riseSeconds : 1
}

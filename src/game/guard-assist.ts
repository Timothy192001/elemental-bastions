/**
 * Auto block, pure (Tim: "an easier way to block"). With the setting on, a blockable blow that comes from the front
 * while you are doing nothing else (not attacking, charging, casting, dodging or stunned) is blocked for you: the
 * same block as holding the button (less damage, it still costs Balance), never a parry: a parry still needs the
 * timing. Perils and unblockable blows still land.
 */
export const GUARD_ASSIST = {
  /** half the front arc it covers (radians): a little narrower than a held block's */
  halfAngle: 1.05,
} as const

export type AssistCase = {
  on: boolean
  /** the player is doing nothing that takes their hands (see above) */
  idle: boolean
  unblockable: boolean
  /** cosine between where the player faces and where the blow comes from */
  cosFront: number
}

export function autoBlocks(c: AssistCase): boolean {
  return c.on && c.idle && !c.unblockable && c.cosFront >= Math.cos(GUARD_ASSIST.halfAngle)
}

/** default: on for phones (the hardest place to hold block while moving), off for keyboard and controller */
export function autoBlockDefault(phone: boolean): boolean {
  return phone
}

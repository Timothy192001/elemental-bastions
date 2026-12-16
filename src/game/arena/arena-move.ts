// Arena Duel movement feel (arcade, snappy): faster runs that reach speed almost at once, a longer slide when stopping,
// a quick sideways dodge-dash and a higher jump. The numbers overwrite move.ts's `MOVE` for the length of an Arena
// Duel match (applyArenaMove) and are put back for every other mode, so nothing else changes.
import { MOVE } from '../move.ts'

export const ARENA_MOVE = {
  /** the player's run speed multiplier (on top of the class / element speed) */
  runK: 1.3,
  /** MOVE overrides */
  tune: {
    groundAccel: 46,
    runRamp: 0.12,
    stopTime: 0.5, // a longer skid than the usual 0.34: the slight slide when you let go
    stopMin: 16,
    turnTime: 0.2,
    airAccel: 26,
    jumpSpeed: 9.6,
    gravity: 34, // a quicker rise and a firmer fall: grounded, not floaty
    fallGravity: 52,
    hangG: 0.8,
    stepTime: 0.2, // the tap dodge is a quick dash to the side
    stepDistance: 3.6,
    dodgeCooldown: 0.3,
    dodgeTime: 0.34,
    dodgeDistance: 5.2,
  } as Record<string, number>,
  /** small dust puffs from the feet while running: speed from which, seconds apart */
  puffFrom: 4,
  puffEvery: 0.26,
}

const live = MOVE as unknown as Record<string, number>
const original: Record<string, number> = {}

/** Switch the arcade tuning on for Arena Duel, or restore move.ts's own numbers. */
export function applyArenaMove(on: boolean): void {
  for (const k of Object.keys(ARENA_MOVE.tune)) {
    if (!(k in original)) original[k] = live[k]
    live[k] = on ? ARENA_MOVE.tune[k] : original[k]
  }
}

/** Is the arcade tuning on right now? (test hook) */
export function arenaMoveOn(): boolean {
  return Object.keys(ARENA_MOVE.tune).every((k) => live[k] === ARENA_MOVE.tune[k])
}

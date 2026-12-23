// The bare-handed combo: five blows, fists and kicks mixed, different for each element. The player's in every mode, and
// (their steps, with their own pace and harm) the bots', Trial 2's foe's and Online 1v1's.
//
// Pure, like move.ts and guard.ts: no DOM, no three.js, no randomness. game.ts keeps one
// ComboState for the player, calls stepCombo each sim tick with whether attack is pressed (held
// counts), and acts on the one-tick events: `started` (begin the animation and lunge) and
// `connected` (deal the hit). Each hit's numbers are multipliers on the fighter's own damage and
// reach, so the existing element balance (elements.ts) still applies.
//
// Earth: slow, heavy, wide: hook, uppercut, back kick, axe kick, and both fists into the ground, all around.
// Fire: quick and aggressive: jab, cross, roundhouse, spinning heel, and the jumping spin kick, all around, burning longer.
// Air: fastest and lightest: palm, snap kick, palm, crescent kick, and the flying double kick that carries you up.
// Water: curved, flowing: two open hands, crescent kick, spinning heel, and a spinning crack, very wide, slowing longer.

import type { ElementId } from './elements.ts'
import type { StrikeKind } from './rig.ts'

export interface ComboHit {
  kind: StrikeKind
  // Seconds the hit takes, and when in it the blade connects.
  dur: number
  hitAt: number
  // Multipliers on the fighter's damage and knockback, and extra reach in metres.
  damage: number
  knock: number
  reach: number
  // Arc: the cosine the target must be inside (1 = dead ahead only, 0 = 180° front, -1 = all round).
  minDot: number
  // Forward push at the start of the hit, metres (roughly).
  lunge: number
  // Move speed while swinging (multiplier).
  move: number
  // Finisher extras: burn / slow multipliers, upward launch speed for the player (m/s), shake.
  burn: number
  slow: number
  launch: number
  shake: number
  // What strikes: the element comes out of it.
  limb: 'fist' | 'foot'
  // Seconds the world slows when it lands on somebody (feel.ts keeps small ones from chaining).
  stop: number
}

/** The last blow of every chain, the finisher. */
export const COMBO_LAST = 4

export const COMBO_TUNING = {
  // After a hit ends with no press queued, a press within this long still continues the combo.
  grace: 0.36,
  // Rest after the finisher before a new combo can start.
  finisherRecover: 0.32,
  // A press that comes too early is kept this long (longer than the longest wind-up a blow follows).
  buffer: 0.36,
} as const

/** combat-depth 15: Fire's Flare Cancel (D3): a dash in a light's recovery ends it, once per combo; the next
 * light starts `lead` s in (comes that much sooner), and the combo waits `grace` s for it (the dash takes 0.28 s). */
export const FLARE = { lead: 0.1, grace: 0.5 } as const

function hit(kind: StrikeKind, dur: number, hitAt: number, damage: number, extra: Partial<ComboHit> = {}): ComboHit {
  return {
    kind,
    dur,
    hitAt,
    damage,
    knock: 1,
    reach: 0,
    minDot: 0.32,
    lunge: 0.4,
    move: 0.74,
    burn: 1,
    slow: 1,
    launch: 0,
    shake: 0,
    limb: 'fist',
    stop: 0.035,
    ...extra,
  }
}

const kick = (kind: StrikeKind, dur: number, hitAt: number, damage: number, extra: Partial<ComboHit> = {}): ComboHit =>
  hit(kind, dur, hitAt, damage, { limb: 'foot', stop: 0.05, reach: 0.35, ...extra })
/** a finisher stops the world longest, always (assist.ts HIT_PAUSE.big) */
const END_STOP = 0.11

export const COMBOS: Record<ElementId, readonly ComboHit[]> = {
  earth: [
    hit('horizontal', 0.54, 0.24, 0.95, { minDot: 0, lunge: 0.5, move: 0.5 }),
    hit('rising', 0.56, 0.26, 1.0, { minDot: 0.1, lunge: 0.5, move: 0.5 }),
    kick('thrust', 0.6, 0.28, 1.1, { minDot: 0.3, knock: 1.2, lunge: 0.6, move: 0.45 }),
    kick('overhead', 0.66, 0.32, 1.15, { minDot: 0.1, lunge: 0.4, move: 0.4, shake: 0.2 }),
    hit('slam', 0.92, 0.46, 1.9, { minDot: -1.01, reach: 0.9, knock: 2.6, lunge: 0.4, move: 0.15, shake: 0.45, stop: END_STOP }),
  ],
  fire: [
    hit('diagonal', 0.4, 0.16, 0.8, { lunge: 0.7 }),
    hit('reverse', 0.38, 0.16, 0.8, { lunge: 0.7 }),
    kick('horizontal', 0.46, 0.2, 0.9, { minDot: 0, lunge: 0.9 }),
    kick('backhand', 0.5, 0.23, 0.95, { minDot: 0, reach: 0.45, lunge: 0.7 }),
    kick('spin', 0.74, 0.34, 1.6, { minDot: -1.01, reach: 0.4, knock: 1.5, lunge: 0.5, move: 0.6, burn: 1.5, shake: 0.3, stop: END_STOP }),
  ],
  air: [
    hit('diagonal', 0.34, 0.16, 0.7, { minDot: 0.35, lunge: 0.5, move: 0.85 }),
    kick('thrust', 0.4, 0.2, 0.75, { minDot: 0.45, reach: 0.5, lunge: 0.8, move: 0.85 }),
    hit('reverse', 0.34, 0.16, 0.7, { minDot: 0.35, lunge: 0.5, move: 0.85 }),
    kick('horizontal', 0.46, 0.26, 0.85, { minDot: 0, lunge: 0.7, move: 0.85 }),
    kick('rising', 0.66, 0.26, 1.5, { minDot: 0.1, reach: 0.4, knock: 1.4, lunge: 0.6, move: 0.9, launch: 7.5, shake: 0.2, stop: END_STOP }),
  ],
  water: [
    hit('horizontal', 0.48, 0.2, 0.85, { minDot: 0.15, lunge: 0.5 }),
    hit('backhand', 0.48, 0.2, 0.85, { minDot: 0.15, lunge: 0.5 }),
    kick('horizontal', 0.52, 0.27, 1.0, { minDot: 0, lunge: 0.6 }),
    kick('backhand', 0.54, 0.24, 1.0, { minDot: 0, lunge: 0.5 }),
    hit('sweep', 0.8, 0.36, 1.5, { minDot: -0.4, reach: 0.6, lunge: 0.4, move: 0.4, slow: 1.6, shake: 0.25, stop: END_STOP }),
  ],
}

/** Whether blow `step` of `el`'s chain is a kick. */
export const isKick = (el: ElementId, step: number): boolean => COMBOS[el][step]?.limb === 'foot'

/** Which blow a fighter who strikes one at a time (a bot) shows next: one of `len`, with `left` still to come after it.
 *  From three on they end in the finisher. */
export function chainStep(len: number, left: number): number {
  if (left <= 0 && len >= 3) return COMBO_LAST
  return Math.max(0, Math.min(COMBO_LAST - 1, len - 1 - left))
}

/** The blow after `last`, `since` seconds after that one began: on in the chain while it is fresh, else from the top. */
export function nextBlow(el: ElementId, last: number, since: number): number {
  if (last < 0 || last >= COMBO_LAST) return 0
  return since <= COMBOS[el][last].dur + COMBO_TUNING.grace ? last + 1 : 0
}

/** Seconds from blow `step` to the next one may begin. */
export const blowGap = (el: ElementId, step: number): number =>
  COMBOS[el][step].dur + (step >= COMBO_LAST ? COMBO_TUNING.finisherRecover : 0)

export interface ComboState {
  // Hit in progress (0..4), or -1 between hits.
  step: number
  // Seconds into the current hit.
  t: number
  // Attack pressed during this hit after it connected: go straight into the next one.
  queued: boolean
  // The hit that last finished, and how long a press can still continue from it.
  last: number
  graceT: number
  // Rest left after a finisher.
  recoverT: number
  // One-tick events (-1 = none): the hit that started, the hit whose blade connected.
  started: number
  connected: number
  // combat-depth 15: the Flare Cancel was used in this combo; head start for the next hit
  flared: boolean
  lead: number
}

export function makeCombo(): ComboState {
  return { step: -1, t: 0, queued: false, last: -1, graceT: 0, recoverT: 0, started: -1, connected: -1, flared: false, lead: 0 }
}

/** Stop the combo where it is (dodge, stagger, death). A hit that has not connected is lost. */
export function cancelCombo(c: ComboState): void {
  c.step = -1
  c.t = 0
  c.queued = false
  c.last = -1
  c.graceT = 0
}

/**
 * Another action takes over in the middle of a blow (Block, a jump). One that has landed is simply over: the chain waits
 * for the next press as after any blow, and a finisher still wants its rest. One still winding up is lost.
 */
export function cutBlow(c: ComboState, hits: readonly ComboHit[]): void {
  if (c.step < 0) return
  if (!comboConnected(c, hits)) cancelCombo(c)
  else finish(c, hits)
}

function finish(c: ComboState, hits: readonly ComboHit[]): void {
  const done = c.step
  c.step = -1
  c.t = 0
  c.queued = false
  c.last = done
  if (done === hits.length - 1) {
    c.graceT = 0
    c.recoverT = COMBO_TUNING.finisherRecover
  } else c.graceT = COMBO_TUNING.grace
}

export function resetCombo(c: ComboState): void {
  Object.assign(c, makeCombo())
}

/** Is a hit animating right now? */
export function comboActive(c: ComboState): boolean {
  return c.step >= 0
}

/** Has the current hit already dealt its damage? */
export function comboConnected(c: ComboState, hits: readonly ComboHit[]): boolean {
  return c.step >= 0 && c.t >= hits[c.step].hitAt
}

function start(c: ComboState, step: number): void {
  if (step === 0) c.flared = false
  c.step = step
  c.t = c.lead
  c.lead = 0
  c.queued = false
  c.graceT = 0
  c.started = step
}

export function stepCombo(c: ComboState, hits: readonly ComboHit[], pressed: boolean, dt: number): void {
  c.started = -1
  c.connected = -1
  c.recoverT = Math.max(0, c.recoverT - dt)

  if (c.step < 0) {
    c.graceT = Math.max(0, c.graceT - dt)
    if (pressed && c.recoverT <= 0) {
      const next = c.graceT > 0 && c.last >= 0 && c.last < hits.length - 1 ? c.last + 1 : 0
      start(c, next)
    }
    return
  }

  const h = hits[c.step]
  const prev = c.t
  c.t += dt
  if (prev < h.hitAt && c.t >= h.hitAt) c.connected = c.step
  // Presses only queue once the blade has landed, so a held button does not skip hits. Nothing follows the finisher:
  // a press there is left to whoever keeps it (game.ts `bendPunch`), and begins the next chain after the rest.
  if (pressed && c.t >= h.hitAt && c.step < hits.length - 1) c.queued = true
  if (c.t >= h.dur) {
    if (!c.queued) return finish(c, hits)
    // (what is left of the tick goes to the next blow: a chain keeps one tempo whatever the frame rate)
    const over = c.t - h.dur
    start(c, c.step + 1)
    c.t += over
  }
}

/**
 * combat-depth 15: Fire's Flare Cancel: in the recovery of a light (its blade has landed) that is not the finisher,
 * once per combo. Ends the hit at once and keeps the chain: the next press within FLARE.grace gives the next light,
 * FLARE.lead s in. Returns false (nothing changes) when it is not allowed.
 */
export function flareCancel(c: ComboState, hits: readonly ComboHit[]): boolean {
  if (c.step < 0 || c.flared || c.step >= hits.length - 1 || c.t < hits[c.step].hitAt) return false
  c.flared = true
  c.last = c.step
  c.step = -1
  c.t = 0
  c.queued = false
  c.graceT = FLARE.grace
  c.lead = FLARE.lead
  return true
}

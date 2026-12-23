// Trial 2: the follow-ups. Press a move's button again while its blow is still going out and it flows on into a second,
// different one: Slab Shot into a Boulder Hurl, the hammer into a hook, the jet into a sweep. Pure data, no DOM, no
// three.js; `bending.ts` says when one starts, `bending-combos.ts` what it does.
//
// Each follow-up is one of the expanded moves of the 100-clip library (motion-roles.ts), so its clip is named by role:
// the body plays the exported clip when there is one, else the library's stand-in. The frames below are the timing
// without an export; motion-plans.ts replaces them by the clip's own marks.

import { FIRE_AIR_FOLLOW, FIRE_AIR_MOVES } from './bending-fireair-moves.ts'
import type { ExtraId, RoleId } from './motion-roles.ts'
import type { BendMark, BendMoveId, BendPlan } from './bending-moves.ts'

export interface BendFollow {
  name: string
  note: string
  role: RoleId | ExtraId
  /** the mark a nameless effect frame of the clip stands for: its blow */
  main: BendMark
  plan: BendPlan
}

const follow = (name: string, note: string, role: RoleId, main: BendMark, plan: Omit<BendPlan, 'clip'>): BendFollow => ({ name, note, role, main, plan: { clip: role, ...plan } })

export const BEND_FOLLOW: Partial<Record<BendMoveId, BendFollow>> = {
  splitstone: follow('Ground Fissure', 'The ground tears open toward them.', 'earth.fissure', 'wave1', {
    frames: 40, rate: 1.25, marks: [['gather', 4], ['stomp', 13], ['wave1', 15], ['wave2', 21]], cancel: 30, aim: 13, cost: 12,
  }),
  // (the walls' go off for as long as the wall stands: `ctx.walls` in bending.ts)
  'stone-wall': follow('Wall Launch', 'The whole wall goes at them.', 'earth.shield', 'push', {
    frames: 40, rate: 1.25, marks: [['raise', 6], ['plant', 14], ['push', 17]], cancel: 28, aim: 16, cost: 10,
  }),
  'water-wall': follow('Rolling Wall', 'The sheet rolls over them and carries them off.', 'water.tide.surge', 'push', {
    frames: 34, rate: 1.3, marks: [['plant', 8], ['push', 14]], cancel: 24, aim: 13, cost: 8,
  }),
  'water-whip': follow('Backlash', 'Round again with the whole body: longer and harder.', 'water.whip.4', 'lash', {
    frames: 34, rate: 1.4, marks: [['gather', 5], ['lash', 17]], cancel: 25, aim: 14, cost: 7,
  }),
  'slab-shot': follow('Boulder Hurl', 'A second, far bigger rock.', 'earth.boulder', 'launch', {
    frames: 43, rate: 1.25, marks: [['rise', 6], ['plant', 19], ['launch', 22]], cancel: 32, aim: 12, cost: 22,
  }),
  'rock-gauntlets': follow('Gauntlet Hook', 'Round the side, while they are still in the air.', 'earth.gauntlets.hook', 'uppercut', {
    frames: 32, rate: 1.2, marks: [['gauntlets', 2], ['uppercut', 12], ['drop', 20]], cancel: 21, aim: 11, cost: 8,
    path: [[1, 0, 0, 0, 0], [5, 0.1, 0, 0, 0], [12, 0.7, 0, 0, 0], [32, 0.7, 0, 0, 0]],
  }),
  'earth-block': follow('Pillar Launch', 'A pillar shoots up under their feet.', 'earth.pillar', 'wave1', {
    frames: 37, rate: 1.2, marks: [['gather', 4], ['stomp', 13], ['wave1', 15]], cancel: 27, aim: 13, cost: 14,
  }),
  'mountain-spikes': follow('Spike Line', 'One long, narrow row, right across the field.', 'stone.spikes.line', 'wave1', {
    frames: 46, rate: 1.2, marks: [['gather', 4], ['stomp', 13], ['wave1', 16], ['wave2', 23], ['wave3', 30]], cancel: 36, aim: 9, cost: 24,
  }),
  'stone-ride': follow('Seismic Stomp', 'Jump off the slab and bring the ground up with you.', 'earth.stomp', 'stomp', {
    frames: 34, rate: 1.15, marks: [['down', 3], ['stomp', 14]], cancel: 25, aim: 12, cost: 8,
  }),
  'water-jet': follow('Jet Sweep', 'The jet swings right across.', 'water.jet.sweep', 'jet', {
    frames: 46, rate: 1.25, marks: [['gather', 3], ['jet', 13], ['jetoff', 32]], cancel: 36, aim: 9, cost: 9, sweep: [34, -34],
  }),
  'ice-wall': follow('Glacier', 'The wall of ice slides at them.', 'water.tide.surge', 'push', {
    frames: 34, rate: 1.3, marks: [['plant', 8], ['push', 14]], cancel: 24, aim: 13, cost: 9,
  }),
  'ice-prison': follow('Shatter', 'Break the ice, and them with it.', 'ice.nova', 'burst', {
    frames: 37, rate: 1.3, marks: [['gather', 3], ['burst', 15]], cancel: 27, aim: 12, cost: 9,
  }),
  'ice-spikes': follow('Ice Barrage', 'Five more lines, in a fan.', 'ice.spikes.barrage', 'wave1', {
    frames: 50, rate: 1.3, marks: [['gather', 3], ['wave1', 11], ['wave2', 16], ['wave3', 21], ['wave1', 26], ['wave2', 31]], cancel: 39, aim: 10, cost: 13,
  }),
  'tidal-rush': follow('Tsunami', 'A second wave, taller than the first.', 'water.finisher', 'surge', {
    frames: 58, rate: 1.25, marks: [['gather', 5], ['lunge', 19], ['surge', 28]], cancel: 44, aim: 27, cost: 20,
  }),
}

for (const id of Object.keys(FIRE_AIR_MOVES) as (keyof typeof FIRE_AIR_MOVES)[]) {
  const f = FIRE_AIR_FOLLOW[id]
  if (f) BEND_FOLLOW[id] = { name: f.name, note: f.note, role: f.role, main: f.main, plan: f.plan }
}

/** Marks that only prepare: a follow-up may not cut in before the move has done something. */
const LEAD: readonly BendMark[] = ['gather', 'plant', 'stomp', 'lunge', 'raise', 'gauntlets', 'ride', 'immune', 'vulnerable', 'crack', 'down', 'swirl']

/**
 * The frames of a plan in which the same button flows on into the follow-up: from just after its (last) blow, until
 * its end. A ride can be left any time after it has set off, and the hook comes straight after the uppercut.
 */
export function followWindow(id: BendMoveId, p: BendPlan): readonly [number, number] {
  if (p.combo) return p.combo
  const at = (m: BendMark): number => p.marks.find((k) => k[0] === m)?.[1] ?? 1
  if (id === 'stone-ride') return [at('go') + 4, at('down')]
  // (the hook takes the hammer's place: the uppercut has just thrown them up in front of the fist)
  if (id === 'rock-gauntlets') return [at('uppercut') + 1, p.frames]
  let from = 1
  for (const [m, f] of p.marks) if (!LEAD.includes(m) && m !== 'drop') from = f
  return [Math.min(from + 1, p.frames), p.frames]
}

/** A plan that knows its move's follow-up. */
export function withFollow(id: BendMoveId, p: BendPlan): BendPlan {
  const f = BEND_FOLLOW[id]
  return f && !p.next ? { ...p, next: f.plan } : p
}

/** How often the computer's fighter follows a move that is landing up with the second one. */
export const FOLLOWS = { recruit: 0.12, samurai: 0.35, shogun: 0.55, master: 0.65 } as const

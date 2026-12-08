// Sword and combat sound rules (MASTER_PLAN 4.3). Pure: no Web Audio. audio.ts plays what these describe.

import type { StrikeKind } from './rig.ts'

export type Impact = 'clean' | 'blocked' | 'parried'

export const SWORD = {
  // How far the blade tip travels in each cut, in radians of arc (a thrust barely turns: short and low).
  arc: {
    overhead: 2.2,
    diagonal: 2.0,
    reverse: 2.0,
    horizontal: 2.6,
    backhand: 2.4,
    thrust: 0.9,
    rising: 2.1,
    slam: 2.8,
    spin: 6.28,
    sweep: 3.0,
  } as Record<StrikeKind, number>,
  // Blade speed (arc / wind-up to the hit, rad/s) that gives the middle whoosh pitch.
  refSpeed: 11,
  // Whoosh: centre pitch at refSpeed, the pitch range, and loudness.
  whooshHz: 720,
  minK: 0.6,
  maxK: 1.8,
  whooshGain: 0.045,
  // Wide finishers also push air: a low body under the whoosh.
  heavyKinds: ['slam', 'spin', 'sweep'] as StrikeKind[],
  // Hits: how loud each layer is (audio.ts multiplies these into its own tone / noise levels).
  impact: {
    clean: { body: 1, metal: 0, ring: 0 },
    blocked: { body: 0.6, metal: 1, ring: 0.35 },
    parried: { body: 0.2, metal: 0.7, ring: 1 },
  } as Record<Impact, { body: number; metal: number; ring: number }>,
  // A clean hit on an armoured captain clanks as well as thumps.
  armourClank: 0.55,
  // Parry ring: inharmonic partials of a struck blade (Hz), decay (s) and the reverb send.
  ringPartials: [2637, 3951, 5590, 7040],
  ringDecay: 0.55,
  parryReverb: 0.45,
  // Finisher thud: a very low drop in pitch.
  thudHz: 58,
  thudDrop: 22,
}

export interface Whoosh {
  freq: number // centre of the swish, Hz
  sweep: number // how much the pitch rises into the cut (end / start)
  dur: number // s
  gain: number
  heavy: boolean
}

// Blade speed of a cut: how far it travels over the time from the start to the hit.
export function bladeSpeed(kind: StrikeKind, hitAt: number): number {
  return SWORD.arc[kind] / Math.max(0.08, hitAt)
}

// The swish of one cut: faster cuts are higher, sharper and shorter.
export function whooshFor(kind: StrikeKind, hitAt: number): Whoosh {
  const k = Math.min(SWORD.maxK, Math.max(SWORD.minK, bladeSpeed(kind, hitAt) / SWORD.refSpeed))
  return {
    freq: SWORD.whooshHz * k,
    sweep: 1.3 + 0.4 * (k - SWORD.minK) / (SWORD.maxK - SWORD.minK),
    dur: Math.min(0.32, Math.max(0.09, hitAt * 0.8 + 0.05)),
    gain: SWORD.whooshGain * (0.8 + 0.25 * k),
    heavy: SWORD.heavyKinds.includes(kind),
  }
}

export interface ImpactLayers {
  body: number // dull thump of the blow landing (flesh / padding)
  metal: number // steel on steel / steel on lacquered plate
  ring: number // the blade ringing on after the strike
  reverb: number // send to the short reverb tail
}

// What a hit sounds like: clean on cloth (body), clean on armour (body + clank), blocked (clang), parried (ring).
export function impactLayers(kind: Impact, armoured: boolean, heavy: boolean): ImpactLayers {
  const base = SWORD.impact[kind]
  const k = heavy ? 1.35 : 1
  return {
    body: base.body * k,
    metal: (kind === 'clean' && armoured ? SWORD.armourClank : base.metal) * k,
    ring: base.ring,
    reverb: kind === 'parried' ? SWORD.parryReverb : kind === 'blocked' ? 0.12 : 0,
  }
}

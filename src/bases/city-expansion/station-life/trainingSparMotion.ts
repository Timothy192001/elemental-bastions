// The training yard: a squad that moves as one through its faction's kata, a master who counts for it, and two who spar.
// Every faction has its own form: Stone stands low and stamps, Flame drives forward, Tide pushes and pulls, Gale circles.
import { Group } from 'three'
import type { FactionId } from '../../core/index.ts'
import { GEAR, People, makeFireLight, type PersonSpec } from './figure.ts'
import { HAIRS, LOOKS, SKINS } from './looks.ts'
import type { Mote } from './motes.ts'
import { POSE_SIZE, STAND, breathe, mirror, passed, pose, sample, track, type Hit, type Pose, type Step, type Track } from './pose.ts'
import { from, type Circle, type Quality, type YardPlace } from './site.ts'
import { lookToward, settle, type Spot3, type Station, type StationKit } from './station.ts'

// ---------- the forms ----------

const SALUTE = pose(STAND, { L: [0.06, 1.2, 0.34], R: [-0.03, 1.2, 0.33], tL: [-0.3, 1, 0], tR: [1, 0, 0.2] })
const BOW = pose(SALUTE, { hipRot: [0.34, 0, 0], hip: [0, -0.01, -0.09], chest: [0.16, 0, 0], head: [0.12, 0, 0], L: [0.06, 1.07, 0.5], R: [-0.03, 1.07, 0.49] })
/** Low and wide, fists at the hips. */
const HORSE = pose(STAND, { hip: [0, -0.25, 0], hipRot: [0.05, 0, 0], L: [0.23, 0.86, 0.04], R: [-0.23, 0.86, 0.04], fL: [0.37, 0.08, 0, 0.55, 0], fR: [-0.37, 0.08, 0, -0.55, 0] })
const HORSE_R = pose(HORSE, { hipRot: [0.05, 0.12, 0], chest: [0.02, 0.32, 0], head: [0, -0.4, 0], R: [-0.02, 1.13, 0.57] })
const HORSE_L = mirror(HORSE_R)
/** Left foot forward, weight on it. */
const FRONT = pose(STAND, { hip: [0, -0.15, 0.1], hipRot: [0.04, 0, 0], L: [0.2, 1.12, 0.34], R: [-0.22, 0.95, 0.08], fL: [0.13, 0.08, 0.42, 0.08, 0], fR: [-0.16, 0.08, -0.36, -0.55, 0] })
const FRONT_R = pose(FRONT, { hip: [0, -0.17, 0.15], hipRot: [0.05, 0.22, 0], chest: [0.04, 0.32, 0], head: [0, -0.5, 0], L: [0.24, 0.98, 0.12], R: [-0.02, 1.24, 0.74] })
const FRONT_L = pose(FRONT, { hip: [0, -0.17, 0.13], hipRot: [0.05, -0.15, 0], chest: [0.04, -0.3, 0], head: [0, 0.4, 0], L: [0.03, 1.24, 0.72], R: [-0.24, 0.98, 0.1] })
const RISING = pose(FRONT, { chest: [-0.03, -0.12, 0], head: [-0.02, 0.1, 0], L: [-0.02, 1.62, 0.36], eL: 0.7, R: [-0.23, 0.96, 0.05] })
const LOW_BLOCK = pose(FRONT, { hip: [0, -0.2, 0.08], chest: [0.1, -0.2, 0], head: [0, 0.2, 0], L: [0.24, 0.8, 0.46], R: [-0.24, 0.96, 0.04] })
const KICK = pose(STAND, { hip: [0.04, -0.05, 0], hipRot: [-0.12, 0.2, 0], chest: [-0.1, 0, 0], head: [0.14, -0.15, 0], L: [0.24, 1.2, 0.3], R: [-0.2, 1.12, 0.22], fL: [0.05, 0.08, 0.02, 0.45, 0], fR: [-0.06, 0.98, 0.77, 0, -0.75] })
const KNEE = pose(KICK, { hipRot: [-0.02, 0.05, 0], fR: [-0.09, 0.6, 0.2, 0, 0.5] })

const steps = {
  bow: [{ to: SALUTE, take: 0.5 }, { to: BOW, take: 0.5, hold: 0.4 }, { to: SALUTE, take: 0.5 }] as Step[],
}

const stone = (): Track => {
  // the leg goes up, and comes down like a mallet
  const lift = pose(HORSE, { hip: [0.2, -0.16, 0], hipRot: [0.05, 0, 0.1], chest: [0, 0, -0.12], fR: [-0.4, 0.42, 0.1, -0.5, 0.3], L: [0.3, 1.1, 0.24], R: [-0.36, 1.2, 0.2] })
  const gather = pose(HORSE, { hip: [0, -0.34, 0.02], hipRot: [0.2, 0, 0], chest: [0.28, 0, 0], head: [-0.2, 0, 0], L: [0.26, 0.5, 0.36], R: [-0.26, 0.5, 0.36] })
  const raise = pose(HORSE, { hip: [0, -0.2, 0], hipRot: [0, 0, 0], chest: [-0.08, 0, 0], head: [-0.06, 0, 0], L: [0.24, 1.36, 0.36], R: [-0.24, 1.36, 0.36], eL: 0.4, eR: 0.4 })
  const both = pose(HORSE, { hip: [0, -0.27, 0.05], hipRot: [0.1, 0, 0], chest: [0.06, 0, 0], L: [0.14, 1.1, 0.56], R: [-0.14, 1.1, 0.56] })
  return track(STAND, [
    ...steps.bow, { to: HORSE, take: 0.6, hit: 'foot', power: 0.4 },
    { to: HORSE_R, take: 0.32, ease: 'strike', hold: 0.5, hit: 'R', power: 0.6 }, { to: HORSE_L, take: 0.32, ease: 'strike', hold: 0.5, hit: 'L', power: 0.6 },
    { to: lift, take: 0.7 }, { to: HORSE, take: 0.24, ease: 'strike', hold: 0.5, hit: 'foot', power: 1 },
    { to: gather, take: 0.7, hold: 0.2 }, { to: raise, take: 0.8, ease: 'flow', hold: 0.35, hit: 'foot', power: 0.7 }, { to: both, take: 0.26, ease: 'strike', hold: 0.8, hit: 'both', power: 1 },
    { to: mirror(lift), take: 0.7 }, { to: HORSE, take: 0.24, ease: 'strike', hold: 0.5, hit: 'foot', power: 1 },
    { to: HORSE_R, take: 0.32, ease: 'strike', hold: 0.6, hit: 'R', power: 0.6 }, { to: STAND, take: 0.8, hold: 1.4 },
  ], 0.4)
}
const flame = (): Track => {
  const palms = pose(FRONT, { hip: [0, -0.18, 0.17], hipRot: [0.12, 0, 0], chest: [0.08, 0, 0], L: [0.11, 1.2, 0.68], R: [-0.11, 1.2, 0.68] })
  const wind = pose(FRONT, { hip: [0, -0.12, -0.06], chest: [-0.04, -0.4, 0], head: [0, 0.4, 0], L: [0.02, 1.05, 0.22], R: [-0.3, 1.02, -0.02] })
  return track(STAND, [
    ...steps.bow, { to: FRONT, take: 0.45 },
    { to: FRONT_L, take: 0.22, ease: 'strike', hold: 0.18, hit: 'L', power: 0.6 }, { to: FRONT_R, take: 0.24, ease: 'strike', hold: 0.5, hit: 'R', power: 0.8 },
    { to: RISING, take: 0.36, ease: 'snap', hold: 0.35 }, { to: FRONT_R, take: 0.26, ease: 'strike', hold: 0.45, hit: 'R', power: 0.8 },
    { to: KNEE, take: 0.4 }, { to: KICK, take: 0.17, ease: 'strike', hold: 0.12, hit: 'foot', power: 1 }, { to: KNEE, take: 0.24 }, { to: FRONT, take: 0.32 },
    { to: LOW_BLOCK, take: 0.3, ease: 'snap', hold: 0.35 }, { to: wind, take: 0.6, hold: 0.15 }, { to: palms, take: 0.24, ease: 'strike', hold: 0.8, hit: 'both', power: 1.3 },
    { to: STAND, take: 0.7, hold: 1.4 },
  ], 0.4)
}
const tide = (): Track => {
  // weight back and hands in, weight forward and hands out
  const pull = pose(FRONT, { hip: [0, -0.17, -0.12], hipRot: [-0.03, -0.12, 0], chest: [0, -0.12, 0], head: [0, 0.2, 0], L: [0.16, 1.12, 0.22], R: [-0.14, 1.05, 0.12], tL: [-0.1, 0.9, 0.5], tR: [0.1, 0.9, 0.5] })
  const push = pose(FRONT, { hip: [0, -0.17, 0.16], hipRot: [0.1, 0, 0], chest: [0.06, 0, 0], L: [0.13, 1.17, 0.66], R: [-0.13, 1.17, 0.66], tL: [0, 1, 0.15], tR: [0, 1, 0.15] })
  const sweepL = pose(FRONT, { hip: [0.05, -0.18, 0], chest: [0.02, 0.6, 0], head: [0, -0.2, 0], L: [0.5, 1.15, 0.28], R: [0.2, 0.98, 0.42], tL: [0.8, 0.2, 0.5], tR: [0.8, -0.1, 0.5] })
  const sweepR = pose(FRONT, { hip: [-0.05, -0.16, 0], chest: [0, -0.6, 0], head: [0, 0.3, 0], L: [-0.2, 1.14, 0.42], R: [-0.5, 1.32, 0.24], tL: [-0.8, 0.2, 0.5], tR: [-0.7, 0.5, 0.4] })
  const high = pose(FRONT, { hip: [0, -0.1, 0.02], chest: [-0.1, 0, 0], head: [-0.06, 0, 0], L: [0.2, 1.62, 0.32], R: [-0.2, 1.62, 0.32], eL: 0.5, eR: 0.5, tL: [-0.2, 1, 0.2], tR: [0.2, 1, 0.2] })
  const low = pose(FRONT, { hip: [0, -0.26, 0.1], hipRot: [0.2, 0, 0], chest: [0.12, 0, 0], head: [-0.12, 0, 0], L: [0.2, 0.86, 0.6], R: [-0.2, 0.86, 0.6], tL: [0, 0.2, 1], tR: [0, 0.2, 1] })
  return track(STAND, [
    ...steps.bow, { to: pull, take: 0.9 }, { to: push, take: 0.9, hold: 0.25, hit: 'both', power: 0.7 }, { to: pull, take: 0.9 }, { to: push, take: 0.9, hold: 0.25, hit: 'both', power: 0.7 },
    { to: sweepL, take: 0.8 }, { to: sweepR, take: 1, hit: 'R', power: 0.8 }, { to: sweepL, take: 1, hit: 'L', power: 0.8 },
    { to: high, take: 0.9, hold: 0.2 }, { to: low, take: 0.55, hold: 0.8, hit: 'both', power: 1.2 }, { to: STAND, take: 0.9, hold: 1.2 },
  ], 0.4)
}
const gale = (): Track => {
  const cat = pose(STAND, { hip: [0, -0.13, -0.1], hipRot: [0, -0.2, 0], fL: [0.06, 0.11, 0.24, 0.05, 0.25], fR: [-0.12, 0.08, -0.12, -0.7, 0], L: [0.1, 1.3, 0.42], R: [-0.1, 1.08, 0.24], tL: [0, 0.8, 0.6], tR: [0.2, 0.7, 0.7] })
  const circleA = pose(cat, { chest: [-0.04, 0.45, 0.06], head: [0, -0.2, 0], L: [0.48, 1.5, 0.16], R: [0.08, 0.98, 0.36], tL: [0.5, 0.9, 0], tR: [0.8, -0.1, 0.5], eL: 0.4 })
  const circleB = pose(cat, { chest: [0.04, -0.45, -0.06], head: [0, 0.3, 0], L: [-0.06, 0.98, 0.38], R: [-0.48, 1.5, 0.16], tL: [-0.8, -0.1, 0.5], tR: [-0.5, 0.9, 0], eR: 0.4 })
  /** One leg drawn up, arms out like wings. */
  const crane = pose(STAND, { hip: [0.08, -0.03, 0], chest: [-0.02, 0, 0], fL: [0.06, 0.08, 0, 0.3, 0], fR: [-0.06, 0.58, 0.16, 0, 0.7], L: [0.58, 1.52, 0.08], R: [-0.58, 1.52, 0.08], eL: 0.8, eR: 0.8, tL: [1, -0.4, 0.1], tR: [-1, -0.4, 0.1] })
  const kick = pose(KICK, { L: [0.42, 1.24, 0.1], R: [-0.44, 1.2, 0.02], tL: [0.8, 0.4, 0], tR: [-0.8, 0.4, 0] })
  const thrust = pose(FRONT, { hip: [0, -0.16, 0.16], hipRot: [0.06, 0.15, 0], chest: [0.02, 0.25, 0], head: [0, -0.36, 0], R: [-0.03, 1.28, 0.72], tR: [0, 1, 0.1], L: [0.2, 1.05, 0.26], tL: [-0.3, 1, 0.2] })
  return track(STAND, [
    ...steps.bow, { to: cat, take: 0.6 }, { to: circleA, take: 0.7 }, { to: circleB, take: 0.8, hit: 'R', power: 0.7 }, { to: circleA, take: 0.8, hit: 'L', power: 0.7 },
    { to: thrust, take: 0.3, ease: 'strike', hold: 0.5, hit: 'R', power: 0.8 }, { to: crane, take: 0.9, hold: 0.9 }, { to: kick, take: 0.22, ease: 'strike', hold: 0.14, hit: 'foot', power: 1.1 },
    { to: crane, take: 0.45, hold: 0.25 }, { to: cat, take: 0.55 }, { to: circleB, take: 0.7 }, { to: thrust, take: 0.3, ease: 'strike', hold: 0.8, hit: 'R', power: 1 }, { to: STAND, take: 0.8, hold: 1.4 },
  ], 0.4)
}
export const KATA: Readonly<Record<FactionId, Track>> = { stone: stone(), flame: flame(), tide: tide(), gale: gale() }

// ---------- the master ----------

const BEHIND = pose(STAND, { chest: [-0.05, 0, 0], L: [0.05, 0.98, -0.2], R: [-0.05, 1.0, -0.22], tL: [-1, 0, 0], tR: [1, 0, 0], eL: 0.5, eR: 0.5 })
const CALL = pose(BEHIND, { chest: [-0.02, -0.15, 0], head: [-0.05, 0.1, 0], R: [-0.3, 1.78, 0.16], tR: [-0.1, 1, 0.1], eR: 0.3 })
const DROP = pose(BEHIND, { chest: [0.06, 0.12, 0], R: [-0.16, 1.2, 0.52], tR: [0, 0.1, 1] })
const NODS = pose(BEHIND, { head: [0.2, 0, 0] })

function masterFor(kata: Track): Track {
  const s: Step[] = [{ to: BEHIND, take: 0.1, hold: 0.5 }, { to: CALL, take: 0.7, hold: 0.45 }, { to: DROP, take: 0.24, ease: 'strike', hold: 0.4 }, { to: BEHIND, take: 0.9 }]
  let t = 3.29
  // he counts the blows with small nods
  for (const h of kata.hits) {
    if (h.at < t + 0.3 || h.at > kata.length - 1) continue
    s.push({ to: BEHIND, take: h.at - t - 0.2 }, { to: NODS, take: 0.2, ease: 'snap' }, { to: BEHIND, take: 0.3 })
    t = h.at + 0.3
  }
  return track(BEHIND, s, kata.length - t)
}

// ---------- the pair ----------

/** How far apart the two stand (m); what one's fist reaches the other's forearm meets. */
export const SPAR_GAP = 1.36
const GUARD = pose(STAND, { hip: [0, -0.1, 0], hipRot: [0.03, -0.25, 0], chest: [0.05, -0.1, 0], head: [0, 0.32, 0], L: [0.12, 1.24, 0.38], R: [-0.1, 1.14, 0.22], fL: [0.12, 0.08, 0.22, 0.05, 0], fR: [-0.15, 0.08, -0.24, -0.7, 0] })
const JAB_R = pose(GUARD, { hip: [0, -0.17, 0.24], hipRot: [0.08, 0.2, 0], chest: [0.05, 0.3, 0], head: [0, -0.45, 0], R: [-0.02, 1.27, 0.84], L: [0.2, 1.1, 0.34], fL: [0.12, 0.08, 0.5, 0.05, 0], fR: [-0.15, 0.1, -0.2, -0.5, 0.25] })
const JAB_L = pose(JAB_R, { hipRot: [0.08, -0.15, 0], chest: [0.06, -0.28, 0], head: [0, 0.38, 0], L: [0.02, 1.1, 0.84], R: [-0.2, 1.05, 0.34] })
const SPAR_KNEE = pose(GUARD, { hip: [0.05, -0.05, 0.04], hipRot: [0, 0.1, 0], head: [0, 0, 0], fL: [0.05, 0.08, 0.16, 0.4, 0], fR: [-0.09, 0.62, 0.3, 0, 0.5] })
const SPAR_KICK = pose(SPAR_KNEE, { hipRot: [-0.14, 0.2, 0], chest: [-0.12, 0, 0], head: [0.15, -0.2, 0], fR: [-0.03, 0.9, 0.82, 0, -0.7], L: [0.26, 1.2, 0.26], R: [-0.24, 1.1, 0.12] })
const BLOCK_HIGH = pose(GUARD, { hip: [0, -0.13, 0], hipRot: [-0.02, -0.1, 0], chest: [-0.02, 0.12, 0], head: [0, 0, 0], L: [-0.06, 1.35, 0.5], eL: 0.25 })
const BLOCK_MID = pose(GUARD, { hip: [0, -0.15, 0], hipRot: [0, 0.1, 0], chest: [0.02, -0.15, 0], head: [0, 0.05, 0], R: [0.06, 1.15, 0.5], L: [0.2, 1.02, 0.24], eR: 0.2 })
const BLOCK_LOW = pose(GUARD, { hip: [0, -0.2, -0.14], hipRot: [0.16, 0, 0], chest: [0.12, 0, 0], head: [-0.1, 0, 0], L: [-0.05, 0.86, 0.46], R: [0.07, 0.9, 0.47] })
/** One attacks for the first half, then blocks what comes back: the other does the same, half a round later. */
export const SPAR: Track = (() => {
  const half = 4.4
  const attack: Step[] = [
    { to: GUARD, take: 0.5 }, { to: JAB_R, take: 0.24, ease: 'strike', hold: 0.12, hit: 'R', power: 0.6 }, { to: GUARD, take: 0.4 },
    { to: JAB_L, take: 0.24, ease: 'strike', hold: 0.12, hit: 'L', power: 0.6 }, { to: GUARD, take: 0.44 }, { to: SPAR_KNEE, take: 0.34 },
    { to: SPAR_KICK, take: 0.18, ease: 'strike', hold: 0.1, hit: 'foot', power: 0.9 }, { to: SPAR_KNEE, take: 0.24 }, { to: GUARD, take: 0.4, hold: 0.6 },
  ]
  const sum = attack.reduce((a, s) => a + s.take + (s.hold ?? 0), 0)
  const defend: Step[] = [
    { to: GUARD, take: half - sum + 0.5 }, { to: BLOCK_HIGH, take: 0.22, ease: 'snap', hold: 0.18 }, { to: GUARD, take: 0.36 },
    { to: BLOCK_MID, take: 0.22, ease: 'snap', hold: 0.18 }, { to: GUARD, take: 0.36 }, { to: GUARD, take: 0.38 },
    { to: BLOCK_LOW, take: 0.18, ease: 'snap', hold: 0.18 }, { to: GUARD, take: 0.5 },
  ]
  const t = track(GUARD, [...attack, ...defend], 0)
  return { ...t, length: half * 2 }
})()

// ---------- the element in a blow ----------

const TINT: Readonly<Record<FactionId, readonly [number, number]>> = { stone: [0x9a8464, 0x6f6250], flame: [0xff6a1e, 0xffa63a], tide: [0x6fc4ee, 0xd8f3ff], gale: [0xe9f3f2, 0xc4d8dc] }
/** Before a blow lands its element gathers along the limb for so long (s). */
const LEAD = 0.26

export class Yard implements Station {
  readonly root = new Group()
  readonly at: Spot3
  readonly radius: number
  private readonly people: People
  private readonly squad: (Spot3 & { yaw: number; lag: number })[]
  private readonly master: Spot3 & { yaw: number }
  private readonly pair: (Spot3 & { yaw: number })[]
  private readonly kata: Track
  private readonly count: Track
  private readonly p: Pose = new Float32Array(POSE_SIZE)
  private readonly foot = { x: 0, y: 0, z: 0 }
  private time = 0
  private owed = 0
  private look = 0
  private readonly kit: StationKit

  constructor(place: YardPlace, kit: StationKit) {
    this.kit = kit
    const look = LOOKS[kit.faction]
    this.kata = KATA[kit.faction]
    this.count = masterFor(this.kata)
    const { squad, spar } = place
    this.squad = Array.from({ length: 6 }, (_, i) => {
      const p = from(squad, ((i % 3) - 1) * 1.95, 0.95 - Math.floor(i / 3) * 1.9)
      // as one, but six people: a few hundredths apart
      return { ...p, y: kit.ground(p.x, p.z), yaw: squad.yaw, lag: ((i * 0.618) % 1) * 0.07 }
    })
    const m = from(squad, 0, 3)
    this.master = { ...m, y: kit.ground(m.x, m.z), yaw: squad.yaw + Math.PI }
    this.pair = [-1, 1].map((s) => {
      const p = from(spar, 0, (s * SPAR_GAP) / 2)
      return { ...p, y: kit.ground(p.x, p.z), yaw: spar.yaw + (s < 0 ? 0 : Math.PI) }
    })
    this.at = { x: (squad.x + spar.x) / 2, y: kit.ground(squad.x, squad.z), z: (squad.z + spar.z) / 2 }
    this.radius = 5 + Math.hypot(squad.x - spar.x, squad.z - spar.z) / 2
    const hand = kit.faction === 'tide' || kit.faction === 'gale' ? GEAR.palm : GEAR.fist
    const soldier = (i: number, gear: number): PersonSpec => ({
      gear: GEAR.short | gear, size: 0.97 + 0.07 * ((i * 0.618) % 1),
      colors: [SKINS[(i * 2 + 1) % SKINS.length], look.gi, look.under, look.belt, look.leather, HAIRS[i % HAIRS.length]],
    })
    this.people = new People([
      ...this.squad.map((_, i) => soldier(i, hand | (i % 3 === 1 ? GEAR.bun : GEAR.band))),
      { gear: GEAR.robe | GEAR.sleeves | GEAR.bun | GEAR.beard | GEAR.palm, size: 1, colors: [SKINS[0], look.belt, look.under, look.trim, look.leather, 0xb9b4ac] },
      ...this.pair.map((_, i) => soldier(7 + i, GEAR.fist | GEAR.band | (i ? GEAR.bare : 0))),
    ], kit.shapes, makeFireLight(), kit.quality !== 'low')
    this.people.bounds(this.at.x, this.at.y, this.at.z, this.radius)
    this.root.add(this.people.mesh)
  }

  step(dt: number, player: Spot3 | null): void {
    this.time += dt
    const { kata } = this
    this.owed += dt
    const gather = this.owed > 1 / 30
    if (gather) this.owed = 0
    this.squad.forEach((s, i) => {
      const t = this.time - s.lag
      for (const h of kata.hits) {
        if (passed(t, dt, h.at, kata.length)) {
          this.release(i, s, h)
          if (i === 0) this.kit.say({ kind: 'kata', x: this.squad[1].x, y: s.y + 1, z: this.squad[1].z, power: Math.min(1, h.power) })
        }
        const to = h.at - (t % kata.length)
        if (gather && h.limb !== 'foot' && to > 0 && to < LEAD) this.trail(i, s, h)
      }
    })
    this.pair.forEach((s, i) => {
      const t = this.time + (i * SPAR.length) / 2
      for (const h of SPAR.hits) if (passed(t, dt, h.at, SPAR.length)) this.clash(s, h)
    })
    const near = player && Math.hypot(player.x - this.master.x, player.z - this.master.z) < 6
    const l = near ? lookToward({ ...this.master, y: this.master.y + 1.6 }, this.master.yaw, { ...player, y: player.y + 1.6 }) : null
    this.look = settle(this.look, l?.front ? l.yaw : 0, 4, dt)
  }

  /** Where a limb of soldier `i` was drawn last. */
  private limb(i: number, s: Spot3 & { yaw: number }, side: 'L' | 'R' | 'foot'): Spot3 {
    const h = this.people.hands
    if (side === 'foot') return Object.assign(this.foot, from(s, -0.1, 0.72), { y: s.y + 0.95 })
    const at = i * 12 + (side === 'L' ? 0 : 3)
    return Object.assign(this.foot, { x: h[at], y: h[at + 1], z: h[at + 2] })
  }

  private trail(i: number, s: Spot3 & { yaw: number }, h: Hit): void {
    const { motes, faction } = this.kit
    for (const side of h.limb === 'both' ? (['L', 'R'] as const) : [h.limb as 'L' | 'R']) {
      if (motes.count(1) === 0) continue
      const p = this.limb(i, s, side)
      const j = (): number => (Math.random() - 0.5) * 0.35
      const color = TINT[faction][Math.random() < 0.5 ? 0 : 1]
      if (faction === 'flame') motes.add({ kind: 'flame', x: p.x, y: p.y, z: p.z, vx: j(), vy: 0.4, vz: j(), life: 0.3, size: 0.17, color })
      else if (faction === 'tide') motes.add({ kind: 'drop', x: p.x, y: p.y, z: p.z, vx: j(), vy: 0.3 + j(), vz: j(), life: 0.5, size: 0.05, color, pull: 2.5 })
      else if (faction === 'gale') motes.add({ kind: 'wind', x: p.x, y: p.y, z: p.z, vx: Math.sin(s.yaw) + j(), vy: j(), vz: Math.cos(s.yaw) + j(), life: 0.4, size: 0.1, color })
      else motes.add({ kind: 'chip', x: p.x, y: s.y + 0.1, z: p.z, vx: j(), vy: 2.4, vz: j(), life: 0.5, size: 0.045, color, pull: 6, floor: s.y + 0.02 })
    }
  }

  private release(i: number, s: Spot3 & { yaw: number }, h: Hit): void {
    const { motes, faction } = this.kit
    const [a, b] = TINT[faction]
    const [fx, fz] = [Math.sin(s.yaw), Math.cos(s.yaw)]
    const r = (k: number): number => (Math.random() - 0.5) * 2 * k
    const put = (n: number, make: (k: number) => Mote): void => { for (let k = motes.count(n * h.power); k > 0; k--) motes.add(make(k)) }
    // a stamp, or anything Stone does, shakes the dust out of the ground
    if (faction === 'stone' && (h.limb === 'foot' || h.limb === 'both')) {
      put(5, () => { const w = Math.random() * 6.28; return { kind: 'smoke', x: s.x + Math.sin(w) * 0.4, y: s.y + 0.12, z: s.z + Math.cos(w) * 0.4, vx: Math.sin(w) * 0.9, vy: 0.25, vz: Math.cos(w) * 0.9, life: 1.1, size: 0.5, color: a, drag: 2.2 } })
      put(5, () => ({ kind: 'chip', x: s.x + r(0.45), y: s.y + 0.05, z: s.z + r(0.45), vx: r(0.5), vy: 2 + Math.random() * 1.4, vz: r(0.5), life: 0.9, size: 0.05 + Math.random() * 0.05, color: b, pull: 7, floor: s.y + 0.02 }))
      if (h.limb === 'foot') return
    }
    for (const side of h.limb === 'both' ? (['L', 'R'] as const) : [h.limb]) {
      const { x, y, z } = this.limb(i, s, side)
      if (faction === 'flame') {
        put(6, () => ({ kind: 'flame', x, y, z, vx: fx * (1 + 2 * Math.random()) + r(0.35), vy: 0.3 + r(0.3), vz: fz * (1 + 2 * Math.random()) + r(0.35), life: 0.4 + 0.2 * Math.random(), size: 0.32, color: Math.random() < 0.5 ? a : b, drag: 2.6 }))
        put(4, () => ({ kind: 'spark', x, y, z, vx: fx * 2.6 + r(1), vy: 0.8 + r(0.6), vz: fz * 2.6 + r(1), life: 0.6, size: 0.012, color: 0xffa040, pull: 3, drag: 1.4 }))
      } else if (faction === 'tide') {
        put(10, () => ({ kind: 'drop', x: x + r(0.06), y: y + r(0.06), z: z + r(0.06), vx: fx * 1.7 + r(0.8), vy: 1 + r(0.8), vz: fz * 1.7 + r(0.8), life: 0.75, size: 0.045 + 0.04 * Math.random(), color: Math.random() < 0.6 ? a : b, pull: 5.5, drag: 0.6, floor: s.y + 0.02 }))
      } else if (faction === 'gale') {
        put(5, () => ({ kind: 'wind', x: x + r(0.15), y: y + r(0.15), z: z + r(0.15), vx: fx * 3 + r(0.7), vy: r(0.5), vz: fz * 3 + r(0.7), life: 0.55, size: 0.17, color: Math.random() < 0.5 ? a : b, drag: 2 }))
      } else put(3, () => ({ kind: 'smoke', x, y, z, vx: fx * 1.2 + r(0.3), vy: r(0.2), vz: fz * 1.2 + r(0.3), life: 0.6, size: 0.24, color: a, drag: 3 }))
    }
  }

  private clash(s: Spot3 & { yaw: number }, h: Hit): void {
    const { motes, say } = this.kit
    const at = { ...from(s, 0, 0.84), y: s.y + (h.limb === 'foot' ? 0.9 : h.limb === 'R' ? 1.27 : 1.1) }
    say({ kind: 'spar', ...at, power: h.power })
    for (let k = motes.count(4); k > 0; k--) {
      const w = Math.random() * 6.28
      motes.add({ kind: 'smoke', ...at, vx: Math.sin(w) * 0.5, vy: Math.cos(w) * 0.5, vz: 0, life: 0.45, size: 0.2, color: 0xcfc4ae, drag: 3 })
    }
  }

  draw(): void {
    const { p, people, time } = this
    this.squad.forEach((s, i) => {
      sample(this.kata, time - s.lag, p)
      breathe(p, time, i * 0.21)
      people.set(i, p, s.x, s.y, s.z, s.yaw)
    })
    sample(this.count, time, p)
    breathe(p, time, 0.7)
    const m = this.master
    people.set(6, p, m.x, m.y, m.z, m.yaw, this.look)
    this.pair.forEach((s, i) => {
      sample(SPAR, time + (i * SPAR.length) / 2, p)
      people.set(7 + i, p, s.x, s.y, s.z, s.yaw)
    })
    people.flush()
  }

  detail(near: boolean): void { this.people.detail(near) }
  setQuality(q: Quality): void { this.people.mesh.castShadow = q !== 'low' }

  colliders(out: Circle[]): void {
    for (const s of [...this.squad, this.master, ...this.pair]) out.push({ x: s.x, z: s.z, r: 0.38 })
  }

  dispose(): void {
    this.root.removeFromParent()
    this.people.dispose()
  }
}

// Who stands where in the yard and what they do at any moment (pure). A plan gives every soldier a slot and a looping
// script of clips; `poseAt` answers for any time, so nothing drifts, a paused drill resumes exactly, and the same seed
// always drills alike. Metres in the yard's own frame: +z is the entrance, -z the target butts, yaw 0 looks along +z.
import { clamp, makeRng, type FactionId } from '../../core/index.ts'
import { CLIPS, LAUNCH, clipSeconds, type ClipId } from './clips.ts'
import type { DrillId } from './rules.ts'

export const YARD_SIZE = {
  /** Half the yard's width and depth, kerb included. */
  half: 9,
  /** The floor that is kept clear for the drills. */
  floorX: 6,
  floorZ: 5.6,
  /** The butts' faces, and their middles across the yard. */
  buttZ: -7.1,
  butts: [-5.1, -1.7, 1.7, 5.1],
  buttHeight: 1.32,
  /** The practice posts along the right side. */
  pellX: 7.2,
  pells: [-4.4, -1.4, 1.6],
  /** The drill board the player walks up to. */
  board: { x: 3.9, z: 6.3 },
  /** Where the player stands to use it. */
  use: { x: 3.9, z: 7.7, range: 2.8 },
  /** Half of the opening in the front fence. */
  gateHalf: 2,
  master: { x: 1.3, z: 6.5 },
} as const

export interface Step {
  clip: ClipId
  seconds: number
  /** Seconds into the clip at which the step begins. */
  from?: number
  /** Stay on the spot whatever the clip would travel. */
  pin?: boolean
  /** Walk back to the slot; its clip and length are worked out from how far that is. */
  home?: boolean
  /** An arc through the air: from, to (seconds into the step) and how high. */
  air?: readonly [from: number, to: number, height: number]
}

export interface Beat extends Step {
  at: number
  /** Where the step begins, against the slot: forward, left. */
  forward: number
  left: number
}

export interface Track {
  beats: readonly Beat[]
  /** Seconds until it begins again. */
  length: number
}

export interface Slot {
  x: number
  z: number
  yaw: number
  track: Track
  /** Seconds this soldier is ahead of the plan's clock. */
  ahead: number
}

export type Program = DrillId | 'off-duty'
export type Kit = 'none' | 'sword' | 'shield'

export interface Plan {
  program: Program
  slots: readonly Slot[]
  /** What everyone holds. */
  kit: Kit
}

export interface SoldierPose {
  x: number
  y: number
  z: number
  yaw: number
  clip: ClipId
  time: number
  /** The clip it comes from while `blend` is under 1. */
  was: ClipId
  wasTime: number
  /** How far into the new clip it is, 0-1. */
  blend: number
}

/** Metres a clip has carried the body after `t` seconds: forward, left. */
export type Travel = (clip: ClipId, t: number) => readonly [number, number]

/** An even stand-in for the clips' real travel, for plans made before (or without) the clips. */
export const evenTravel = (faction: FactionId): Travel => (clip, t) => {
  const [f, l] = CLIPS[clip].travel ?? [0, 0]
  const u = clamp(t / clipSeconds(clip, faction), 0, 1)
  const k = u * u * (3 - 2 * u)
  return [f * k, l * k]
}

export const PACE = {
  /** m/s: stepping back to a slot, and running to a new formation. */
  walk: 1.25,
  jog: 3,
  /** Seconds one clip takes to flow into the next. */
  blend: 0.22,
} as const

/** Lay a script out in time. Its last steps bring the body home, so that it can go round for ever. */
export function makeTrack(script: readonly Step[], faction: FactionId, travel: Travel = evenTravel(faction)): Track {
  const beats: Beat[] = []
  let at = 0
  let forward = 0
  let left = 0
  for (const s of script) {
    if (s.home) {
      const far = Math.hypot(forward, left)
      if (far < 0.02) continue
      const seconds = Math.max(0.5, far / PACE.walk)
      beats.push({ ...s, clip: forward > 0 ? 'walkBack' : 'walk', seconds, at, forward, left })
      at += seconds
      forward = left = 0
      continue
    }
    beats.push({ ...s, at, forward, left })
    at += s.seconds
    if (!s.pin) {
      const a = travel(s.clip, s.from ?? 0)
      const b = travel(s.clip, (s.from ?? 0) + s.seconds)
      forward += b[0] - a[0]
      left += b[1] - a[1]
    }
  }
  return { beats, length: at }
}

const step = (clip: ClipId, seconds: number, more: Partial<Step> = {}): Step => ({ clip, seconds, ...more })
const HOME: Step = { clip: 'walk', seconds: 0, home: true }

/** Both sides of a sparring pair: what one cuts, the other parries, in one loop. */
function sparScripts(): [Step[], Step[]] {
  const pin = { pin: true }
  const cutA = [step('cutA', 0.43, pin), step('cutARest', 0.97, pin)]
  const cutB = [step('cutB', 0.53, pin), step('cutBRest', 1.02, pin)]
  const cutC = [step('cutC', 2, pin)]
  const parry = (seconds: number): Step[] => [step('parry', 1.2, pin), step('swordIdle', seconds - 1.2, pin)]
  const wait = [step('swordIdle', 0.9, pin)]
  return [
    [...cutA, ...parry(1.55), ...cutC, ...wait, ...parry(1.4), ...cutB, ...parry(2), ...wait],
    [...parry(1.4), ...cutB, ...parry(2), ...wait, ...cutA, ...parry(1.55), ...cutC, ...wait],
  ]
}

/** A jump into a flip: the crouch and push of one clip, the turn and landing of the other. */
function flip(clip: 'frontFlip' | 'flipLeft' | 'flipRight', seconds: number, leap: number, land: number): Step[] {
  const flight = land - leap
  return [step('jump', 0.44), step(clip, seconds - leap, { from: leap, air: [0, flight, (9.81 * flight * flight) / 8] })]
}

function acrobaticScripts(): Step[][] {
  return [
    [step('idle', 0.9), ...flip('frontFlip', 1.5667, 4 / 30, 29 / 30), step('guard', 0.7), HOME, step('idle', 0.6)],
    [step('guard', 0.8), step('backFlip', 1.4333), step('guard', 0.6), step('spin', 1), HOME, step('idle', 0.7)],
    [step('idle', 0.6), ...flip('flipLeft', 1.6333, 5 / 30, 28 / 30), step('guard', 0.7), ...flip('flipRight', 1.6, 4 / 30, 29 / 30), HOME, step('guard', 0.5)],
    [step('guard', 0.7), step('flyingKick', 1.9), step('guard', 0.5), step('backFlip', 1.4333), HOME, step('idle', 0.8)],
  ]
}

/** `n` places in a row, `gap` apart, round `mid`. */
const row = (i: number, n: number, gap: number, mid = 0): number => mid + (i - (n - 1) / 2) * gap

/** The whole yard for a program with `count` soldiers. The same seed gives the same yard. */
export function makePlan(program: Program, count: number, faction: FactionId, seed: number, travel: Travel = evenTravel(faction)): Plan {
  const rng = makeRng(seed * 31 + count)
  const track = (script: readonly Step[]): Track => makeTrack(script, faction, travel)
  const slots: Slot[] = []
  const put = (x: number, z: number, yaw: number, t: Track, ahead: number): void => void slots.push({ x, z, yaw, track: t, ahead })

  if (program === 'sparring') {
    const [a, b] = sparScripts().map(track)
    const pairs = Math.floor(count / 2)
    const cols = pairs > 4 ? 3 : Math.min(2, Math.max(1, pairs))
    const rows = Math.ceil(pairs / cols)
    for (let i = 0; i < pairs; i++) {
      const c = i % cols
      const r = Math.floor(i / cols)
      const inRow = r === rows - 1 ? pairs - r * cols : cols
      const x = row(c, inRow, 3.9) + (rng() - 0.5) * 0.3
      const z = row(r, rows, 3, -0.6) + (rng() - 0.5) * 0.3
      // (a little turned, each pair its own way: a drawn-up yard is not a grid)
      const turn = Math.PI / 2 + (rng() - 0.5) * 0.9
      const reach = 0.82
      const ahead = rng() * a.length
      put(x - Math.sin(turn) * reach, z - Math.cos(turn) * reach, turn, a, ahead)
      put(x + Math.sin(turn) * reach, z + Math.cos(turn) * reach, turn + Math.PI, b, ahead)
    }
    // the odd one out works at a practice post
    if (count % 2) put(YARD_SIZE.pellX - 1.05, YARD_SIZE.pells[1], Math.PI / 2, a, rng() * a.length)
    return { program, slots, kit: 'sword' }
  }

  if (program === 'shield-wall') {
    const t = track([step('shieldGuard', 2.2), step('shove', 1.5), step('shieldGuard', 0.9), step('shove', 1.5), step('shieldGuard', 1.3), HOME, step('shieldGuard', 0.8)])
    const front = Math.ceil(count / 2)
    for (let i = 0; i < count; i++) {
      const second = i >= front
      const n = second ? count - front : front
      // shoulder to shoulder, the second rank in the gaps, all but in step
      put(row(second ? i - front : i, n, 0.92), second ? -2.6 : -1.3, 0, t, t.length - (second ? 0.12 : 0) - rng() * 0.05)
    }
    return { program, slots, kit: 'shield' }
  }

  if (program === 'volley') {
    const cast = clipSeconds('cast', faction)
    const t = track([step('guard', 0.9), step('cast', cast), step('guard', 0.5), HOME, step('guard', 1.2)])
    const front = Math.ceil(count / 2)
    // (two equal ranks would stand right behind each other)
    const shift = front === count - front ? 0.42 : 0
    for (let i = 0; i < count; i++) {
      const second = i >= front
      const n = second ? count - front : front
      const file = second ? i - front : i
      // the second rank throws through the gaps while the first gathers itself
      put(row(file, n, 1.7, second ? shift : -shift), second ? 4 : 2.2, Math.PI, t, (second ? t.length / 2 : 0) + (n - file) * 0.13)
    }
    return { program, slots, kit: 'none' }
  }

  if (program === 'acrobatics') {
    const tracks = acrobaticScripts().map(track)
    const cols = Math.min(4, Math.max(1, count > 8 ? 4 : Math.ceil(count / 2)))
    const rows = Math.ceil(count / cols)
    const first = Math.floor(rng() * tracks.length)
    for (let i = 0; i < count; i++) {
      const c = i % cols
      const r = Math.floor(i / cols)
      // one lane, one exercise: whoever flips forward has nobody coming the other way
      const t = tracks[(first + c) % tracks.length]
      const inRow = r === rows - 1 ? count - r * cols : cols
      // side flips travel to the left, the others along the lane
      put(row(c, inRow, 3.1), row(r, rows, 3.4, -0.7), 0, t, rng() * t.length)
    }
    return { program, slots, kit: 'none' }
  }

  // nobody has called a drill: half work through their forms, half catch their breath in twos and threes
  const forms = track([step('guard', 1.6), step('form', clipSeconds('form', faction)), step('guard', 1.2), step('cast', clipSeconds('cast', faction)), step('guard', 0.6), HOME])
  const easy = track([step('idle', clipSeconds('idle', faction) * 3)])
  const spent = track([step('rest', clipSeconds('rest', faction) * 2), step('idle', clipSeconds('idle', faction) * 2)])
  const working = Math.ceil(count / 2)
  for (let i = 0; i < count; i++) {
    if (i < working) {
      const perRow = 4
      const rows = Math.ceil(working / perRow)
      const r = Math.floor(i / perRow)
      put(row(i % perRow, Math.min(perRow, working - r * perRow), 2.5), row(r, rows, 2.6, -2), 0, forms, forms.length - (i % perRow) * 0.09 - r * 0.2)
    } else {
      const k = i - working
      const side = k % 2 ? 1 : -1
      const g = Math.floor(k / 2)
      // round a middle on each side of the yard, facing it, an arm's length and more apart
      const a = g * 1.9 + side * 0.5 + (rng() - 0.5) * 0.3
      const ring = 1.05 + (g > 2 ? 0.95 : 0)
      const x = side * 4.2 + Math.sin(a) * ring
      const z = 2.6 + Math.cos(a) * ring
      put(x, z, a + Math.PI + (rng() - 0.5) * 0.5, rng() < 0.35 ? spent : easy, rng() * 7)
    }
  }
  return { program, slots, kit: 'none' }
}

const mod = (v: number, n: number): number => ((v % n) + n) % n

/** The beat a track is in at `t`. */
function beatAt(track: Track, t: number): number {
  const { beats } = track
  let i = beats.length - 1
  while (i > 0 && beats[i].at > t) i--
  return i
}

/** Where a slot's soldier is and what the body does, `time` seconds into the plan. */
export function poseAt(slot: Slot, time: number, travel: Travel, out: SoldierPose): SoldierPose {
  const { beats, length } = slot.track
  const t = mod(time + slot.ahead, length)
  const i = beatAt(slot.track, t)
  const b = beats[i]
  const p = beats[(i + beats.length - 1) % beats.length]
  const into = t - b.at
  out.clip = b.clip
  out.time = (b.from ?? 0) + into
  out.was = p.clip
  out.wasTime = (p.from ?? 0) + p.seconds + into
  const u = beats.length > 1 ? clamp(into / PACE.blend, 0, 1) : 1
  // the two halves of one cut are one clip in two files, and a flip starts where the jump ends: hardly a blend at all
  const joined = (p.clip === 'cutA' && b.clip === 'cutARest') || (p.clip === 'cutB' && b.clip === 'cutBRest')
  out.blend = joined ? clamp(into / 0.06, 0, 1) : u * u * (3 - 2 * u)

  let forward = b.forward
  let left = b.left
  if (b.home) {
    const k = clamp(into / b.seconds, 0, 1)
    forward *= 1 - k
    left *= 1 - k
  } else if (!b.pin) {
    const a = travel(b.clip, b.from ?? 0)
    const now = travel(b.clip, out.time)
    forward += now[0] - a[0]
    left += now[1] - a[1]
  }
  const s = Math.sin(slot.yaw)
  const c = Math.cos(slot.yaw)
  out.x = slot.x + s * forward + c * left
  out.z = slot.z + c * forward - s * left
  out.y = 0
  if (b.air) {
    const v = (into - b.air[0]) / (b.air[1] - b.air[0])
    if (v > 0 && v < 1) out.y = 4 * b.air[2] * v * (1 - v)
  }
  out.yaw = slot.yaw
  return out
}

export const newPose = (): SoldierPose => ({ x: 0, y: 0, z: 0, yaw: 0, clip: 'idle', time: 0, was: 'idle', wasTime: 0, blend: 1 })

// ---- what a throw looks like, by the clock ----

export interface Throw {
  /** The soldier's number in the plan, and a number for this throw that never changes while it flies. */
  slot: number
  id: number
  from: { x: number; y: number; z: number }
  to: { x: number; y: number; z: number }
  /** 0-1 on its way, then seconds since it struck. */
  flight: number
  struck: number
}

export const THROW = {
  /** m/s, how high the hands are and how far in front, and how long a hit is seen. */
  speed: { stone: 15, flame: 13, gale: 17, tide: 16 } as Readonly<Record<FactionId, number>>,
  hand: 1.3,
  reach: 0.75,
  after: 0.9,
} as const

/** Every throw in the air or just landed, `time` seconds into a volley. */
export function throwsAt(plan: Plan, faction: FactionId, time: number): Throw[] {
  const out: Throw[] = []
  if (plan.program !== 'volley') return out
  plan.slots.forEach((s, i) => {
    const cast = s.track.beats.find((b) => b.clip === 'cast')
    if (!cast) return
    const { length } = s.track
    const clock = time + s.ahead - cast.at - LAUNCH[faction]
    const age = mod(clock, length)
    // (nothing is in the air from before the drill began)
    if (time - age < 0) return
    const round = Math.floor(clock / length)
    const from = { x: s.x + Math.sin(s.yaw) * THROW.reach, y: THROW.hand, z: s.z + Math.cos(s.yaw) * THROW.reach }
    // the nearest butt, never twice in quite the same place
    const butt = YARD_SIZE.butts.reduce((a, b) => (Math.abs(b - s.x) < Math.abs(a - s.x) ? b : a))
    const r = makeRng(round * 97 + i * 13)
    const to = { x: butt + (r() - 0.5) * 0.7, y: YARD_SIZE.buttHeight + (r() - 0.5) * 0.6, z: YARD_SIZE.buttZ + 0.1 }
    const seconds = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / THROW.speed[faction]
    if (age > seconds + THROW.after) return
    out.push({ slot: i, id: round * 64 + i, from, to, flight: Math.min(1, age / seconds), struck: age - seconds })
  })
  return out
}

/** Seconds the slowest of `from` needs to run to its slot in `plan`, turning included. */
export function musterTime(from: readonly { x: number; z: number }[], plan: Plan): number {
  let far = 0
  plan.slots.forEach((s, i) => {
    if (from[i]) far = Math.max(far, Math.hypot(s.x - from[i].x, s.z - from[i].z))
  })
  return far < 0.05 ? 0 : far / PACE.jog + 0.5
}

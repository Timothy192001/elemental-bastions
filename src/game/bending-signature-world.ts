// What the signature moves do on the field (their numbers: bending-signature-moves.ts). Each is one `BendThing` of kind
// 'sign': (x, z) its middle, `t` its age, `n` how many of its beats are done, (tx, tz) where it is bound for. The
// drawing reads the same thing, and the shapes it needs (`dragonAt`, `serpentAt`, `mountainAt`, `lanceSpots`) are here
// too, so what is seen is what hits. Pure: no DOM, no three.js.
//
// What comes from above or below passes over walls and under guards (`under`), and is slow enough to walk out of; what
// is thrown along the ground stops at cover like everything else.

import type { BendMark, BendMoveId } from './bending-moves.ts'
import { SIGN, SIGNATURES, isSignature, type SignatureId } from './bending-signature-moves.ts'
import {
  ahead, bigNow, bigOf, canHit, coverBetween, endThing, foeOf, forward, fx, hurtCover, inFrame, isCover, make, mulberry, outside, strike,
  type BendBody, type BendFxType, type BendThing, type BendWorld,
} from './bending-world.ts'

type Area = { readonly r: number; readonly high: number; readonly damage: number; readonly knock: number; readonly launch?: number; readonly chill?: number; readonly soak?: boolean; readonly heavy?: boolean }
type Spot = { x: number; z: number }

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
const smooth = (u: number): number => u * u * (3 - 2 * u)

/** The number a happening of a signature carries: which beat of the move it is (for the sounds and the looks). */
export const BEAT = { open: 0, main: 1, last: 2, small: 3, begin: 4 } as const

/** The spot under the foe, no nearer and no further than the move can reach; with nobody there, `far` / 2 ahead. */
function spotOn(w: BendWorld, b: BendBody, yaw: number, near: number, far: number, bodies: readonly BendBody[]): Spot {
  const foe = foeOf(b, bodies, w)
  if (!foe) return ahead(b, yaw, (near + far) / 2)
  const d = Math.hypot(foe.x - b.x, foe.z - b.z)
  const to = Math.atan2(foe.x - b.x, foe.z - b.z)
  // (no more than a glance to the side: the body faces where it throws)
  const off = clamp(Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw)), -0.5, 0.5)
  return ahead(b, yaw + off, clamp(d, near, far))
}

/** A beat that falls on a tick exactly (0.5 s is the 30th of 60) is not missed for the last digit of a sum. */
const HAIR = 1e-6
/** Whether the thing's age passed `time` in this tick. */
const passed = (t: BendThing, dt: number, time: number): boolean => t.t >= time - HAIR && t.t - dt < time - HAIR
/** ... or one of the beats `every` seconds apart from `from` on, before `to`. */
const beats = (t: BendThing, dt: number, from: number, every: number, to: number): boolean =>
  t.t >= from - HAIR && t.t < to - HAIR && Math.floor((t.t + HAIR - from) / every) > Math.floor((t.t + HAIR - dt - from) / every)

const say = (w: BendWorld, t: BendThing, type: BendFxType, beat: number, size: number, shake = 0, y = 0, x = t.x, z = t.z): void =>
  fx(w, type, t.move, t.el, t.by, x, z, y, t.yaw, size, shake, 'sign', beat)

interface Hit {
  /** which way it throws: away from the middle, toward it, round it, or the way the thing faces */
  way: 'out' | 'in' | 'round' | 'on'
  under?: boolean
  /** a wall between the middle and them takes it instead */
  cover?: boolean
  shake?: number
  /** remember whom it caught, and leave those alone */
  once?: boolean
}

/** Everyone of the other side within an area takes its blow. Returns whom it caught. */
function strikeArea(w: BendWorld, t: BendThing, bodies: readonly BendBody[], x: number, z: number, a: Area, o: Hit): number[] {
  const got: number[] = []
  for (const b of bodies) {
    if (!canHit(t, b) || b.y > a.high || (o.once && t.hit.includes(b.id))) continue
    let dx = b.x - x
    let dz = b.z - z
    const d = Math.hypot(dx, dz)
    if (d > a.r * bigNow(w) + b.r * 0.6) continue
    if (o.cover && coverBetween(w, x, z, b.x, b.z, 0.9, 0, -1, t.by)) continue
    if (o.way === 'on' || d < 0.25) {
      const f = forward(t.yaw)
      dx = f.x
      dz = f.z
    } else if (o.way === 'in') {
      dx = -dx
      dz = -dz
    } else if (o.way === 'round') {
      // round the middle, and a little in: it keeps hold of them
      const c = Math.max(0, d - 0.5) * 1.1
      ;[dx, dz] = [dz - (dx / d) * c, -dx - (dz / d) * c]
    }
    got.push(b.id)
    if (o.once) t.hit.push(b.id)
    // (thrown inward they are near the middle in the end, not beyond it)
    const knock = o.way === 'in' ? a.knock * clamp(d / 1.2, 0.1, 1) : a.knock
    const from = o.under ? { x, z } : { x: x - dx, z: z - dz }
    strike(w, t, b, { damage: a.damage * t.power, knock, launch: a.launch, chill: a.chill, soak: a.soak, heavy: a.heavy, under: o.under }, dx, dz, b.x, b.y + 1, b.z, from.x, from.z, o.shake ?? 0.2)
  }
  return got
}

/** How much further a charged clap of thunder carries: its cone is wide enough as it is. */
export const clapSize = (t: BendThing): number => 1 + (bigOf(t) - 1) * 0.5

/** Every wall of the other side with a part of it within `r` of a spot takes `amount`. */
function breakArea(w: BendWorld, t: BendThing, x: number, z: number, r: number, amount: number): void {
  for (const c of w.things) {
    if (c.by === t.by || !isCover(c)) continue
    const p = inFrame(c, x, z)
    if (Math.hypot(Math.max(0, Math.abs(p.across) - c.half), Math.max(0, Math.abs(p.along) - c.deep)) <= r * bigNow(w)) hurtCover(w, c, amount, 0.4)
  }
}

// ---- where the moving ones are --------------------------------------------------------------------------------------

const span = (t: BendThing, fly: number, per: number): number => fly + per * t.len

/** The boulder in the air: seconds it flies, and where it is `s` seconds after it left the hands. */
export const mountainFly = (t: BendThing): number => span(t, SIGN.mountain.fly, SIGN.mountain.per)
export function mountainAt(t: BendThing, s: number): { x: number; y: number; z: number; u: number } {
  const M = SIGN.mountain
  const u = clamp(s / mountainFly(t), 0, 1)
  // it hangs a moment at the top, then comes down hard
  const v = u < 0.5 ? u : 0.5 + (u - 0.5) * (0.75 + 0.5 * (u - 0.5))
  const low = M.lift + (M.r * 0.55 - M.lift) * v ** 1.5
  return { x: t.x + ((t.tx ?? t.x) - t.x) * v, z: t.z + ((t.tz ?? t.z) - t.z) * v, y: low + M.arc * 4 * v * (1 - v) * (0.55 + t.len * 0.03), u }
}

/** One of the two streams of fire (`side` 1 = the caster's left): where it is at share `u` of its way. */
export function dragonAt(t: BendThing, side: number, u: number): { x: number; y: number; z: number } {
  const D = SIGN.dragons
  const x = t.tx ?? t.x
  const z = t.tz ?? t.z
  const l = Math.hypot(x - t.x, z - t.z) || 1
  const nx = (z - t.z) / l
  const nz = -(x - t.x) / l
  const wide = Math.min(D.wide, l * 0.42) * side
  // out from the hand, widest a little past half way, and in from the side; a slow roll so it is no drawn curve
  const bow = Math.sin(Math.PI * u ** 0.85) * wide + Math.sin(u * 11 + side) * 0.16 * (1 - u) * side
  const out = 0.38 * side * (1 - u)
  return { x: t.x + (x - t.x) * u + nx * (bow + out), z: t.z + (z - t.z) * u + nz * (bow + out), y: D.y + Math.sin(Math.PI * u) * 0.55 - u * 0.35 }
}
export const dragonFly = (t: BendThing): number => span(t, SIGN.dragons.fly, SIGN.dragons.per)

/** The river's head `s` seconds after it was let go: over the caster's head and down on them. */
export const serpentFly = (t: BendThing): number => span(t, SIGN.serpent.fly, SIGN.serpent.per)
export function serpentAt(t: BendThing, s: number): { x: number; y: number; z: number } {
  const S = SIGN.serpent
  const u = clamp(s / serpentFly(t), 0, 1)
  const v = u ** 1.25
  return { x: t.x + ((t.tx ?? t.x) - t.x) * v, z: t.z + ((t.tz ?? t.z) - t.z) * v, y: S.top + Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.9 - (S.top - 0.3) * u ** 2.6 }
}

/** The blades of ice: each one's place round the middle, when it lets go (s) and how long it is (m); the last is the biggest. */
export function lanceSpots(seed: number): { across: number; along: number; at: number; long: number; lean: number; turn: number }[] {
  const L = SIGN.lances
  const rnd = mulberry(seed)
  const turn = rnd() * 6.28
  return Array.from({ length: L.count }, (_, i) => {
    const last = i === L.count - 1
    const a = turn + i * 2.4 + rnd() * 0.5
    const r = last ? 0 : L.spread * (0.35 + 0.65 * rnd())
    return { across: Math.sin(a) * r, along: Math.cos(a) * r, at: L.grow + i * L.every + (last ? 0.1 : 0), long: last ? 2.9 : 1.7 + rnd() * 0.7, lean: (rnd() - 0.5) * 0.3, turn: rnd() * 6.28 }
  })
}

// ---- cast -----------------------------------------------------------------------------------------------------------

/** A marked frame of a signature move. False: it is another move, or the mark means what it means for everybody. */
export function castSignature(w: BendWorld, b: BendBody, id: BendMoveId, mark: BendMark, yaw: number, bodies: readonly BendBody[]): boolean {
  if (!isSignature(id) || mark === 'gather') return false
  const el = SIGNATURES[id].el
  const mine = (): BendThing | undefined => w.things.find((t) => t.kind === 'sign' && t.by === b.id && t.move === id && t.phase !== 'end' && t.n === 0)
  const put = (at: Spot, o: Partial<BendThing>): BendThing => make(w, 'sign', id, el, b, yaw, { x: at.x, z: at.z, ...o })
  const under = (s: { near: number; far: number }): Spot => spotOn(w, b, yaw, s.near, s.far, bodies)
  switch (id) {
    case 'stone-jaws': {
      const J = SIGN.jaws
      const t = put(under(J), { half: J.wide, deep: J.apart, high: J.high })
      say(w, t, 'stomp', BEAT.begin, 0.8, 0.3)
      return true
    }
    case 'falling-mountain': {
      const M = SIGN.mountain
      if (mark === 'b1') {
        const t = put(b, { half: M.r, deep: M.r, r: M.r, high: M.lift })
        say(w, t, 'rise', BEAT.begin, 1.5, 0.45, 0, ahead(b, yaw, 1.5).x, ahead(b, yaw, 1.5).z)
        return true
      }
      const t = mine()
      if (!t) return true
      const to = under(M)
      Object.assign(t, { x: b.x, z: b.z, yaw, tx: to.x, tz: to.z, len: Math.hypot(to.x - b.x, to.z - b.z), n: 1, t: 0, y: M.lift })
      say(w, t, 'launch', BEAT.open, 1.2, 0.3, M.lift)
      return true
    }
    case 'magma-rift': {
      const t = put(under(SIGN.magma), { half: SIGN.magma.r, deep: SIGN.magma.r, r: SIGN.magma.r, high: 0.3 })
      say(w, t, 'stomp', BEAT.begin, 0.9, 0.25)
      return true
    }
    case 'serpent-tide': {
      const S = SIGN.serpent
      if (mark === 'b1') {
        const t = put(b, { half: S.coil, deep: S.coil, r: S.coil, high: S.top, tx: b.x, tz: b.z })
        say(w, t, 'rise', BEAT.begin, 1.1, 0.15)
        return true
      }
      const t = mine()
      if (!t) return true
      const to = under(S)
      Object.assign(t, { x: b.x, z: b.z, yaw, tx: to.x, tz: to.z, len: Math.hypot(to.x - b.x, to.z - b.z), n: 1, t: 0, r: S.r, hit: [] })
      say(w, t, 'launch', BEAT.open, 1.3, 0.25, S.top)
      return true
    }
    case 'hail-lances': {
      const t = put(under(SIGN.lances), { half: SIGN.lances.spread, deep: SIGN.lances.spread, r: SIGN.lances.spread, high: SIGN.lances.up })
      say(w, t, 'rise', BEAT.begin, 0.8, 0.05, SIGN.lances.up)
      return true
    }
    case 'maelstrom': {
      const M = SIGN.maelstrom
      const t = put(under(M), { half: M.r, deep: M.r, r: M.r, high: M.high })
      say(w, t, 'rise', BEAT.begin, 1.2, 0.15)
      return true
    }
    case 'twin-dragons': {
      const D = SIGN.dragons
      const from = ahead(b, yaw, 0.7)
      const to = under(D)
      const t = put(from, { half: D.r, deep: D.r, r: D.r, high: 2, y: D.y, tx: to.x, tz: to.z, len: Math.hypot(to.x - from.x, to.z - from.z) })
      say(w, t, 'launch', BEAT.begin, 1.2, 0.3, D.y)
      return true
    }
    case 'ball-lightning': {
      const O = SIGN.orb
      const t = put(ahead(b, yaw, O.off), { half: O.r, deep: O.r, r: O.r, high: 1, y: O.y })
      say(w, t, 'launch', BEAT.begin, 1, 0.2, O.y)
      return true
    }
    case 'fire-whirl': {
      const F = SIGN.whirl
      const t = put(under(F), { half: F.r, deep: F.r, r: F.r, high: F.high })
      say(w, t, 'rise', BEAT.begin, 1.2, 0.15)
      return true
    }
    case 'downburst': {
      const D = SIGN.downburst
      const t = put(under(D), { half: D.crash.r, deep: D.crash.r, r: D.crash.r, high: D.high })
      say(w, t, 'rise', BEAT.begin, 0.8, 0.05, D.high)
      return true
    }
    case 'sky-prison': {
      const P = SIGN.prison
      if (mark === 'b2') {
        // the arms fling whoever is in it away
        const t = w.things.find((o) => o.kind === 'sign' && o.by === b.id && o.move === id && o.phase === 'live')
        if (t && t.on >= 0) hurlPrison(w, t, bodies, yaw)
        return true
      }
      const t = put(under(P), { half: P.r, deep: P.r, r: P.r, high: 3, y: 1.1 })
      say(w, t, 'rise', BEAT.begin, 1, 0.15)
      return true
    }
    case 'thunderclap': {
      const C = SIGN.clap
      if (mark === 'b1') {
        // the air goes to the palms, and pulls them along
        const f = forward(yaw)
        const src: BendThing = { ...PULL, move: id, el, by: b.id, side: b.side, yaw, x: b.x + f.x * 0.6, z: b.z + f.z * 0.6 }
        fx(w, 'gather', id, el, b.id, src.x, src.z, 1.3, yaw, 1, 0, 'sign', BEAT.small)
        for (const o of bodies) {
          const d = Math.hypot(o.x - b.x, o.z - b.z)
          const to = Math.atan2(o.x - b.x, o.z - b.z) - yaw
          if (!canHit(b, o) || d > C.suck.r || o.y > C.suck.high || Math.abs(Math.atan2(Math.sin(to), Math.cos(to))) > C.cone * 1.3 || coverBetween(w, b.x, b.z, o.x, o.z, 0.9)) continue
          strike(w, src, o, { damage: 0, knock: C.suck.knock, heavy: false }, b.x - o.x, b.z - o.z, o.x, 1.2, o.z, b.x, b.z, 0)
        }
        return true
      }
      const p = ahead(b, yaw, C.off)
      const t = put(p, { half: 0.6, deep: 0.4, r: 0.6, high: C.blow.high, y: 1.3, phase: 'live' })
      say(w, t, 'launch', BEAT.main, 1.5, 0.75, 1.3)
      return true
    }
  }
}

/** What the drawn-in air counts as while it pulls: a blow without a thing of its own. */
const PULL: BendThing = {
  id: -1, kind: 'sign', move: 'thunderclap', el: 'air', by: -1, side: -1, on: -1, x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, half: 0, deep: 0, high: 0, r: 0,
  phase: 'live', pt: 0, t: 0, hp: 1, maxHp: 1, len: 0, n: 0, seed: 0, power: 1, hit: [],
}

function hurlPrison(w: BendWorld, t: BendThing, bodies: readonly BendBody[], yaw: number): void {
  const P = SIGN.prison
  t.yaw = yaw
  const v = bodies.find((b) => b.id === t.on)
  if (v && canHit(t, v)) {
    const f = forward(yaw)
    const h = P.hurl
    strike(w, t, v, { damage: h.damage, knock: h.knock, launch: h.launch, heavy: h.heavy, under: true }, f.x, f.z, v.x, v.y + 1, v.z, v.x - f.x, v.z - f.z, 0.45)
  }
  say(w, t, 'slam', BEAT.last, 1.4, 0.4, t.y)
  t.n = 2
  endThing(t)
}

// ---- one tick --------------------------------------------------------------------------------------------------------

const STEP: Record<SignatureId, (w: BendWorld, t: BendThing, dt: number, bodies: readonly BendBody[]) => void> = {
  'stone-jaws': (w, t, dt, bodies) => {
    const J = SIGN.jaws
    if (passed(t, dt, J.up)) say(w, t, 'rise', BEAT.open, 1.4, 0.4)
    if (passed(t, dt, J.shut)) {
      say(w, t, 'slam', BEAT.main, 1.7, 0.85)
      breakArea(w, t, t.x, t.z, 1.3, J.breaks)
      strikeArea(w, t, bodies, t.x, t.z, J.bite, { way: 'on', under: true, shake: 0.5 })
      t.n = 1
    }
    if (t.t >= J.let) {
      say(w, t, 'break', BEAT.last, 1.5, 0.35, 1.4)
      endThing(t)
    }
  },
  'falling-mountain': (w, t, _, bodies) => {
    if (t.n === 0) return // on the hands (bending-world.ts carries it)
    const M = SIGN.mountain
    if (t.n === 1) {
      const p = mountainAt(t, t.t)
      t.y = p.y
      if (p.u < 1) return
      t.n = 2
      t.x = t.tx ?? t.x
      t.z = t.tz ?? t.z
      t.pt = 0
      say(w, t, 'slam', BEAT.main, 2.4, 1)
      breakArea(w, t, t.x, t.z, M.hit.r, M.breaks)
      const got = strikeArea(w, t, bodies, t.x, t.z, M.hit, { way: 'out', under: true, shake: 0.7 })
      t.hit.push(...got)
      strikeArea(w, t, bodies, t.x, t.z, M.shock, { way: 'out', under: true, once: true, shake: 0.2 })
      return
    }
    if (t.pt >= M.lie) {
      say(w, t, 'break', BEAT.last, 1.3, 0.2, 0.7)
      endThing(t)
    }
  },
  'magma-rift': (w, t, dt, bodies) => {
    const M = SIGN.magma
    if (passed(t, dt, M.melt)) {
      say(w, t, 'slam', BEAT.main, 1.6, 0.6)
      strikeArea(w, t, bodies, t.x, t.z, M.burst, { way: 'out', under: true, shake: 0.4 })
      t.n = 1
    }
    if (beats(t, dt, M.melt + 0.35, M.every, M.cool)) {
      say(w, t, 'gather', BEAT.small, 0.6)
      strikeArea(w, t, bodies, t.x, t.z, M.burn, { way: 'out', under: true, shake: 0.05 })
    }
    if (t.t >= M.cool) {
      say(w, t, 'crumble', BEAT.last, 1)
      endThing(t)
    }
  },
  'serpent-tide': (w, t, dt, bodies) => {
    const S = SIGN.serpent
    if (t.n === 0) {
      if (passed(t, dt, 0.22)) strikeArea(w, t, bodies, t.x, t.z, S.guard, { way: 'out', once: true })
      return
    }
    if (t.n === 1) {
      const p = serpentAt(t, t.t)
      t.y = p.y
      if (t.t < serpentFly(t)) return
      t.n = 2
      t.x = t.tx ?? t.x
      t.z = t.tz ?? t.z
      t.pt = 0
      say(w, t, 'slam', BEAT.main, 2, 0.75)
      breakArea(w, t, t.x, t.z, S.dive.r * 0.8, S.breaks)
      strikeArea(w, t, bodies, t.x, t.z, S.dive, { way: 'on', under: true, shake: 0.5 })
      return
    }
    if (t.pt >= S.wash) endThing(t)
  },
  'hail-lances': (w, t, dt, bodies) => {
    const L = SIGN.lances
    const spots = lanceSpots(t.seed)
    if (t.t < spots[0].at) {
      const foe = foeOf(t, bodies, w)
      if (foe) {
        const d = Math.hypot(foe.x - t.x, foe.z - t.z)
        const go = Math.min(L.drift * dt, d)
        if (d > 0.05 && d < 6) {
          t.x += ((foe.x - t.x) / d) * go
          t.z += ((foe.z - t.z) / d) * go
        }
      }
      return
    }
    spots.forEach((s, i) => {
      const last = i === L.count - 1
      const p = { x: t.x + s.across * bigOf(t), z: t.z + s.along * bigOf(t) }
      if (passed(t, dt, s.at + L.fall)) {
        say(w, t, 'shatter', last ? BEAT.main : BEAT.small, last ? 1.4 : 0.6, last ? 0.5 : 0.15, 0.2, p.x, p.z)
        breakArea(w, t, p.x, p.z, 0.8, L.breaks)
        strikeArea(w, t, bodies, p.x, p.z, last ? L.last : L.hit, { way: 'out', under: true, shake: last ? 0.35 : 0.1 })
        if (last) t.n = 1
      }
    })
    if (t.t >= spots[L.count - 1].at + L.fall + L.stand) {
      say(w, t, 'shatter', BEAT.last, 0.7, 0, 0.4)
      endThing(t)
    }
  },
  maelstrom: (w, t, dt, bodies) => {
    const M = SIGN.maelstrom
    const up = M.open + M.spin
    if (beats(t, dt, M.open, M.every, up)) strikeArea(w, t, bodies, t.x, t.z, M.pull, { way: 'in', under: true, shake: 0 })
    if (beats(t, dt, M.open, 0.5, up - 0.1)) say(w, t, 'gather', BEAT.small, 0.7)
    if (passed(t, dt, up)) {
      say(w, t, 'launch', BEAT.main, 1.8, 0.7)
      strikeArea(w, t, bodies, t.x, t.z, M.geyser, { way: 'out', under: true, shake: 0.4 })
      t.n = 1
    }
    if (t.t >= up + M.stand) {
      say(w, t, 'splash', BEAT.last, 1.4, 0.1, 1)
      endThing(t)
    }
  },
  'twin-dragons': (w, t, _, bodies) => {
    const D = SIGN.dragons
    const long = dragonFly(t)
    if (t.n === 0) {
      const u = clamp(t.t / long, 0, 1)
      for (const side of [1, -1]) {
        const p = dragonAt(t, side, u)
        strikeArea(w, t, bodies, p.x, p.z, D.graze, { way: 'on', once: true })
      }
      if (u < 1) return
      t.n = 1
      t.pt = 0
      t.x = t.tx ?? t.x
      t.z = t.tz ?? t.z
      say(w, t, 'slam', BEAT.main, 2, 0.8)
      breakArea(w, t, t.x, t.z, 1.4, D.breaks)
      strikeArea(w, t, bodies, t.x, t.z, D.meet, { way: 'on', shake: 0.5 })
      return
    }
    if (t.pt >= D.burn) endThing(t)
  },
  'ball-lightning': (w, t, dt, bodies) => {
    const O = SIGN.orb
    const foe = foeOf(t, bodies, w)
    if (foe) {
      const to = Math.atan2(foe.x - t.x, foe.z - t.z)
      t.yaw += clamp(Math.atan2(Math.sin(to - t.yaw), Math.cos(to - t.yaw)), -O.turn * dt, O.turn * dt)
    }
    const f = forward(t.yaw)
    const v = O.speed * smooth(clamp(t.t / 0.35, 0, 1))
    t.vx = f.x * v
    t.vz = f.z * v
    const bx = t.x + t.vx * dt
    const bz = t.z + t.vz * dt
    const wall = coverBetween(w, t.x, t.z, bx, bz, O.y, O.r * 0.6, -1, t.by)
    if (!wall) {
      t.x = bx
      t.z = bz
      t.len += v * dt
    }
    if (beats(t, dt, 0.25, O.every, O.secs)) {
      // it strikes at the nearest it can see
      let near: BendBody | null = null
      for (const b of bodies) {
        if (!canHit(t, b) || Math.hypot(b.x - t.x, b.z - t.z) > O.zap.r + b.r || coverBetween(w, t.x, t.z, b.x, b.z, 1.2, 0, -1, t.by)) continue
        if (!near || Math.hypot(b.x - t.x, b.z - t.z) < Math.hypot(near.x - t.x, near.z - t.z)) near = b
      }
      if (near) {
        t.on = near.id
        fx(w, 'swing', t.move, t.el, t.by, near.x, near.z, near.y + 1.1, Math.atan2(near.x - t.x, near.z - t.z), Math.hypot(near.x - t.x, near.z - t.z), 0.1, 'sign', BEAT.small)
        strike(w, t, near, { damage: O.zap.damage, knock: O.zap.knock, heavy: false }, near.x - t.x, near.z - t.z, near.x, near.y + 1.2, near.z, t.x, t.z, 0.08)
      }
    }
    const touched = bodies.some((b) => canHit(t, b) && b.y < 2.6 && Math.hypot(b.x - t.x, b.z - t.z) < O.touch * bigOf(t) + b.r * 0.5)
    if (!wall && !touched && t.t < O.secs && !outside(w, t)) return
    say(w, t, 'slam', BEAT.main, 1.8, 0.7, O.y)
    if (wall) hurtCover(w, wall.thing, O.breaks, 0.4)
    strikeArea(w, t, bodies, t.x, t.z, O.burst, { way: 'out', cover: true, shake: 0.4 })
    t.vx = t.vz = 0
    t.n = 1
    endThing(t)
  },
  'fire-whirl': (w, t, dt, bodies) => {
    const F = SIGN.whirl
    if (passed(t, dt, F.close)) {
      say(w, t, 'launch', BEAT.open, 1.7, 0.5)
      strikeArea(w, t, bodies, t.x, t.z, F.lift, { way: 'round', under: true, shake: 0.35 })
      t.n = 1
    }
    if (beats(t, dt, F.close + 0.2, F.every, F.until)) strikeArea(w, t, bodies, t.x, t.z, F.spin, { way: 'round', under: true, shake: 0.05 })
    if (passed(t, dt, F.until)) {
      say(w, t, 'slam', BEAT.main, 2, 0.6, 1)
      strikeArea(w, t, bodies, t.x, t.z, F.flare, { way: 'out', under: true, shake: 0.4 })
      t.n = 2
    }
    if (t.t >= F.until + F.after) endThing(t)
  },
  downburst: (w, t, dt, bodies) => {
    const D = SIGN.downburst
    if (passed(t, dt, D.gather)) {
      say(w, t, 'slam', BEAT.main, 2.2, 0.85)
      breakArea(w, t, t.x, t.z, D.crash.r * 0.8, D.breaks)
      strikeArea(w, t, bodies, t.x, t.z, D.crash, { way: 'out', under: true, once: true, shake: 0.5 })
      t.n = 1
    }
    const u = (t.t - D.gather) / D.out.time
    if (u > 0 && u <= 1) {
      // the wall of dust runs out over the ground: whoever it reaches is swept along, a jump clears it
      t.len = D.crash.r + (D.out.to - D.crash.r) * u
      for (const b of bodies) {
        if (t.hit.includes(b.id) || Math.abs(Math.hypot(b.x - t.x, b.z - t.z) - t.len * bigOf(t)) > D.front.r * bigOf(t) + b.r) continue
        strikeArea(w, t, [b], t.x, t.z, { ...D.front, r: t.len + 2 }, { way: 'out', cover: true, once: true, shake: 0.15 })
      }
    }
    if (t.t >= D.gather + D.out.time + D.after) endThing(t)
  },
  'sky-prison': (w, t, dt, bodies) => {
    const P = SIGN.prison
    if (passed(t, dt, P.catch)) {
      // it closes on the nearest one in it; an empty one falls apart
      let v: BendBody | null = null
      for (const b of bodies) {
        const d = Math.hypot(b.x - t.x, b.z - t.z)
        if (canHit(t, b) && b.y < P.grab.high && d < P.grab.r * bigOf(t) + b.r * 0.6 && (!v || d < Math.hypot(v.x - t.x, v.z - t.z))) v = b
      }
      say(w, t, 'launch', BEAT.open, v ? 1.5 : 0.7, v ? 0.4 : 0.1, 1)
      t.n = 1
      if (!v) return endThing(t)
      t.on = v.id
      strike(w, t, v, { damage: P.grab.damage, knock: 0, launch: P.grab.launch, heavy: true, under: true }, 0, 1, v.x, v.y + 1, v.z, t.x, t.z, 0.3)
    }
    if (t.on < 0) return
    const v = bodies.find((b) => b.id === t.on)
    if (!v || !v.alive) return endThing(t)
    // (out of it with a Dodge or a Break-Free, and it has nobody left)
    if (v.immune || Math.hypot(v.x - t.x, v.z - t.z) > P.keep.r * bigOf(t)) return endThing(t)
    const k = 1 - Math.exp(-9 * dt)
    t.y += (Math.max(0.9, v.y + 0.95) - t.y) * k
    const since = t.t - P.catch
    if (beats(t, dt, P.catch + 0.2, P.every, P.catch + P.hold + 0.4) && v.y < P.y) {
      strike(w, t, v, { damage: P.keep.damage, knock: P.keep.knock * clamp(Math.hypot(v.x - t.x, v.z - t.z), 0, 1), launch: P.keep.launch! + clamp(P.y - v.y, 0, 1) * 1.6, heavy: false, under: true }, t.x - v.x, t.z - v.z, v.x, v.y + 1, v.z, t.x, t.z, 0)
    }
    // the maker was knocked out of it: it lets go of them by itself
    if (since > P.hold + 0.5) endThing(t)
  },
  thunderclap: (w, t, dt, bodies) => {
    const C = SIGN.clap
    const was = t.len
    t.len = Math.min(C.range, t.len + C.speed * dt)
    const f = forward(t.yaw)
    const big = clapSize(t)
    const c = coverBetween(w, t.x + f.x * was * big, t.z + f.z * was * big, t.x + f.x * t.len * big, t.z + f.z * t.len * big, 0.9, 0.3, t.id, t.by)
    if (c && !hurtCover(w, c.thing, C.breaks * t.power, 0.5)) return endThing(t)
    if (c) t.power *= C.through
    for (const b of bodies) {
      if (!canHit(t, b) || t.hit.includes(b.id) || b.y > C.blow.high) continue
      const p = inFrame(t, b.x, b.z)
      const d = Math.hypot(p.across, p.along)
      if (d > t.len * big + b.r || Math.abs(Math.atan2(p.across, p.along)) > C.cone + 0.35 / Math.max(0.6, d) || p.along < -0.6) continue
      const far = clamp(d / (C.range * big), 0, 1)
      const B = C.blow
      t.hit.push(b.id)
      if (coverBetween(w, t.x, t.z, b.x, b.z, 0.9, 0, t.id, t.by)) continue
      strike(w, t, b, { damage: (B.damage[0] + (B.damage[1] - B.damage[0]) * far) * t.power, knock: (B.knock[0] + (B.knock[1] - B.knock[0]) * far) * t.power, launch: B.launch, heavy: true }, b.x - t.x + f.x, b.z - t.z + f.z, b.x, b.y + 1.1, b.z, t.x - f.x, t.z - f.z, 0.4)
    }
    if (t.len >= C.range) endThing(t)
  },
}

export function stepSignature(w: BendWorld, t: BendThing, dt: number, bodies: readonly BendBody[]): void {
  if (isSignature(t.move)) STEP[t.move](w, t, dt, bodies)
}

// ---- what is known of one -------------------------------------------------------------------------------------------

/** On the hands still: it goes where its maker goes, and is lost if they are stopped. */
export const signCarried = (t: BendThing): boolean => t.kind === 'sign' && t.n === 0 && t.phase !== 'end' && isSignature(t.move) && !!SIGNATURES[t.move].carriedTo

export const signRise = (t: BendThing): number => (isSignature(t.move) ? SIGNATURES[t.move].rise : 0.12)
export const signEnd = (t: BendThing): number => (isSignature(t.move) ? SIGNATURES[t.move].end : 0.5)

/** Where a signature is going to strike, how wide, and in how many seconds; null: nothing more to come, or not yet thrown. */
export function signThreat(t: BendThing): { x: number; z: number; r: number; time: number; jump: number; breaks: number } | null {
  if (t.kind !== 'sign' || t.phase === 'end' || !isSignature(t.move)) return null
  const at = (time: number, a: Area, jump = 0, breaks = Infinity): ReturnType<typeof signThreat> => (time < 0 ? null : { x: t.tx ?? t.x, z: t.tz ?? t.z, r: a.r, time, jump, breaks })
  const S = SIGN
  switch (t.move) {
    case 'stone-jaws': return at(S.jaws.shut - t.t, S.jaws.bite)
    case 'falling-mountain': return t.n === 1 ? at(mountainFly(t) - t.t, S.mountain.hit) : null
    case 'magma-rift': return t.t < S.magma.melt ? at(S.magma.melt - t.t, S.magma.burst) : at(0.2, S.magma.burn)
    case 'serpent-tide': return t.n === 1 ? at(serpentFly(t) - t.t, S.serpent.dive) : null
    case 'hail-lances': return t.n === 0 ? at(Math.max(0.05, S.lances.grow + S.lances.fall - t.t), { ...S.lances.hit, r: S.lances.spread + 0.5 }) : null
    case 'maelstrom': return t.n === 0 ? at(Math.max(0.1, S.maelstrom.open - t.t), { ...S.maelstrom.pull, r: S.maelstrom.r }) : null
    case 'twin-dragons': return t.n === 0 ? at(dragonFly(t) - t.t, S.dragons.meet, 0, S.dragons.breaks) : null
    case 'fire-whirl': return t.n < 2 ? at(Math.max(0.05, S.whirl.close - t.t), S.whirl.lift) : null
    case 'downburst': return t.n === 0 ? at(S.downburst.gather - t.t, S.downburst.crash) : null
    case 'sky-prison': return t.n === 0 ? at(S.prison.catch - t.t, S.prison.grab) : null
    default: return null
  }
}

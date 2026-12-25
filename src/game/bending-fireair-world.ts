// Trial 2: what the Fire and the Air bender's marked frames do, and how it goes on from there. The rows of `acts` in
// bending-fireair-moves.ts say it, this file carries it out on the same field (`BendWorld`) with the same rules of
// cover, blows and happenings as the stone and the water. Pure: no DOM, no three.js.

import { FIRE_AIR, FIRE_AIR_FOLLOW, isFireAir, type Act, type Blow } from './bending-fireair-moves.ts'
import type { BendMark, BendMoveId } from './bending-moves.ts'
import {
  ahead, bigNow, bigOf, canHit, coverBetween, elOf, endThing, firstBody, foeOf, forward, fx, hurtCover, inFrame, isCover, isFlung, knockCover, make, ring, standing, strike, within, outside,
  type BendBody, type BendThing, type BendWorld,
} from './bending-world.ts'

/** What a jump clears (m), and how high things reach that a jump does not. */
const LOW = 0.6
const HIGH = 2.3

/** What a flying or standing thing carries with it: the act that made it. Things are plain data; this stays beside them. */
const BLOWS = new WeakMap<BendThing, Act>()
/** The act a thing was made by (for the brain and the looks), or null. */
export const actOf = (t: BendThing): Act | null => BLOWS.get(t) ?? null

const blowOf = (a: Blow, k = 1): { damage: number; knock: number; launch?: number; heavy?: boolean } => ({ damage: a.damage * k, knock: a.knock, launch: a.launch, heavy: a.heavy })

/** A Fire or Air move's marked frame (`follow`: of its follow-up). False: the mark means what it means for everybody. */
export function castFireAir(w: BendWorld, b: BendBody, id: BendMoveId, mark: BendMark, yaw: number, bodies: readonly BendBody[], follow: boolean): boolean {
  if (!isFireAir(id)) return false
  const el = elOf(id)
  if (mark === 'jetoff') for (const t of w.things) if (t.by === b.id && t.move === id && (t.kind === 'stream' || t.kind === 'whirl')) endThing(t)
  const acts = (follow ? FIRE_AIR_FOLLOW[id]?.acts : FIRE_AIR[id].acts)?.[mark]
  if (!acts) {
    if (mark === 'stomp') {
      const p = ahead(b, yaw, 0.45)
      fx(w, 'stomp', id, el, b.id, p.x, p.z, 0, yaw, 0.8, 0.2)
      return true
    }
    if (mark === 'down') {
      if (standing(w, b.id, 'ride').length) return false
      fx(w, 'plant', id, el, b.id, b.x, b.z, 0, yaw, 0.7, 0.1)
      return true
    }
    // (riding, gathering and leaping are the same for every bender)
    return mark !== 'ride' && mark !== 'go' && mark !== 'gather' && mark !== 'plant' && mark !== 'lunge'
  }
  const n = +mark.slice(1) || 0
  const k = el === 'air' ? (w.open?.wide ?? 1) : 1
  for (const a of acts) act(w, b, id, wider(a, k), n, yaw, bodies)
  return true
}

/** The act with every size of its blow `k` times as big; what a jump clears it then catches all the same. */
export function wider(a: Act, k: number): Act {
  if (k === 1 || a.do === 'shield' || a.do === 'drive') return a
  if (a.do === 'arc') return { ...a, half: a.half * k, low: false }
  if (a.do === 'wall') return { ...a, half: a.half * k }
  if (a.do === 'ring') return { ...a, r: a.r * k, low: false }
  return { ...a, r: a.r * k }
}

function act(w: BendWorld, b: BendBody, id: BendMoveId, a: Act, n: number, yaw: number, bodies: readonly BendBody[]): void {
  const el = elOf(id)
  const f = forward(yaw)
  switch (a.do) {
    case 'bolt': {
      const y = b.y + (a.y ?? 1.25)
      for (const off of a.fan ?? [0]) {
        const g = yaw + off
        const p = ahead(b, yaw, 0.9)
        const t = make(w, 'bolt', id, el, b, g, {
          x: p.x, z: p.z, y, r: a.r, half: a.r, deep: a.r, high: a.r * 2, phase: 'live', n, vx: Math.sin(g) * a.speed, vz: Math.cos(g) * a.speed,
        })
        // thrown from above, it comes down on them
        const foe = b.y + (a.y ?? 0) > 1.6 ? foeOf(b, bodies, w) : null
        if (foe) t.up = Math.max(-14, Math.min(0, (foe.y + 0.9 - y) / Math.max(0.12, Math.hypot(foe.x - p.x, foe.z - p.z) / a.speed)))
        BLOWS.set(t, a)
      }
      const p = ahead(b, yaw, 1)
      fx(w, 'launch', id, el, b.id, p.x, p.z, y, yaw, Math.min(1.4, 0.5 + a.r), Math.min(0.45, a.damage * 0.014), 'bolt', SHAPE_N[a.shape])
      return
    }
    case 'hit': {
      const p = ahead(b, yaw, a.ahead)
      const end = ahead(b, yaw, a.ahead + a.r)
      fx(w, 'swing', id, el, b.id, p.x, p.z, b.y + 1.2, yaw, a.size, 0.1, 'kick', n)
      const c = coverBetween(w, b.x, b.z, end.x, end.z, 0.9, 0.2, -1, b.id)
      if (c) hurtCover(w, c.thing, a.breaks ?? a.damage, 0.35)
      for (const o of bodies) {
        if (!canHit(b, o) || o.y > b.y + HIGH || Math.hypot(o.x - p.x, o.z - p.z) > a.r * bigNow(w) + o.r || coverBetween(w, b.x, b.z, o.x, o.z, 0.9, 0)) continue
        strike(w, { move: id, kind: 'kick', el, by: b.id }, o, blowOf(a), f.x, f.z, o.x, o.y + 1.25, o.z, b.x, b.z, Math.min(0.6, a.damage * 0.02))
      }
      return
    }
    case 'arc': {
      const p = ahead(b, yaw, a.reach * 0.5)
      fx(w, 'swing', id, el, b.id, p.x, p.z, a.low ? 0.3 : b.y + 1.15, yaw, a.reach, 0.12, 'arc', a.knock < 0 ? 9 : n)
      // (a long fan grows by no more than this many metres)
      sweep(w, b, id, a, Math.min(a.reach * bigNow(w), a.reach + 7), a.half, a.low ? LOW : b.y + HIGH, yaw, bodies)
      return
    }
    case 'ring': {
      const p = ahead(b, yaw, a.ahead ?? 0)
      for (const t of standing(w, b.id, 'whirl')) if (t.move === id) endThing(t) // (what sheltered them is what goes off)
      fx(w, 'slam', id, el, b.id, p.x, p.z, a.low ? 0 : 0.9, yaw, a.r, 0.18 + a.damage * 0.014, 'ringwave', n)
      for (const t of [...w.things]) {
        if (t.by === b.id || !isCover(t) || Math.hypot(t.x - p.x, t.z - p.z) > a.r * bigNow(w) + t.deep + 0.3) continue
        hurtCover(w, t, a.breaks ?? a.damage, 0.25)
      }
      ring(w, b, id, 'ringwave', el, bodies, p.x, p.z, a.r, a.low ? LOW : b.y + HIGH, blowOf(a), 0.3)
      return
    }
    case 'stream': {
      const t = make(w, 'stream', id, el, b, yaw, { y: b.y + 1.3, r: a.r, half: a.r, deep: a.r, high: a.r * 2, phase: 'live', n: STREAM_N[a.shape], run: a.secs })
      BLOWS.set(t, a)
      const p = ahead(b, yaw, 0.9)
      fx(w, 'launch', id, el, b.id, p.x, p.z, b.y + 1.3, yaw, a.shape === 'lightning' ? 1.4 : 1.1, a.shape === 'lightning' ? 0.6 : 0.3, 'stream', STREAM_N[a.shape])
      return
    }
    case 'at': {
      const foe = foeOf(b, bodies, w)
      const want = foe ? Math.min(a.far, Math.max(a.near, Math.hypot(foe.x - b.x, foe.z - b.z))) : (a.near + a.far) / 2
      let p = ahead(b, yaw, want)
      if (!a.under) {
        // what stands in the way takes the blow, and shelters whoever is behind it
        const c = coverBetween(w, b.x, b.z, p.x, p.z, 1.2, 0.2, -1, b.id)
        if (c) {
          p = { x: b.x + (p.x - b.x) * c.u, z: b.z + (p.z - b.z) * c.u }
          hurtCover(w, c.thing, a.breaks ?? a.damage, 0.5)
        }
      }
      fx(w, 'launch', id, el, b.id, p.x, p.z, a.under ? 0 : 1.1, yaw, a.size, 0.55, a.under ? 'updraft' : 'blastwave', n)
      for (const o of bodies) {
        if (!canHit(b, o) || o.y > 3 || Math.hypot(o.x - p.x, o.z - p.z) > a.r * bigNow(w) + o.r) continue
        if (!a.under && coverBetween(w, p.x - f.x * 0.4, p.z - f.z * 0.4, o.x, o.z, 0.9, 0)) continue
        const far = Math.hypot(o.x - p.x, o.z - p.z) > 0.5
        strike(w, { move: id, kind: 'blastwave', el, by: b.id }, o, { ...blowOf(a), under: a.under }, far ? o.x - p.x : f.x, far ? o.z - p.z : f.z, o.x, o.y + 1, o.z, p.x - f.x, p.z - f.z, 0.45)
      }
      return
    }
    case 'wall': {
      for (const t of standing(w, b.id, 'firewall')) endThing(t)
      const p = ahead(b, yaw, a.off)
      const t = make(w, 'firewall', id, el, b, yaw, { x: p.x, z: p.z, half: a.half, deep: 0.35, high: a.high, hp: a.hp, maxHp: a.hp, run: a.secs })
      BLOWS.set(t, a)
      fx(w, 'rise', id, el, b.id, p.x, p.z, 0, yaw, a.half, 0.3, 'firewall')
      return
    }
    case 'drive':
      for (const t of standing(w, b.id, 'firewall')) {
        if (isFlung(t)) continue
        // from where it stands, at them
        const foe = foeOf(b, bodies, w)
        const g = foe && Math.hypot(foe.x - t.x, foe.z - t.z) > 0.6 ? Math.atan2(foe.x - t.x, foe.z - t.z) : yaw
        BLOWS.set(t, a)
        t.phase = 'live'
        t.pt = 0
        t.yaw = g
        t.vx = Math.sin(g) * a.speed
        t.vz = Math.cos(g) * a.speed
        t.len = 0
        t.hit = []
        fx(w, 'launch', id, el, b.id, t.x, t.z, 1.1, yaw, 1.4, 0.4, 'firewall')
      }
      return
    case 'shield': {
      for (const t of standing(w, b.id, 'whirl')) endThing(t)
      make(w, 'whirl', id, el, b, yaw, { half: a.r, deep: a.r, high: 2.3, r: a.r, hp: a.hp, maxHp: a.hp, power: 0 })
      fx(w, 'rise', id, el, b.id, b.x, b.z, 0.8, yaw, a.r, 0.1, 'whirl')
      return
    }
    case 'return': {
      let took = 0
      for (const t of standing(w, b.id, 'whirl')) {
        took += t.power
        endThing(t)
      }
      const more = Math.min(a.most, took * a.share)
      const p = ahead(b, yaw, 0.9)
      const t = make(w, 'bolt', id, el, b, yaw, {
        x: p.x, z: p.z, y: b.y + 1.2, r: a.r, half: a.r, deep: a.r, high: a.r * 2, phase: 'live', n, vx: f.x * a.speed, vz: f.z * a.speed,
      })
      BLOWS.set(t, { ...a, do: 'bolt', shape: 'gust', damage: a.damage + more, breaks: (a.breaks ?? 20) + more })
      fx(w, 'launch', id, el, b.id, p.x, p.z, b.y + 1.2, yaw, 0.9 + more / 30, 0.25 + more * 0.01, 'bolt', SHAPE_N.gust)
      return
    }
    case 'twister': {
      const p = ahead(b, yaw, 1.4)
      const t = make(w, 'twister', id, el, b, yaw, { x: p.x, z: p.z, half: a.r, deep: a.r, r: a.r, high: 4.2, phase: 'live', run: a.secs, vx: f.x * a.speed, vz: f.z * a.speed })
      BLOWS.set(t, a)
      fx(w, 'launch', id, el, b.id, p.x, p.z, 1, yaw, 1.8, 0.6, 'twister')
      return
    }
  }
}

/** The numbers under which a look knows a bolt's or a stream's shape (`BendFx.n`). */
export const SHAPE_N = { jab: 0, ball: 1, crescent: 2, blade: 3, gust: 4 } as const
export const STREAM_N = { breath: 0, lightning: 1, wind: 2 } as const

/** Everyone in front within a fan takes the blow. */
function sweep(w: BendWorld, b: BendBody, id: BendMoveId, a: Blow, reach: number, half: number, top: number, yaw: number, bodies: readonly BendBody[]): void {
  const el = elOf(id)
  const end = ahead(b, yaw, reach)
  const c = coverBetween(w, b.x, b.z, end.x, end.z, 0.9, 0.1, -1, b.id)
  if (c) hurtCover(w, c.thing, a.breaks ?? a.damage, 0.25)
  for (const o of bodies) {
    if (!canHit(b, o) || o.y > top) continue
    const dx = o.x - b.x
    const dz = o.z - b.z
    const d = Math.hypot(dx, dz)
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw)))
    if (d > reach + o.r || (d > 0.9 && off > half + Math.asin(Math.min(1, o.r / d)))) continue
    if (coverBetween(w, b.x, b.z, o.x, o.z, 0.9, 0)) continue
    // pulled in: never through the caster and out at the back
    const pull = a.knock < 0
    const k = pull ? Math.min(1, Math.max(0, d - 1.6) / 6) : 1
    strike(w, { move: id, kind: 'arc', el, by: b.id }, o, { ...blowOf(a), knock: Math.abs(a.knock) * k }, pull ? -dx : dx, pull ? -dz : dz, o.x, o.y + 1.15, o.z, b.x, b.z, 0.25)
  }
}

/** One tick of a Fire or Air thing. */
export function stepFireAir(w: BendWorld, t: BendThing, dt: number, own: BendBody | undefined, bodies: readonly BendBody[]): void {
  const a = BLOWS.get(t)
  if (t.kind === 'whirl') return // (carried and worn down by the world's own rules)
  if (!a || !('damage' in a)) return endThing(t)
  if (t.kind === 'bolt') stepBolt(w, t, a, dt, bodies)
  else if (t.kind === 'stream') own ? stepStream(w, t, a, dt, own, bodies) : endThing(t)
  else if (t.kind === 'firewall') stepWall(w, t, a, dt, bodies)
  else if (t.kind === 'twister') stepTwister(w, t, a, dt, bodies)
}

function stepBolt(w: BendWorld, t: BendThing, a: Act & Blow, dt: number, bodies: readonly BendBody[]): void {
  if (a.do !== 'bolt') return endThing(t)
  const ax = t.x
  const az = t.z
  const bx = ax + t.vx * dt
  const bz = az + t.vz * dt
  const speed = Math.hypot(t.vx, t.vz) || 1
  const c = coverBetween(w, ax, az, bx, bz, t.y, t.r * 0.5, -1, t.by)
  const hit = firstBody(t, bodies, ax, az, bx, bz, t.r, t.y - t.high * 0.5, t.y + t.high * 0.5, c ? c.u : 1)
  const u = hit ? hit.u : c ? c.u : 1
  t.x = ax + (bx - ax) * u
  t.z = az + (bz - az) * u
  t.y += (t.up ?? 0) * dt
  t.len += speed * dt * u
  if (hit) strike(w, t, hit.b, blowOf(a), t.vx, t.vz, t.x, t.y, t.z, ax, az, Math.min(0.5, a.damage * 0.02))
  else if (c) knockCover(w, t, c.thing, a.breaks ?? a.damage, Math.min(0.4, a.damage * 0.014))
  else if (t.y > 0.12 && t.len < a.range && !outside(w, t)) return
  if (a.blast && (hit || c || t.y <= 0.12)) {
    // it bursts: whoever stands beside takes a share, but nobody behind the cover it met
    const from = { x: t.x - (t.vx / speed) * 0.5, z: t.z - (t.vz / speed) * 0.5 }
    for (const o of bodies) {
      if (!canHit(t, o) || o === hit?.b || o.y > 2.2) continue
      const d = Math.hypot(o.x - t.x, o.z - t.z)
      if (d > a.blast.r * bigOf(t) + o.r || coverBetween(w, from.x, from.z, o.x, o.z, 0.9, 0)) continue
      strike(w, t, o, blowOf(a.blast), o.x - t.x, o.z - t.z, o.x, o.y + 1, o.z, t.x, t.z, 0.2)
    }
  }
  fx(w, 'break', t.move, t.el, t.by, t.x, t.z, Math.max(0.1, t.y), t.yaw, hit || c || t.y <= 0.12 ? 0.6 + a.r : 0.3, a.blast ? 0.35 : 0.08, 'bolt', SHAPE_N[a.shape])
  endThing(t)
}

function stepStream(w: BendWorld, t: BendThing, a: Act & Blow, dt: number, own: BendBody, bodies: readonly BendBody[]): void {
  if (a.do !== 'stream') return endThing(t)
  if (t.run !== undefined && t.pt >= t.run) return endThing(t)
  const f = forward(own.yaw)
  const from = 0.8
  t.yaw = own.yaw
  t.x = own.x + f.x * from
  t.z = own.z + f.z * from
  t.y = own.y + 1.3
  const want = a.shape === 'lightning' ? a.len : Math.min(a.len, t.len + (a.shape === 'wind' ? 45 : 30) * dt)
  const c = coverBetween(w, own.x, own.z, t.x + f.x * want, t.z + f.z * want, t.y, Math.min(0.3, t.r), -1, t.by)
  let reach = c ? Math.max(0, c.u * (want + from) - from) : want
  const probe: BendThing = { ...t, hit: [] }
  const low = Math.max(0, t.y - 0.5 - t.r)
  const hit = firstBody(probe, bodies, own.x, own.z, own.x + f.x * (reach + from), own.z + f.z * (reach + from), t.r, low, t.y + 0.5 + t.r, 1)
  if (hit) reach = Math.max(0, hit.u * (reach + from) - from)
  t.len = reach
  const beat = t.pt - dt <= 0 || Math.floor(t.pt / a.tick) > Math.floor((t.pt - dt) / a.tick)
  if (!beat) return
  const x = t.x + f.x * reach
  const z = t.z + f.z * reach
  if (hit) strike(w, t, hit.b, blowOf(a), f.x, f.z, x, t.y, z, own.x, own.z, a.shape === 'lightning' ? 0.7 : 0.1)
  else if (c) hurtCover(w, c.thing, a.breaks ?? a.damage, a.shape === 'lightning' ? 0.5 : 0.05)
}

function stepWall(w: BendWorld, t: BendThing, a: Act & Blow, dt: number, bodies: readonly BendBody[]): void {
  if (a.do === 'drive') {
    const bx = t.x + t.vx * dt
    const bz = t.z + t.vz * dt
    const c = coverBetween(w, t.x, t.z, bx, bz, 0.8, t.deep, t.id, t.by)
    for (const b of bodies) {
      if (!canHit(t, b) || t.hit.includes(b.id) || !within(b, 0, t.high * 0.8)) continue
      const p = inFrame(t, b.x, b.z)
      if (Math.abs(p.across) > t.half + b.r || Math.abs(p.along) > t.deep + b.r + a.speed * dt) continue
      t.hit.push(b.id)
      strike(w, t, b, blowOf(a), t.vx, t.vz, b.x, 1.1, b.z, t.x, t.z, 0.4)
    }
    if (c) hurtCover(w, c.thing, a.breaks ?? a.damage, 0.35)
    t.x = bx
    t.z = bz
    t.len += a.speed * dt
    if (c || t.len >= a.run) {
      fx(w, 'crumble', t.move, t.el, t.by, t.x, t.z, 0.8, t.yaw, t.half, 0.1, 'firewall')
      endThing(t)
    }
    return
  }
  if (a.do !== 'wall') return endThing(t)
  if (t.phase === 'rise') return
  if (t.pt >= (t.run ?? 6)) {
    fx(w, 'crumble', t.move, t.el, t.by, t.x, t.z, 0.5, t.yaw, t.half, 0, 'firewall')
    return endThing(t)
  }
  // whoever walks through it burns, again and again while they stand in it, and is thrown out the way they came
  if (Math.floor(t.pt / a.every) === Math.floor((t.pt - dt) / a.every)) return
  for (const b of bodies) {
    if (!canHit(t, b) || b.y > t.high * 0.8) continue
    const p = inFrame(t, b.x, b.z)
    if (Math.abs(p.across) > t.half + b.r * 0.5 || Math.abs(p.along) > t.deep + b.r) continue
    const s = p.along >= 0 ? 1 : -1
    const f = forward(t.yaw)
    strike(w, t, b, blowOf(a), f.x * s, f.z * s, b.x, 1, b.z, t.x, t.z, 0.1)
  }
}

function stepTwister(w: BendWorld, t: BendThing, a: Act & Blow, dt: number, bodies: readonly BendBody[]): void {
  if (a.do !== 'twister') return endThing(t)
  if (t.pt >= (t.run ?? a.secs) || outside(w, t)) {
    fx(w, 'crumble', t.move, t.el, t.by, t.x, t.z, 1, t.yaw, 1.4, 0, 'twister')
    return endThing(t)
  }
  // it leans after the foe, no faster than it can be outrun sideways
  const foe = foeOf(t, bodies, w)
  if (foe) {
    const to = Math.atan2(foe.x - t.x, foe.z - t.z)
    const off = Math.atan2(Math.sin(to - t.yaw), Math.cos(to - t.yaw))
    t.yaw += Math.max(-a.turn * dt, Math.min(a.turn * dt, off))
  }
  const near = foe ? Math.min(1, Math.hypot(foe.x - t.x, foe.z - t.z) / 2 + 0.25) : 1
  const bx = t.x + Math.sin(t.yaw) * a.speed * near * dt
  const bz = t.z + Math.cos(t.yaw) * a.speed * near * dt
  t.vx = Math.sin(t.yaw) * a.speed * near
  t.vz = Math.cos(t.yaw) * a.speed * near
  const c = coverBetween(w, t.x, t.z, bx, bz, 0.8, t.r * 0.4, -1, t.by)
  const beat = Math.floor(t.pt / a.every) > Math.floor((t.pt - dt) / a.every)
  if (!c) {
    t.x = bx
    t.z = bz
  } else if (beat) hurtCover(w, c.thing, a.breaks ?? a.damage, 0.25)
  if (!beat) return
  for (const b of bodies) {
    if (!canHit(t, b) || b.y > t.high || Math.hypot(b.x - t.x, b.z - t.z) > t.r + b.r) continue
    // round and in: it keeps hold of them
    const dx = t.x - b.x
    const dz = t.z - b.z
    strike(w, t, b, blowOf(a), dx + dz * 0.6 + t.vx * 0.1, dz - dx * 0.6 + t.vz * 0.1, b.x, b.y + 1, b.z, t.x, t.z, 0.2)
  }
}

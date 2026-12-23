// Trial 2: what the follow-ups (bending-follow.ts) do on their marked frames. They are made of the same slabs, spikes,
// lines and waves as the fourteen moves, in other sizes and places, so everything that draws, sounds or blocks those
// works for these as well. Pure: no DOM, no three.js.

import type { BendMark, BendMoveId } from './bending-moves.ts'
import { castFireAir } from './bending-fireair-world.ts'
import {
  SHAPE, ahead, burstWall, castMark, coverBetween, endThing, forward, fx, hurtCover, isCover, make, meets, ownWallAhead, ring, standing, strike,
  type BendBody, type BendWorld,
} from './bending-world.ts'

export const COMBO = {
  /** Boulder Hurl: against an ordinary slab, its size, its blow and its speed */
  boulder: { size: 1.6, power: 0.85, speed: 0.74 },
  /** Gauntlet Hook: round from the fighter's right, it throws them to the left */
  hook: { ahead: 1.15, r: 1.35, damage: 30, knock: 13, launch: 1.5, breaks: 60, across: 0.85 },
  /** Jet Sweep: it is only on them for a moment, so each of its beats counts for more */
  sweep: { power: 1.8 },
  /** Ground Fissure and Spike Line: metres ahead, half width, height of each row; how hard they hit against the big rows */
  fissure: { rows: [[2.1, 0.5, 0.9], [3.1, 0.55, 1.1], [4.2, 0.6, 1.3], [5.4, 0.65, 1.5], [6.7, 0.7, 1.7], [8.1, 0.75, 1.9]], power: 0.8, up: 4.5 },
  line: { rows: [[2.4, 0.6, 1.7], [3.7, 0.62, 1.9], [5.1, 0.64, 2.1], [6.6, 0.66, 2.3], [8.2, 0.68, 2.5], [9.9, 0.7, 2.7], [11.7, 0.72, 2.9], [13.6, 0.75, 3.1], [15.6, 0.8, 3.3]], power: 0.72, up: 6 },
  gap: 0.07,
  /** Pillar Launch: under the foe's feet, between these distances */
  pillar: { near: 1.8, far: 8.5, half: 0.8, high: 3.4, power: 0.8, up: 9.5 },
  /** Seismic Stomp */
  stomp: { r: 4.4, damage: 17, knock: 12, launch: 4.5 },
  /** Frost Nova: so many lines all round, so long (m), and three that run on from beyond the wall (their angles) */
  nova: { lines: 8, run: 3.9, on: [0, 0.13, -0.13], far: 9 },
  /** Ice Barrage: the fan (radians) */
  fan: [-0.4, 0.4, -0.2, 0.2, 0],
  /** Tsunami against the first wave */
  tsunami: { size: 1.32, high: 1.2, power: 1.15 },
} as const

type Rows = readonly (readonly number[])[]

/** Three rows of rock one after the other, the `wave`-th three of a list. */
function march(w: BendWorld, id: BendMoveId, b: BendBody, yaw: number, rows: Rows, wave: number, power: number, up: number): void {
  const s = SHAPE.spikes
  // the whole row is one blow, however many of its spikes they stand in
  let hit: number[] = []
  if (wave) for (const t of w.things) if (t.by === b.id && t.kind === 'spikes' && t.up !== undefined) hit = t.hit
  for (let k = 0; k < s.perWave; k++) {
    const row = rows[wave * s.perWave + k]
    if (!row) return
    const p = ahead(b, yaw, row[0])
    make(w, 'spikes', id, 'earth', b, yaw, {
      x: p.x, z: p.z, half: row[1], deep: s.deep, high: row[2], hp: s.hp, maxHp: s.hp, n: Math.min(5, wave * s.perWave + k), pt: -k * COMBO.gap, hit, power, up,
    })
  }
}

/** The nearest living foe, or null. */
function foeOf(b: BendBody, bodies: readonly BendBody[]): BendBody | null {
  let best: BendBody | null = null
  for (const o of bodies) {
    if (o.side === b.side || !o.alive) continue
    if (!best || Math.hypot(o.x - b.x, o.z - b.z) < Math.hypot(best.x - b.x, best.z - b.z)) best = o
  }
  return best
}

/** A follow-up's marked frame. `n`: how many waves it has already sent. */
export function castFollow(w: BendWorld, b: BendBody, id: BendMoveId, mark: BendMark, n: number, yaw: number, bodies: readonly BendBody[]): void {
  if (castFireAir(w, b, id, mark, yaw, bodies, true)) return
  const S = SHAPE
  const wave = mark === 'wave1' || mark === 'wave2' || mark === 'wave3'
  const newest = w.nextId
  if (mark === 'stomp') {
    const p = ahead(b, yaw, 0.45)
    const big = id === 'stone-ride'
    fx(w, 'stomp', id, 'earth', b.id, p.x, p.z, 0, yaw, big ? 1.6 : 0.9, big ? 0.6 : 0.22)
    if (big) {
      fx(w, 'slam', id, 'earth', b.id, b.x, b.z, 0, yaw, 1.5, 0.3, 'ride')
      ring(w, b, id, 'ride', 'earth', bodies, b.x, b.z, COMBO.stomp.r, 0.8, COMBO.stomp, 0.3)
    }
    return
  }
  if (id === 'splitstone' && wave) return march(w, id, b, yaw, COMBO.fissure.rows, n, COMBO.fissure.power, COMBO.fissure.up)
  if (id === 'mountain-spikes' && wave) return march(w, id, b, yaw, COMBO.line.rows, n, COMBO.line.power, COMBO.line.up)
  if (id === 'earth-block' && wave) {
    const c = COMBO.pillar
    const foe = foeOf(b, bodies)
    const d = foe ? Math.min(c.far, Math.max(c.near, Math.hypot(foe.x - b.x, foe.z - b.z))) : 4
    const p = ahead(b, yaw, d)
    make(w, 'spikes', id, 'earth', b, yaw, { x: p.x, z: p.z, half: c.half, deep: S.spikes.deep, high: c.high, hp: S.spikes.hp, maxHp: S.spikes.hp, n: 2, hit: [], power: c.power, up: c.up })
    return
  }
  if (id === 'stone-wall' && (mark === 'raise' || mark === 'push')) {
    // the wall they have just raised goes at them; if it is gone, a face of rock does
    const own = ownWallAhead(w, b, yaw, S.burst.reach)
    if (own) {
      if (mark === 'push') burstWall(w, own, b, yaw)
      return
    }
  }
  if (id === 'slab-shot' && mark === 'rise') {
    castMark(w, b, id, mark, yaw, bodies)
    const k = COMBO.boulder
    for (const t of w.things) {
      if (t.id < newest) continue
      if (t.kind === 'shard') {
        t.phase = 'end' // (one great rock, nothing beside it)
        t.pt = 9
      } else Object.assign(t, { half: t.half * k.size, deep: t.deep * k.size * 1.5, high: t.high * k.size, r: t.r * k.size, power: k.power, n: 1 })
    }
    return
  }
  if (id === 'slab-shot' && mark === 'launch') {
    castMark(w, b, id, mark, yaw, bodies)
    for (const t of standing(w, b.id, 'slab')) {
      if (t.n !== 1 || t.len > 0) continue
      t.vx *= COMBO.boulder.speed
      t.vz *= COMBO.boulder.speed
    }
    return
  }
  if (id === 'rock-gauntlets' && mark === 'gauntlets') {
    if (!standing(w, b.id, 'gauntlets').length) castMark(w, b, id, mark, yaw, bodies)
    return
  }
  if (id === 'rock-gauntlets' && mark === 'uppercut') return hook(w, b, yaw, bodies)
  if (id === 'water-jet' && mark === 'gather') for (const t of standing(w, b.id, 'jet')) endThing(t)
  if (id === 'ice-wall' && mark === 'burst') {
    const hit: number[] = []
    fx(w, 'burst', id, 'water', b.id, b.x, b.z, 0.6, yaw, 1.4, 0.45, 'iceline')
    const line = (a: number, off: number, run: number, i: number): void => {
      const p = ahead(b, a, off)
      make(w, 'iceline', id, 'water', b, a, { x: p.x, z: p.z, half: S.iceline.half, deep: 0.3, high: S.iceline.high, n: i % 3, hit, run })
    }
    const c = COMBO.nova
    for (let i = 1; i < c.lines; i++) line(yaw + (i / c.lines) * Math.PI * 2, 0.7, c.run, i)
    // toward them it starts on the far side of the wall they have just raised
    const f = forward(yaw)
    const wall = w.things.some((t) => t.kind === 'icewall' && t.by === b.id && isCover(t) && meets(t, b.x, b.z, b.x + f.x * 4, b.z + f.z * 4, 0.1) >= 0)
    c.on.forEach((a, i) => line(yaw + a, wall ? S.icewall.off + 0.75 : 0.7, c.far, i))
    return
  }
  if (id === 'ice-spikes' && wave) {
    const a = yaw + COMBO.fan[n % COMBO.fan.length]
    const p = ahead(b, yaw, S.iceline.off)
    make(w, 'iceline', id, 'water', b, a, { x: p.x, z: p.z, half: S.iceline.half, deep: 0.3, high: S.iceline.high, n: n % 3 })
    fx(w, 'launch', id, 'water', b.id, p.x, p.z, 0, a, 0.8, 0.14, 'iceline', n % 3)
    return
  }
  castMark(w, b, id, mark, yaw, bodies)
  if (id === 'water-jet' && mark === 'jet') for (const t of standing(w, b.id, 'jet')) t.power = COMBO.sweep.power
  if (id === 'tidal-rush' && mark === 'surge') {
    const k = COMBO.tsunami
    for (const t of w.things) if (t.id >= newest && t.kind === 'tide') Object.assign(t, { half: t.half * k.size, high: t.high * k.high, r: t.r * k.size, power: k.power })
  }
}

/** The stone fist comes round from the side. */
function hook(w: BendWorld, b: BendBody, yaw: number, bodies: readonly BendBody[]): void {
  const h = COMBO.hook
  const f = forward(yaw)
  const p = ahead(b, yaw, h.ahead)
  fx(w, 'swing', 'rock-gauntlets', 'earth', b.id, p.x, p.z, 1.35, yaw, 1.1, 0.5, 'gauntlets', 2)
  const far = ahead(b, yaw, h.ahead + h.r)
  const c = coverBetween(w, b.x, b.z, far.x, far.z, 0.9, 0.2, -1, b.id)
  if (c) hurtCover(w, c.thing, h.breaks, 0.4)
  for (const o of bodies) {
    if (o.side === b.side || !o.alive || o.immune || o.y > 2.1 || Math.hypot(o.x - p.x, o.z - p.z) > h.r + o.r) continue
    if (coverBetween(w, b.x, b.z, o.x, o.z, 0.9, 0)) continue
    // to the fighter's left and away
    const dx = f.x * (1 - h.across) + f.z * h.across
    const dz = f.z * (1 - h.across) - f.x * h.across
    strike(w, { move: 'rock-gauntlets', kind: 'gauntlets', el: 'earth', by: b.id }, o, { damage: h.damage, knock: h.knock, launch: h.launch }, dx, dz, o.x, o.y + 1.35, o.z, b.x, b.z, 0.5)
  }
}

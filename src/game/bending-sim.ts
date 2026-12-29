// Trial 2 without the game round it: two fighters on an empty field who walk, punch, bend and take blows by the same
// rules as the played fight (`bending-fight.ts`), with simple walking and falling in place of the game's. Pure and
// seeded: the balance runs and the opponent's tests play whole duels with it in a few milliseconds.

import { COMBOS, blowGap, nextBlow } from './combo.ts'
import { BENDING, guarding, press, type BendCtx } from './bending.ts'
import { SHAPE, coverBetween, hurtCover, keepOut, newBendWorld, stepBendWorld, type BendBody, type BendHit, type BendWorld } from './bending-world.ts'
import { FIGHT, aimYaw, carryFighter, guardBlow, guardCovers, hopRide, newBendFighter, newCarry, shoved, stepFighter, takeBlow, turnTo, type BendCarry, type BendFighter } from './bending-fight.ts'
import type { BendMoveId } from './bending-moves.ts'
import { SLAM } from './seismic-slam-move.ts'
import { SIGNATURES, type SignatureId } from './bending-signature-moves.ts'
import { FIRE_AIR, type FireAirId } from './bending-fireair-moves.ts'

export const SIM = {
  start: FIGHT.start,
  ring: 22,
  round: 99,
  walk: FIGHT.walk,
  sprint: FIGHT.aiSprint,
  /** how fast the legs reach a new speed (share a second) */
  grip: 11,
  jump: 6.4,
  gravity: 17,
  /** a shove dies away at this rate, as in the game */
  drag: 3.2,
  punch: FIGHT.punch,
}

/** What a fighter wants this tick (the opponent's brain answers in the same words). */
export interface SimWish {
  x: number
  z: number
  sprint: boolean
  press: BendMoveId | null
  pressX: number
  pressZ: number
  punch: boolean
  jump: boolean
  guard: boolean
}

export function newWish(): SimWish {
  return { x: 0, z: 0, sprint: false, press: null, pressX: 0, pressZ: 0, punch: false, jump: false, guard: false }
}

export interface SimFighter extends BendFighter {
  hp: number
  /** walking speed now, the shove of a blow, and up (m/s) */
  vx: number
  vz: number
  kx: number
  kz: number
  vy: number
  stun: number
  soak: number
  punchT: number
  /** its last blow of the chain, and when that began */
  blow: number
  blowAt: number
  lead: number
  carry: BendCarry
}

export interface BendSim {
  world: BendWorld
  fighters: [SimFighter, SimFighter]
  time: number
  /** -1 while it goes on, 0 / 1 = who won, 2 = nobody */
  winner: number
  /** every blow that landed, with what it did (kept until the caller empties it) */
  blows: { t: number; hit: BendHit; by: number; to: number; damage: number; froze: boolean; broke: BendMoveId | null }[]
  /** every punch that landed */
  punches: { t: number; by: number; damage: number }[]
  /** every move started (`follow`: as the follow-up of the one before) */
  casts: { t: number; by: number; id: BendMoveId; follow: boolean }[]
}

export function newSim(seed: number, lead: [number, number] = [FIGHT.lead.player, FIGHT.lead.samurai]): BendSim {
  const make = (i: number): SimFighter => {
    const f = newBendFighter(i + 1, i)
    f.body.x = i === 0 ? -SIM.start : SIM.start
    f.body.yaw = i === 0 ? Math.PI / 2 : -Math.PI / 2
    return Object.assign(f, { hp: FIGHT.health, vx: 0, vz: 0, kx: 0, kz: 0, vy: 0, stun: 0, soak: 0, punchT: 0, blow: -1, blowAt: -9, lead: lead[i], carry: newCarry() })
  }
  return { world: newBendWorld(seed), fighters: [make(0), make(1)], time: 0, winner: -1, blows: [], punches: [], casts: [] }
}

export function simCtx(f: SimFighter): BendCtx {
  return { grounded: f.body.y <= 0.01, stun: f.stun, live: f.hp > 0 }
}

/** One tick of the duel; `wish[i]` is what fighter i wants. */
export function stepSim(sim: BendSim, dt: number, wish: readonly [SimWish, SimWish]): void {
  if (sim.winner >= 0) return
  sim.time += dt
  const w = sim.world
  const bodies: BendBody[] = [sim.fighters[0].body, sim.fighters[1].body]
  sim.fighters.forEach((f, i) => {
    const foe = sim.fighters[1 - i]
    const b = f.body
    const want = wish[i]
    f.stun = Math.max(0, f.stun - dt)
    f.soak = Math.max(0, f.soak - dt)
    f.punchT = Math.max(0, f.punchT - dt)
    if (want.press) press(f.state, want.press, want.pressX, want.pressZ)
    const aimed = { x: foe.body.x, z: foe.body.z, vx: foe.vx + foe.carry.vx, vz: foe.vz + foe.carry.vz }
    const o = stepFighter(w, f, dt, { ...simCtx(f), guard: want.guard }, aimYaw(f.state.id ?? f.state.want, b.x, b.z, aimed, f.lead), bodies)
    if (o.started) sim.casts.push({ t: sim.time, by: i, id: o.started, follow: o.followed })
    if (want.jump) hopRide(f)
    const c = carryFighter(w, f, dt, want.x, want.z, foe.body, f.carry)
    let vx = c.vx
    let vz = c.vz
    if (c.free && f.stun <= 0) {
      const len = Math.max(1, Math.hypot(want.x, want.z))
      const top = (guarding(f.state) ? SIM.walk * BENDING.guard.slow : want.sprint ? SIM.sprint : SIM.walk) * (f.soak > 0 ? FIGHT.soak.slow : 1)
      const k = b.y > 0.01 ? 0.12 : 1 - Math.exp(-SIM.grip * dt)
      f.vx += ((want.x / len) * top - f.vx) * k
      f.vz += ((want.z / len) * top - f.vz) * k
      vx = f.vx
      vz = f.vz
      b.yaw = turnTo(b.yaw, Math.atan2(foe.body.x - b.x, foe.body.z - b.z), 14 * dt)
      if (want.jump && b.y <= 0.01) f.vy = SIM.jump
      if (want.punch && f.punchT <= 0 && !f.state.id && !guarding(f.state) && b.y < 0.5) {
        f.blow = nextBlow(b.el ?? 'earth', f.blow, sim.time - f.blowAt)
        f.blowAt = sim.time
        f.punchT = blowGap(b.el ?? 'earth', f.blow)
        simPunch(sim, f, foe, i)
      }
    } else f.vx = f.vz = 0
    b.x += (vx + f.kx) * dt
    b.z += (vz + f.kz) * dt
    const drag = Math.exp(-SIM.drag * dt)
    f.kx *= drag
    f.kz *= drag
    if (c.y >= 0) {
      b.y = c.y
      f.vy = 0
    } else if (b.y > 0 || f.vy > 0) {
      f.vy -= SIM.gravity * dt
      b.y = Math.max(0, b.y + f.vy * dt)
      if (b.y === 0) f.vy = 0
    }
    const out = keepOut(w, b.x, b.z, b.y, b.r)
    if (out) {
      b.x = out.x
      b.z = out.z
    }
    const far = Math.hypot(b.x, b.z)
    if (far > SIM.ring) {
      b.x *= SIM.ring / far
      b.z *= SIM.ring / far
    }
  })
  // two bodies do not share a spot
  const [p, q] = sim.fighters
  const dx = q.body.x - p.body.x
  const dz = q.body.z - p.body.z
  const d = Math.hypot(dx, dz) || 1e-6
  const over = p.body.r + q.body.r - d
  if (over > 0) {
    p.body.x -= ((dx / d) * over) / 2
    p.body.z -= ((dz / d) * over) / 2
    q.body.x += ((dx / d) * over) / 2
    q.body.z += ((dz / d) * over) / 2
  }
  // (a kick that jumps is over what runs along the ground, by its clip's own height)
  for (const f of sim.fighters) f.body.y += f.air
  stepBendWorld(w, dt, bodies)
  for (const f of sim.fighters) f.body.y = Math.max(0, f.body.y - f.air)
  for (const h of w.hits) {
    const to = sim.fighters.find((f) => f.body.id === h.to)!
    const by = sim.fighters.findIndex((f) => f.body.id === h.by)
    const e = takeBlow(w, to, h, by)
    const damage = h.damage * e.take
    to.hp = Math.max(0, to.hp - damage)
    const go = shoved(to.kx, to.kz, h.dirX, h.dirZ, h.knock * e.push)
    to.kx = go.x
    to.kz = go.z
    if (h.launch > 0 && e.push === 1 && !e.guard) to.vy = Math.max(to.vy, h.launch)
    if (h.soak && !e.guard) to.soak = FIGHT.soak.time
    if (e.stagger) to.stun = Math.max(to.stun, e.guard ? BENDING.guard.broken : FIGHT.stagger)
    if (e.guard === 'parry' && h.kind === 'gauntlets') sim.fighters[by].stun = Math.max(sim.fighters[by].stun, BENDING.guard.parried)
    sim.blows.push({ t: sim.time, hit: h, by, to: 1 - by, damage, froze: e.froze, broke: e.broke })
  }
  w.hits.length = 0
  w.fx.length = 0
  const dead = sim.fighters.map((f) => f.hp <= 0)
  if (dead[0] || dead[1]) sim.winner = dead[0] && dead[1] ? 2 : dead[0] ? 1 : 0
  else if (sim.time >= SIM.round) sim.winner = p.hp === q.hp ? 2 : p.hp > q.hp ? 0 : 1
}

function simPunch(sim: BendSim, f: SimFighter, foe: SimFighter, i: number): void {
  const a = f.body
  const b = foe.body
  const h = COMBOS[a.el ?? 'earth'][f.blow]
  const s = { reach: SIM.punch.reach + Math.min(SIM.punch.longer, h.reach), damage: SIM.punch.damage * h.damage, knock: SIM.punch.knock * h.knock * Math.min(1.3, h.damage), breaks: SIM.punch.breaks * h.damage }
  const ex = a.x + Math.sin(a.yaw) * s.reach
  const ez = a.z + Math.cos(a.yaw) * s.reach
  const c = coverBetween(sim.world, a.x, a.z, ex, ez, 1, 0.1, -1, a.id)
  if (c) hurtCover(sim.world, c.thing, s.breaks)
  if (Math.hypot(b.x - a.x, b.z - a.z) > s.reach + 0.2 || Math.abs(b.y - a.y) > 1.2 || b.immune || !b.alive) return
  if (coverBetween(sim.world, a.x, a.z, b.x, b.z, 1)) return
  if (guardCovers(foe, a.x, a.z)) {
    const e = guardBlow(foe, s.damage)
    foe.hp = Math.max(0, foe.hp - s.damage * e.take)
    if (e.guard === 'parry') f.stun = Math.max(f.stun, BENDING.guard.parried)
    if (e.stagger) foe.stun = Math.max(foe.stun, BENDING.guard.broken)
    return
  }
  foe.hp = Math.max(0, foe.hp - s.damage)
  foe.kx += Math.sin(a.yaw) * s.knock
  foe.kz += Math.cos(a.yaw) * s.knock
  sim.punches.push({ t: sim.time, by: i, damage: s.damage })
}

/** Seconds of ice left, for a brain that waits before it breaks out. */
export const iceShare = (f: BendFighter): number => f.state.frozen / BENDING.held.freeze

/** How far a move reaches (m), for choosing one. */
export const REACH: Record<BendMoveId, number> = {
  splitstone: 1.3 + SHAPE.half.stop, 'stone-wall': SHAPE.wall.off + 0.6, 'slab-shot': SHAPE.slab.range, 'rock-gauntlets': SHAPE.uppercut.ahead + SHAPE.uppercut.r + SHAPE.uppercut.step,
  'earth-block': SHAPE.face.off + SHAPE.face.run, 'mountain-spikes': 10.5, 'stone-ride': 12, dodge: 0, 'seismic-slam': SLAM.wave.off + SLAM.wave.range, 'stone-kick': SHAPE.kick.ahead + SHAPE.kick.r + SHAPE.kick.step, 'water-spout': SHAPE.spout.far,
  'water-jet': SHAPE.jet.range, 'ice-wall': 0, 'ice-spikes': SHAPE.iceline.off + SHAPE.iceline.range, 'tidal-rush': SHAPE.tide.off + SHAPE.tide.range, 'break-free': SHAPE.free.r,
  ...(Object.fromEntries(Object.entries(FIRE_AIR).map(([id, m]) => [id, m.use?.reach[1] ?? 0])) as Record<FireAirId, number>),
  ...(Object.fromEntries(Object.entries(SIGNATURES).map(([id, m]) => [id, m.use.reach[1]])) as Record<SignatureId, number>),
  'water-wall': 0, 'water-whip': SHAPE.whip.range, 'frost-nova': 0.7 + SHAPE.nova.far, 'ice-prison': SHAPE.cage.far,
}

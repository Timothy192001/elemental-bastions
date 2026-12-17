// Runs the element techniques (MASTER_PLAN 8.5): times each move to its karate clip, flies the shots,
// finds who they hit and makes the particles, lights, marks and sounds. The numbers are in
// techniques.ts, the shapes in technique-visuals.ts; game.ts owns the fighters and passes a small host
// (hits, foes, structures) so this file never reaches into the game's state.
import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import type { FxBus } from './fx.ts'
import type { FireVisuals } from './fire-visuals.ts'
import type { WaterVisuals } from './water-visuals.ts'
import type { EarthVisuals } from './earth-visuals.ts'
import type { AirVisuals } from './air-visuals.ts'
import type { AudioBus } from './audio.ts'
import { ELEMENT_SFX } from './element-sfx.ts'
import { EARTH } from './earth-fx.ts'
import { heightAt, inMoat } from './terrain.ts'
import { turnToward } from './signature.ts'
import {
  TECH, aimAt, blastShare, fanYaws, geyserLevel, inBand, lobUp, quakeClear, slabRise, slabSinkAt, sweptHit, volleyBall, wheelSize, wheelSpin, type TechId,
} from './techniques.ts'
import { TechniqueVisuals, type DaggerView, type SlabView } from './technique-visuals.ts'

export interface TechUnit {
  id: number
  faction: ElementId
  x: number
  z: number
  yaw: number
  radius: number
  alive: boolean
  mv: { y: number }
}

export interface TechHitOpts {
  knock?: number
  burn?: number
  slow?: number
  /** where the blow came from (for the guard and the push); the caster when left out */
  from?: { x: number; z: number } | null
  unblockable?: boolean
  /** combat-depth 18: one of Water's ice moves (Chills instead of Soaks) */
  ice?: boolean
}

export interface TechHost {
  units(): readonly TechUnit[]
  foe(a: ElementId, b: ElementId): boolean
  hit(victim: TechUnit, caster: TechUnit, damage: number, o: TechHitOpts): void
  /** Damage enemy structures (walls, towers, gates) touching the circle; true if any was struck. */
  hitStructures(caster: TechUnit, x: number, z: number, r: number, damage: number): boolean
  launch(victim: TechUnit, speed: number): void
  shake(x: number, z: number, strength: number): void
  /** far from the camera: skip the looks */
  far(x: number, z: number): boolean
  pressGrass(x: number, z: number, k: number): void
  /**
   * Tim 13 Dec: call right after `hit` on the one a shot struck. If that blow met a block or parry, the shot glances
   * off the guard: `obj` (its look, or null) is taken over and `done(obj)` called when the glance ends; true then,
   * and the caller skips its burst. (velocity in m/s)
   */
  glance?(obj: THREE.Object3D | null, el: ElementId, x: number, y: number, z: number, vx: number, vz: number,
    victim: { x: number; z: number }, done?: (o: THREE.Object3D) => void): boolean
}

export interface TechFx {
  fx: FxBus
  smoke: FxBus
  fire: FireVisuals
  water: WaterVisuals
  earth: EarthVisuals
  air: AirVisuals
  audio: AudioBus
}

import { blast, setAftermath } from './impact-visuals.ts'
import { Aftermath } from './aftermath.ts'
import { constructOn, lingerK, remainsLife, wide } from './construct-look.ts'
import { AIR_MARKS } from './air-fx.ts'
import { REMAINS, marksRow, within } from './remains.ts'

const rnd = (a: number): number => (Math.random() - 0.5) * 2 * a
const HAND_Y = 1.35

interface Wheel { obj: THREE.Object3D | null; c: TechUnit; x: number; z: number; dx: number; dz: number; went: number; hit: Set<number>; light: { light?: number }; marked: number }
interface Ball { obj: THREE.Object3D | null; c: TechUnit; x: number; y: number; z: number; yaw: number; went: number; target: TechUnit | null; light: { light?: number } }
interface Dagger extends DaggerView { c: TechUnit; vx: number; vy: number; vz: number; went: number; wait: number }
interface Geyser { obj: THREE.Object3D | null; c: TechUnit; x: number; z: number; t: number; burst: boolean }
interface Boulder { obj: THREE.Object3D | null; c: TechUnit; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; flying: boolean; spin: number; ax: number; az: number }
interface Quake { c: TechUnit; x: number; z: number; dx: number; dz: number; went: number; laid: number; hit: Set<number> }
interface Slab extends SlabView { t: number; stump: boolean }
interface Blade { obj: THREE.Object3D | null; c: TechUnit; x: number; y: number; z: number; dx: number; dz: number; went: number; hit: Set<number>; marked?: number }
interface Cannon { obj: THREE.Object3D | null; c: TechUnit; x: number; y: number; z: number; dx: number; dz: number; went: number }
interface Pending { at: number; fn: () => void }

export class TechniqueRunner {
  readonly vis: TechniqueVisuals
  private time = 0
  private pending: Pending[] = []
  private wheels: Wheel[] = []
  private balls: Ball[] = []
  private daggers: Dagger[] = []
  private geysers: Geyser[] = []
  private boulders: Boulder[] = []
  private quakes: Quake[] = []
  private slabs: Slab[] = []
  private blades: Blade[] = []
  private cannons: Cannon[] = []
  /** counts for the test hook */
  readonly made: Record<TechId, number> = { wheel: 0, volley: 0, daggers: 0, geyser: 0, boulder: 0, quake: 0, blade: 0, cannon: 0 }
  hits = 0

  constructor(scene: THREE.Scene, private readonly host: TechHost, private readonly f: TechFx) {
    this.vis = new TechniqueVisuals(scene)
    this.after = new Aftermath(scene, f)
    setAftermath(this.after)
  }
  /** what blasts leave behind (aftermath.ts) */
  readonly after: Aftermath

  /**
   * How many techniques are under way (waiting to go off, flying, rising or running): bots hold theirs
   * back past `BOT_TECH.live` so a big battle stays light.
   */
  live(): number {
    return this.pending.length + this.wheels.length + Math.ceil(this.balls.length / TECH.volley.shots) +
      Math.ceil(this.daggers.length / TECH.daggers.count) + this.geysers.length + this.boulders.length + this.quakes.length +
      this.blades.length + this.cannons.length
  }

  /** Something still flying or about to go off (the test hook). */
  info(): Record<string, number> {
    return {
      pending: this.pending.length, wheels: this.wheels.length, balls: this.balls.length, daggers: this.daggers.length,
      geysers: this.geysers.length, boulders: this.boulders.length, quakes: this.quakes.length, slabs: this.slabs.length,
      blades: this.blades.length, cannons: this.cannons.length, hits: this.hits,
    }
  }

  clear(): void {
    this.after.clear()
    this.pending = []
    this.wheels = []
    this.balls = []
    this.daggers = []
    this.geysers = []
    this.boulders = []
    this.quakes = []
    this.slabs = []
    this.blades = []
    this.cannons = []
    this.vis.clear()
  }

  /** Start technique `id` for `c` facing `yaw`. The clip is started by game.ts; this times the move. */
  start(c: TechUnit, id: TechId, yaw: number): void {
    this.made[id]++
    const lead = TECH.lead[id]
    const later = (dt: number, fn: () => void): void => {
      this.pending.push({ at: this.time + dt, fn })
    }
    const g = heightAt(c.x, c.z)
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const a = this.f.audio
    const at = { x: c.x, y: g + 1, z: c.z }
    switch (id) {
      case 'wheel':
        a.elementCues(ELEMENT_SFX.fire.back.cast, 0.6)
        later(lead, () => this.launchWheel(c, yaw))
        break
      case 'volley': {
        const V = TECH.volley
        for (let i = 0; i < V.shots; i++) later(lead + i * V.every, () => this.launchBall(c, i))
        break
      }
      case 'daggers':
        a.elementCues(ELEMENT_SFX.water.air.cast, 0.8)
        this.f.water.gather(c.x + fx * 0.5, g + c.mv.y + HAND_Y, c.z + fz * 0.5, lead)
        later(lead, () => this.launchDaggers(c, yaw))
        break
      case 'geyser':
        a.elementCues(ELEMENT_SFX.water.neutral.cast, 1)
        later(lead * 0.6, () => this.startGeyser(c, yaw))
        break
      case 'boulder': {
        const B = TECH.boulder
        later(B.liftAt, () => this.liftBoulder(c, yaw))
        break
      }
      case 'quake':
        a.elementCues(ELEMENT_SFX.earth.back.cast, 0.7, at)
        later(lead, () => this.startQuake(c, yaw))
        break
      case 'blade':
        later(lead, () => this.launchBlade(c, yaw))
        break
      case 'cannon':
        this.f.air.ripple(c.x + fx * 0.4, g + c.mv.y + 1.1, c.z + fz * 0.4, 'gust', 0.4)
        later(lead, () => this.launchCannon(c, yaw))
        break
    }
  }

  update(dt: number): void {
    this.time += dt
    this.after.update(dt)
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i]
      if (this.time < p.at) continue
      this.pending.splice(i, 1)
      p.fn()
    }
    this.stepWheels(dt)
    this.stepBalls(dt)
    this.stepDaggers(dt)
    this.stepGeysers(dt)
    this.stepBoulders(dt)
    this.stepQuakes(dt)
    this.stepBlades(dt)
    this.stepCannons(dt)
    this.vis.update(this.time)
  }

  // ---------------- helpers ----------------

  private foes(c: TechUnit): TechUnit[] {
    return this.host.units().filter((o) => o.alive && this.host.foe(o.faction, c.faction))
  }

  private hand(c: TechUnit, side: number, out = 0.55): { x: number; y: number; z: number } {
    const fx = Math.sin(c.yaw)
    const fz = Math.cos(c.yaw)
    return { x: c.x + fx * out - fz * side * 0.22, y: heightAt(c.x, c.z) + c.mv.y + HAND_Y, z: c.z + fz * out + fx * side * 0.22 }
  }

  /** A foe whose body (radius, about 0 to 2 m above its feet) the shot's step a→b at height y touches. */
  private touched(c: TechUnit, ax: number, az: number, bx: number, bz: number, y: number, r: number, skip?: Set<number>): TechUnit | null {
    // the cheap flat test first: with 100 a side most units are nowhere near the shot, and the ground
    // height under each one is the costly part (same hits, same order as before)
    for (const o of this.host.units()) {
      if (!o.alive || skip?.has(o.id)) continue
      if (!sweptHit(ax, az, bx, bz, o.x, o.z, r + o.radius)) continue
      if (!this.host.foe(o.faction, c.faction)) continue
      const feet = heightAt(o.x, o.z) + o.mv.y
      if (y < feet - r - 0.2 || y > feet + 2.1 + r) continue
      return o
    }
    return null
  }

  private hit(o: TechUnit, c: TechUnit, damage: number, opts: TechHitOpts): void {
    this.hits++
    this.host.hit(o, c, damage, opts)
  }

  // ---------------- Fire Wheel ----------------

  private launchWheel(c: TechUnit, yaw: number): void {
    if (!c.alive) return
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    // (a wheel grown by the duel look starts that much further out, so its back rim stays clear of the body)
    const out = 1.2 + (wheelSize().radius - TECH.wheel.radius)
    const x = c.x + fx * out
    const z = c.z + fz * out
    const g = heightAt(x, z)
    this.wheels.push({ obj: this.vis.take('wheel'), c, x, z, dx: fx, dz: fz, went: 0, hit: new Set(), light: {}, marked: 0 })
    this.f.fire.flash(x, g + 1, z, 1)
    this.f.fire.scorchAt(x, z, 1.2)
    blast('fire', x, g + 1, z, 0.8)
    this.f.audio.elementCues(ELEMENT_SFX.fire.back.cast, 1.1, { x, y: g, z })
    this.host.shake(x, z, 0.2)
    for (let i = 0; i < this.f.fire.count(18); i++) this.f.fx.spark(x, g + 0.1, z, rnd(4), 2 + Math.random() * 4, rnd(4), g)
  }

  private stepWheels(dt: number): void {
    const W = TECH.wheel
    for (let i = this.wheels.length - 1; i >= 0; i--) {
      const w = this.wheels[i]
      const step = W.speed * dt
      const ox = w.x
      const oz = w.z
      w.x += w.dx * step
      w.z += w.dz * step
      w.went += step
      const g = heightAt(w.x, w.z)
      // a one-on-one: a 4 m wheel, and its hit grows with it (techniques.ts wheelSize)
      const ws = wheelSize()
      const cy = g + ws.radius
      const fade = Math.min(1, (W.range - w.went) / 2.5)
      // dies in water
      const drowned = inMoat(w.x, w.z, 1)
      if (w.obj) {
        this.vis.wheel(w.obj, w.x, cy, w.z, Math.atan2(w.dx, w.dz), wheelSpin(w.went), Math.max(0, fade))
        w.obj.scale.setScalar(ws.radius / W.radius)
      }
      // hits: everyone it rolls through, once; the wheel keeps going
      const o = this.touched(w.c, ox, oz, w.x, w.z, cy, ws.hit, w.hit)
      if (o) {
        w.hit.add(o.id)
        this.hit(o, w.c, W.damage, { knock: W.knock, burn: W.burn, from: { x: ox - w.dx, z: oz - w.dz } })
        this.burst(o.x, heightAt(o.x, o.z) + o.mv.y + 1, o.z, 0.8)
      }
      if (this.host.hitStructures(w.c, w.x, w.z, ws.hit, W.damage)) w.went = W.range
      if (!this.host.far(w.x, w.z)) {
        // flames thrown off the rim (fastest at the top, as a rolling wheel's rim is), sparks scraping
        // the ground under it, a trail of burnt grass, smoke and the light it carries
        const rx = w.dx
        const rz = w.dz
        const n = this.f.fire.count(W.flames * dt * 20)
        const spin = wheelSpin(w.went)
        for (let k = 0; k < n; k++) {
          const a = spin + Math.random() * Math.PI * 2
          const ca = Math.cos(a)
          const sa = Math.sin(a)
          const px = w.x + rx * ca * ws.radius
          const py = cy + sa * ws.radius
          const pz = w.z + rz * ca * ws.radius
          // rim velocity of a rolling wheel: tangent × speed, plus the wheel's own speed
          const tv = W.speed * 0.35
          this.f.fx.flame(px + rnd(0.15), py, pz + rnd(0.15), -rx * sa * tv + w.dx * W.speed * 0.4 + rnd(0.6), ca * tv * 0.5 + 1.4, -rz * sa * tv + w.dz * W.speed * 0.4 + rnd(0.6), 0.22 + Math.random() * 0.18, 8 + Math.random() * 9, Math.random() * 0.1)
        }
        if (Math.random() < 30 * dt) this.f.fx.spark(w.x, g + 0.05, w.z, -w.dx * 3 + rnd(2), 1 + Math.random() * 2.5, -w.dz * 3 + rnd(2), g)
        if (Math.random() < 9 * dt) this.f.smoke.smoke(w.x - w.dx * 1.2, cy + 0.4, w.z - w.dz * 1.2, rnd(0.5), 1.2, rnd(0.5), 1.4, 22 + Math.random() * 10, 0.4)
        if (Math.random() < 6 * dt) this.f.fx.emberFall(w.x, cy + 0.5, w.z, rnd(1.5), 1.5, rnd(1.5), g)
        this.f.fire.carry(w.light, w.x, cy, w.z)
        this.f.fire.heat(w.x, cy, w.z, 1.6, 2)
      }
      // a one-on-one: one long burnt track every 2 m (9 marks, not 17 blotches: they stay 52 s and must fit the pool)
      const every = constructOn() ? 2 : 1
      while (w.marked + every <= w.went) {
        w.marked += every
        const mx = w.x - w.dx * (w.went - w.marked)
        const mz = w.z - w.dz * (w.went - w.marked)
        if (every > 1) this.f.fire.scorchLine(mx - w.dx, mz - w.dz, 1.3, 2.6, Math.atan2(w.dx, w.dz))
        else this.f.fire.scorchAt(mx, mz, 0.55 + Math.random() * 0.25)
        this.host.pressGrass(mx, mz, 0.8)
      }
      if (w.went >= W.range || drowned) {
        if (drowned) this.f.smoke.mist(w.x, g + 0.5, w.z, 0, 1.5, 0, 1.5, 40)
        else {
          this.burst(w.x, cy, w.z, 0.9)
          // a one-on-one: fire stands where the wheel breaks (fire-visuals.ts pillar; nothing in other modes)
          this.f.fire.pillar(w.x, w.z, 0.9 * 1.7)
        }
        this.f.audio.elementCues(drowned ? [{ cue: 'sizzle', size: 1 }] : ELEMENT_SFX.fire.neutral.land ?? [], 0.8, { x: w.x, y: g, z: w.z })
        this.vis.give(w.obj)
        this.wheels.splice(i, 1)
      }
    }
  }

  /** A burst of flame and smoke (a fireball or wheel breaking). */
  private burst(x: number, y: number, z: number, size: number): void {
    const g = heightAt(x, z)
    for (let i = 0; i < this.f.fire.count(26 * size); i++) {
      const a = Math.random() * Math.PI * 2
      const s = 2 + Math.random() * 5 * size
      this.f.fx.flame(x, y, z, Math.cos(a) * s, Math.random() * 4, Math.sin(a) * s, 0.3 + Math.random() * 0.25, 14 + Math.random() * 14 * size, 0)
    }
    for (let i = 0; i < this.f.fire.count(10 * size); i++) this.f.fx.spark(x, y, z, rnd(6), 2 + Math.random() * 5, rnd(6), g)
    for (let i = 0; i < this.f.fire.count(4 * size); i++) this.f.smoke.smoke(x + rnd(0.5), y, z + rnd(0.5), rnd(1), 1 + Math.random(), rnd(1), 1.4, 20 + Math.random() * 14 * size, 0.35)
    this.f.fire.flash(x, y, z, 1.2 * size)
    blast('fire', x, y, z, size * 1.7)
    if (y - g < 1.4) this.f.fire.scorchAt(x, z, 0.7 * size)
  }

  // ---------------- Fire Volley ----------------

  private launchBall(c: TechUnit, i: number): void {
    if (!c.alive) return
    const V = TECH.volley
    const side = i % 2 === 0 ? -1 : 1 // right fist first
    const h = this.hand(c, side, 0.7)
    const fx = Math.sin(c.yaw)
    const fz = Math.cos(c.yaw)
    const foes = this.foes(c)
    const k = aimAt(fx, fz, foes.map((o) => ({ dx: o.x - c.x, dz: o.z - c.z })), V.range, 0.6)
    // a little spread so five fists do not stack into one line
    const yaw = c.yaw + (i - 2) * 0.035
    this.balls.push({ obj: this.vis.take('ball'), c, x: h.x, y: h.y, z: h.z, yaw, went: 0, target: k >= 0 ? foes[k] : null, light: {} })
    this.f.audio.elementCues(ELEMENT_SFX.fire.neutral.cast, 0.55)
    for (let n = 0; n < this.f.fire.count(8); n++) this.f.fx.flame(h.x, h.y, h.z, fx * 4 + rnd(1.5), rnd(1), fz * 4 + rnd(1.5), 0.15, 10 + Math.random() * 8, 0)
  }

  private stepBalls(dt: number): void {
    const V = TECH.volley
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]
      const t = b.target?.alive ? b.target : null
      if (t) b.yaw = turnToward(b.yaw, Math.atan2(t.x - b.x, t.z - b.z), V.turn * dt)
      const dx = Math.sin(b.yaw)
      const dz = Math.cos(b.yaw)
      const ox = b.x
      const oz = b.z
      const step = V.speed * dt
      b.x += dx * step
      b.z += dz * step
      // ease toward the target's chest height
      if (t) b.y += (heightAt(t.x, t.z) + t.mv.y + 1.1 - b.y) * Math.min(1, dt * 3)
      b.went += step
      // a one-on-one: a bigger ball, and the same number is its hit (techniques.ts volleyBall)
      const vb = volleyBall()
      if (b.obj) {
        b.obj.position.set(b.x, b.y, b.z)
        b.obj.scale.setScalar(vb.scale)
      }
      const g = heightAt(b.x, b.z)
      if (!this.host.far(b.x, b.z)) {
        for (let k = 0; k < this.f.fire.count(3); k++) {
          this.f.fx.flame(b.x + rnd(0.1), b.y + rnd(0.1), b.z + rnd(0.1), -dx * 3 + rnd(0.8), rnd(0.8) + 0.5, -dz * 3 + rnd(0.8), 0.22 + Math.random() * 0.12, 12 + Math.random() * 10, 0)
        }
        if (Math.random() < 10 * dt) this.f.smoke.smoke(b.x, b.y, b.z, -dx, 0.5, -dz, 0.9, 10 + Math.random() * 6, 0.35)
        this.f.fire.carry(b.light, b.x, b.y, b.z)
      }
      const o = this.touched(b.c, ox, oz, b.x, b.z, b.y, vb.hit)
      const wall = this.host.hitStructures(b.c, b.x, b.z, vb.hit, V.damage)
      const grounded = b.y <= g + 0.1
      if (o || wall || grounded || b.went >= V.range) {
        if (o) {
          this.hit(o, b.c, V.damage, { burn: V.burn, knock: 3, from: { x: ox - dx, z: oz - dz } })
          // blocked: it glances off the guard (Tim 13 Dec)
          const obj = b.obj
          if (this.host.glance?.(obj, 'fire', b.x, b.y, b.z, dx * V.speed, dz * V.speed, o, () => this.vis.give(obj))) {
            this.balls.splice(i, 1)
            continue
          }
        }
        // splash: a little burn to anyone else right beside it
        for (const s of this.foes(b.c)) {
          if (s === o) continue
          if (Math.hypot(s.x - b.x, s.z - b.z) < V.splash + s.radius && Math.abs(heightAt(s.x, s.z) + s.mv.y + 1 - b.y) < 1.6) {
            this.hit(s, b.c, V.damage * 0.4, { burn: V.burn * 0.5, knock: 1.5, from: { x: b.x, z: b.z } })
          }
        }
        this.burst(b.x, b.y, b.z, 0.55)
        this.f.audio.elementCues(ELEMENT_SFX.fire.neutral.land ?? [], 0.5, { x: b.x, y: b.y, z: b.z })
        this.vis.give(b.obj)
        this.balls.splice(i, 1)
      }
    }
  }

  // ---------------- Ice Daggers ----------------

  private launchDaggers(c: TechUnit, yaw: number): void {
    if (!c.alive) return
    const D = TECH.daggers
    const h = this.hand(c, 0, 0.7)
    // the arms sweep right to left, so the daggers leave from right to left a moment apart
    const yaws = fanYaws(yaw, D.count, D.fan)
    yaws.forEach((y, i) => {
      const sx = Math.sin(y)
      const sz = Math.cos(y)
      const wait = (D.count - 1 - i) * 0.028
      this.daggers.push({ c, x: h.x + sx * 0.3, y: h.y + rnd(0.08), z: h.z + sz * 0.3, yaw: y, pitch: 0.02, vx: sx * D.speed, vy: 0.6, vz: sz * D.speed, went: 0, wait })
    })
    this.f.audio.elementCues([{ cue: 'crack', size: 0.9 }, { cue: 'hiss', size: 0.6, delay: 0.02 }])
    for (let i = 0; i < this.f.water.count(14); i++) {
      const y = yaw + rnd(D.fan / 2)
      this.f.fx.glint(h.x, h.y, h.z, Math.sin(y) * 6, rnd(1), Math.cos(y) * 6, 0.35, 8 + Math.random() * 6)
    }
    for (let i = 0; i < this.f.water.count(8); i++) this.f.smoke.mist(h.x, h.y, h.z, Math.sin(yaw) * 2 + rnd(1), 0.2, Math.cos(yaw) * 2 + rnd(1), 0.9, 16)
  }

  private stepDaggers(dt: number): void {
    const D = TECH.daggers
    for (let i = this.daggers.length - 1; i >= 0; i--) {
      const d = this.daggers[i]
      if (d.wait > 0) {
        d.wait -= dt
        continue
      }
      const ox = d.x
      const oz = d.z
      d.vy -= D.gravity * dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      d.z += d.vz * dt
      d.went += D.speed * dt
      d.pitch = Math.atan2(d.vy, D.speed)
      const g = heightAt(d.x, d.z)
      if (!this.host.far(d.x, d.z) && Math.random() < 14 * dt) this.f.smoke.mist(d.x, d.y, d.z, rnd(0.3), 0, rnd(0.3), 0.5, 8)
      const o = this.touched(d.c, ox, oz, d.x, d.z, d.y, D.hit)
      const wall = this.host.hitStructures(d.c, d.x, d.z, D.hit, D.damage)
      if (o || wall || d.y <= g + 0.05 || d.went >= D.range) {
        if (o) {
          this.hit(o, d.c, D.damage, { slow: D.slow, knock: 2, from: { x: ox - d.vx * 0.05, z: oz - d.vz * 0.05 }, ice: true }) // combat-depth 18
          // blocked: it skitters off the guard as a trail of ice (the daggers are one instanced mesh)
          if (this.host.glance?.(null, 'water', d.x, d.y, d.z, d.vx, d.vz, o)) {
            this.f.water.shatter(d.x, d.y, d.z, 0.25, g)
            this.f.audio.elementCues([{ cue: 'shatter', size: 0.35 }], 1, { x: d.x, y: d.y, z: d.z })
            this.daggers.splice(i, 1)
            continue
          }
        }
        const y = Math.max(d.y, g + 0.05)
        // a one-on-one: a dagger that misses stays stuck in the ground where it came down (remains.ts)
        if (!o && !wall && d.y <= g + 0.05) this.f.water.stuckDagger(d.x, d.z, d.yaw)
        this.f.water.shatter(d.x, y, d.z, o ? 0.5 : 0.3, g)
        if (o || wall) blast('water', d.x, y, d.z, 0.5)
        if (o || wall) this.f.audio.elementCues([{ cue: 'shatter', size: 0.5 }], 1, { x: d.x, y, z: d.z })
        this.daggers.splice(i, 1)
      }
    }
    this.vis.setDaggers(this.daggers.filter((d) => d.wait <= 0))
  }

  // ---------------- Geyser ----------------

  private startGeyser(c: TechUnit, yaw: number): void {
    if (!c.alive) return
    const G = TECH.geyser
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const foes = this.foes(c)
    const k = aimAt(fx, fz, foes.map((o) => ({ dx: o.x - c.x, dz: o.z - c.z })), G.range, G.seek)
    const x = k >= 0 ? foes[k].x : c.x + fx * G.range * 0.6
    const z = k >= 0 ? foes[k].z : c.z + fz * G.range * 0.6
    this.geysers.push({ obj: null, c, x, z, t: 0, burst: false })
    this.f.audio.elementCues([{ cue: 'pull', size: 0.9 }], 1, { x, y: heightAt(x, z), z })
  }

  private stepGeysers(dt: number): void {
    const G = TECH.geyser
    for (let i = this.geysers.length - 1; i >= 0; i--) {
      const s = this.geysers[i]
      s.t += dt
      const g = heightAt(s.x, s.z)
      const lv = geyserLevel(s.t)
      if (lv < 0) {
        this.vis.give(s.obj)
        this.geysers.splice(i, 1)
        continue
      }
      const near = !this.host.far(s.x, s.z)
      if (s.t < G.warn) {
        // the warning: the ground darkens with water welling up, bubbling and hissing
        if (near && Math.random() < 30 * dt) {
          const a = Math.random() * Math.PI * 2
          const r = Math.random() * G.radius * 0.8
          this.f.fx.droplet(s.x + Math.sin(a) * r, g + 0.05, s.z + Math.cos(a) * r, rnd(0.6), 1 + Math.random() * 2, rnd(0.6), g, 3 + Math.random() * 2, 0.6)
        }
        if (near && Math.random() < 6 * dt) this.f.water.wetAt(s.x + rnd(1), s.z + rnd(1), 1.4)
        if (near && Math.random() < 8 * dt) this.f.smoke.mist(s.x + rnd(1), g + 0.2, s.z + rnd(1), 0, 0.6, 0, 0.8, 14)
        continue
      }
      if (!s.burst) {
        s.burst = true
        s.obj = this.vis.take('geyser')
        // the blast: everyone on top is thrown into the air and soaked
        for (const o of this.foes(s.c)) {
          if (Math.hypot(o.x - s.x, o.z - s.z) > G.radius + o.radius) continue
          this.hit(o, s.c, G.damage, { knock: 2, slow: 1, from: { x: s.x, z: s.z }, unblockable: true })
          if (o.alive) this.host.launch(o, G.launch)
        }
        this.host.hitStructures(s.c, s.x, s.z, G.radius, G.damage)
        this.f.water.splash(s.x, g + 0.4, s.z, 1.6, g, true)
        this.f.water.wetAt(s.x, s.z, G.radius * 2.4)
        // a one-on-one: the spray freezes into a ring of tall crystals on the hit circle, open toward the caster;
        // they stand 6-10 s, then shatter down to stubs (remains.ts)
        this.f.water.iceRing(s.x, s.z, G.radius, 6, Math.atan2(s.c.x - s.x, s.c.z - s.z))
        blast('water', s.x, g + 1, s.z, 1.9)
        this.f.audio.elementCues([{ cue: 'splash', size: 1.6 }, { cue: 'hiss', size: 1, delay: 0.03 }], 1, { x: s.x, y: g, z: s.z })
        this.host.shake(s.x, s.z, 0.3)
      }
      const h = lv * G.height
      if (s.obj) this.vis.geyser(s.obj, s.x, g - 0.2, s.z, h, this.time)
      if (near && lv > 0.2) {
        // spray boiling off the crown, falling back as rain round the foot; mist rolling out
        const top = g + h
        for (let k = 0; k < this.f.water.count(70 * dt + 0.5); k++) {
          const a = Math.random() * Math.PI * 2
          const sp = 1.5 + Math.random() * 3.5
          this.f.fx.droplet(s.x + Math.sin(a) * 0.6, top, s.z + Math.cos(a) * 0.6, Math.sin(a) * sp, 1 + Math.random() * 4, Math.cos(a) * sp, g)
        }
        if (Math.random() < 30 * dt) this.f.fx.spray(s.x + rnd(0.6), top - 0.3, s.z + rnd(0.6), rnd(2), 2 + Math.random() * 2, rnd(2), 0.5, 16 + Math.random() * 12)
        if (Math.random() < 10 * dt) {
          const a = Math.random() * Math.PI * 2
          this.f.smoke.mist(s.x + Math.sin(a) * 1.2, g + 0.3, s.z + Math.cos(a) * 1.2, Math.sin(a) * 1.5, 0.3, Math.cos(a) * 1.5, 1.6, 30)
        }
      }
      // anyone walking into the standing column is pushed up again
      if (lv > 0.8) {
        for (const o of this.foes(s.c)) {
          if (Math.hypot(o.x - s.x, o.z - s.z) < 1.1 + o.radius && o.mv.y < 1) this.host.launch(o, G.launch * 0.5)
        }
      }
    }
  }

  // ---------------- Boulder Toss ----------------

  private liftBoulder(c: TechUnit, yaw: number): void {
    if (!c.alive) return
    const B = TECH.boulder
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const x = c.x + fx * 1.5
    const z = c.z + fz * 1.5
    const g = heightAt(x, z)
    // the aim: the foe in front, else a spot ahead
    const foes = this.foes(c)
    const k = aimAt(fx, fz, foes.map((o) => ({ dx: o.x - c.x, dz: o.z - c.z })), B.range, 0.75)
    const ax = k >= 0 ? foes[k].x : c.x + fx * B.range * 0.7
    const az = k >= 0 ? foes[k].z : c.z + fz * B.range * 0.7
    this.boulders.push({ obj: this.vis.take('boulder'), c, x, y: g - B.size, z, vx: 0, vy: 0, vz: 0, t: 0, flying: false, spin: 0, ax, az })
    // the ground tears open where it comes up
    this.f.earth.crater(x, z, 1.4)
    this.f.earth.chunksAt(x, g + 0.1, z, 6, 0.14, 2, 4)
    this.f.earth.dustBurst(x, z, EARTH.dust.small, 0.8, 0.8)
    blast('earth', x, g, z, 0.7)
    this.f.audio.elementCues(ELEMENT_SFX.earth.neutral.cast, 1, { x, y: g, z })
    this.host.shake(x, z, 0.15)
  }

  private stepBoulders(dt: number): void {
    const B = TECH.boulder
    const riseTime = TECH.lead.boulder - B.liftAt
    for (let i = this.boulders.length - 1; i >= 0; i--) {
      const b = this.boulders[i]
      b.t += dt
      if (!b.flying) {
        // rising out of the ground to chest height in front of the caster, crumbling dirt
        const c = b.c
        const fx = Math.sin(c.yaw)
        const fz = Math.cos(c.yaw)
        const u = Math.min(1, b.t / riseTime)
        const e = 1 - (1 - u) * (1 - u)
        const g0 = heightAt(b.x, b.z)
        const tx = c.x + fx * (1.5 - e * 0.3)
        const tz = c.z + fz * (1.5 - e * 0.3)
        b.x += (tx - b.x) * Math.min(1, dt * 8)
        b.z += (tz - b.z) * Math.min(1, dt * 8)
        b.y = g0 - B.size + e * (B.size + 1.6 + c.mv.y)
        b.spin += dt * 0.6
        if (!this.host.far(b.x, b.z) && Math.random() < 20 * dt) {
          this.f.smoke.grit(b.x + rnd(B.size), b.y - B.size * 0.5, b.z + rnd(B.size), rnd(0.5), -0.5, rnd(0.5), g0)
        }
        if (b.t >= riseTime) {
          if (!c.alive) {
            b.flying = true
            b.vx = b.vz = 0
          } else {
            // the heave: aimed at the target's current spot, a lob that comes down on it
            const dx = b.ax - b.x
            const dz = b.az - b.z
            const d = Math.max(2, Math.min(B.range, Math.hypot(dx, dz)))
            const dirX = dx / (Math.hypot(dx, dz) || 1)
            const dirZ = dz / (Math.hypot(dx, dz) || 1)
            b.vx = dirX * B.speed
            b.vz = dirZ * B.speed
            b.vy = lobUp(d, heightAt(b.x + dirX * d, b.z + dirZ * d) + 0.9 - b.y, B.speed, B.gravity)
            b.flying = true
            this.f.audio.elementCues(ELEMENT_SFX.earth.forward.fly ?? [], 0.8)
            this.f.air.ripple(b.x, b.y, b.z, 'gust', 0.4)
          }
        }
      } else {
        const ox = b.x
        const oz = b.z
        b.vy -= B.gravity * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.z += b.vz * dt
        b.spin += dt * 7
        if (!this.host.far(b.x, b.z) && Math.random() < 20 * dt) this.f.smoke.grit(b.x, b.y, b.z, rnd(1), -1, rnd(1), heightAt(b.x, b.z))
        const g = heightAt(b.x, b.z)
        const o = this.touched(b.c, ox, oz, b.x, b.z, b.y, B.size)
        const wall = this.host.hitStructures(b.c, b.x, b.z, B.size, B.damage)
        if (o || wall || b.y - B.size * 0.6 <= g) {
          if (o && !wall) {
            // the one it struck first: a guard turns the boulder aside and it rolls off (Tim 13 Dec)
            this.hit(o, b.c, B.damage, { knock: B.knock, from: { x: b.x - b.vx * 0.05, z: b.z - b.vz * 0.05 } })
            const obj = b.obj
            if (this.host.glance?.(obj, 'earth', b.x, b.y, b.z, b.vx, b.vz, o, () => this.vis.give(obj))) {
              this.boulders.splice(i, 1)
              continue
            }
          }
          this.smash(b, o, !!o && !wall)
          this.vis.give(b.obj)
          this.boulders.splice(i, 1)
          continue
        }
      }
      if (b.obj) {
        b.obj.position.set(b.x, b.y, b.z)
        b.obj.rotation.set(b.spin, b.spin * 0.6, 0)
      }
    }
  }

  private smash(b: Boulder, direct: TechUnit | null, struckAlready = false): void {
    const B = TECH.boulder
    const g = heightAt(b.x, b.z)
    for (const o of this.foes(b.c)) {
      if (struckAlready && o === direct) continue
      const d = Math.hypot(o.x - b.x, o.z - b.z)
      const k = o === direct ? 1 : blastShare(d - o.radius, B.blast)
      if (k <= 0 || Math.abs(heightAt(o.x, o.z) + o.mv.y - g) > 2.5) continue
      this.hit(o, b.c, B.damage * k, { knock: B.knock * k, from: { x: b.x - b.vx * 0.05, z: b.z - b.vz * 0.05 } })
    }
    this.host.hitStructures(b.c, b.x, b.z, B.blast * 0.5, B.damage * 0.6)
    this.f.earth.crater(b.x, b.z, 2.2)
    // a one-on-one: bigger pieces, and up to 8 of them stay where they land (remains.ts)
    if (constructOn()) this.f.earth.chunksAt(b.x, Math.max(b.y, g + 0.3), b.z, 12, 0.4, 5, 6, b.vx * 0.04, b.vz * 0.04, 8)
    else this.f.earth.chunksAt(b.x, Math.max(b.y, g + 0.3), b.z, 12, 0.22, 5, 6, b.vx * 0.04, b.vz * 0.04)
    this.f.earth.dustBurst(b.x, b.z, EARTH.dust.big, 1.4, 1.3)
    this.f.earth.grit(b.x, g + 0.3, b.z, 14, 4.5, 5)
    blast('earth', b.x, g, b.z, 1.7)
    this.host.shake(b.x, b.z, 0.6)
    this.host.pressGrass(b.x, b.z, 1)
    this.f.audio.elementCues(ELEMENT_SFX.earth.neutral.land ?? [], 1.2, { x: b.x, y: g, z: b.z })
  }

  // ---------------- Earth Wave ----------------

  private startQuake(c: TechUnit, yaw: number): void {
    if (!c.alive) return
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const x = c.x + fx * 1.1
    const z = c.z + fz * 1.1
    const g = heightAt(x, z)
    this.quakes.push({ c, x, z, dx: fx, dz: fz, went: 0, laid: 0, hit: new Set() })
    this.f.earth.crater(x, z, 1.5)
    this.f.earth.dustBurst(x, z, EARTH.dust.small, 1, 0.9)
    this.f.audio.elementCues([{ cue: 'quake', size: 1 }, { cue: 'grind', size: 0.9, delay: 0.05 }], 1, { x, y: g, z })
    this.host.shake(x, z, 0.35)
  }

  private stepQuakes(dt: number): void {
    const Q = TECH.quake
    for (let i = this.quakes.length - 1; i >= 0; i--) {
      const q = this.quakes[i]
      const from = q.went
      const step = Q.speed * dt
      q.went += step
      // throw down everyone the front passes under this step (not a foe who has jumped clear of the slabs)
      const clear = quakeClear()
      for (const o of this.foes(q.c)) {
        if (q.hit.has(o.id) || o.mv.y > clear) continue
        if (!inBand(o.x - q.x, o.z - q.z, q.dx, q.dz, from - o.radius, q.went + o.radius, Q.width + o.radius)) continue
        q.hit.add(o.id)
        const ax = q.x + q.dx * (q.went - 1.5)
        const az = q.z + q.dz * (q.went - 1.5)
        this.hit(o, q.c, Q.damage, { knock: Q.knock, from: { x: ax, z: az }, unblockable: true })
        if (o.alive) this.host.launch(o, Q.launch)
      }
      const fx = q.x + q.dx * q.went
      const fz = q.z + q.dz * q.went
      if (this.host.hitStructures(q.c, fx, fz, Q.width, Q.damage)) q.went = Q.range
      // slabs of rock burst up in rows across the front as it passes, cracks and dust behind
      while ((q.laid + 1) * Q.every <= q.went && q.laid * Q.every < Q.range) {
        q.laid++
        const d = q.laid * Q.every
        const yaw = Math.atan2(q.dx, q.dz)
        const grow = 0.75 + 0.35 * Math.min(1, d / 6)
        for (let s = -1; s <= 1; s++) {
          const off = s * Q.width * 0.62 + rnd(0.2)
          const x = q.x + q.dx * d - q.dz * off
          const z = q.z + q.dz * d + q.dx * off
          if (inMoat(x, z, 0)) continue
          const g = heightAt(x, z)
          // (a one-on-one: the middle slab of every second row leaves a stump where it stood, remains.ts)
          this.slabs.push({ x, y: g, z, yaw: yaw + rnd(0.6), rise: 0, tilt: s * 0.28 + rnd(0.12), size: grow * (s === 0 ? 1 : 0.8) * (0.85 + Math.random() * 0.3), t: 0, stump: s === 0 && marksRow(q.laid) && remainsLife('rubble') > 0 })
        }
        const cx = q.x + q.dx * d
        const cz = q.z + q.dz * d
        const g = heightAt(cx, cz)
        if (!this.host.far(cx, cz)) {
          if (!constructOn()) this.f.earth.crack(cx, cz, 1.8 + Math.random() * 0.6, yaw + rnd(0.4))
          else if (marksRow(q.laid)) {
            // a one-on-one: the marks stay x4 as long, so one long crack every second row, over both rows
            const back = Q.every * 0.5
            this.f.earth.crack(cx - q.dx * back, cz - q.dz * back, (1.8 + Math.random() * 0.6) * wide('slab'), yaw + rnd(0.15), Q.every * REMAINS.markEvery * REMAINS.markLen)
          }
          if (q.laid % 3 === 1) blast('earth', cx, g, cz, 0.6)
          if (q.laid % 2 === 0) this.f.earth.dustBurst(cx, cz, 3, 0.8, 0.8)
          this.f.earth.grit(cx, g + 0.2, cz, 3, 2.5, 4)
          this.host.pressGrass(cx, cz, 1)
        }
      }
      if (q.went >= Q.range) this.quakes.splice(i, 1)
    }
    // a one-on-one: the slabs stand x2.5 as long (construct-look.ts lingerK), rising and sinking as fast as before
    const life = Q.life * lingerK('stand')
    for (let i = this.slabs.length - 1; i >= 0; i--) {
      const s = this.slabs[i]
      const was = s.t
      s.t += dt
      s.rise = slabRise(s.t, life)
      const sinkAt = slabSinkAt(life)
      if (s.stump && was < sinkAt && s.t >= sinkAt) {
        const w = s.size * 0.9 * 2 * wide('slab')
        this.f.earth.stump(s.x, s.z, w, w * 0.8, within(REMAINS.rubble.stump, Math.random()), s.yaw)
        if (!this.host.far(s.x, s.z)) this.f.earth.dustBurst(s.x, s.z, 2, 0.6, 0.8)
      }
      if (s.t >= life) this.slabs.splice(i, 1)
    }
    this.vis.setSlabs(this.slabs)
  }

  // ---------------- Wind Blade ----------------

  private launchBlade(c: TechUnit, yaw: number): void {
    if (!c.alive) return
    const h = this.hand(c, -1, 0.9)
    const dx = Math.sin(yaw)
    const dz = Math.cos(yaw)
    const obj = this.vis.take('blade')
    this.blades.push({ obj, c, x: h.x, y: h.y - 0.15, z: h.z, dx, dz, went: 0, hit: new Set() })
    this.f.audio.elementCues(ELEMENT_SFX.air.forward.cast, 1.1)
    this.f.air.ripple(h.x, h.y, h.z, 'gust', 0.6)
  }

  private stepBlades(dt: number): void {
    const A = TECH.blade
    for (let i = this.blades.length - 1; i >= 0; i--) {
      const b = this.blades[i]
      const step = A.speed * dt
      const ox = b.x
      const oz = b.z
      b.x += b.dx * step
      b.z += b.dz * step
      b.went += step
      // skims the ground: keeps above it and follows it up and down a little
      const g = heightAt(b.x, b.z)
      b.y += (Math.max(b.y, g + 0.6) - b.y) * Math.min(1, dt * 10)
      if (b.obj) {
        b.obj.position.set(b.x, b.y, b.z)
        b.obj.rotation.set(0, Math.atan2(b.dx, b.dz), 0)
        const s = 1 - Math.max(0, (b.went - A.range * 0.8) / (A.range * 0.2))
        b.obj.scale.setScalar(Math.max(0.05, s))
      }
      // cuts everyone across its width, once each
      let glanced = false
      for (const o of this.foes(b.c)) {
        if (b.hit.has(o.id)) continue
        const feet = heightAt(o.x, o.z) + o.mv.y
        if (b.y < feet - 0.5 || b.y > feet + 2.4) continue
        if (!inBand(o.x - ox, o.z - oz, b.dx, b.dz, -o.radius, step + o.radius, A.width + o.radius)) continue
        b.hit.add(o.id)
        this.hit(o, b.c, A.damage, { knock: A.knock, from: { x: ox - b.dx, z: oz - b.dz } })
        this.f.air.burst(o.x, o.z, 4, 3, 3, 4)
        // a guard turns the whole crescent aside (Tim 13 Dec)
        const obj = b.obj
        if (this.host.glance?.(obj, 'air', b.x, b.y, b.z, b.dx * A.speed, b.dz * A.speed, o, () => this.vis.give(obj))) {
          glanced = true
          break
        }
        blast('air', o.x, feet + 1, o.z, 0.8)
      }
      if (glanced) {
        this.blades.splice(i, 1)
        continue
      }
      if (!this.host.far(b.x, b.z)) {
        // the cut is seen in what it moves: bent air, a lane of grass parted, leaves and grass bits
        this.f.air.pocket(b.x, b.y, b.z, A.width, 0.8)
        if (b.y - g < 1.4) {
          this.host.pressGrass(b.x, b.z, 0.9)
          if (Math.random() < 25 * dt) {
            const side = rnd(A.width)
            this.f.air.bit(b.x - b.dz * side, g + 0.1, b.z + b.dx * side, b.dx * 4 + rnd(2), 1.5 + Math.random() * 2, b.dz * 4 + rnd(2))
          }
          if (Math.random() < 8 * dt) this.f.air.leaf(b.x, g + 0.3, b.z, b.dx * 5 + rnd(2), 2 + Math.random() * 2, b.dz * 5 + rnd(2))
          if (Math.random() < 10 * dt) this.f.air.dust(b.x, b.z, b.dx * 3, b.dz * 3, 0.8)
        }
      }
      // a one-on-one: the cut scours a streak of pale ground along its path, one every 5 m it skims low
      const S = AIR_MARKS.streak
      if (constructOn() && b.went - (b.marked ?? 0) >= S.every) {
        b.marked = b.went
        if (b.y - g < 1.4) this.f.air.scourStreak(b.x - b.dx * S.len * 0.5, b.z - b.dz * S.len * 0.5, S.len, Math.atan2(b.dx, b.dz))
      }
      const wall = this.host.hitStructures(b.c, b.x, b.z, A.width * 0.5, A.damage)
      if (wall || b.went >= A.range) {
        if (wall) this.f.air.ripple(b.x, b.y, b.z, 'blast', 0.6)
        this.vis.give(b.obj)
        this.blades.splice(i, 1)
      }
    }
  }

  // ---------------- Air Cannon ----------------

  private launchCannon(c: TechUnit, yaw: number): void {
    if (!c.alive) return
    const h = this.hand(c, 0, 1)
    const dx = Math.sin(yaw)
    const dz = Math.cos(yaw)
    this.cannons.push({ obj: this.vis.take('cannon'), c, x: h.x, y: h.y - 0.1, z: h.z, dx, dz, went: 0 })
    this.f.audio.elementCues(ELEMENT_SFX.air.neutral.cast, 1.2)
    this.f.air.ripple(h.x, h.y, h.z, 'blast', 0.7)
    // the recoil of the thrust blows dust out round the caster's feet
    this.f.air.burst(c.x, c.z, 3, 4, 2, 3)
    blast('air', c.x, h.y, c.z, 0.45)
  }

  private stepCannons(dt: number): void {
    const C = TECH.cannon
    for (let i = this.cannons.length - 1; i >= 0; i--) {
      const b = this.cannons[i]
      const step = C.speed * dt
      const ox = b.x
      const oz = b.z
      b.x += b.dx * step
      b.z += b.dz * step
      b.went += step
      const g = heightAt(b.x, b.z)
      b.y = Math.max(b.y, g + 0.7)
      if (b.obj) {
        b.obj.position.set(b.x, b.y, b.z)
        b.obj.rotation.y += dt * 9
      }
      if (!this.host.far(b.x, b.z)) {
        this.f.air.pocket(b.x, b.y, b.z, C.hit * 1.6, 1)
        if (b.y - g < 1.6) {
          this.host.pressGrass(b.x, b.z, 0.8)
          if (Math.random() < 14 * dt) this.f.air.dust(b.x + rnd(0.6), b.z + rnd(0.6), b.dx * 2 + rnd(1.5), b.dz * 2 + rnd(1.5), 0.8)
        }
      }
      const o = this.touched(b.c, ox, oz, b.x, b.z, b.y, C.hit)
      const wall = this.host.hitStructures(b.c, b.x, b.z, C.hit, C.damage)
      if (o || wall || b.went >= C.range) {
        this.blast(b)
        this.vis.give(b.obj)
        this.cannons.splice(i, 1)
      }
    }
  }

  private blast(b: Cannon): void {
    const C = TECH.cannon
    const g = heightAt(b.x, b.z)
    for (const o of this.foes(b.c)) {
      const d = Math.hypot(o.x - b.x, o.z - b.z)
      const k = blastShare(d - o.radius, C.blast)
      if (k <= 0 || Math.abs(heightAt(o.x, o.z) + o.mv.y + 1 - b.y) > 3) continue
      // thrown straight out from the middle of the blast
      this.hit(o, b.c, C.damage * k, { knock: C.knock * k, from: { x: b.x - b.dx * 0.3, z: b.z - b.dz * 0.3 } })
      if (o.alive) this.host.launch(o, C.launch * k)
    }
    this.f.air.ripple(b.x, b.y, b.z, 'blast', 1.4)
    this.f.air.wave(b.x, b.z, 1.4)
    this.f.air.burst(b.x, b.z, 9, 14, 8, 12)
    blast('air', b.x, b.y, b.z, 1.8)
    // a one-on-one: the ground scoured to the blast's true reach with clods thrown downwind, and a dust devil a
    // little beyond the burst (clear of whoever it hit), drifting on the way the shot went
    if (b.y - g < 2.5) {
      this.f.air.scourRing(b.x, b.z, C.blast, b.dx, b.dz)
      this.f.air.devil(b.x + b.dx * 2.2, b.z + b.dz * 2.2, 1.8, b.dx, b.dz)
    }
    this.host.shake(b.x, b.z, 0.4)
    this.f.audio.elementCues([{ cue: 'thump', size: 1.5 }, { cue: 'rustle', size: 1, delay: 0.05 }], 1, { x: b.x, y: g, z: b.z })
  }
}

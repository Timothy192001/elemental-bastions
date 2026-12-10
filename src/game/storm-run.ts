// Harmony Storm in play (MASTER_PLAN 9.6): the orbit round the Harmonist, firing pieces at foes, the
// air blast, going in (the shock) and coming out (the landing slam). The numbers and rules are in
// storm.ts, the shapes in storm-visuals.ts; game.ts moves him (the hover) and says when to fire.
import * as THREE from 'three'
import type { KitFx, KitHost, KitUnit } from './kit-run.ts'
import { ELEMENT_SFX } from './element-sfx.ts'
import { heightAt } from './terrain.ts'
import {
  PIECES, STORM, blastKnock, grown, nextShot, orbitPoint, pieceEl, pieceSlot, regrow, slamHit, slamRing, spinK, stormPhase,
  type OrbitEl, type StormPhase,
} from './storm.ts'
import { StormVisuals, SLOTS, type PieceView } from './storm-visuals.ts'

const rnd = (a: number): number => (Math.random() - 0.5) * 2 * a
/** The body's middle above the feet. */
export const CHEST = 1.15

interface Shot {
  piece: number
  el: OrbitEl
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  went: number
  target: KitUnit | null
  spin: number
  light: { light?: number }
}

interface Diver {
  el: OrbitEl
  x0: number
  y0: number
  z0: number
  x1: number
  z1: number
  spin: number
}

const ELS: readonly OrbitEl[] = ['earth', 'fire', 'water']

export class StormRunner {
  readonly vis: StormVisuals
  /** Seconds since the storm was called (-1 = not in it). */
  t = -1
  private c: KitUnit | null = null
  private cursor = 0
  private fireT = 0
  private blastCd = 0
  /** Regrow timer per piece (0 = in its ring). */
  private readonly timers = new Array<number>(PIECES).fill(0)
  private readonly ready = new Array<boolean>(PIECES).fill(true)
  private shots: Shot[] = []
  private divers: Diver[] = []
  private landed = false
  private orbitT = 0
  private speedK = 1
  private blastT = 0
  private dustT = 0
  private readonly fireLight: { light?: number } = {}
  private readonly views: Record<OrbitEl, PieceView[]> = { earth: [], fire: [], water: [] }
  private readonly pool: PieceView[] = []
  private readonly aim = new THREE.Vector3()
  made = { storms: 0, shots: 0, hits: 0, blasts: 0, slams: 0, shocked: 0 }

  constructor(scene: THREE.Scene, private readonly host: KitHost, private readonly f: KitFx) {
    this.vis = new StormVisuals(scene)
  }

  get active(): boolean {
    return this.t >= 0
  }

  get phase(): StormPhase | null {
    return this.t >= 0 ? stormPhase(this.t) : null
  }

  /** Call the storm for `c` (the meter check is the caller's). */
  start(c: KitUnit): void {
    this.c = c
    this.t = 0
    this.cursor = 0
    this.fireT = 0
    this.blastCd = 0
    this.landed = false
    this.timers.fill(0)
    this.ready.fill(true)
    this.divers.length = 0
    this.made.storms++
    // the shock: everyone close is knocked off their feet
    const S = STORM.shock
    for (const o of this.foes(c)) {
      const d = Math.hypot(o.x - c.x, o.z - c.z)
      if (d > S.r + o.radius) continue
      this.host.hit(o, c, S.damage, { knock: S.knock, from: { x: c.x, z: c.z }, unblockable: true })
      this.made.shocked++
    }
    const g = heightAt(c.x, c.z)
    const fx = this.f
    fx.air.spiral(c.x, c.z)
    fx.air.burst(c.x, c.z, 14, 18, 22, 16)
    fx.air.ripple(c.x, g + 1, c.z, 'slam', 1.5)
    fx.air.wave(c.x, c.z, 1.4)
    fx.earth.crack(c.x, c.z, 3.2, Math.random() * Math.PI)
    fx.earth.chunksAt(c.x, g + 0.2, c.z, 6, 0.5, 3, 7)
    fx.fire.flash(c.x, g + 1.4, c.z, 2.2)
    fx.water.splash(c.x, g + 0.3, c.z, 1.2, g, true)
    this.host.shake(c.x, c.z, 0.7)
    for (const el of ELS) fx.audio.elementCues(ELEMENT_SFX[el].neutral.cast, 1.3)
  }

  /** Let go early: straight to the landing slam. */
  end(): void {
    if (this.phase === 'storm') this.t = STORM.rise + STORM.time
  }

  /** The air blast: the bubble pulses out and throws back everyone within 10 m. */
  blast(): boolean {
    const c = this.c
    if (!c || this.phase !== 'storm' || this.blastCd > 0) return false
    this.blastCd = STORM.blast.cd
    this.blastT = 0.35
    this.made.blasts++
    const y = heightAt(c.x, c.z) + c.mv.y + CHEST
    for (const o of this.foes(c)) {
      const d = Math.hypot(o.x - c.x, o.z - c.z)
      const k = blastKnock(Math.max(0, d - o.radius))
      if (k <= 0) continue
      this.host.hit(o, c, STORM.blast.damage, { knock: k, launch: 4, from: { x: c.x, z: c.z }, unblockable: true })
    }
    const fx = this.f
    fx.air.ripple(c.x, y, c.z, 'blast', 2)
    fx.air.burst(c.x, c.z, 16, 22, 24, 14)
    fx.air.wave(c.x, c.z, 1.6)
    this.host.pressGrass(c.x, c.z, 1)
    this.host.shake(c.x, c.z, 0.35)
    fx.audio.elementCues(ELEMENT_SFX.air.neutral.cast, 1.6)
    return true
  }

  /**
   * One frame of the storm. `fire` is Punch held; `aimYaw` / `aimPitch` the camera's look; `speed` his
   * flight speed (the orbit whirls faster). Returns the phase it was in at the end of the frame.
   */
  update(dt: number, fire: boolean, aimYaw: number, aimPitch: number, speed: number): StormPhase | null {
    this.vis.update(dt)
    this.orbitT += dt * this.speedK
    this.speedK += (spinK(speed) - this.speedK) * (1 - Math.exp(-3 * dt))
    this.blastCd = Math.max(0, this.blastCd - dt)
    this.blastT = Math.max(0, this.blastT - dt)
    this.stepShots(dt)
    const c = this.c
    if (this.t < 0 || !c) {
      this.drawPieces(null)
      return null
    }
    const before = stormPhase(this.t)
    this.t += dt
    let ph = stormPhase(this.t)
    if (!c.alive) {
      // he fell in the storm: the pieces drop where they are
      ph = null
    }
    if (ph === 'slam' && before !== 'slam') this.beginSlam(c)
    for (let i = 0; i < PIECES; i++) {
      this.timers[i] = regrow(this.timers[i], dt)
      this.ready[i] = this.timers[i] <= 0
    }
    if (ph === 'storm') {
      this.fireT = Math.max(0, this.fireT - dt)
      if (fire && this.fireT <= 0 && this.fireOne(c, aimYaw, aimPitch)) this.fireT = STORM.every
    }
    if (ph === 'slam') this.stepSlam(c)
    if (ph === null) {
      if (!this.landed && c.alive && this.divers.length) this.landSlam(c)
      this.t = -1
      this.divers.length = 0
      this.vis.setLevel(0)
      this.drawPieces(null)
      return null
    }
    this.drawPieces(c)
    this.looks(c, ph, dt)
    return ph
  }

  private foes(c: KitUnit): KitUnit[] {
    return this.host.units().filter((o) => o.alive && this.host.foe(o.faction, c.faction)) as KitUnit[]
  }

  /** Where piece i is now in the world (orbit round his chest), with the rise's gathering. */
  private piecePos(c: KitUnit, i: number, out: { x: number; y: number; z: number }): void {
    const { ring, slot } = pieceSlot(i)
    const p = orbitPoint(ring, slot, this.orbitT)
    // while rising, the pieces gather in from far out
    const k = this.phase === 'rise' ? 1 + 2.4 * (1 - Math.min(1, this.t / STORM.rise)) ** 2 : 1
    out.x = c.x + p.x * k
    out.y = heightAt(c.x, c.z) + c.mv.y + CHEST + p.y * k
    out.z = c.z + p.z * k
  }

  private readonly tmp = { x: 0, y: 0, z: 0 }

  private fireOne(c: KitUnit, yaw: number, pitch: number): boolean {
    const next = nextShot(this.cursor, this.ready)
    if (!next) return false
    this.cursor = next.cursor
    const i = next.piece
    const el = pieceEl(i)
    this.piecePos(c, i, this.tmp)
    const { x, y, z } = this.tmp
    this.timers[i] = STORM.regrow
    this.ready[i] = false
    // aim: the foe nearest the camera's line, else straight along it
    const cp = Math.cos(pitch)
    this.aim.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp).normalize()
    let target: KitUnit | null = null
    let best: number = STORM.aimDot
    const cy = heightAt(c.x, c.z) + c.mv.y + CHEST
    for (const o of this.foes(c)) {
      const ox = o.x - c.x
      const oy = heightAt(o.x, o.z) + o.mv.y + 1 - cy
      const oz = o.z - c.z
      const d = Math.hypot(ox, oy, oz)
      if (d > STORM.range || d < 0.5) continue
      // nearer foes win a close call
      const dot = (ox * this.aim.x + oy * this.aim.y + oz * this.aim.z) / d + (1 - d / STORM.range) * 0.06
      if (dot > best) {
        best = dot
        target = o
      }
    }
    let dx = this.aim.x
    let dy = this.aim.y
    let dz = this.aim.z
    if (target) {
      dx = target.x - x
      dy = heightAt(target.x, target.z) + target.mv.y + 1 - y
      dz = target.z - z
      const l = Math.hypot(dx, dy, dz) || 1
      dx /= l
      dy /= l
      dz /= l
    }
    const sp = STORM.shot[el].speed
    this.shots.push({ piece: i, el, x, y, z, vx: dx * sp, vy: dy * sp, vz: dz * sp, went: 0, target, spin: Math.random() * 6, light: {} })
    this.made.shots++
    this.f.audio.elementCues(ELEMENT_SFX[el].neutral.cast, 0.7, { x, y, z })
    if (el === 'fire') this.f.fire.flash(x, y, z, 0.5)
    return true
  }

  private stepShots(dt: number): void {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]
      const S = STORM.shot[s.el]
      const ax = s.x
      const ay = s.y
      const az = s.z
      // bend toward the target if it still stands
      if (s.target && s.target.alive) {
        const tx = s.target.x - s.x
        const ty = heightAt(s.target.x, s.target.z) + s.target.mv.y + 1 - s.y
        const tz = s.target.z - s.z
        const l = Math.hypot(tx, ty, tz) || 1
        const k = Math.min(1, STORM.seek * dt)
        s.vx += (tx / l * S.speed - s.vx) * k
        s.vy += (ty / l * S.speed - s.vy) * k
        s.vz += (tz / l * S.speed - s.vz) * k
      }
      if (s.el === 'earth') s.vy -= 4 * dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.z += s.vz * dt
      s.went += Math.hypot(s.x - ax, s.y - ay, s.z - az)
      s.spin += dt * 8
      const near = !this.host.far(s.x, s.z)
      if (near) this.trail(s, dt)
      let struck: KitUnit | null = null
      const r = STORM.rings[pieceSlot(s.piece).ring].size
      const c = this.c
      if (c) {
        for (const o of this.host.units()) {
          if (!o.alive || !this.host.foe(o.faction, c.faction)) continue
          const feet = heightAt(o.x, o.z) + o.mv.y
          // the closest point of the shot's step to the foe's middle line
          const mx = (ax + s.x) / 2
          const mz = (az + s.z) / 2
          const step = Math.hypot(s.x - ax, s.z - az)
          if (Math.hypot(o.x - mx, o.z - mz) > step / 2 + r + o.radius + 0.3) continue
          const my = Math.max(feet, Math.min(feet + 1.9, (ay + s.y) / 2))
          if (Math.abs(my - (ay + s.y) / 2) > r + 0.4) continue
          struck = o
          break
        }
      }
      const ground = heightAt(s.x, s.z)
      if (struck || s.y <= ground + 0.1 || s.went >= STORM.range) {
        if (c) this.land(c, s, struck)
        this.shots.splice(i, 1)
      }
    }
  }

  private land(c: KitUnit, s: Shot, struck: KitUnit | null): void {
    const S = STORM.shot[s.el]
    const from = { x: s.x - s.vx * 0.05, z: s.z - s.vz * 0.05 }
    if (struck) {
      this.host.hit(struck, c, S.damage, { knock: S.knock, burn: S.burn, slow: S.slow, from, launch: s.el === 'earth' ? 3 : 0 })
      this.made.hits++
    }
    for (const o of this.foes(c)) {
      if (o === struck) continue
      const d = Math.hypot(o.x - s.x, o.z - s.z)
      if (d > S.splash + o.radius) continue
      this.host.hit(o, c, S.damage * 0.45, { knock: S.knock * 0.5, burn: S.burn * 0.5, slow: S.slow, from: { x: s.x, z: s.z } })
    }
    if (!this.host.far(s.x, s.z)) this.burst(s.el, s.x, Math.max(s.y, heightAt(s.x, s.z) + 0.2), s.z, 1.1)
  }

  private trail(s: Shot, dt: number): void {
    const f = this.f
    if (s.el === 'fire') {
      f.fx.flame(s.x + rnd(0.12), s.y + rnd(0.12), s.z + rnd(0.12), -s.vx * 0.08 + rnd(0.5), 0.5, -s.vz * 0.08 + rnd(0.5), 0.22, 9)
      f.fire.carry(s.light, s.x, s.y, s.z)
    } else if (s.el === 'water') {
      if (Math.random() < 0.8) f.fx.droplet(s.x, s.y, s.z, -s.vx * 0.06 + rnd(1), rnd(0.6), -s.vz * 0.06 + rnd(1), heightAt(s.x, s.z))
      if (Math.random() < 0.3) f.smoke.mist(s.x, s.y, s.z, -s.vx * 0.05, 0.2, -s.vz * 0.05, 0.5, 16)
    } else if (Math.random() < 0.5) f.fx.grit(s.x, s.y, s.z, rnd(1), 0.4, rnd(1), heightAt(s.x, s.z))
    f.air.pocket(s.x, s.y, s.z, 0.5, 0.6 + dt * 0)
  }

  /** A piece bursting where it lands or strikes. */
  private burst(el: OrbitEl, x: number, y: number, z: number, k: number): void {
    const f = this.f
    const g = heightAt(x, z)
    if (el === 'fire') {
      f.fire.flash(x, y, z, 1.1 * k)
      for (let i = 0; i < f.fire.count(16); i++) f.fx.flame(x, y, z, rnd(5), rnd(3) + 1.5, rnd(5), 0.35, 14 + 8 * k)
      for (let i = 0; i < f.fire.count(8); i++) f.fx.spark(x, y, z, rnd(7), 2 + Math.random() * 4, rnd(7), g)
      if (y - g < 1.5) f.fire.scorchAt(x, z, 1.1 * k)
    } else if (el === 'water') {
      f.water.splash(x, y, z, 0.9 * k, g, false)
      if (y - g < 1.5) f.water.wetAt(x, z, 1.6 * k)
    } else {
      f.earth.chunksAt(x, y, z, f.earth.count(6), 0.45, 5, 4)
      f.earth.puff(x, y, z, 0, 0.6, 0, 1.2 * k)
      if (y - g < 1.5) f.earth.crack(x, z, 1.4 * k, Math.random() * Math.PI)
    }
    f.audio.elementCues(ELEMENT_SFX[el].neutral.land ?? ELEMENT_SFX[el].neutral.cast, 0.6 + 0.4 * k, { x, y, z })
  }

  // ---------------- the landing slam ----------------

  private beginSlam(c: KitUnit): void {
    // every piece in its ring dives to a point on a ring round him
    const live: number[] = []
    for (let i = 0; i < PIECES; i++) if (this.ready[i]) live.push(i)
    const spots = slamRing(c.x, c.z, live.length, c.yaw)
    this.divers.length = 0
    live.forEach((i, k) => {
      this.piecePos(c, i, this.tmp)
      this.divers.push({ el: pieceEl(i), x0: this.tmp.x, y0: this.tmp.y, z0: this.tmp.z, x1: spots[k].x, z1: spots[k].z, spin: Math.random() * 6 })
      this.timers[i] = STORM.regrow
      this.ready[i] = false
    })
    this.landed = false
  }

  private stepSlam(c: KitUnit): void {
    const u = Math.min(1, (this.t - STORM.rise - STORM.time) / STORM.slam)
    if (u >= 0.98 && !this.landed) this.landSlam(c)
  }

  private landSlam(c: KitUnit): void {
    this.landed = true
    this.made.slams++
    const hitBy = new Map<KitUnit, number>()
    for (const d of this.divers) {
      for (const o of this.foes(c)) {
        const dmg = slamHit(Math.max(0, Math.hypot(o.x - d.x1, o.z - d.z1) - o.radius))
        if (dmg > (hitBy.get(o) ?? 0)) hitBy.set(o, dmg)
      }
      if (!this.host.far(d.x1, d.z1)) this.burst(d.el, d.x1, heightAt(d.x1, d.z1) + 0.2, d.z1, 1.5)
      if (d.el === 'earth') this.host.spike(d.x1, d.z1, 0.8)
    }
    // one hit per foe: the strongest piece near it
    for (const [o, dmg] of hitBy) this.host.hit(o, c, dmg, { knock: STORM.slamRing.knock, launch: 5, from: { x: c.x, z: c.z }, unblockable: true })
    const g = heightAt(c.x, c.z)
    const fx = this.f
    fx.fire.ring(c.x, c.z, g, 'ground', STORM.slamRing.r + 1)
    fx.earth.crater(c.x, c.z, 3)
    fx.earth.dustBurst(c.x, c.z, 26, STORM.slamRing.r + 2)
    fx.water.wave(c.x, c.z, c.yaw, 'tidal', STORM.slamRing.r + 1.5)
    fx.air.ripple(c.x, g + 1, c.z, 'slam', 1.8)
    this.host.shake(c.x, c.z, 0.9)
    this.host.pressGrass(c.x, c.z, 1)
    this.divers.length = 0
  }

  // ---------------- drawing ----------------

  private take(): PieceView {
    const v = this.pool.pop() ?? { x: 0, y: 0, z: 0, s: 0, spin: 0 }
    return v
  }

  private drawPieces(c: KitUnit | null): void {
    for (const el of ELS) {
      for (const v of this.views[el]) this.pool.push(v)
      this.views[el].length = 0
    }
    const grow = this.phase === 'rise' ? Math.min(1, this.t / (STORM.rise * 0.7)) : 1
    if (c && this.phase !== 'slam') {
      for (let i = 0; i < PIECES; i++) {
        const el = pieceEl(i)
        const s = STORM.rings[pieceSlot(i).ring].size * grown(this.timers[i]) * grow
        if (s <= 0.01) continue
        const v = this.take()
        this.piecePos(c, i, v)
        v.s = s
        v.spin = this.orbitT * 2 + i
        this.views[el].push(v)
      }
    }
    if (c && this.phase === 'slam') {
      const u = Math.min(1, (this.t - STORM.rise - STORM.time) / STORM.slam)
      const e = u * u
      for (const d of this.divers) {
        const v = this.take()
        v.x = d.x0 + (d.x1 - d.x0) * e
        v.z = d.z0 + (d.z1 - d.z0) * e
        const g1 = heightAt(d.x1, d.z1) + 0.3
        v.y = d.y0 + (g1 - d.y0) * e + Math.sin(u * Math.PI) * 1.2
        v.s = STORM.rings[ELS.indexOf(d.el)].size * 1.25
        v.spin = d.spin + u * 9
        this.views[d.el].push(v)
      }
    }
    for (const s of this.shots) {
      if (this.views[s.el].length >= SLOTS) continue
      const v = this.take()
      v.x = s.x
      v.y = s.y
      v.z = s.z
      v.s = STORM.rings[pieceSlot(s.piece).ring].size * 1.1
      v.spin = s.spin
      this.views[s.el].push(v)
    }
    for (const el of ELS) this.vis.setPieces(el, this.views[el])
  }

  /** The bubble, the light in the fire ring, the wind pulling dust and leaves round, embers and drips. */
  private looks(c: KitUnit, ph: StormPhase, dt: number): void {
    const g = heightAt(c.x, c.z)
    const y = g + c.mv.y + CHEST
    const rise = ph === 'rise' ? Math.min(1, this.t / STORM.rise) : 1
    const fade = ph === 'slam' ? 1 - Math.min(1, (this.t - STORM.rise - STORM.time) / STORM.slam) : 1
    const level = rise * fade
    const swell = 1 + (this.blastT > 0 ? Math.sin((1 - this.blastT / 0.35) * Math.PI) * 0.9 : 0)
    this.vis.setLevel(level, this.blastT > 0 ? this.blastT / 0.35 : ph === 'rise' && this.t < 0.25 ? 1 - this.t / 0.25 : 0)
    this.vis.placeBubble(c.x, y, c.z, (0.4 + 0.6 * rise) * swell)
    this.vis.placeGround(c.x, g, c.z, c.mv.y)
    const f = this.f
    if (this.host.far(c.x, c.z)) return
    // the bent air of the bubble (screen ripple on Medium / High)
    f.air.pocket(c.x, y, c.z, STORM.bubble.r * 1.1 * swell, 0.9 * level)
    // a light in the ring of fire
    if (level > 0.2) f.fire.carry(this.fireLight, c.x, y, c.z)
    // embers off the fireballs, drips off the water orbs, grit off the rocks
    for (const v of this.views.fire) if (Math.random() < 0.35) f.fx.flame(v.x + rnd(0.08), v.y + rnd(0.08), v.z + rnd(0.08), rnd(0.3), 0.7, rnd(0.3), 0.2, 6)
    for (const v of this.views.water) if (Math.random() < 0.12) f.fx.droplet(v.x, v.y - 0.2, v.z, rnd(0.3), -0.5, rnd(0.3), g, 3.5, 1.5)
    for (const v of this.views.earth) if (Math.random() < 0.05) f.fx.grit(v.x, v.y - 0.3, v.z, rnd(0.3), -0.5, rnd(0.3), g)
    // the downdraught: grass pressed in a ring under him, dust and leaves pulled round
    this.dustT -= dt
    if (this.dustT <= 0 && ph !== 'slam') {
      this.dustT = 0.12
      this.host.pressGrass(c.x, c.z, 0.5 * level)
      const a = this.orbitT * 4 + Math.random() * 0.6
      const r = 2.2 + Math.random() * 1.5
      const px = c.x + Math.sin(a) * r
      const pz = c.z + Math.cos(a) * r
      // swept round (tangent) and a little in
      const tx = Math.cos(a) * 6 - Math.sin(a) * 1.2
      const tz = -Math.sin(a) * 6 - Math.cos(a) * 1.2
      f.air.dust(px, pz, tx, tz, 0.9)
      if (Math.random() < 0.5) f.air.leaf(px, g + 0.4, pz, tx, 2.5 + Math.random() * 2, tz)
      if (Math.random() < 0.25) f.air.wave(c.x, c.z, 0.5)
    }
  }

  clear(): void {
    this.t = -1
    this.c = null
    this.shots.length = 0
    this.divers.length = 0
    this.timers.fill(0)
    this.ready.fill(true)
    this.vis.hide()
    this.made = { storms: 0, shots: 0, hits: 0, blasts: 0, slams: 0, shocked: 0 }
  }

  info(): Record<string, unknown> {
    return {
      t: +this.t.toFixed(2), phase: this.phase, ready: this.ready.filter(Boolean).length, shots: this.shots.length,
      blastCd: +this.blastCd.toFixed(2), made: { ...this.made }, vis: this.vis.info(),
    }
  }
}

// What an element blast leaves behind (Tim 13 Dec: "lingering smoke and debris ... exaggerate the sheer volume of
// the elements and the specific details"). Each blast (impact-visuals.ts `blast`) also starts one of these:
//   fire  - a fireball's worth of flame thrown out at once, then a dark smoke column leaning with the wind, embers
//           drifting up out of it and falling, and a bed of small flames on the ground;
//   water - a fountain of drops thrown up, then drips raining back from the crown's height and mist settling low;
//   earth - rock chunks and grit flung out, then a dust cloud that rolls out low and drifts, and grit raining down;
//   air   - a ring of dust and leaves blown out, then a dust devil: dust and leaves spiralling up and away.
// Its own two particle buses (one additive, one normal blend), so the lingering bits never starve the moves'
// own particles; the same shader programs as the game's buses (nothing new to compile). Counts go through each
// element's `count()` (quality tier, element power, the Duel's boost).
import * as THREE from 'three'
import { FxBus } from './fx.ts'
import { surfaceAt } from './terrain.ts'
import { SHOCK_AIR, SHOCK_FIRE } from './shock-rings.ts'
import { WIND } from './wind.ts'
import type { TechFx } from './techniques-run.ts'
import type { PowerEl } from './move-power.ts'

export const AFTER = {
  /** seconds each lingers, at size 1 (bigger blasts linger a little longer) */
  life: { fire: 4.5, water: 2.6, earth: 5, air: 2.8 } as Record<PowerEl, number>,
  /** most lingering at once, per element */
  max: 3,
  /** the wind's push on smoke and dust (m/s) */
  drift: 1.1,
  /** particles a second at size 1, before the tier (count()) */
  rate: {
    smoke: 14, embers: 16, bed: 10,
    drips: 40, mist: 9,
    dust: 16, rain: 26,
    devil: 34, leaves: 6,
  },
}

interface After {
  el: PowerEl
  x: number
  z: number
  g: number
  s: number
  t: number
  life: number
  carry: Record<string, number>
  spin: number
}

const rnd = (a: number): number => (Math.random() - 0.5) * 2 * a
const LEAVES = [0x6f8a3a, 0x9a7a34, 0x8a5a2a, 0x5e7a30]

export class Aftermath {
  private readonly glow: FxBus
  private readonly haze: FxBus
  private list: After[] = []
  /** started (the test hook) */
  made = 0

  constructor(scene: THREE.Scene, private readonly f: TechFx) {
    this.glow = new FxBus(scene, { size: 420 })
    this.haze = new FxBus(scene, { size: 420, blend: 'normal' })
  }

  /** A blast of `el` went off at (x, y, z), `size` as the blast's. */
  start(el: PowerEl, x: number, y: number, z: number, size: number): void {
    const s = Math.max(0.3, Math.min(3, size))
    const g = surfaceAt(x, z)
    this.burst(el, x, Math.max(g + 0.4, y), z, g, s)
    if (s < 0.55) return
    const same = this.list.filter((a) => a.el === el)
    if (same.length >= AFTER.max) this.list.splice(this.list.indexOf(same[0]), 1)
    this.list.push({ el, x, z, g, s, t: 0, life: AFTER.life[el] * (0.8 + 0.2 * s), carry: {}, spin: Math.random() * 6.28 })
    this.made++
  }

  /** The sheer volume at once. */
  private burst(el: PowerEl, x: number, y: number, z: number, g: number, s: number): void {
    const f = this.f
    if (el === 'fire') {
      // a fireball: a shell of flame rolling out and up, sparks, a dark puff
      for (let i = 0; i < f.fire.count(26 * s); i++) {
        const a = Math.random() * Math.PI * 2
        const u = Math.random() * 0.9 + 0.1
        const sp = (3 + Math.random() * 4) * Math.sqrt(s)
        this.glow.flame(x + rnd(0.3), y + rnd(0.3), z + rnd(0.3), Math.cos(a) * sp * (1 - u * 0.5), u * sp * 1.2 + 1, Math.sin(a) * sp * (1 - u * 0.5), 0.45 + Math.random() * 0.5, (16 + Math.random() * 22) * s)
      }
      for (let i = 0; i < f.fire.count(18 * s); i++) {
        const a = Math.random() * Math.PI * 2
        const sp = 5 + Math.random() * 7
        this.glow.spark(x, y, z, Math.cos(a) * sp, 3 + Math.random() * 6, Math.sin(a) * sp, g)
      }
      // embers wound up into the heat of it, a first roll of smoke, and its light on the ground
      for (let i = 0; i < f.fire.count(12 * s); i++) this.glow.swirl('ember', x + rnd(1.4 * s), g + 0.3 + Math.random() * 1.2, z + rnd(1.4 * s), x, z, 2.4 + Math.random() * 2, 0.7, 2.2 + Math.random() * 2.4, 0.9 + Math.random() * 0.8, 3 + Math.random() * 3)
      for (let i = 0; i < f.fire.count(4 * s); i++) this.haze.smoke(x + rnd(0.5 * s), y + 0.6 * s, z + rnd(0.5 * s), rnd(1.2), 2 + Math.random() * 1.5, rnd(1.2), 1.4 + Math.random() * 0.8, (30 + Math.random() * 20) * s, 0.1 + Math.random() * 0.12)
      f.air.shocks.light(SHOCK_FIRE, x, z, 4 * Math.sqrt(s), Math.min(1.2, 0.6 + 0.4 * s), 0.7)
    } else if (el === 'water') {
      // a fountain: heavy drops up and out, spray round the foot
      for (let i = 0; i < f.water.count(34 * s); i++) {
        const a = Math.random() * Math.PI * 2
        const sp = (1.5 + Math.random() * 3.5) * Math.sqrt(s)
        this.glow.droplet(x + rnd(0.4), g + 0.4, z + rnd(0.4), Math.cos(a) * sp, 5 + Math.random() * 6 * Math.sqrt(s), Math.sin(a) * sp, g, 5 + Math.random() * 5, 2.2)
      }
      for (let i = 0; i < f.water.count(20 * s); i++) {
        const a = Math.random() * Math.PI * 2
        const sp = 4 + Math.random() * 5
        this.glow.spray(x, g + 0.3, z, Math.cos(a) * sp, 0.6 + Math.random() * 1.6, Math.sin(a) * sp, 0.6 + Math.random() * 0.4, (14 + Math.random() * 12) * s)
      }
    } else if (el === 'earth') {
      f.earth.chunksAt(x, g + 0.4, z, 5 * s, 0.25 + 0.12 * s, 5 * Math.sqrt(s), 7 * Math.sqrt(s))
      f.earth.grit(x, g + 0.3, z, 22 * s, 6, 6)
      for (let i = 0; i < f.earth.count(10 * s); i++) {
        const a = Math.random() * Math.PI * 2
        const sp = 3 + Math.random() * 3
        this.haze.dust(x, g + 0.3, z, Math.cos(a) * sp, 0.4 + Math.random(), Math.sin(a) * sp, 1.6 + Math.random(), (34 + Math.random() * 30) * s, 0xa89676, g)
      }
    } else {
      f.air.burst(x, z, 8 * Math.sqrt(s), 12 * s, 8 * s, 10 * s)
      // a second front behind the blast's own, and what the ground gives up wound round it
      f.air.shocks.ground(SHOCK_AIR, x, z, 5.5 * Math.sqrt(s), 0.7, 0.6, 0.1)
      for (let i = 0; i < f.air.count(12 * s, 'bits'); i++) this.haze.swirl(i % 3 ? 'grit' : 'leaf', x + rnd(1.6 * s), g + 0.2 + Math.random(), z + rnd(1.6 * s), x, z, 5 + Math.random() * 3, 1.2, 1.4 + Math.random() * 1.6, 0.9 + Math.random() * 0.6, 4 + Math.random() * 3)
      for (let i = 0; i < f.air.count(18 * s, 'dust'); i++) {
        const a = (i / 18) * Math.PI * 2 + rnd(0.2)
        const sp = 7 + Math.random() * 4
        this.haze.mist(x + Math.cos(a) * 0.6, g + 0.4 + Math.random() * 1.2, z + Math.sin(a) * 0.6, Math.cos(a) * sp, 0.4, Math.sin(a) * sp, 0.5 + Math.random() * 0.3, (18 + Math.random() * 14) * s)
      }
    }
  }

  /** How many to make this step from `rate` a second (fractions carried over), fading out at the end. */
  private take(a: After, key: string, rate: number, dt: number, fade: number): number {
    const v = (a.carry[key] ?? 0) + rate * dt * fade
    const n = Math.floor(v)
    a.carry[key] = v - n
    return n
  }

  update(dt: number): void {
    this.glow.copyScale(this.f.fx)
    this.haze.copyScale(this.f.fx)
    const f = this.f
    const R = AFTER.rate
    const wx = WIND.dirX * AFTER.drift
    const wz = WIND.dirZ * AFTER.drift
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i]
      a.t += dt
      if (a.t >= a.life) {
        this.list.splice(i, 1)
        continue
      }
      const k = a.t / a.life
      const fade = 1 - k * k
      const s = a.s
      const { x, z, g } = a
      if (a.el === 'fire') {
        for (let n = this.take(a, 'smoke', f.fire.count(R.smoke * s), dt, fade); n > 0; n--) {
          const h = 0.8 + Math.random() * 1.5 * s
          this.haze.smoke(x + rnd(0.6 * s), g + h, z + rnd(0.6 * s), wx * (0.5 + k) + rnd(0.3), 1.4 + Math.random() * 1.2, wz * (0.5 + k) + rnd(0.3), 3 + Math.random() * 1.8, (40 + Math.random() * 40) * s, 0.08 + Math.random() * 0.22)
        }
        for (let n = this.take(a, 'embers', f.fire.count(R.embers * s), dt, fade); n > 0; n--) {
          this.glow.emberFall(x + rnd(1.2 * s), g + 0.5 + Math.random() * 2.5 * s, z + rnd(1.2 * s), wx * 0.6 + rnd(0.8), 1.5 + Math.random() * 2.5, wz * 0.6 + rnd(0.8), g)
        }
        if (k < 0.55) {
          for (let n = this.take(a, 'bed', f.fire.count(R.bed * s), dt, 1 - k / 0.55); n > 0; n--) {
            const r = Math.sqrt(Math.random()) * 1.6 * s
            const an = Math.random() * Math.PI * 2
            const px = x + Math.cos(an) * r
            const pz = z + Math.sin(an) * r
            this.glow.flame(px, surfaceAt(px, pz) + 0.1, pz, rnd(0.2), 0.8 + Math.random() * 0.9, rnd(0.2), 0.35 + Math.random() * 0.3, 9 + Math.random() * 10)
          }
        }
      } else if (a.el === 'water') {
        if (k < 0.5) {
          for (let n = this.take(a, 'drips', f.water.count(R.drips * s), dt, 1 - k / 0.5); n > 0; n--) {
            const r = Math.sqrt(Math.random()) * 2.2 * s
            const an = Math.random() * Math.PI * 2
            this.glow.droplet(x + Math.cos(an) * r, g + 2.4 * s + Math.random() * 1.5, z + Math.sin(an) * r, rnd(0.3), -1 - Math.random() * 2, rnd(0.3), g, 3 + Math.random() * 4, 2)
          }
        }
        for (let n = this.take(a, 'mist', f.water.count(R.mist * s), dt, fade); n > 0; n--) {
          const an = Math.random() * Math.PI * 2
          const sp = 0.8 + Math.random() * 1.4
          this.haze.mist(x + rnd(1.5 * s), g + 0.3 + Math.random() * 0.8, z + rnd(1.5 * s), Math.cos(an) * sp + wx * 0.5, 0.05, Math.sin(an) * sp + wz * 0.5, 2.2 + Math.random() * 1.2, (50 + Math.random() * 40) * s)
        }
      } else if (a.el === 'earth') {
        for (let n = this.take(a, 'dust', f.earth.count(R.dust * s), dt, fade); n > 0; n--) {
          const an = Math.random() * Math.PI * 2
          const r = (1 + k * 3) * s
          const sp = 0.5 + Math.random() * 1.2
          this.haze.dust(x + Math.cos(an) * r * Math.random(), g + 0.2 + Math.random() * (1.2 + s), z + Math.sin(an) * r * Math.random(), Math.cos(an) * sp + wx, 0.15 + Math.random() * 0.35, Math.sin(an) * sp + wz, 2.8 + Math.random() * 1.6, (60 + Math.random() * 60) * s, Math.random() < 0.5 ? 0x9e8c6e : 0xb3a284, g)
        }
        if (k < 0.3) {
          for (let n = this.take(a, 'rain', f.earth.count(R.rain * s), dt, 1 - k / 0.3); n > 0; n--) {
            const r = Math.sqrt(Math.random()) * 2.5 * s
            const an = Math.random() * Math.PI * 2
            this.haze.grit(x + Math.cos(an) * r, g + 3 * s + Math.random() * 2, z + Math.sin(an) * r, rnd(0.5), -0.5 - Math.random(), rnd(0.5), g)
          }
        }
      } else {
        // a dust devil: particles placed on a rising spiral that turns fast and drifts down the wind
        a.spin += dt * 7
        const cx = x + wx * a.t * 1.5
        const cz = z + wz * a.t * 1.5
        const cg = surfaceAt(cx, cz)
        for (let n = this.take(a, 'devil', f.air.count(R.devil * s, 'dust'), dt, fade); n > 0; n--) {
          const h = Math.random() * 4 * s
          const r = (0.5 + h * 0.35) * (0.8 + Math.random() * 0.4)
          const an = a.spin + h * 1.3 + Math.random() * 0.6
          const tx = -Math.sin(an)
          const tz = Math.cos(an)
          this.haze.dust(cx + Math.cos(an) * r, cg + 0.1 + h, cz + Math.sin(an) * r, tx * 6 + wx, 1.6, tz * 6 + wz, 0.7 + Math.random() * 0.4, (16 + Math.random() * 16) * s, 0xc2b69c, cg)
        }
        for (let n = this.take(a, 'leaves', f.air.count(R.leaves * s, 'leaves'), dt, fade); n > 0; n--) {
          const an = a.spin + Math.random() * 6.28
          const r = 0.8 + Math.random() * s
          this.haze.leafFall(cx + Math.cos(an) * r, cg + 0.5 + Math.random() * 2 * s, cz + Math.sin(an) * r, -Math.sin(an) * 5 + wx, 2 + Math.random() * 2, Math.cos(an) * 5 + wz, cg, LEAVES[Math.floor(Math.random() * LEAVES.length)])
        }
      }
    }
    this.glow.update(dt)
    this.haze.update(dt)
  }

  live(): number {
    return this.list.length
  }

  clear(): void {
    this.list = []
  }
}

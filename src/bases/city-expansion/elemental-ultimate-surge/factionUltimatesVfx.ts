// The four ultimates on screen: `gather` while the power is drawn in, `blast` when the blow lands, `update` once a tick.
// Everything is made when this is built and only moved after that: no lights, and nothing compiled in the middle of a fight
// once `warm` has run. Decides nothing; who is hit is elementalSurge.ts.
import * as THREE from 'three'
import { FxBus } from '../../../game/fx.ts'
import { plumes } from '../../../game/plumes.ts'
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { glacier, plates, smooth } from './ultimateLayout.ts'
import { Glacier, SLOTS, Shatter, eruption, vortex, type Shot } from './ultimateMeshes.ts'
import { ULTIMATES, blastFront, blastHalf, blastReach, type Blast } from './ultimates.ts'

export type SurgeTier = 'low' | 'medium' | 'high'

/** What each quality draws: the share of the small things, blades of ice, plates of rock. */
export const SURGE_TIERS: Readonly<Record<SurgeTier, { small: number; blades: number; plates: number }>> = {
  low: { small: 0.4, blades: 16, plates: 20 },
  medium: { small: 0.7, blades: 24, plates: 28 },
  high: { small: 1, blades: Glacier.MOST, plates: Shatter.MOST },
}

export interface UltimatesVfxOptions {
  /** the ground's height at a place; flat at 0 without it */
  ground?: (x: number, z: number) => number
  tier?: SurgeTier
  /** the game's own particles, glowing and covering; without them this brings two pools of its own */
  fx?: FxBus
  smoke?: FxBus
}

const TAU = Math.PI * 2
const LEAVES = [0x7c8a3a, 0xa8752c, 0x8f5a2a, 0x5f7a35] as const

export class FactionUltimatesVfx {
  readonly group = new THREE.Group()
  /** blasts so far */
  made = 0

  private readonly time = { value: 0 }
  private readonly ground: (x: number, z: number) => number
  private readonly shots: Record<FactionId, Shot[]>
  private readonly flame = eruption(this.time)
  private readonly gale = vortex(this.time)
  private readonly tide: Glacier
  private readonly stone: Shatter
  private readonly fx: FxBus
  private readonly smoke: FxBus
  private readonly own: FxBus[] = []
  private readonly rnd = makeRng(82)
  /** the sun being gathered, and whether it was asked for since the last tick */
  private sun: Shot | null = null
  private sunFed = false
  /** parts of a small thing still owed, by what throws them */
  private readonly owed = new Map<string, number>()
  private tier: SurgeTier

  constructor(scene: THREE.Scene, options: UltimatesVfxOptions = {}) {
    this.tier = options.tier ?? 'medium'
    this.ground = options.ground ?? (() => 0)
    const mine = (blend: 'add' | 'normal'): FxBus => {
      const bus = new FxBus(scene, { size: 360, blend })
      this.own.push(bus)
      return bus
    }
    this.fx = options.fx ?? mine('add')
    this.smoke = options.smoke ?? mine('normal')
    this.tide = new Glacier(this.time, this.ground)
    this.stone = new Shatter(this.ground)
    const row = (): Shot[] => Array.from({ length: SLOTS }, () => ({ on: false, age: 0, x: 0, y: 0, z: 0, yaw: 0, sin: 0, cos: 1, reach: 1, seed: 0, tiltX: 0, tiltZ: 0 }))
    this.shots = { stone: row(), tide: row(), flame: row(), gale: row() }
    this.group.name = 'faction-ultimates'
    this.group.add(this.stone.cracks, this.stone.plates, this.tide.ice, this.tide.wave, this.flame.mesh, this.gale.mesh)
    scene.add(this.group)
  }

  setTier(tier: SurgeTier): void {
    this.tier = tier
  }

  /**
   * The power being drawn in round a fighter whose feet are at (x, y, z), `k` (0..1) of the way to the blow. Every tick from the
   * press until the blast, on the ground or on the way down.
   */
  gather(faction: FactionId, x: number, y: number, z: number, yaw: number, k: number, dt: number): void {
    const { fx, smoke } = this
    const n = (what: string, rate: number): number => this.due(`gather-${faction}-${what}`, rate * dt)
    const floor = this.ground(x, z)
    if (faction === 'flame') {
      this.sun ??= this.free('flame')
      this.set(this.sun, x, y, z, yaw)
      this.sun.age = Math.min(k, 0.999) - 1
      this.sunFed = true
      for (let i = n('spark', 46); i > 0; i--) {
        const a = this.rnd() * TAU, r = 0.7 + this.rnd() * 0.9, h = 1.6 + this.rnd() * 1.5
        fx.swirl('ember', x + Math.sin(a) * r, y + h, z + Math.cos(a) * r, x, z, 7, -r / 0.45, (2.4 - h) / 0.45, 0.45, 5 + this.rnd() * 5)
      }
    } else if (faction === 'tide') {
      for (let i = n('drop', 60); i > 0; i--) {
        const a = this.rnd() * TAU, r = 1 + this.rnd() * 1.1
        smoke.swirl('grit', x + Math.sin(a) * r, y + 0.1 + this.rnd() * 0.5, z + Math.cos(a) * r, x, z, 5.5, -0.8, 3.4, 0.7, 2 + this.rnd() * 2.5, this.rnd() < 0.5 ? 0xe8f7fb : 0x7cc4d8)
      }
      for (let i = n('glint', 12); i > 0; i--) fx.glint(x + (this.rnd() - 0.5) * 2.4, y + 0.6 + this.rnd() * 2, z + (this.rnd() - 0.5) * 2.4, 0, 0.5, 0, 0.35, 9)
      for (let i = n('coil', 9); i > 0; i--) plumes()?.coil(x, y + 0.15, z, 1.1 + 0.5 * this.rnd(), 7, 2.4, 0.6, 0.34, floor, 2.4, 0x9ed8e6, 0.65)
    } else if (faction === 'stone') {
      for (let i = n('grit', 50); i > 0; i--) {
        const a = this.rnd() * TAU, r = 0.6 + this.rnd() * 1.5
        smoke.swirl('grit', x + Math.sin(a) * r, floor + 0.05, z + Math.cos(a) * r, x, z, 0.7, 0, 1 + 2.4 * k * this.rnd(), 0.75, 3 + this.rnd() * 4, this.rnd() < 0.5 ? 0x6e6153 : 0x9a8b74)
      }
      for (let i = n('dust', 8); i > 0; i--) this.dust(x, floor + 0.15, z, 1.2, 0.7, 0.9)
    } else {
      for (let i = n('leaf', 26); i > 0; i--) {
        const a = this.rnd() * TAU, r = 1.8 + this.rnd() * 1.6
        smoke.swirl(this.rnd() < 0.6 ? 'leaf' : 'grit', x + Math.sin(a) * r, floor + 0.1 + this.rnd() * 0.6, z + Math.cos(a) * r, x, z, 5, -1.3, 1.6, 0.9, 5 + this.rnd() * 4, LEAVES[Math.floor(this.rnd() * 4)])
      }
      for (let i = n('coil', 16); i > 0; i--) plumes()?.coil(x, y + 0.1 + this.rnd() * 0.9, z, 0.9 + this.rnd(), 9, 1.8, 0.5, 0.42, floor, 2.2, 0xe8eef0, 0.5)
    }
  }

  /** The blow has landed. `late`: how long ago, for one in the middle of a long tick. Draw it before `update`. */
  blast(b: Blast, late = 0): void {
    const row = this.shots[b.faction]
    const s = b.faction === 'flame' && this.sun ? this.sun : this.free(b.faction)
    this.sun = b.faction === 'flame' ? null : this.sun
    this.set(s, b.x, b.y, b.z, b.yaw)
    s.age = late
    s.reach = blastReach(b.faction, b.drop)
    s.seed = this.rnd()
    this.made++
    const slot = row.indexOf(s), t = SURGE_TIERS[this.tier]
    if (b.faction === 'tide') this.tide.blades[slot] = glacier(t.blades, s.reach, s.seed)
    if (b.faction === 'stone') this.stone.rows[slot] = plates(t.plates, s.reach, s.seed)
    this.open(b.faction, s)
    this.draw()
  }

  update(dt: number): void {
    if (!(dt > 0)) return
    this.time.value = (this.time.value + dt) % 600
    // (the wind-up was broken off)
    if (this.sun && !this.sunFed) {
      this.sun.on = false
      this.sun = null
    }
    this.sunFed = false
    for (const f of FACTION_IDS)
      for (const s of this.shots[f]) {
        if (!s.on || s === this.sun) continue
        const was = s.age
        s.age += dt
        if (s.age >= ULTIMATES[f].life) s.on = false
        else this.trail(f, s, was, dt)
      }
    this.draw()
    for (const bus of this.own) bus.update(dt)
  }

  /** For a host that gave no particles of its own: once a frame, so theirs are the right size on this screen. */
  syncScale(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    for (const bus of this.own) bus.syncScale(renderer, camera)
  }

  /**
   * Behind a loading screen, once: draws one frame with one of each out, so every program is made now and not at the first
   * blow. `target`: the picture the page draws its scene into, null for the screen.
   */
  warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null = null): void {
    for (const f of FACTION_IDS) {
      const s = this.shots[f][0]
      this.set(s, 0, 0, 0, 0)
      Object.assign(s, { reach: ULTIMATES[f].reach, age: 0.5, seed: 0.5 })
      // (enough blades that some of the early ones stand already)
      if (f === 'tide') this.tide.blades[0] = glacier(12, s.reach, 0.5)
      if (f === 'stone') this.stone.rows[0] = plates(3, s.reach, 0.5)
    }
    this.draw()
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(was)
    this.clear()
  }

  /** How many are out. */
  get live(): number {
    return FACTION_IDS.reduce((n, f) => n + this.shots[f].filter((s) => s.on).length, 0)
  }

  /** The match is over, the place has changed. */
  clear(): void {
    for (const f of FACTION_IDS) for (const s of this.shots[f]) s.on = false
    this.sun = null
    this.owed.clear()
    this.draw()
  }

  /** With the scene. (Its own two pools of particles have no way to be given back: drop the scene with them.) */
  dispose(): void {
    this.group.removeFromParent()
    for (const part of [this.flame, this.gale, this.tide, this.stone]) part.dispose()
  }

  // ---------------------------------------------------------------------------------------------- the small things

  private open(f: FactionId, s: Shot): void {
    const { x, y, z } = s
    const soft = plumes()
    if (f === 'flame') {
      soft?.fireball(x, y + 0.7, z, y, 3.2)
      for (let i = this.n(70); i > 0; i--) {
        const a = this.rnd() * TAU, v = 3 + this.rnd() * 8
        this.fx.spark(x, y + 0.6, z, Math.sin(a) * v, 4 + this.rnd() * 8, Math.cos(a) * v, y)
      }
    } else if (f === 'tide') {
      soft?.burst(x + s.sin * 1.2, y + 0.3, z + s.cos * 1.2, y, 1.6)
    } else if (f === 'stone') {
      for (let i = this.n(80); i > 0; i--) {
        const a = this.rnd() * TAU, v = 1.5 + this.rnd() * 7
        this.smoke.grit(x + Math.sin(a) * 0.6, y + 0.2, z + Math.cos(a) * 0.6, Math.sin(a) * v, 4 + this.rnd() * 7, Math.cos(a) * v, y)
      }
      for (let i = this.n(12); i > 0; i--) this.dust(x, y + 0.2, z, 5, 1.6, 1.4)
    } else {
      for (let i = this.n(10); i > 0; i--) this.dust(x, y + 0.2, z, 3, 0.8, 1)
    }
  }

  private trail(f: FactionId, s: Shot, was: number, dt: number): void {
    const u = ULTIMATES[f], k = s.age / u.life
    const front = blastFront(f, s.age, s.reach)
    const due = (what: string, rate: number): number => this.due(`${f}-${what}`, rate * dt)
    const runs = s.age > u.delay && s.age < u.delay + u.run
    const at = (r: number, a: number): [number, number, number] => {
      const x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r
      return [x, this.ground(x, z), z]
    }
    if (f === 'flame') {
      for (let i = due('front', runs ? 90 : 0); i > 0; i--) {
        const a = this.rnd() * TAU, [x, y, z] = at(front, a)
        plumes()?.flame(x, y + 0.3, z, Math.sin(a) * 4, 1.5 + this.rnd() * 2, Math.cos(a) * 4, 0.5, 1 + this.rnd() * 0.7, y)
      }
      for (let i = due('ember', 60 * (1 - k)); i > 0; i--) {
        const [x, y, z] = at(Math.sqrt(this.rnd()) * front, this.rnd() * TAU)
        this.fx.ember(x, y + 0.2, z, y, (this.rnd() - 0.5) * 1.4, (this.rnd() - 0.5) * 1.4)
      }
      for (let i = due('smoke', k > 0.25 ? 14 : 0); i > 0; i--) {
        const [x, y, z] = at(Math.sqrt(this.rnd()) * front, this.rnd() * TAU)
        this.smoke.smoke(x, y + 0.5, z, 0.3, 1.4, 0.2, 1.2, 46, 0.2)
      }
    } else if (f === 'tide') {
      const half = blastHalf('tide', front, s.reach), high = Glacier.height(s.age)
      for (let i = due('spray', runs ? 130 : 0); i > 0; i--) {
        const w = this.rnd() * 2 - 1, left = w * half * 0.92, ahead = front - 1.1 * w * w
        const x = s.x + s.cos * left + s.sin * ahead, z = s.z - s.sin * left + s.cos * ahead, y = this.ground(x, z)
        const h = high * Math.sqrt(1 - w * w)
        if (i % 4) this.smoke.droplet(x, y + h * (0.7 + 0.35 * this.rnd()), z, s.sin * (5 + this.rnd() * 6), 1 + this.rnd() * 3.5, s.cos * (5 + this.rnd() * 6), y)
        else plumes()?.smoke(x, y + (i % 8 ? 0.25 : h), z, s.sin * 7, 0.8 + this.rnd(), s.cos * 7, 0.7, 0.9 + this.rnd() * 0.6, y, 0xeaf4f6, 0.5, -1)
      }
      const cold = s.age > u.run * 0.8 && s.age < u.life - 0.45
      for (let i = due('glint', cold ? 40 : 0); i > 0; i--) {
        const left = (this.rnd() * 2 - 1) * half, ahead = s.reach - 0.4 - this.rnd() * 2
        const x = s.x + s.cos * left + s.sin * ahead, z = s.z - s.sin * left + s.cos * ahead
        this.fx.glint(x, this.ground(x, z) + this.rnd() * 2.8, z, 0, 0.2, 0, 0.4, 10)
      }
      // the ice lets go: it breaks where it stands
      const end = u.life - 0.4
      if (was < end && s.age >= end)
        for (const b of this.tide.blades[this.shots.tide.indexOf(s)])
          for (let i = this.n(b.tall * 2.4); i > 0; i--) {
            const x = s.x + s.cos * b.left + s.sin * b.ahead, z = s.z - s.sin * b.left + s.cos * b.ahead, y = this.ground(x, z)
            this.smoke.grit(x, y + this.rnd() * b.tall, z, (this.rnd() - 0.5) * 5, 1 + this.rnd() * 3, (this.rnd() - 0.5) * 5, y, this.rnd() < 0.5 ? 0xd9f0f7 : 0x8cc6dc)
          }
    } else if (f === 'stone') {
      // dust and grit where a plate breaks through
      for (const p of this.stone.rows[this.shots.stone.indexOf(s)]) {
        if (p.at < was || p.at >= s.age) continue
        const a = s.yaw + p.angle, [x, y, z] = at(p.out, a)
        for (let i = this.n(1.6); i > 0; i--) this.dust(x, y + 0.2, z, 1.6, 1 + p.tall * 0.5, 0.9 + p.tall * 0.25)
        for (let i = this.n(5); i > 0; i--) this.smoke.grit(x, y + 0.3, z, Math.sin(a) * 2 + (this.rnd() - 0.5) * 4, 3 + this.rnd() * 5, Math.cos(a) * 2 + (this.rnd() - 0.5) * 4, y)
      }
      for (let i = due('crumb', s.age > u.life - 0.5 ? 90 : 0); i > 0; i--) {
        const [x, y, z] = at(s.reach * (0.25 + 0.7 * this.rnd()), this.rnd() * TAU)
        this.smoke.grit(x, y + this.rnd() * 1.4, z, (this.rnd() - 0.5) * 2, 0.5, (this.rnd() - 0.5) * 2, y)
      }
    } else {
      const drawn = s.age < u.delay
      const wide = s.reach * (1 - 0.65 * smooth(0, u.delay, s.age))
      for (let i = due('leaf', drawn ? 85 : 0); i > 0; i--) {
        const [x, y, z] = at(wide * (0.35 + 0.65 * this.rnd()), this.rnd() * TAU)
        const leaf = this.rnd() < 0.6
        this.smoke.swirl(leaf ? 'leaf' : 'grit', x, y + 0.1 + this.rnd(), z, s.x, s.z, 6.5, -3.2, 2 + this.rnd() * 5, 1, 5 + this.rnd() * 5, leaf ? LEAVES[Math.floor(this.rnd() * 4)] : 0x7d6d5a)
      }
      for (let i = due('coil', drawn ? 42 : 0); i > 0; i--) {
        const h = this.rnd()
        plumes()?.coil(s.x, s.y + 0.2 + h * 6, s.z, 0.9 + 2.1 * h, 9 - 3 * h, 2.5, 0.5, 0.5 + 0.5 * h, s.y, 2, h < 0.3 ? 0xcdbb9c : 0xe8eef0, 0.5, 0.2)
      }
      if (was < u.delay && s.age >= u.delay) {
        plumes()?.gust(s.x, s.z, s.y, 3)
        for (let i = this.n(60); i > 0; i--) {
          const a = this.rnd() * TAU, v = 7 + this.rnd() * 9
          this.smoke.leafFall(s.x + Math.sin(a), s.y + 0.5 + this.rnd() * 3, s.z + Math.cos(a), Math.sin(a) * v, 2 + this.rnd() * 4, Math.cos(a) * v, s.y, LEAVES[Math.floor(this.rnd() * 4)])
        }
      }
    }
  }

  private dust(x: number, y: number, z: number, out: number, up: number, size: number): void {
    const a = this.rnd() * TAU, v = out * (0.5 + this.rnd() * 0.7)
    this.smoke.dust(x + Math.sin(a) * 0.4, y, z + Math.cos(a) * 0.4, Math.sin(a) * v, up * (0.5 + this.rnd()), Math.cos(a) * v, 1 + this.rnd() * 0.6, 34 * size, 0x9c8767, y - 0.2)
  }

  /** So many of a burst on this quality. */
  private n(many: number): number {
    return Math.floor(many * SURGE_TIERS[this.tier].small + this.rnd())
  }

  /** So many of something that comes steadily; what is left over waits for the next tick. */
  private due(what: string, many: number): number {
    const v = (this.owed.get(what) ?? 0) + many * SURGE_TIERS[this.tier].small
    const whole = Math.floor(v)
    this.owed.set(what, v - whole)
    return whole
  }

  private free(f: FactionId): Shot {
    const row = this.shots[f]
    return row.find((s) => !s.on) ?? row.reduce((a, b) => (b.age > a.age ? b : a))
  }

  private set(s: Shot, x: number, y: number, z: number, yaw: number): void {
    s.on = true
    Object.assign(s, { x, y, z, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw) })
    // (the lie of the ground about it; a wall or a ditch beside it is not a slope)
    const r = 3, lie = (a: number, b: number): number => Math.max(-0.35, Math.min(0.35, (a - b) / (2 * r)))
    s.tiltX = lie(this.ground(x + r, z), this.ground(x - r, z))
    s.tiltZ = lie(this.ground(x, z + r), this.ground(x, z - r))
  }

  private draw(): void {
    this.flame.draw(this.shots.flame)
    this.gale.draw(this.shots.gale)
    this.tide.draw(this.shots.tide)
    this.stone.draw(this.shots.stone)
  }
}

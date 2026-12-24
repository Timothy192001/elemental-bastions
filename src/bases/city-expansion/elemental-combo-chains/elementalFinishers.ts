// The four finishers on screen: `cast` one when its blow lands, `update` once a tick. Everything is made when this is built
// (six meshes, no lights) and only moved after that: no shader or buffer is made in the middle of a fight.
import * as THREE from 'three'
import { FACTION_IDS, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { FINISHERS, finisherFront, finisherHalf } from './comboChains.ts'
import { Bedrock, Breaker, MOST_PILLARS, SLOTS, crescent, cyclone, pillarRow, type Cast } from './finisherMeshes.ts'
import { Motes } from './motes.ts'

export type FinisherTier = 'low' | 'medium' | 'high'

/** What each quality draws: the share of the small things, and the columns of a Bedrock Surge. */
export const FINISHER_TIERS: Readonly<Record<FinisherTier, { motes: number; pillars: number }>> = {
  low: { motes: 0.4, pillars: 6 },
  medium: { motes: 0.7, pillars: 9 },
  high: { motes: 1, pillars: MOST_PILLARS },
}
const MOST_MOTES = 420

export interface FinisherOptions {
  /** the ground's height at a place; flat at 0 without it */
  ground?: (x: number, z: number) => number
  tier?: FinisherTier
}

const DUST = [0xb09a78, 0x9c8767] as const
const SPRAY = [0xeaf5f8, 0xb9dbe4] as const
const AIR = [0xdfe6e4, 0xc9bfa6] as const

export class ElementalFinishers {
  readonly group = new THREE.Group()
  /** finishers cast so far */
  made = 0

  private readonly time = { value: 0 }
  private readonly casts: Record<FactionId, Cast[]>
  private readonly ground: (x: number, z: number) => number
  private readonly flame = crescent(this.time)
  private readonly gale = cyclone(this.time)
  private readonly tide: Breaker
  private readonly stone: Bedrock
  private readonly motes = new Motes(MOST_MOTES, this.time)
  private readonly rnd: Rng = makeRng(20)
  private readonly owed: Record<FactionId, number> = { stone: 0, tide: 0, flame: 0, gale: 0 }
  private tier: FinisherTier

  constructor(scene: THREE.Object3D, options: FinisherOptions = {}) {
    this.tier = options.tier ?? 'medium'
    this.ground = options.ground ?? (() => 0)
    this.tide = new Breaker(this.time, this.ground)
    this.stone = new Bedrock(this.ground)
    const slots = (): Cast[] => Array.from({ length: SLOTS }, () => ({ on: false, age: 0, x: 0, y: 0, z: 0, yaw: 0, sin: 0, cos: 1, hand: new THREE.Vector3(), seed: 0 }))
    this.casts = { stone: slots(), tide: slots(), flame: slots(), gale: slots() }
    this.group.name = 'elemental-finishers'
    this.group.add(this.stone.cracks, this.stone.columns, this.tide.mesh, this.flame.mesh, this.gale.mesh, this.motes.mesh)
    scene.add(this.group)
  }

  setTier(tier: FinisherTier): void {
    this.tier = tier
  }

  /**
   * The blow has landed: the fighter stands at (x, z) facing `yaw` (0 = +Z). `hand`: where the striking hand is (the tide's
   * lash runs from it). `age`: how long ago it landed, for a blow in the middle of a long tick.
   */
  cast(faction: FactionId, x: number, z: number, yaw: number, hand: THREE.Vector3 | null = null, age = 0): void {
    const row = this.casts[faction]
    let slot = row.findIndex((c) => !c.on)
    if (slot < 0) slot = row.reduce((best, c, i) => (c.age > row[best].age ? i : best), 0)
    const c = row[slot]
    const y = this.ground(x, z)
    Object.assign(c, { on: true, age, x, y, z, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw), seed: this.rnd() })
    if (hand) c.hand.copy(hand)
    else c.hand.set(x + c.sin * 0.5, y + 1.4, z + c.cos * 0.5)
    this.made++
    if (faction === 'stone') this.stone.rows[slot] = pillarRow(FINISHER_TIERS[this.tier].pillars, c.seed)
    this.open(faction, c)
    this.draw()
  }

  /**
   * Behind a loading screen, once: draws one frame with one of each out, so every program (the columns' shadow too) is made
   * now and not at the first blow. `target`: the picture the page draws its scene into, null for the screen.
   */
  warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null = null): void {
    for (const f of FACTION_IDS) this.cast(f, 0, 0, 0, null, 0.3)
    this.time.value += 0.05
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(was)
    this.made -= FACTION_IDS.length
    this.clear()
  }

  update(dt: number): void {
    if (!(dt > 0)) return
    this.time.value += dt
    for (const f of FACTION_IDS)
      for (let s = 0; s < SLOTS; s++) {
        const c = this.casts[f][s]
        if (!c.on) continue
        const was = c.age
        c.age += dt
        if (c.age >= FINISHERS[f].life) c.on = false
        else this.trail(f, c, was, s, dt)
      }
    this.draw()
    this.motes.update()
  }

  /** How many are out. */
  get live(): number {
    return FACTION_IDS.reduce((n, f) => n + this.casts[f].reduce((k, c) => k + (c.on ? 1 : 0), 0), 0)
  }

  /** The match is over, the place has changed. */
  clear(): void {
    for (const f of FACTION_IDS) for (const c of this.casts[f]) c.on = false
    this.motes.clear()
    this.draw()
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.flame, this.gale, this.tide, this.stone, this.motes]) m.dispose()
  }

  private draw(): void {
    this.flame.draw(this.casts.flame, 'flame')
    this.gale.draw(this.casts.gale, 'gale')
    this.tide.draw(this.casts.tide)
    this.stone.draw(this.casts.stone)
  }

  // ---- the small things ----

  /** -1..1 */
  private r(): number {
    return this.rnd() * 2 - 1
  }
  private count(n: number): number {
    return Math.max(1, Math.round(n * FINISHER_TIERS[this.tier].motes))
  }

  /** One mote at `left`, `up`, `ahead` of the fighter, thrown the same way. */
  private put(kind: 'ember' | 'drop' | 'grit' | 'puff', c: Cast, left: number, up: number, ahead: number, vl: number, vu: number, va: number, life: number, size: number, hex?: number): void {
    const x = c.x + c.cos * left + c.sin * ahead, z = c.z - c.sin * left + c.cos * ahead
    const floor = this.ground(x, z)
    this.motes.throw(kind, x, floor + up, z, c.cos * vl + c.sin * va, vu, -c.sin * vl + c.cos * va, life, size, floor, hex)
  }

  /** At the blow itself. */
  private open(f: FactionId, c: Cast): void {
    const { rnd } = this
    if (f === 'flame') for (let i = this.count(16); i > 0; i--) this.put('ember', c, this.r() * 0.4, 1.1 + this.r() * 0.4, 0.6 + rnd() * 0.5, this.r() * 4, 1 + rnd() * 3, 3 + rnd() * 6, 0.4 + rnd() * 0.4, 0.05 + rnd() * 0.05)
    if (f === 'gale') for (let i = this.count(10); i > 0; i--) this.put('puff', c, this.r() * 0.3, 0.2, 0.4, this.r() * 5, 0.3, this.r() * 2 + 1.5, 0.5 + rnd() * 0.4, 0.6 + rnd() * 0.4, AIR[i % 2])
    if (f === 'stone') for (let i = this.count(10); i > 0; i--) this.put('puff', c, this.r() * 0.5, 0.15, 0.4, this.r() * 3.5, 0.6, 1 + rnd() * 2, 0.8 + rnd() * 0.5, 0.7 + rnd() * 0.5, DUST[i % 2])
  }

  /** While it runs: `rate` things a second, whatever the frame rate. */
  private trail(f: FactionId, c: Cast, was: number, slot: number, dt: number): void {
    const { rnd } = this
    const front = finisherFront(f, c.age), half = finisherHalf(f, front)
    if (f === 'stone') {
      // each column throws its own dust and grit as it breaks through
      for (const p of this.stone.rows[slot]) {
        if (p.at <= was || p.at > c.age) continue
        for (let i = this.count(2 + p.tall * 2.4); i > 0; i--) this.put('puff', c, p.left + this.r() * 0.3, 0.25, p.ahead + this.r() * 0.3, this.r() * 2.6, 0.5 + rnd() * 1.6 * p.tall, this.r() * 2, 0.9 + rnd() * 0.7, (0.6 + rnd() * 0.5) * (0.7 + p.wide * 0.6), DUST[i % 2])
        for (let i = this.count(3 + p.tall * 3); i > 0; i--) this.put('grit', c, p.left + this.r() * 0.3, 0.2, p.ahead + this.r() * 0.3, this.r() * 3.2, 2.5 + rnd() * 3.2 * Math.sqrt(p.tall), this.r() * 2.4 + 0.8, 0.7 + rnd() * 0.5, 0.05 + rnd() ** 2 * 0.13, i % 3 ? 0x6f6455 : 0x9a8f7e)
      }
      return
    }
    const going = c.age < FINISHERS[f].run ? 1 : f === 'tide' && c.age < 0.95 ? 0.7 : 0
    this.owed[f] += dt * going * FINISHER_TIERS[this.tier].motes * (f === 'tide' ? 150 : f === 'flame' ? 110 : 70)
    for (; this.owed[f] >= 1; this.owed[f]--) {
      const u = this.r(), pick = rnd()
      if (f === 'flame') {
        const back = 0.68 * half * u * u
        if (pick < 0.84) this.put('ember', c, u * half, 1.15 - u * -0.6 + this.r() * 0.3, front - back, this.r() * 1.6, 0.4 + rnd() * 2, rnd() * 5, 0.35 + rnd() * 0.5, 0.05 + rnd() * 0.07)
        else this.put('puff', c, u * half * 0.8, 1.2 + u * 0.6, front - back - 1, this.r(), 1 + rnd(), 1.5, 0.6 + rnd() * 0.4, 0.4 + rnd() * 0.3, 0x5a5049)
      } else if (f === 'tide') {
        const h = Breaker.height(c.age) * Math.max(0, 1 - u * u) ** 0.55
        const at = front - 1.1 * u * u
        if (pick < 0.7) this.put('drop', c, u * half, h * 0.95, at + 0.1, this.r() * 1.4, 0.6 + rnd() * 2.6, 2 + rnd() * 4, 0.45 + rnd() * 0.35, 0.03 + rnd() ** 2 * 0.07, SPRAY[pick < 0.4 ? 0 : 1])
        else if (pick < 0.85) this.put('puff', c, u * half, h * 0.9, at, this.r(), 0.8, 2.5 + rnd() * 2, 0.35 + rnd() * 0.3, 0.35 + rnd() * 0.35, SPRAY[0])
        else this.put('puff', c, u * half, 0.1, at + 0.4, this.r() * 1.5, 0.4, 2 + rnd() * 2, 0.5 + rnd() * 0.4, 0.45 + rnd() * 0.4, SPRAY[0])
      } else if (pick < 0.65) this.put('puff', c, u * half, 0.15, front - rnd() * 1.6, u * 4, 0.5 + rnd(), 3 + rnd() * 3, 0.5 + rnd() * 0.5, 0.55 + rnd() * 0.5, AIR[pick < 0.3 ? 0 : 1])
      else this.put('grit', c, u * half * 0.8, 0.3 + rnd() * 1.6, front - rnd() * 2, this.r() * 4, 2 + rnd() * 3, 4 + rnd() * 5, 0.6 + rnd() * 0.4, 0.04 + rnd() * 0.06, pick < 0.85 ? 0x7d7a4a : 0xa8743c)
    }
  }
}

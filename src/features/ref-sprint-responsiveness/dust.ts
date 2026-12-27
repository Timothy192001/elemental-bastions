// The player's running dust, in step with the boots. A match asks for it at every 0.8 m of ground, whatever the feet do, and
// the Base throws all of it as a boot comes down. Here the same dust, out of the same pool (src/game/foot-kick-visuals.ts, no
// mesh or draw call of its own), comes as the feet work: a breath where a boot lands, the spray where it pushes off.
import * as THREE from 'three'
import type { Ground, KickKind } from '../../game/foot-kick.ts'
import { FootKicks } from '../../game/foot-kick-visuals.ts'
import { SPRINT } from './rules.ts'

/** Where the player's body and boots are, and how it goes. */
export interface Stand {
  x: number
  z: number
  /** the way it goes (unit vector) and how fast (m/s) */
  ux: number
  uz: number
  speed: number
  /** both boots: x, z, height of the ground */
  readonly boots: Float64Array
  /** seconds since one was last seen coming down */
  seen: number
}

const KINDS: ReadonlySet<KickKind> = new Set<KickKind>(['run', 'sprint', 'start'])

export class StepDust {
  /** for checks */
  readonly made = { plant: 0, push: 0, dig: 0, held: 0 }
  private readonly at: Stand
  private readonly own: FootKicks['kick']
  private readonly tint = new THREE.Color()
  private pool: FootKicks | null = null
  private on: Ground = 'none'
  /** seconds since the game last said what is underfoot */
  private told = Infinity
  private base = false
  private readonly off: () => void

  constructor(at: Stand) {
    this.at = at
    const proto = FootKicks.prototype
    const own = (this.own = proto.kick)
    const self = this
    const kick: FootKicks['kick'] = function (this: FootKicks, kind, on, strength, x, ground, z, dx, dz, tint) {
      if (KINDS.has(kind) && self.hears(this, kind, on, x, z, dx, dz, tint)) return
      own.call(this, kind, on, strength, x, ground, z, dx, dz, tint)
    }
    proto.kick = kick
    this.off = () => {
      if (proto.kick === kick) proto.kick = own
    }
  }

  /** The game throws up a step's dust. True: it is the player's, and it comes with their boots instead. */
  private hears(pool: FootKicks, kind: KickKind, on: Ground, x: number, z: number, dx: number, dz: number, tint: THREE.Color): boolean {
    const { at } = this
    if (at.seen > SPRINT.seen || !this.near(x, z)) return false
    // (thrown back along the run: a foe who comes the other way over the same spot is not the player)
    if (dx * at.ux + dz * at.uz > -0.5) return false
    this.base = pool.mesh.name === 'hero-impact-dust'
    this.pool = pool
    this.on = on
    this.tint.copy(tint)
    this.told = 0
    // the burst a match throws up at the start of a sprint stays; the Base's walk and jog are in step already
    if (this.base ? at.speed < SPRINT.foot.sprint : kind === 'start') return false
    this.made.held++
    // (the Base says it in the very tick the boot is down)
    if (this.base) this.plant(x, z)
    return true
  }

  private near(x: number, z: number): boolean {
    const { at } = this
    const b = at.boots
    return near(x, z, at.x, at.z, 0.09) || near(x, z, b[0], b[1], 0.2) || near(x, z, b[3], b[4], 0.2)
  }

  private get ready(): boolean {
    return this.pool !== null && this.told < SPRINT.seen && this.on !== 'none'
  }

  private plant(x: number, z: number): void {
    const { at } = this
    const b = at.boots
    const side = (x - b[0]) * (x - b[0]) + (z - b[1]) * (z - b[1]) < (x - b[3]) * (x - b[3]) + (z - b[4]) * (z - b[4]) ? 0 : 3
    this.throw('run', 0.5, side)
    this.made.plant++
  }

  private throw(kind: KickKind, strength: number, side: number): void {
    const { at, pool } = this
    if (!pool) return
    const b = at.boots
    this.own.call(pool, kind, this.on, strength, b[side], b[side + 2], b[side + 1], -at.ux, -at.uz, this.tint)
  }

  /** Boot `i` came down (1) or pushed off (-1). `launch`: one of the first of a sprint. */
  step(i: number, how: -1 | 1, launch: boolean): void {
    if (!this.ready) return
    const { speed } = this.at
    if (how > 0) {
      // (the Base's own is on its way: `hears`)
      if (this.base || speed < SPRINT.foot.run) return
      this.throw('run', 0.5, i * 3)
      this.made.plant++
    } else if (speed >= SPRINT.foot.sprint) {
      this.throw(launch ? 'start' : 'sprint', launch ? 0.8 : 1, i * 3)
      this.made.push++
    }
  }

  /** The outer foot digs in for a cut. A match has that already. */
  dig(hard: number, i: number): void {
    if (!this.ready || !this.base) return
    // (the dirt goes on the way it was going)
    const { at } = this
    const b = at.boots
    this.own.call(this.pool!, 'pivot', this.on, hard * 0.7, b[i * 3], b[i * 3 + 2], b[i * 3 + 1], at.ux, at.uz, this.tint)
    this.made.dig++
  }

  update(dt: number): void {
    this.told += dt
  }

  forget(): void {
    this.pool = null
    this.told = Infinity
  }

  dispose(): void {
    this.off()
    this.forget()
  }
}

const near = (x: number, z: number, ax: number, az: number, d2: number): boolean => (x - ax) * (x - ax) + (z - az) * (z - az) < d2

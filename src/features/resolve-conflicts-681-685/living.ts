// The ranks of one siege who are near the camera, handed to the siege's own drawing of a soldier (`Stage3.figure`): the same
// bodies, faces, cloth, arms, stances and strides as the two armies', in the same draw calls. Those further off stay what
// siege-bf-crowd-soldiers makes of them. Everything lives in arrays made once.
import * as THREE from 'three'
import type { Figure } from '../../bases/integration/stage3/index.ts'
import type { Crowd } from '../../game/crowd.ts'
import type { Rank } from '../siege-bf-crowd-soldiers/field.ts'
import { GONE, HERO, KEY, LIVING, bout, met, roleOf, type Quality } from './ranks.ts'

/** Out of every quality's picture (`Rank.density`: a rank is left out from that number up). */
const HIDDEN = 99
/** How many of five are shown, by quality, and how far out of the picture somebody is let go (ranks.ts). */
const DENSITY: Readonly<Record<Quality, number>> = { low: 2, medium: 4, high: 5 }
const MARGIN = 1.65

/** What is read and called of the siege. */
export interface Stage {
  readonly h: { readonly crowd: Crowd }
  readonly match: { readonly hero?: Spot | null }
  figure(f: Figure, dt: number): void
}
export interface Spot { x: number; z: number; up: boolean }

export class Living {
  /** drawn as real soldiers in the last picture, and how far that went */
  drawn = 0
  reach = 0
  readonly posts: readonly Rank[]
  private readonly figures: Figure[]
  private readonly range = { start: 0, count: 0 }
  /** 1 real in the last picture; 2 fallen and gone */
  private readonly state: Uint8Array
  /** seconds since they fell, -1 on their feet */
  private readonly down: Float64Array
  private readonly asideX: Float64Array
  private readonly asideZ: Float64Array
  private readonly turn: Float64Array
  private readonly density: Uint8Array
  private readonly view = new THREE.Frustum()
  private readonly m4 = new THREE.Matrix4()
  private readonly clash = new Float64Array(4)

  constructor(posts: readonly Rank[]) {
    const n = posts.length
    this.posts = posts
    this.figures = new Array<Figure>(n)
    for (let i = 0; i < n; i++) this.figures[i] = this.enlist(i)
    this.state = new Uint8Array(n)
    this.down = new Float64Array(n).fill(-1)
    this.asideX = new Float64Array(n)
    this.asideZ = new Float64Array(n)
    this.turn = new Float64Array(n)
    this.density = Uint8Array.from(posts, (p) => p.density)
  }

  /** Between the crowd's `begin` and `end`, before the ranks themselves are drawn: whoever is drawn here is hidden there. */
  draw(stage: Stage, time: number, dt: number, camera: THREE.Camera, tier: Quality, still: boolean): void {
    const { crowd } = stage.h
    const usual = crowd.farFrom
    if (usual > LIVING.detail) crowd.farFrom = LIVING.detail
    try {
      this.place(stage, time, dt, camera, tier, still)
    } finally {
      crowd.farFrom = usual
    }
  }

  restore(): void {
    for (let i = 0; i < this.posts.length; i++) this.posts[i].density = this.density[i]
  }

  private place(stage: Stage, time: number, dt: number, camera: THREE.Camera, tier: Quality, still: boolean): void {
    const { posts, state, density, clash } = this
    const hero = stage.match.hero
    const near = hero && hero.up ? hero : null
    const shown = DENSITY[tier]
    const most = LIVING.most[tier]
    const far = LIVING.reach[tier]
    if (!this.reach || this.reach > far) this.reach = far
    const { reach } = this
    const { planes } = this.view.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const eye = camera.position
    const k = still ? 0 : 1 - Math.exp(-HERO.quick * dt)
    let n = 0
    posts: for (let i = 0; i < posts.length; i++) {
      const p = posts[i]
      if (state[i] === 2) continue
      const was = state[i] === 1
      const fallen = this.down[i] >= 0
      if (fallen && (this.down[i] += dt) > GONE) {
        state[i] = 2
        p.density = HIDDEN
        continue
      }
      state[i] = 0
      p.density = density[i]
      if (density[i] >= shown) continue
      const walked = Math.min(Math.max(0, time - p.start) * LIVING.march, p.travel)
      const { x } = p
      const z = p.z + p.direction * walked
      const dx = x - eye.x
      const dz = z - eye.z
      const edge = reach + (was ? LIVING.keep : 0)
      if (dx * dx + dz * dz > edge * edge && !fallen) continue
      const y = p.heights[0] + 1.25
      for (let j = 0; j < 6; j++) {
        const { normal, constant } = planes[j]
        if (normal.x * x + normal.y * y + normal.z * z + constant < -MARGIN) continue posts
      }
      if (n >= most + LIVING.over) continue
      n++
      state[i] = 1
      p.density = HIDDEN

      // ---- where they stand and whom they look at ----
      const ahead = p.direction > 0 ? 0 : Math.PI
      let roomX = 0
      let roomZ = 0
      let face = 0
      if (near && !fallen) {
        const hx = near.x - x
        const hz = near.z - z
        const d2 = hx * hx + hz * hz
        if (d2 < HERO.room * HERO.room) {
          const d = Math.sqrt(d2)
          const push = HERO.room - d
          // (somebody right on the hero goes back the way they came)
          roomX = d > 0.05 ? (-hx / d) * push : 0
          roomZ = d > 0.05 ? (-hz / d) * push : -p.direction * push
        }
        const sees = p.fight ? HERO.busy : HERO.sees
        if (p.direction < 0 && d2 < sees * sees) {
          face = Math.atan2(hx, hz) - ahead
          if (face > Math.PI) face -= 2 * Math.PI
          else if (face < -Math.PI) face += 2 * Math.PI
        }
      }
      this.asideX[i] += (roomX - this.asideX[i]) * k
      this.asideZ[i] += (roomZ - this.asideZ[i]) * k
      if (!fallen) this.turn[i] += (face - this.turn[i]) * k

      const f = this.figures[i]
      f.x = x + this.asideX[i]
      f.z = z + this.asideZ[i]
      f.yaw = ahead + this.turn[i]
      f.pace = walked > 0 && walked < p.travel && !still ? LIVING.march : 0
      f.alive = !fallen
      f.deadT = fallen ? this.down[i] : 0
      f.swing = -1
      f.hitT = 9
      if (fallen) f.hitT = f.deadT
      else if (p.fight && !still && face === 0) {
        clash[2] = time
        clash[3] = p.direction > 0 ? p.phase : p.phase - 0.5
        bout(clash, p.direction < 0)
        f.swing = clash[0]
        f.hitT = clash[1]
      }
      stage.figure(f, dt)
    }
    this.drawn = n
    if (n > most) this.reach = Math.max(LIVING.least, reach * 0.97)
    else if (n < most * 0.8 && reach < far) this.reach = Math.min(far, reach + 5 * dt)
  }

  /**
   * The ranks have been drawn: their own numbers are theirs again, and whoever was drawn here gets the soft shadow under their
   * boots that the others have (`Ranks.contact`; the siege's own takes broken numbers, which leaves garbage for each soldier).
   */
  done(contact: THREE.InstancedMesh): void {
    const { posts, density, state, down, figures } = this
    const m = contact.instanceMatrix.array
    const before = contact.count
    let n = before
    for (let i = 0; i < posts.length; i++) {
      if (state[i] !== 1) continue
      const p = posts[i]
      p.density = density[i]
      const f = figures[i]
      if (down[i] >= 0) continue
      const o = n++ * 16
      m[o + 12] = f.x
      m[o + 13] = p.heights[Math.min(p.heights.length - 1, (Math.abs(f.z - p.z) * 2) | 0)] + 0.028
      m[o + 14] = f.z
    }
    if (n === before) return
    contact.count = n
    this.range.count = n * 16
    contact.instanceMatrix.updateRanges[0] = this.range
    contact.instanceMatrix.needsUpdate = true
  }

  /** The hero's punch or kick: whoever of the enemy's ranks it meets goes down. Returns how many. */
  struck(x: number, z: number, yaw: number, reach: number, minDot: number, most: number): number {
    let n = 0
    for (let i = 0; i < this.posts.length && n < most; i++) {
      const f = this.figures[i]
      if (this.state[i] !== 1 || f.side !== 'defender' || this.down[i] >= 0) continue
      if (!met(f.x - x, f.z - z, yaw, reach, minDot)) continue
      this.down[i] = 0
      n++
    }
    return n
  }

  info(): { real: number; reach: number; down: number } {
    let down = 0
    for (const d of this.down) if (d >= 0) down++
    return { real: this.drawn, reach: Math.round(this.reach * 10) / 10, down }
  }

  private enlist(i: number): Figure {
    const p = this.posts[i]
    return {
      key: KEY + i, side: p.direction > 0 ? 'attacker' : 'defender', squad: 'ranks', role: roleOf(i, p.fight, p.trench), tier: 1,
      x: p.x, z: p.z, lift: 0, yaw: 0, scale: p.scale, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null,
    }
  }
}

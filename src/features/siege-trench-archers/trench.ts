// Everybody in the trenches of one siege, as they are drawn: each is one soldier more in the crowd's own meshes, with a bow of
// their own. Everything lives in arrays made once.
import type { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { ARMY } from '../../game/army.ts'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'
import type { TrenchSegment } from '../siege-bf-trench-lines/plan.ts'
import { HANDS, type Shooting } from './bake.ts'
import { ARROW, BOW, Gear, QUIVER } from './gear.ts'
import { ARROW as FLIGHT, FALL, POST, SHOT, flownFor, met, pictureAt, postsOf, shotAt, type Post } from './rules.ts'

export interface Side { el: ElementId; baked: Baked; shot: Shooting }
interface Spot { x: number; z: number; yaw: number; up: boolean }

export class Trench {
  readonly posts: readonly Post[]
  readonly gear: Gear
  /** seconds since they fell, -1 on their feet */
  readonly down: Float64Array
  private readonly crowd: Crowd
  /** how far they have made room along the trench, and how far they have turned to the hero */
  private readonly aside: Float64Array
  private readonly turn: Float64Array
  /** where the arrow in the air left from, and how fast it went: six numbers each */
  private readonly left: Float64Array
  private readonly flown: Float64Array
  private readonly hands = new Float64Array(HANDS)
  private sides: readonly [Side, Side] | null = null
  private time = 0
  drawn = 0

  constructor(cuts: readonly TrenchSegment[], seed: number, crowd: Crowd) {
    this.crowd = crowd
    this.posts = postsOf(cuts, seed)
    const n = this.posts.length
    this.gear = new Gear(n)
    // (for the lab)
    this.gear.group.userData.info = () => ({ ...this.info(), near: (x: number, z: number) => this.posts.reduce((a, b) => ((b.x - x) ** 2 + (b.z - z) ** 2 < (a.x - x) ** 2 + (a.z - z) ** 2 ? b : a)) })
    this.down = new Float64Array(n).fill(-1)
    this.aside = new Float64Array(n)
    this.turn = new Float64Array(n)
    this.left = new Float64Array(n * 6)
    this.flown = new Float64Array(n).fill(-1)
  }

  /** Their soldiers know how to shoot: from now on they are there. */
  arm(sides: readonly [Side, Side]): void {
    this.sides = sides
  }
  get armed(): boolean {
    return !!this.sides
  }

  /** The hero's blow: the enemy's archers within it fall. Returns how many. */
  struck(x: number, z: number, yaw: number, reach: number, minDot: number): number {
    if (!this.sides) return 0
    let n = 0
    for (let i = 0; i < this.posts.length; i++) {
      const p = this.posts[i]
      if (p.side === 'attacker' || this.down[i] >= 0) continue
      const a = this.aside[i]
      if (!met(p.x + a * p.ux - x, p.z + a * p.uz - z, yaw, reach, minDot)) continue
      this.down[i] = 0
      n++
    }
    return n
  }

  draw(dt: number, hero: Spot | null, heightAt: (x: number, z: number) => number, still: boolean): void {
    const { sides, gear, posts, hands, crowd } = this
    if (!sides) return
    this.time += dt
    this.drawn = 0
    gear.begin()
    const k = 1 - Math.exp(-POST.quick * dt)
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i]
      const own = p.side === 'attacker' ? 0 : 1
      const { el, baked, shot } = sides[own]
      const down = this.down[i]
      if (down >= 0 && (this.down[i] = down + dt) > FALL.gone) continue

      // ---- where they stand, and whom they look at ----
      let room = 0
      let face = 0
      if (hero && hero.up && down < 0) {
        const hx = hero.x - p.x
        const hz = hero.z - p.z
        const along = hx * p.ux + hz * p.uz
        const over = hx * p.uz - hz * p.ux
        if (over < 0.9 && over > -0.9 && along < POST.room && along > -POST.room) room = along > 0 ? along - POST.room : along + POST.room
        if (own && hx * hx + hz * hz < POST.sees * POST.sees) {
          face = Math.atan2(hx, hz) - p.yaw
          face = Math.atan2(Math.sin(face), Math.cos(face))
          if (face > POST.turns || face < -POST.turns) face = 0
        }
      }
      this.aside[i] += (room - this.aside[i]) * k
      this.turn[i] += (face - this.turn[i]) * k * 0.5
      const x = p.x + this.aside[i] * p.ux
      const z = p.z + this.aside[i] * p.uz
      const yaw = p.yaw + this.turn[i]
      const floor = heightAt(x, z)
      const { spans } = baked

      if (down >= 0) {
        const sink = Math.max(0, down - FALL.lies) * FALL.sinks
        if (crowd.add(el, x, floor - sink, z, yaw, p.scale, 'death', down * 1.3, 0, 0, 0)) this.drawn++
        continue
      }

      // ---- the soldier: for as long as they are taken in, the crowd's blow is the archer's shot ----
      const t = still ? SHOT.watch : shotAt(this.time, p.own)
      const at = pictureAt(t)
      const { punch } = spans
      spans.punch = shot.span
      const seen = crowd.add(el, x, floor, z, yaw, p.scale, 'punch', at / ARMY.bakeFps, 0, 0, 0)
      spans.punch = punch
      const gone = still ? -1 : flownFor(this.time, p.own)
      if (!seen && gone < 0) {
        this.flown[i] = gone
        continue
      }

      // ---- what they hold: hands and shoulders between the same two pictures ----
      const a = Math.floor(at)
      const q = at - a
      const o = a * HANDS
      const r = Math.min(a + 1, shot.span.frames - 1) * HANDS
      const sin = Math.sin(yaw) * p.scale
      const cos = Math.cos(yaw) * p.scale
      for (let j = 0; j < HANDS; j += 3) {
        const u = shot.hands[o + j] + (shot.hands[r + j] - shot.hands[o + j]) * q
        const v = shot.hands[o + j + 1] + (shot.hands[r + j + 1] - shot.hands[o + j + 1]) * q
        const w = shot.hands[o + j + 2] + (shot.hands[r + j + 2] - shot.hands[o + j + 2]) * q
        const on = j < 9 ? 1 : 0
        hands[j] = u * cos + w * sin + x * on
        hands[j + 1] = v * p.scale + floor * on
        hands[j + 2] = w * cos - u * sin + z * on
      }
      const g = gear.at
      const dx = hands[0] - hands[3]
      const dy = hands[1] - hands[4]
      const dz = hands[2] - hands[5]
      const far = Math.sqrt(dx * dx + dy * dy + dz * dz)
      const nocked = !still && t > SHOT.nock && t < SHOT.loose
      g[3] = dx
      g[4] = dy
      g[5] = dz
      if (seen) {
        this.drawn++
        g[0] = hands[0]
        g[1] = hands[1]
        g[2] = hands[2]
        g[6] = nocked ? Math.max(0, far - 0.15) : 0
        gear.put(BOW, -0.2)
        g[6] = 0
        if (nocked) {
          g[0] = hands[3]
          g[1] = hands[4]
          g[2] = hands[5]
          gear.put(ARROW, 0)
        }
      }

      // ---- the arrow in the air ----
      const l = i * 6
      const was = this.flown[i]
      this.flown[i] = gone
      if (gone >= 0) {
        if (was < 0 || gone < was) {
          this.left[l] = hands[3]
          this.left[l + 1] = hands[4]
          this.left[l + 2] = hands[5]
          // (as the bow points at the moment of the loose, a little of everybody's own in it)
          const v = FLIGHT.speed / (far || 1)
          this.left[l + 3] = dx * v
          this.left[l + 4] = dy * v
          this.left[l + 5] = dz * v
        }
        this.fly(l, gone)
      }

      if (!seen) continue
      // ---- the quiver: behind the shoulders, whichever way they are turned ----
      const lx = hands[9]
      const lz = hands[11]
      const lean = hands[10]
      g[0] = hands[6] + lz * 0.2 + lx * -0.05
      g[1] = hands[7] - 0.2
      g[2] = hands[8] - lx * 0.2 + lz * -0.05
      g[3] = -lz
      g[4] = lean * 0.3
      g[5] = lx
      gear.put(QUIVER, -0.42)
    }
    gear.end()
  }

  /** The arrow that left `gone` seconds ago: on its way, or standing where it went in. */
  private fly(l: number, gone: number): void {
    const { left } = this
    const g = this.gear.at
    // (it comes down on the open field, as high as the bow's own trench is deep)
    const v = left[l + 4]
    const lands = (v + Math.sqrt(v * v + 2 * FLIGHT.gravity * Math.max(0.2, left[l + 1] - 0.1))) / FLIGHT.gravity
    const t = Math.min(gone, lands)
    if (gone > lands + FLIGHT.sticks) return
    g[0] = left[l] + left[l + 3] * t
    g[1] = left[l + 1] + v * t - 0.5 * FLIGHT.gravity * t * t
    g[2] = left[l + 2] + left[l + 5] * t
    g[3] = left[l + 3]
    g[4] = v - FLIGHT.gravity * t
    g[5] = left[l + 5]
    g[6] = 0
    this.gear.put(ARROW, 0)
  }

  info(): { armed: boolean; posts: number; drawn: number; bows: number; arrows: number; down: number } {
    return { armed: this.armed, posts: this.posts.length, drawn: this.drawn, bows: this.gear.count(BOW), arrows: this.gear.count(ARROW), down: this.down.filter((d) => d >= 0).length }
  }

  dispose(): void {
    this.gear.dispose()
  }
}

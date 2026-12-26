// The wall-archers of one raid (no page, nothing drawn): they stand in the gaps the garrison leaves free, and loose a volley
// of their element every few seconds, whatever the garrison's order is. They only read the raid, and shoot through its own
// `shots`; so arrows, impacts and hits are drawn, heard and counted like every other of the garrison.
import type { Vec3 } from '../../bases/city-expansion/wall-defense/ballistics.ts'
import { RAMPART, type Area } from '../../bases/city-expansion/wall-defense/rampartWalkway.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { ARCHERS, VOLLEY, canReach, markOf, pickOf, postsOf, type Spot } from './rules.ts'

type Raider = CityDefense['raid']['raiders'][number]
export type Raided = Pick<CityDefense, 'raid' | 'walls'>

/** Has everything `GarrisonVisuals` and the realistic bodies read of a soldier. */
export interface Archer {
  id: number
  role: 'archer'
  x: number
  y: number
  z: number
  yaw: number
  vx: number
  vz: number
  hp: number
  stride: number
  since: number
  arrived: boolean
  post: null
  readonly spot: Spot
  /** s until they let go, and at whom; null: not in this volley */
  wait: number
  foe: Raider | null
}

/** ids of their own: the garrison has 1 and up */
const FIRST_ID = 701

export class WallArchers {
  readonly men: Archer[]
  /** the toggle in the Orders drawer: every arrow of a volley at one mark */
  focus = false
  volleys = 0
  loosed = 0
  /** the raider everybody shot at last */
  mark = 0
  private readonly raid: Raided
  private readonly gateZ: number
  private readonly onVolley: ((at: Archer) => void) | undefined
  private left: number = ARCHERS.first
  /** the volley `onVolley` was last told of */
  private told = 0
  private readonly taken: number[] = []
  private readonly to: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly from: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly v: Vec3 = { x: 0, y: 0, z: 0 }
  /** out here (z) no masonry stands any more */
  private readonly past: number
  /** what stands between the archers and the road */
  private readonly stone: readonly (Area & { y0: number; top: number })[]

  /** `onVolley`: the first arrow of one is on its way. */
  constructor(raid: Raided, onVolley?: (at: Archer) => void) {
    this.raid = raid
    this.onVolley = onVolley
    const { plan } = raid.walls.space
    this.gateZ = plan.gate.maxZ
    this.past = plan.layout.walls.outer.maxZ + RAMPART.bastion.depth + 0.1
    const near = plan.layout.walls.inner.maxZ - RAMPART.overhang
    this.stone = [
      ...plan.blocks.filter((b) => b.maxZ > near && b.top > plan.height - 1),
      ...plan.merlons.filter((m) => m.maxZ > near).map((m) => ({ ...m, y0: m.y, top: m.y + RAMPART.merlon })),
    ]
    this.men = postsOf(plan).map((spot, i) => ({
      id: FIRST_ID + i, role: 'archer', x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw, vx: 0, vz: 0, hp: 100, stride: i, since: 99, arrived: true, post: null, spot, wait: 0, foe: null,
    }))
  }

  /** `dt`: seconds the raid itself has moved on. */
  update(dt: number): void {
    if (!(dt > 0)) return
    const { raid } = this.raid
    if (raid.over) for (const m of this.men) m.foe = null
    else {
      this.left -= dt
      if (this.left <= 0) {
        if (this.call()) this.left = ARCHERS.every
        // (nobody in range: look again soon, and give the first of them a moment)
        else this.left = ARCHERS.first
      }
    }
    for (const m of this.men) {
      m.since += dt
      this.stand(m, dt)
      if (!m.foe) continue
      m.wait -= dt
      if (m.wait <= 0) this.loose(m)
    }
  }

  /** Gives everybody their target. False: nobody can be reached. */
  private call(): boolean {
    const { raiders } = this.raid.raid
    const atGate = markOf(raiders, this.gateZ, ARCHERS.gate, this.mark)
    const mark = atGate ?? (this.focus ? markOf(raiders, this.gateZ, ARCHERS.range, this.mark) : null)
    this.taken.length = 0
    let n = 0
    for (const m of this.men) {
      m.foe = null
      if (this.pressed(m)) continue
      // (over the gate everybody shoots at the mark; the others at the road beyond it, as long as anybody is there)
      const own = !this.focus && !(mark && Math.abs(m.spot.x) < ARCHERS.inner)
      const foe = (own ? pickOf(m, raiders, mark ? this.gateZ + ARCHERS.gate : -Infinity, this.taken) : null) ?? mark
      if (!foe || !canReach(m, foe)) continue
      if (foe === mark) this.mark = foe.id
      else this.taken.push(foe.id)
      m.foe = foe
      m.wait = n++ * ARCHERS.ripple
    }
    if (n) this.volleys++
    return n > 0
  }

  private pressed(m: Archer): boolean {
    for (const f of this.raid.raid.raiders) if (f.hp > 0 && f.y > m.y - 1.5 && Math.hypot(f.x - m.x, f.z - m.z) < ARCHERS.pressed) return true
    return false
  }

  /** In their gap, looking at the target; a step aside while one of the garrison is posted there. */
  private stand(m: Archer, dt: number): void {
    let x = m.spot.x
    for (const s of this.raid.walls.garrison.soldiers) {
      if (s.hp > 0 && s.post?.up && Math.abs(s.post.x - x) < ARCHERS.room && Math.abs(s.post.z - m.spot.z) < 1.2) {
        x += Math.sign(m.spot.x) * ARCHERS.aside
        break
      }
    }
    const off = x - m.x
    const step = Math.min(Math.abs(off), ARCHERS.pace * dt)
    m.arrived = Math.abs(off) < 0.02
    m.vx = m.arrived ? 0 : (Math.sign(off) * step) / dt
    m.x += Math.sign(off) * step
    if (!m.arrived) m.stride += step
    const look = m.foe ? Math.atan2(m.foe.x - m.x, m.foe.z - m.z) : m.since < 2 ? m.yaw : m.spot.yaw
    m.yaw += Math.atan2(Math.sin(look - m.yaw), Math.cos(look - m.yaw)) * (1 - Math.exp(-10 * dt))
  }

  /** `lobOver` from `from` to `to`, into `v`: as flat as the battlement allows. Only the way out over the wall is looked at,
   *  for past it stands nothing. Seconds on its way; 0: no way. (`RampartSpace.solidAt` lists every solid anew, 2 KB a call:
   *  that was half a megabyte an arrow.) */
  private lob(): number {
    const { from, to, v } = this
    const g = ARCHERS.gravity
    let time = Math.max(0.18, Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / ARCHERS.speed)
    for (let i = 0; i < 16; i++, time = time * 1.12 + 0.03) {
      v.x = (to.x - from.x) / time
      v.y = (to.y - from.y) / time + 0.5 * g * time
      v.z = (to.z - from.z) / time
      // (so fine that no corner of a merlon is grazed)
      const step = 0.06 / Math.hypot(v.x, v.y, v.z)
      let clear = true
      for (let t = step; clear && t < time; t += step) {
        const z = from.z + v.z * t
        if (z > this.past) break
        const y = from.y + v.y * t - 0.5 * g * t * t
        clear = !this.inStone(from.x + v.x * t, y, z)
      }
      if (clear) return time
    }
    return 0
  }

  private inStone(x: number, y: number, z: number): boolean {
    for (const b of this.stone) if (y >= b.y0 && y < b.top && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true
    return false
  }

  private loose(m: Archer): void {
    const foe = m.foe!
    m.foe = null
    // (fallen, or out of range since the call)
    if (!canReach(m, foe)) return
    const { walls } = this.raid
    const { from, to } = this
    let t = Math.hypot(foe.x - m.x, foe.z - m.z) / ARCHERS.speed
    // twice: a high throw over the battlement is longer on its way, and they walk on meanwhile
    for (let i = 0; i < 2; i++) {
      // (nobody walks through the gate)
      to.x = foe.x + foe.vx * t
      to.z = Math.max(foe.z + foe.vz * t, Math.min(foe.z, this.gateZ + 2.3))
      to.y = 0.9 + walls.space.ground(to.x, to.z)
      const way = Math.atan2(to.x - m.x, to.z - m.z)
      from.x = m.x + Math.sin(way) * 0.4
      from.y = m.y + 1.6
      from.z = m.z + Math.cos(way) * 0.4
      const time = this.lob()
      if (time === 0) return
      if (i === 0 && Math.abs(time - t) > 0.1) {
        t = time
        continue
      }
      walls.shots.fire(VOLLEY[walls.faction], from, this.v)
      break
    }
    m.since = 0
    this.loosed++
    if (this.told === this.volleys) return
    this.told = this.volleys
    this.onVolley?.(m)
  }
}

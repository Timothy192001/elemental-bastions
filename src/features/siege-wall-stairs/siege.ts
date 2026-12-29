// One siege's garrison on its way up and down the front wall (pure, on the siege's own clock through `joinSieges`). The
// siege itself lifts a man as he nears the wall, wherever that is, and leaves whoever has no room on it standing in the air
// behind. Here he takes the stairs and a place on the walk instead. Only where he is drawn: what he does, whom he strikes
// and who strikes him stay the siege's.
import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE, buildingBoxes } from '../../bases/integration/stage3/ground.ts'
import { BACK, PACE, PLACES, SLOPE, STAIR, STAIR_Z, TOP, WALK, flightFor, onward, placeAt, stairCircles, stretchOf, type Spot } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type Soldier = Band['q']['members'][number]

export const YARD = 0
export const FLIGHT = 1
export const ON_WALL = 2

interface Man {
  s: Soldier
  x: number
  y: number
  z: number
  yaw: number
  pace: number
  at: typeof YARD | typeof FLIGHT | typeof ON_WALL
  side: 1 | -1
  /** how far up the flight, 0-1, and which file */
  up: number
  file: 1 | -1
  /** his place on the walk: stretch * PLACES + place; -1 none */
  place: number
  /** he stands in it */
  there: boolean
  /** what the picture adds to the siege's own numbers */
  dx: number
  dz: number
  dy: number
  /** how high the siege has lifted him */
  lift: number
  /** the stretch he was sent to, and what `side` was chosen for (a place, or DOWN) */
  asked: number
  bound: number
  dead: number
  seen: number
}
const DOWN = -2

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export class WallStairs implements Followers {
  readonly figures = []
  readonly match: SiegeMatch
  readonly men = new Map<number, Man>()
  /** the same men, for the loops of a tick */
  private readonly list: Man[] = []
  private readonly taken = new Uint8Array(WALK.stretches.length * PLACES)
  private readonly towers: { minX: number; maxX: number; minZ: number; maxZ: number }[]
  private readonly circles = [stairCircles(1), stairCircles(-1)]
  private readonly drawn: SiegeMatch['figures']
  private readonly mine: SiegeMatch['figures']
  private readonly to: Spot = { x: 0, z: 0 }
  private readonly way: Spot = { x: 0, z: 0 }
  private tick = 0

  constructor(m: SiegeMatch) {
    this.match = m
    // (the towers beside the gate, inside the wall)
    this.towers = buildingBoxes(m.ground.layout).filter((b) => b.minZ < FACE + 12)
    const figures = (this.drawn = m.figures)
    this.mine = () => {
      const all = figures.call(m)
      if (!this.men.size) return all
      for (let i = 0; i < all.length; i++) {
        const f = all[i]
        const q = f.soldier && this.men.get(f.key)
        if (!q) continue
        f.x += q.dx
        f.z += q.dz
        f.lift += q.dy
        if (!f.alive) continue
        f.yaw = q.yaw
        f.pace = q.pace
        // (nobody strikes on the stairs)
        if (!q.there) f.swing = -1
      }
      return all
    }
    m.figures = this.mine
  }

  dispose(): void {
    if (this.match.figures === this.mine) this.match.figures = this.drawn
    this.clear()
  }

  /** Does the wall behind this flight still stand? */
  stands(side: 1 | -1): boolean {
    for (const o of this.match.walls.openings) if (o.area.minZ < FACE + 1 && o.x * side > STAIR.before && o.x * side < STAIR.landing + 1) return false
    return true
  }

  /** The flights are solid for the player's fighter. */
  solids(out: { x: number; z: number; r: number }[]): void {
    if (this.stands(1)) out.push(...this.circles[0])
    if (this.stands(-1)) out.push(...this.circles[1])
  }

  step(dt: number): void {
    const { match: m, men } = this
    // (inside the walls everybody is drawn anew, on the ground)
    if (m.inner) {
      if (men.size) this.clear()
      return
    }
    this.tick++
    for (const b of m.bands.values()) {
      if (b.q.side !== 'defend') continue
      for (const s of b.q.members) {
        // (the siege's own reckoning: on the wall, and near it)
        const want = b.onWall && s.z > FACE - 2 && s.z < FACE + 12
        let q = men.get(s.id)
        if (!q) {
          if (!want) continue
          q = this.enlist(s, b.bodies.get(s.id)?.lift ?? 0)
        }
        q.lift = b.bodies.get(s.id)?.lift ?? 0
        q.seen = this.tick
        this.move(q, b, want, dt)
        if (!want && !q.lift && q.at === YARD && q.x === s.x && q.z === s.z) this.forget(q)
      }
    }
    this.elbows()
    for (let i = this.list.length - 1; i >= 0; i--) {
      const q = this.list[i]
      if (q.seen !== this.tick) {
        // fallen: he lies where he fell, and somebody else may have his place
        this.leave(q)
        q.dead += dt
        if (q.dead > 8) this.forget(q)
        continue
      }
      q.dx = q.x - q.s.x
      q.dz = q.z - q.s.z
      q.dy = q.y - q.lift
    }
    if (this.list.length) this.aim()
  }

  /** What they throw, and what is thrown at them, flies from and to where they are seen (the siege has told it, nobody has shown it yet). */
  private aim(): void {
    for (const h of this.match.events) {
      const e = h.e as { type: string; x?: number; y?: number; z?: number; tx?: number; ty?: number; tz?: number }
      if (e.type !== 'thrown' || e.y === undefined || e.ty === undefined) continue
      for (const q of this.list) {
        if (q.dead) continue
        if (e.x === q.s.x && e.z === q.s.z) {
          e.x = q.x
          e.y += q.dy
          e.z = q.z
          break
        }
        if (e.tx === q.s.x && e.tz === q.s.z) {
          e.tx = q.x
          e.ty += q.dy
          e.tz = q.z
          break
        }
      }
    }
  }

  private clear(): void {
    this.men.clear()
    this.list.length = 0
    this.taken.fill(0)
  }

  private enlist(s: Soldier, lift: number): Man {
    // (somebody who is up there as we begin is not sent round by the stairs)
    const up = lift > TOP - 0.5
    const q: Man = {
      s, x: s.x, y: up ? TOP : 0, z: s.z, yaw: s.yaw, pace: s.pace, at: up ? ON_WALL : YARD, side: 1, up: 0, file: s.id % 2 ? 1 : -1,
      place: -1, there: false, dx: 0, dz: 0, dy: 0, lift, asked: -1, bound: -1, dead: 0, seen: 0,
    }
    this.men.set(s.id, q)
    this.list.push(q)
    return q
  }

  private forget(q: Man): void {
    this.leave(q)
    this.men.delete(q.s.id)
    this.list.splice(this.list.indexOf(q), 1)
  }

  private leave(q: Man): void {
    if (q.place >= 0) this.taken[q.place] = 0
    q.place = q.asked = -1
    q.there = false
  }

  /** A place on the stretch his squad was sent to: at the battlements first, the nearest to its middle. */
  private seat(q: Man, x: number): void {
    const stretch = stretchOf(x)
    if (q.asked === stretch) return
    this.leave(q)
    q.asked = stretch
    // (a full stretch: the next one that has room, from the gate outward)
    for (let k = 0; k < WALK.stretches.length; k++) {
      const s = (stretch + k) % WALK.stretches.length
      let best = -1
      let bestD = Infinity
      for (let i = 0; i < PLACES; i++) {
        if (this.taken[s * PLACES + i]) continue
        const d = Math.abs(placeAt(s, i, this.to).x - x) + (i < WALK.columns ? 0 : 100)
        if (d < bestD) {
          bestD = d
          best = i
        }
      }
      if (best < 0) continue
      q.place = s * PLACES + best
      this.taken[q.place] = 1
      return
    }
  }

  private move(q: Man, b: Band, want: boolean, dt: number): void {
    const { s } = q
    const g = b.goal
    const hole = this.match.walls.openings[0]
    if (want) this.seat(q, g && g.z > FACE - 1 && g.z < FACE + 5 ? g.x : q.place >= 0 ? placeAt(Math.floor(q.place / PLACES), q.place % PLACES, this.to).x : b.proxy.x)
    else this.leave(q)
    if (hole && q.at === ON_WALL && Math.abs(q.x - hole.x) < hole.width / 2 + 0.5) {
      q.y = Math.max(0, q.y - PACE.fall * dt)
      q.pace = 0
      return
    }
    if (q.at === YARD) {
      if (want) {
        if (q.bound !== q.place) {
          q.bound = q.place
          q.side = flightFor(q.x, q.place >= 0 ? placeAt(Math.floor(q.place / PLACES), q.place % PLACES, this.to).x : q.x)
        }
        this.to.x = STAIR.before * q.side
        this.to.z = STAIR_Z + STAIR.file * q.file
        const near = Math.abs(q.x - this.to.x) + Math.abs(q.z - this.to.z)
        if (near < 2.4 && !this.free(q)) {
          this.stand(q, Math.PI / 2 * q.side, dt)
          return
        }
        if (this.walk(q, this.to, PACE.run, dt)) {
          q.at = FLIGHT
          q.up = 0
        }
      } else {
        this.to.x = s.x
        this.to.z = s.z
        const fast = Math.max(PACE.run, s.pace + PACE.gain)
        if (this.walk(q, this.to, fast, dt)) {
          q.pace = s.pace
          q.yaw = s.yaw
        }
      }
      return
    }
    if (q.at === FLIGHT) {
      const dir = want ? 1 : -1
      // (before the first step there is a stride of level ground)
      const level = q.x * q.side < STAIR.foot
      if (level && dir > 0) {
        this.to.x = STAIR.foot * q.side
        this.to.z = q.z
        this.stride(q, this.to, PACE.climb, dt)
        return
      }
      if (level) {
        q.at = YARD
        return
      }
      q.up += (dir * PACE.climb * dt) / SLOPE
      q.pace = PACE.climb
      this.turn(q, (dir * q.side * Math.PI) / 2, dt)
      q.z += (STAIR_Z + STAIR.file * q.file - q.z) * Math.min(1, 6 * dt)
      const u = q.up < 0 ? 0 : q.up > 1 ? 1 : q.up
      q.x = (STAIR.foot + (STAIR.head - STAIR.foot) * u) * q.side
      q.y = TOP * u
      if (q.up >= 1) q.at = ON_WALL
      else if (q.up <= 0 && dir < 0) {
        q.at = YARD
        q.x = STAIR.foot * q.side
      }
      return
    }
    // on the walk
    q.y += (TOP - q.y) * Math.min(1, 8 * dt)
    if (want && q.place >= 0) {
      placeAt(Math.floor(q.place / PLACES), q.place % PLACES, this.to)
      if (Math.abs(q.x - this.to.x) > 0.7) this.to.z = WALK.aisle
      // (off the landing first, then along the walk)
      if (q.z > BACK - 0.3) this.to.x = q.x
      const last = this.to.z !== WALK.aisle && q.z <= BACK - 0.3
      const done = this.stride(q, this.to, PACE.run, dt)
      q.there = done && last
      if (q.there) this.stand(q, s.pace < 0.5 ? s.yaw : Math.PI, dt)
      return
    }
    q.there = false
    if (want) return this.stand(q, Math.PI, dt)
    if (q.bound !== DOWN) {
      q.bound = DOWN
      q.side = flightFor(s.x, q.x)
    }
    const headX = STAIR.head * q.side
    const over = Math.abs(q.x - headX) < 0.01
    this.to.x = headX
    this.to.z = over ? STAIR_Z + STAIR.file * q.file : WALK.aisle
    if (this.stride(q, this.to, PACE.run, dt) && over) {
      q.at = FLIGHT
      q.up = 1
    }
  }

  /** May he set foot on the flight: is his file clear at its foot? */
  private free(q: Man): boolean {
    for (const o of this.list) {
      if (o === q || o.dead || o.side !== q.side || o.file !== q.file || o.at !== FLIGHT) continue
      if (o.up * SLOPE < PACE.apart) return false
    }
    return true
  }

  private stand(q: Man, yaw: number, dt: number): void {
    q.pace += (0 - q.pace) * Math.min(1, 10 * dt)
    this.turn(q, yaw, dt)
  }

  private turn(q: Man, yaw: number, dt: number): void {
    q.yaw = wrap(q.yaw + wrap(yaw - q.yaw) * Math.min(1, PACE.turn * dt))
  }

  /** On the ground, by the gate and round its towers. True once he is there. */
  private walk(q: Man, to: Spot, pace: number, dt: number): boolean {
    onward(q, to, this.way)
    const last = this.way.x === to.x && this.way.z === to.z
    const done = this.stride(q, this.way, pace, dt)
    q.y = Math.max(0, q.y - PACE.fall * dt)
    if (done && last) return true
    for (const t of this.towers) {
      const l = q.x - t.minX + 0.45
      const r = t.maxX + 0.45 - q.x
      const n = q.z - t.minZ + 0.45
      const f = t.maxZ + 0.45 - q.z
      if (l <= 0 || r <= 0 || n <= 0 || f <= 0) continue
      const k = Math.min(l, r, n, f)
      // (there is room to pass behind it, along the wall)
      if (k === l) q.x -= l
      else if (k === r) q.x += r
      else if (k === n) q.z -= n
      else q.z += f
    }
    return false
  }

  private stride(q: Man, to: Spot, pace: number, dt: number): boolean {
    const dx = to.x - q.x
    const dz = to.z - q.z
    const d = Math.sqrt(dx * dx + dz * dz)
    const go = pace * dt
    if (d <= go) {
      q.x = to.x
      q.z = to.z
      return true
    }
    q.x += (dx / d) * go
    q.z += (dz / d) * go
    q.pace += (pace - q.pace) * Math.min(1, 10 * dt)
    this.turn(q, Math.atan2(dx, dz), dt)
    return false
  }

  /** Those who wait below or run to the stairs do not stand in each other. */
  private elbows(): void {
    const { list } = this
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      if (a.at !== YARD || a.dead) continue
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        if (b.at !== YARD || b.dead) continue
        const dx = b.x - a.x
        const dz = b.z - a.z
        const d = Math.sqrt(dx * dx + dz * dz)
        if (d >= PACE.elbow || d < 1e-6) continue
        const k = ((PACE.elbow - d) / d) * 0.25
        a.x -= dx * k
        a.z -= dz * k
        b.x += dx * k
        b.z += dz * k
      }
    }
  }

  info(): Record<string, unknown> {
    const n = [0, 0, 0]
    for (const q of this.men.values()) if (!q.dead) n[q.at]++
    return { id: 'siege-wall-stairs', yard: n[YARD], flight: n[FLIGHT], wall: n[ON_WALL] }
  }
}

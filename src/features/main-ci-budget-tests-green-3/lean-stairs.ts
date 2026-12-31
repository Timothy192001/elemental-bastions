// The garrison's tick on the wall stairs (src/features/siege-wall-stairs/siege.ts), the same men in the same places for
// next to nothing left behind, whatever the engine has made of the code at the time. Pure, like the module it serves.
//
// Why the original costs kilobytes now and then: its `step` reads the siege's thrown-shot events, whose shapes are made
// on the fly (an object spread) and are forgotten again once no shot is in the air. The engine's fast copy of `step` holds
// on to those shapes, so the first garbage collection after the shots throws it away, and until a new fast copy is ready
// every tick runs slowly, boxing each number it reckons: about 4.4 KB a tick for fifteen men instead of about 0.3 KB.
// Here the thin `step` only counts and calls; the arithmetic lives in methods that never see an event (`tend`, `move`,
// `settle`, `fall`, `elbows`), so they keep their fast copies, and a slow `step` reckons no number at all. Numbers go from
// one method to the next through a fixed scratch array, not as arguments, so even a call that is not folded into its caller
// boxes nothing. The same arithmetic in the same order as the original: the men stand bit for bit where they stood.
//
// `installLeanStairs` puts these methods on WallStairs' prototype and gives the old ones back when it is undone. Once the
// patch beside this file (siege-wall-stairs.patch) is in siege.ts, the prototype already has them and this does nothing.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { BACK, PACE, PLACES, SLOPE, STAIR, STAIR_Z, TOP, WALK, flightFor, onward, placeAt, stretchOf, type Spot } from '../siege-wall-stairs/rules.ts'
import { FLIGHT, ON_WALL, WallStairs, YARD } from '../siege-wall-stairs/siege.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type Soldier = Band['q']['members'][number]

/** One of the garrison as siege.ts keeps him (its `Man`). */
interface Man {
  s: Soldier
  x: number
  y: number
  z: number
  yaw: number
  pace: number
  at: number
  side: 1 | -1
  up: number
  file: 1 | -1
  place: number
  there: boolean
  dx: number
  dz: number
  dy: number
  lift: number
  asked: number
  bound: number
  dead: number
  seen: number
}

/** A WallStairs as its own methods see it, these ones included. */
interface Stairs {
  readonly match: SiegeMatch
  readonly men: Map<number, Man>
  readonly list: Man[]
  readonly taken: Uint8Array
  readonly towers: { minX: number; maxX: number; minZ: number; maxZ: number }[]
  readonly to: Spot
  readonly way: Spot
  tick: number
  clear(): void
  enlist(s: Soldier, lift: number): Man
  forget(q: Man): void
  leave(q: Man): void
  step(dt: number): void
  band(b: Band): void
  tend(b: Band, s: Soldier): void
  settle(q: Man): void
  fall(q: Man): void
  aim(): void
  seat(q: Man): void
  move(q: Man, b: Band, want: boolean): void
  free(q: Man): boolean
  stand(q: Man): void
  turn(q: Man): void
  walk(q: Man, to: Spot): boolean
  stride(q: Man, to: Spot): boolean
  elbows(): void
}

const DOWN = -2

/** The numbers one method hands the next: the tick's seconds, a heading, a pace, a spot along the wall. */
const K = new Float64Array(4)
const DT = 0
const YAW = 1
const GO = 2
const AT = 3

const LEAN = {
  step(this: Stairs, dt: number): void {
    const m = this.match
    // (inside the walls everybody is drawn anew, on the ground)
    if (m.inner) {
      if (this.men.size) this.clear()
      return
    }
    this.tick++
    K[DT] = dt
    m.bands.forEach(this.band, this)
    this.elbows()
    const list = this.list
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i]
      if (q.seen !== this.tick) this.fall(q)
      else this.settle(q)
    }
    if (list.length && m.events.length) this.aim()
  },

  /** The siege's defenders, squad by squad. */
  band(this: Stairs, b: Band): void {
    if (b.q.side !== 'defend') return
    const members = b.q.members
    for (let i = 0; i < members.length; i++) this.tend(b, members[i])
  },

  tend(this: Stairs, b: Band, s: Soldier): void {
    // (the siege's own reckoning: on the wall, and near it)
    const want = b.onWall && s.z > FACE - 2 && s.z < FACE + 12
    const lift = b.bodies.get(s.id)?.lift ?? 0
    let q = this.men.get(s.id)
    if (!q) {
      if (!want) return
      q = this.enlist(s, lift)
    }
    q.lift = lift
    q.seen = this.tick
    this.move(q, b, want)
    if (!want && !q.lift && q.at === YARD && q.x === s.x && q.z === s.z) this.forget(q)
  },

  /** What the picture adds to the siege's own numbers. */
  settle(this: Stairs, q: Man): void {
    q.dx = q.x - q.s.x
    q.dz = q.z - q.s.z
    q.dy = q.y - q.lift
  },

  /** Fallen: he lies where he fell, and somebody else may have his place. */
  fall(this: Stairs, q: Man): void {
    this.leave(q)
    q.dead += K[DT]
    if (q.dead > 8) this.forget(q)
  },

  /** What they throw, and what is thrown at them, flies from and to where they are seen (the siege has told it, nobody has shown it yet). */
  aim(this: Stairs): void {
    const events = this.match.events
    const list = this.list
    for (let i = 0; i < events.length; i++) {
      const e = events[i].e as { type: string; x?: number; y?: number; z?: number; tx?: number; ty?: number; tz?: number }
      if (e.type !== 'thrown' || e.y === undefined || e.ty === undefined) continue
      for (let j = 0; j < list.length; j++) {
        const q = list[j]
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
  },

  /** A place on the stretch his squad was sent to (K[AT]): at the battlements first, the nearest to its middle. */
  seat(this: Stairs, q: Man): void {
    const x = K[AT]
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
  },

  move(this: Stairs, q: Man, b: Band, want: boolean): void {
    const s = q.s
    const dt = K[DT]
    const g = b.goal
    const hole = this.match.walls.openings[0]
    if (want) {
      K[AT] = g && g.z > FACE - 1 && g.z < FACE + 5 ? g.x : q.place >= 0 ? placeAt(Math.floor(q.place / PLACES), q.place % PLACES, this.to).x : b.proxy.x
      this.seat(q)
    } else this.leave(q)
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
          K[YAW] = Math.PI / 2 * q.side
          this.stand(q)
          return
        }
        K[GO] = PACE.run
        if (this.walk(q, this.to)) {
          q.at = FLIGHT
          q.up = 0
        }
      } else {
        this.to.x = s.x
        this.to.z = s.z
        K[GO] = Math.max(PACE.run, s.pace + PACE.gain)
        if (this.walk(q, this.to)) {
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
        K[GO] = PACE.climb
        this.stride(q, this.to)
        return
      }
      if (level) {
        q.at = YARD
        return
      }
      q.up += (dir * PACE.climb * dt) / SLOPE
      q.pace = PACE.climb
      K[YAW] = (dir * q.side * Math.PI) / 2
      this.turn(q)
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
      K[GO] = PACE.run
      const done = this.stride(q, this.to)
      q.there = done && last
      if (q.there) {
        K[YAW] = s.pace < 0.5 ? s.yaw : Math.PI
        this.stand(q)
      }
      return
    }
    q.there = false
    if (want) {
      K[YAW] = Math.PI
      this.stand(q)
      return
    }
    if (q.bound !== DOWN) {
      q.bound = DOWN
      q.side = flightFor(s.x, q.x)
    }
    const headX = STAIR.head * q.side
    const over = Math.abs(q.x - headX) < 0.01
    this.to.x = headX
    this.to.z = over ? STAIR_Z + STAIR.file * q.file : WALK.aisle
    K[GO] = PACE.run
    if (this.stride(q, this.to) && over) {
      q.at = FLIGHT
      q.up = 1
    }
  },

  /** May he set foot on the flight: is his file clear at its foot? */
  free(this: Stairs, q: Man): boolean {
    const list = this.list
    for (let i = 0; i < list.length; i++) {
      const o = list[i]
      if (o === q || o.dead || o.side !== q.side || o.file !== q.file || o.at !== FLIGHT) continue
      if (o.up * SLOPE < PACE.apart) return false
    }
    return true
  },

  /** Slows to a stop, turning to K[YAW]. */
  stand(this: Stairs, q: Man): void {
    q.pace += (0 - q.pace) * Math.min(1, 10 * K[DT])
    this.turn(q)
  },

  /** Turns towards K[YAW], the short way round. */
  turn(this: Stairs, q: Man): void {
    const d = K[YAW] - q.yaw
    const a = q.yaw + Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, PACE.turn * K[DT])
    q.yaw = Math.atan2(Math.sin(a), Math.cos(a))
  },

  /** On the ground at K[GO], by the gate and round its towers. True once he is there. */
  walk(this: Stairs, q: Man, to: Spot): boolean {
    onward(q, to, this.way)
    const last = this.way.x === to.x && this.way.z === to.z
    const done = this.stride(q, this.way)
    q.y = Math.max(0, q.y - PACE.fall * K[DT])
    if (done && last) return true
    const towers = this.towers
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i]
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
  },

  /** Straight on at K[GO]. True once he is there. */
  stride(this: Stairs, q: Man, to: Spot): boolean {
    const pace = K[GO]
    const dt = K[DT]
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
    K[YAW] = Math.atan2(dx, dz)
    this.turn(q)
    return false
  },

  /** Those who wait below or run to the stairs do not stand in each other. */
  elbows(this: Stairs): void {
    const list = this.list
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
  },
}

/** The methods this puts on the prototype. */
export const LEAN_METHODS = Object.keys(LEAN) as readonly (keyof typeof LEAN)[]

const proto = WallStairs.prototype as unknown as Record<string, unknown>
let undo: (() => void) | null = null

/** Does WallStairs tick the lean way now (here, or in siege.ts itself once the patch is in)? */
export function leanStairs(): boolean {
  return typeof proto.tend === 'function'
}

/** Puts the lean tick on WallStairs. Returns what takes it back; nothing to take back if siege.ts already has it. */
export function installLeanStairs(): () => void {
  if (undo) return undo
  if (leanStairs()) return () => {}
  const was = new Map<string, PropertyDescriptor | undefined>()
  for (const name of LEAN_METHODS) {
    was.set(name, Object.getOwnPropertyDescriptor(proto, name))
    Object.defineProperty(proto, name, { value: LEAN[name], writable: true, configurable: true, enumerable: false })
  }
  const mine = (): void => {
    if (undo !== mine) return
    undo = null
    for (const name of LEAN_METHODS) {
      if (proto[name] !== LEAN[name]) continue
      const d = was.get(name)
      if (d) Object.defineProperty(proto, name, d)
      else delete proto[name]
    }
  }
  undo = mine
  return mine
}

// Who stands where, who walks where and when they stop: the citizens' rules (pure: no three.js, no DOM).
// The same waypoints, seed, count and frames always give the same city.
import { clamp, makeRng, type Rng } from '../../core/index.ts'
import type { Citizen, CitizenActivity, CitizenRole, CitizenWaypoint, PlanePoint } from './types.ts'

export const BRAIN = {
  /** stroll and patrol, m/s */
  stroll: 1.12,
  patrol: 1.22,
  accel: 2.6,
  /** rad/s */
  turn: 3.4,
  /** how far apart two people's middles stay at least (m) */
  gap: 0.78,
  /** the player is noticed nearer than `notice`, and has gone past `forget` */
  notice: 2.1,
  forget: 2.9,
  /** a player who only stands there (seconds) is let be, until they have gone away and come back */
  patience: 9,
  /** how far a worker turns from their bench to look at the player (rad) */
  benchTurn: 0.95,
  /** two people at `converse` waypoints this near each other talk (m) */
  earshot: 2.4,
  /** seconds a speaker holds the floor */
  turnTalk: 3.6,
  /** no headway for this long: go somewhere else */
  stuck: 3,
  stay: { idle: [5, 11], converse: [14, 26], work: [16, 30], guard: [6, 13], breather: [3, 6] },
  /** no step is longer than this (s) */
  step: 0.05,
} as const

/** In which order places are filled, round and round, so a small crowd still has one of everybody. */
const CAST: readonly CitizenRole[] = [
  'merchant', 'smith', 'guard', 'villager', 'recruit', 'villager', 'guard', 'villager', 'merchant', 'recruit', 'villager', 'villager',
]

/** Turns a set of waypoints about the origin and moves it: one district, set down as often as you like. */
export function placeWaypoints(
  waypoints: readonly CitizenWaypoint[], at: { x: number; z: number; yaw?: number; prefix?: string },
): CitizenWaypoint[] {
  const yaw = at.yaw ?? 0, s = Math.sin(yaw), c = Math.cos(yaw), pre = at.prefix ?? ''
  return waypoints.map((w) => ({
    ...w,
    id: pre + w.id,
    x: at.x + w.x * c + w.z * s,
    z: at.z + w.z * c - w.x * s,
    ...(w.yaw === undefined ? {} : { yaw: w.yaw + yaw }),
    ...(w.patrol === undefined ? {} : { patrol: pre + w.patrol }),
    ...(w.links ? { links: w.links.map((l) => pre + l) } : {}),
  }))
}

export interface Mind extends Citizen {
  rng: Rng
  /** index of the waypoint they stand at or go to */
  at: number
  /** waypoint indices still to walk, the last is `at` */
  path: number[]
  /** seconds left of what they are doing here */
  left: number
  /** a worker catching their breath */
  breather: boolean
  /** seconds in the present state, and over everything (each starts somewhere else) */
  stateT: number
  clock: number
  /** how long the player has stood here; past `patience` they are let be */
  stood: number
  held: boolean
  /** metres walked: the stride's clock */
  walked: number
  /** this step's velocity over the ground */
  vx: number
  vz: number
  stuck: number
}

export interface BrainOptions {
  waypoints: readonly CitizenWaypoint[]
  seed: number
  maxCount: number
  /** True where nobody may stand; keeps sidesteps out of walls. */
  blocked?: (x: number, z: number) => boolean
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export class CitizensBrain {
  readonly minds: Mind[] = []
  readonly waypoints: readonly CitizenWaypoint[]
  private links: number[][] | null
  private blocked: (x: number, z: number) => boolean

  constructor(o: BrainOptions) {
    this.waypoints = o.waypoints
    this.blocked = o.blocked ?? (() => false)
    this.links = linkUp(o.waypoints)
    this.cast(o.seed, Math.max(0, Math.floor(o.maxCount)))
  }

  update(dt: number, player: PlanePoint | null): void {
    if (!(dt > 0)) return
    // A long frame goes in short steps; after a stall the city simply carries on.
    const whole = Math.min(dt, 0.5), n = Math.ceil(whole / BRAIN.step - 1e-9)
    for (let i = 0; i < n; i++) this.step(whole / n, player)
  }

  /** Keeps somebody standing with the player (a talk is open) until let go. */
  hold(id: number, on: boolean): void {
    const m = this.minds[id]
    if (!m) return
    m.held = on
    m.stood = 0
  }

  // --- who is here

  private cast(seed: number, max: number): void {
    const rnd = makeRng(Math.imul(seed | 0, 2654435761) ^ 0x51f15e)
    const free: Record<CitizenRole, number[]> = { merchant: [], smith: [], recruit: [], guard: [], villager: [] }
    const patrols = new Map<string, number[]>()
    const strolls: number[] = []
    this.waypoints.forEach((w, i) => {
      if (w.activity === 'pass') return
      const role = w.role ?? 'villager'
      if (role === 'guard') {
        const key = w.patrol ?? `#${w.id}`
        patrols.set(key, [...(patrols.get(key) ?? []), i])
      } else if (role === 'villager') strolls.push(i)
      else free[role].push(i)
    })
    // Room to walk: a patrol is at most half full, the strollers' places two thirds.
    const beats = [...patrols.values()]
    for (let k = 0; beats.some((b) => k < Math.max(1, b.length >> 1)); k++) {
      for (const b of beats) if (k < Math.max(1, b.length >> 1)) free.guard.push(b[Math.floor((k * b.length) / Math.max(1, b.length >> 1))])
    }
    for (let i = strolls.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1)), t = strolls[i]
      strolls[i] = strolls[j]
      strolls[j] = t
    }
    free.villager = strolls.slice(0, Math.max(Math.min(1, strolls.length), Math.floor((strolls.length * 2) / 3)))

    for (let i = 0; this.minds.length < max && CAST.some((r) => free[r].length > 0); i++) {
      const role = CAST[i % CAST.length], at = free[role].shift()
      if (at === undefined) continue
      const w = this.waypoints[at], id = this.minds.length
      const rng = makeRng(Math.imul((seed | 0) + 1, 40503) + id * 7919)
      const m: Mind = {
        id, role, rng, x: w.x, z: w.z, yaw: w.yaw ?? rng() * Math.PI * 2, speed: 0, state: 'idle', attending: false,
        partner: -1, speaking: false, waypoint: w.id, at, path: [], left: 0, breather: false, stateT: 0,
        clock: rng() * 60, stood: 0, held: false, walked: rng(), vx: 0, vz: 0, stuck: 0,
      }
      this.settle(m)
      m.left *= rng()
      this.minds.push(m)
    }
  }

  // --- one step

  private step(dt: number, player: PlanePoint | null): void {
    for (const m of this.minds) {
      const fromX = m.x, fromZ = m.z
      m.clock += dt
      m.stateT += dt
      this.notice(m, dt, player)
      if (m.attending) this.attend(m, dt, player)
      else if (m.path.length) this.walk(m, dt, player)
      else this.dwell(m, dt, player)
      this.keepApart(m, player)
      m.vx = (m.x - fromX) / dt
      m.vz = (m.z - fromZ) / dt
      m.speed = Math.hypot(m.vx, m.vz)
      m.walked += m.speed * dt
    }
  }

  private notice(m: Mind, dt: number, player: PlanePoint | null): void {
    const d = player ? Math.hypot(player.x - m.x, player.z - m.z) : Infinity
    if (d > BRAIN.forget && !m.held) {
      m.stood = 0
      m.attending = false
    } else if (m.held) m.attending = player !== null
    else if (m.stood >= BRAIN.patience) m.attending = false
    else if (m.attending || d < BRAIN.notice) {
      m.attending = true
      m.stood += dt
    }
  }

  private attend(m: Mind, dt: number, player: PlanePoint | null): void {
    this.become(m, 'idle')
    m.partner = -1
    m.speaking = false
    const v = Math.max(0, Math.hypot(m.vx, m.vz) - BRAIN.accel * dt)
    // Whoever was walking takes the last half step and stands.
    if (m.path.length && v > 0.05) this.move(m, Math.sin(m.yaw) * Math.min(v, BRAIN.patrol) * dt, Math.cos(m.yaw) * Math.min(v, BRAIN.patrol) * dt)
    if (!player) return
    let want = Math.atan2(player.x - m.x, player.z - m.z)
    const home = this.waypoints[m.at]
    if (home.activity === 'work' && home.yaw !== undefined && !m.path.length) {
      want = home.yaw + clamp(wrap(want - home.yaw), -BRAIN.benchTurn, BRAIN.benchTurn)
    }
    this.face(m, want, dt)
  }

  private walk(m: Mind, dt: number, player: PlanePoint | null): void {
    this.become(m, 'walk')
    const last = m.path.length === 1, to = this.waypoints[m.path[0]]
    const dx = to.x - m.x, dz = to.z - m.z, d = Math.hypot(dx, dz)
    // A place somebody (the player) stands on is reached as near as may be.
    const crowded = last && m.stuck > BRAIN.stuck / 2 && d < 1.6
    if (d < (last ? 0.07 : 0.45) || crowded) {
      m.path.shift()
      if (!m.path.length) this.settle(m)
      return
    }
    let hx = dx / d, hz = dz / d
    // Step round whoever is in the way, always to the right, so two who meet pass each other.
    const round = (x: number, z: number): void => {
      const ox = x - m.x, oz = z - m.z, o = Math.hypot(ox, oz)
      if (o > 1.9 || o < 1e-6 || o > d + 0.4) return
      const ahead = (ox * dx + oz * dz) / (o * d)
      if (ahead < 0.35) return
      const k = ahead * clamp((1.9 - o) / 0.9, 0, 1) * 1.25
      hx -= (dz / d) * k
      hz += (dx / d) * k
    }
    for (const o of this.minds) if (o !== m) round(o.x, o.z)
    if (player) round(player.x, player.z)
    const want = Math.atan2(hx, hz)
    this.face(m, want, dt)
    // Slow into turns and into the last step.
    const facing = Math.max(0, Math.cos(wrap(want - m.yaw)))
    const top = (m.role === 'guard' ? BRAIN.patrol : BRAIN.stroll) * facing * (last ? clamp(d / 0.6, 0.22, 1) : 1)
    const now = Math.hypot(m.vx, m.vz)
    const v = Math.min(now + clamp(top - now, -BRAIN.accel * dt, BRAIN.accel * dt), d / dt)
    const bx = m.x, bz = m.z
    this.move(m, Math.sin(m.yaw) * v * dt, Math.cos(m.yaw) * v * dt)
    const gained = d - Math.hypot(to.x - m.x, to.z - m.z)
    m.stuck = gained > 0.15 * dt ? Math.max(0, m.stuck - dt * 2) : m.stuck + dt * (m.x === bx && m.z === bz && facing < 0.5 ? 0.3 : 1)
    if (m.stuck > BRAIN.stuck) this.goSomewhere(m)
  }

  private dwell(m: Mind, dt: number, player: PlanePoint | null): void {
    const w = this.waypoints[m.at]
    // Pushed off the spot by the player: back to it once there is room.
    const dx = w.x - m.x, dz = w.z - m.z, d = Math.hypot(dx, dz)
    const taken = player !== null && Math.hypot(player.x - w.x, player.z - w.z) < BRAIN.gap + 0.05
    if (d > 0.03 && !taken) {
      const v = Math.min(0.75, d / dt)
      this.move(m, (dx / d) * v * dt, (dz / d) * v * dt)
    }
    m.left -= dt
    m.partner = -1
    m.speaking = false
    let yaw = w.yaw
    if (w.activity === 'work' && !m.breather && d < 0.12) this.become(m, 'work')
    else if (w.activity === 'converse') {
      const p = this.company(m)
      if (p) {
        m.partner = p.id
        const floor = Math.floor((Math.min(m.id, p.id) * 1.7 + this.minds[Math.min(m.id, p.id)].clock) / BRAIN.turnTalk)
        m.speaking = (floor & 1) === (m.id < p.id ? 0 : 1)
        yaw = Math.atan2(p.x - m.x, p.z - m.z)
        this.become(m, 'converse')
      } else this.become(m, 'idle')
    } else this.become(m, 'idle')
    if (yaw !== undefined) this.face(m, yaw, dt)
    if (m.left > 0) return
    if (w.activity === 'work' && m.role !== 'villager' && m.role !== 'guard') {
      m.breather = !m.breather
      m.left = this.between(m, m.breather ? BRAIN.stay.breather : (w.stay ?? BRAIN.stay.work))
    } else this.goSomewhere(m)
  }

  private company(m: Mind): Mind | null {
    let best: Mind | null = null, near: number = BRAIN.earshot
    for (const o of this.minds) {
      if (o === m || o.path.length || o.attending || this.waypoints[o.at].activity !== 'converse') continue
      const d = Math.hypot(o.x - m.x, o.z - m.z)
      if (d < near) {
        near = d
        best = o
      }
    }
    return best
  }

  // --- where to next

  private goSomewhere(m: Mind): void {
    m.stuck = 0
    const taken = new Set(this.minds.filter((o) => o !== m).map((o) => o.at))
    const here = this.waypoints[m.at]
    let picks: number[] = []
    if (m.role === 'guard') {
      const beat = this.waypoints.flatMap((w, i) => (w.role === 'guard' && w.activity !== 'pass' && w.patrol !== undefined && w.patrol === here.patrol ? [i] : []))
      const k = beat.indexOf(m.at)
      picks = [...beat.slice(k + 1), ...beat.slice(0, k)].filter((i) => !taken.has(i))
    } else if (m.role === 'villager') {
      picks = this.waypoints.flatMap((w, i) => ((w.role ?? 'villager') === 'villager' && w.activity !== 'pass' && i !== m.at && !taken.has(i) ? [i] : []))
      // One place at random first; the rest only if there is no way to it.
      const k = Math.floor(m.rng() * picks.length)
      picks = [...picks.slice(k), ...picks.slice(0, k)]
      // Somebody already waiting to talk is good company.
      const friend = picks.findIndex((i) => this.waypoints[i].activity === 'converse' && this.minds.some((o) =>
        o !== m && !o.path.length && o.partner < 0 && this.waypoints[o.at].activity === 'converse' &&
        Math.hypot(this.waypoints[o.at].x - this.waypoints[i].x, this.waypoints[o.at].z - this.waypoints[i].z) < BRAIN.earshot))
      if (friend > 0 && m.rng() < 0.6) picks.unshift(...picks.splice(friend, 1))
    }
    for (const to of picks) {
      const path = this.route(m, to)
      if (!path) continue
      m.at = to
      m.path = path
      m.waypoint = this.waypoints[to].id
      return
    }
    // Nowhere free: stay a little longer. Somebody caught on the way walks on to where they meant to go.
    if (!m.path.length) m.left = this.between(m, BRAIN.stay.idle)
  }

  /** The shortest way along the links (Dijkstra), from the waypoint they are at or the next one they were walking to. */
  private route(m: Mind, to: number): number[] | null {
    if (!this.links) return [to]
    const start = m.path.length ? m.path[0] : m.at
    const n = this.waypoints.length, cost = new Array<number>(n).fill(Infinity), from = new Array<number>(n).fill(-1), done = new Set<number>()
    cost[start] = 0
    for (;;) {
      let u = -1
      for (let i = 0; i < n; i++) if (!done.has(i) && cost[i] < Infinity && (u < 0 || cost[i] < cost[u])) u = i
      if (u < 0) return null
      if (u === to) break
      done.add(u)
      for (const v of this.links[u]) {
        const c = cost[u] + Math.hypot(this.waypoints[u].x - this.waypoints[v].x, this.waypoints[u].z - this.waypoints[v].z)
        if (c < cost[v]) {
          cost[v] = c
          from[v] = u
        }
      }
    }
    const path: number[] = []
    for (let i = to; i !== -1; i = from[i]) path.unshift(i)
    if (!m.path.length && path.length > 1) path.shift()
    return path
  }

  private settle(m: Mind): void {
    const w = this.waypoints[m.at]
    m.stuck = 0
    m.breather = false
    m.left = this.between(m, w.stay ?? (m.role === 'guard' ? BRAIN.stay.guard : w.activity === 'work' ? BRAIN.stay.work : w.activity === 'converse' ? BRAIN.stay.converse : BRAIN.stay.idle))
    this.become(m, 'idle')
  }

  // --- the body on the ground

  private become(m: Mind, s: CitizenActivity): void {
    if (m.state === s) return
    m.state = s
    m.stateT = 0
  }

  private face(m: Mind, yaw: number, dt: number): void {
    const d = wrap(yaw - m.yaw)
    // Eases into the last of a turn instead of stopping dead.
    const most = Math.min(BRAIN.turn, Math.abs(d) * 6 + 0.15) * dt
    m.yaw = wrap(m.yaw + clamp(d, -most, most))
  }

  private move(m: Mind, dx: number, dz: number): boolean {
    const free = (x: number, z: number): boolean => !this.blocked(x, z) || this.blocked(m.x, m.z)
    if (free(m.x + dx, m.z + dz)) {
      m.x += dx
      m.z += dz
    } else if (free(m.x + dx, m.z)) m.x += dx
    else if (free(m.x, m.z + dz)) m.z += dz
    else return false
    return true
  }

  /** Nobody stands in anybody: whoever walks gives way to who stands, and everybody gives way to the player. */
  private keepApart(m: Mind, player: PlanePoint | null): void {
    for (const o of this.minds) {
      if (o === m) continue
      const dx = m.x - o.x, dz = m.z - o.z, d = Math.hypot(dx, dz)
      if (d >= BRAIN.gap || d < 1e-6 || (!m.path.length && o.path.length)) continue
      this.move(m, (dx / d) * (BRAIN.gap - d), (dz / d) * (BRAIN.gap - d))
    }
    if (!player) return
    const dx = m.x - player.x, dz = m.z - player.z, d = Math.hypot(dx, dz)
    if (d >= BRAIN.gap) return
    // Straight away from the player; along a wall if that way is shut.
    const away = d < 1e-6 ? m.yaw + Math.PI : Math.atan2(dx, dz)
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const x = player.x + Math.sin(away + turn) * (BRAIN.gap + 1e-4), z = player.z + Math.cos(away + turn) * (BRAIN.gap + 1e-4)
      if (this.blocked(x, z)) continue
      m.x = x
      m.z = z
      return
    }
  }

  private between(m: Mind, [lo, hi]: readonly [number, number] | readonly number[]): number {
    return lo + (hi - lo) * m.rng()
  }
}

/** Neighbours per waypoint, both ways; null when the list has no links at all. */
function linkUp(waypoints: readonly CitizenWaypoint[]): number[][] | null {
  const index = new Map<string, number>()
  waypoints.forEach((w, i) => {
    if (index.has(w.id)) throw new Error(`two citizen waypoints are called ${w.id}`)
    index.set(w.id, i)
  })
  if (!waypoints.some((w) => w.links?.length)) return null
  const near = waypoints.map(() => new Set<number>())
  waypoints.forEach((w, i) => w.links?.forEach((l) => {
    const j = index.get(l)
    if (j === undefined) throw new Error(`citizen waypoint ${w.id} links to ${l}, which is not there`)
    if (j === i) return
    near[i].add(j)
    near[j].add(i)
  }))
  return near.map((s) => [...s])
}

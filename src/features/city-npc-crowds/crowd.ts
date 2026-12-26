// What the crowd does (pure: no three.js, no DOM): strolling, standing about, talks in a ring, patrols in file, and an
// eye for the player: a greeting for who comes slowly, a step aside for who comes running. The same seed, ground and
// frames always give the same crowd. Simple steering: a wish along the way, pushed off whoever is near.
import { clamp, makeRng, type Rng } from '../../bases/core/index.ts'
import type { Citizen } from '../../bases/city-details/living-citizens/index.ts'
import type { WalkGrid } from './grid.ts'
import type { Place } from './places.ts'

export const CROWD = {
  /** m/s: a stroll (each their own), a patrol, catching up, out of a runner's way */
  stroll: [0.9, 1.25], march: 1.2, hurry: 1.75, dodge: 2.3,
  accel: 3, dodgeAccel: 9,
  /** rad/s */
  turn: 3.6,
  /** two people's middles stay this far apart, the player's and the camera's too (m) */
  gap: 0.72, playerGap: 0.8, cameraGap: 0.95,
  /** the player is greeted within `notice` if no faster than `calm` (m/s), until past `forget` or for `patience` s */
  notice: 2.2, forget: 3, calm: 2.6, patience: 7,
  /** and not again before (s) */
  again: 14,
  /** a runner is seen coming this long before (s); whoever is nearer his line than `lane` steps off it (m) */
  ahead: 1.15, lane: 1.05,
  /** seconds of looking after a runner */
  after: 1.6,
  stay: { talk: [35, 80], look: [9, 22], halt: [5, 11], alone: 16 },
  /** seconds a speaker has the word */
  word: 3.4,
  /** places between two in a file (m) */
  file: 1.35,
  stuck: 2.2,
  step: 0.05,
} as const

/** Metres between two crumbs of a file's trail, and how many are kept. */
const CRUMB = 0.27
const CRUMBS = 32
/** In `Place.taken`: something stands there now. */
const CLOSED = -2

/** A figure as `living-citizens` draws it (its `Mind`): this file only moves it. */
export type Body = { -readonly [K in keyof Citizen]: Citizen[K] } & { clock: number; stateT: number; vx: number; vz: number; walked: number }

export interface Seen { x: number; z: number }
export interface Player extends Seen { yaw: number; speed: number }

interface Squad {
  people: Person[]
  /** where the leader has walked: x, z by turns, a ring */
  trail: Float32Array
  head: number
  beat: number
}

export interface Person {
  body: Body
  rng: Rng
  pace: number
  /** the way still to go: x, z by turns; empty when they are there */
  way: number[]
  place: number
  seat: number
  /** seconds left here */
  left: number
  /** seconds of no headway */
  stuck: number
  greeted: number
  met: number
  /** seconds left of stepping aside, and which way */
  aside: number
  asideX: number
  asideZ: number
  /** seconds left of looking after the runner */
  after: number
  squad: Squad | null
  rank: number
}

export interface CrowdOptions {
  bodies: readonly Body[]
  seed: number
  grid: WalkGrid
  places: Place[]
  beats: readonly Seen[]
}

/** Metres between two, squared. */
const apartSq = (a: Seen, x: number, z: number): number => (a.x - x) * (a.x - x) + (a.z - z) * (a.z - z)
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const between = (rnd: Rng, [lo, hi]: readonly [number, number]): number => lo + (hi - lo) * rnd()

export class Crowd {
  readonly people: Person[]
  readonly squads: Squad[] = []
  /** the townsfolk that are there already */
  others: readonly Seen[] = []
  /** paths looked for so far (one a step at most) */
  searches = 0
  private grid!: WalkGrid
  places: Place[] = []
  private beats: readonly Seen[] = []
  private time = 0
  private searched = false
  // this step's wish
  private wx = 0
  private wz = 0

  constructor(o: CrowdOptions) {
    this.people = o.bodies.map((body, i): Person => {
      const rng = makeRng(Math.imul(o.seed + 31, 60493) + i * 7919)
      return {
        body, rng, pace: between(rng, CROWD.stroll), way: [], place: -1, seat: -1, left: 0, stuck: 0, greeted: 0, met: -1e3,
        aside: 0, asideX: 0, asideZ: 0, after: 0, squad: null, rank: 0,
      }
    })
    // the guards march in threes and twos, nobody alone
    const guards = this.people.filter((p) => p.body.role === 'guard')
    while (guards.length) {
      const people = guards.splice(0, guards.length === 4 || guards.length === 2 ? 2 : 3)
      const squad: Squad = { people, trail: new Float32Array(CRUMBS * 2), head: 0, beat: 0 }
      people.forEach((p, rank) => {
        p.squad = squad
        p.rank = rank
      })
      this.squads.push(squad)
    }
    this.settle(o.grid, o.places, o.beats)
  }

  /** Another view: everybody is given a new place at once. */
  settle(grid: WalkGrid, places: Place[], beats: readonly Seen[]): void {
    this.grid = grid
    this.places = places
    this.beats = beats
    for (const p of this.people) {
      p.way = []
      p.place = p.seat = -1
      p.left = p.rng() * 3
      p.aside = p.after = p.stuck = 0
      p.body.attending = false
    }
    // talks first, filled whole; every fourth is on the way somewhere from the start
    this.people.forEach((p, i) => {
      if (p.squad || i % 4 === 3) return
      for (const kind of ['talk', 'look'] as const) {
        const k = places.findIndex((q) => q.kind === kind && q.taken.includes(-1))
        if (k < 0) continue
        this.take(p, k, places[k].taken.indexOf(-1))
        const seat = places[k].seats[p.seat]
        this.put(p, seat.x, seat.z, seat.yaw)
        p.left = between(p.rng, CROWD.stay[kind]) * (0.3 + 0.7 * p.rng())
        return
      }
    })
    const loose = this.people.filter((p) => !p.squad && p.place < 0)
    const looks = places.filter((q) => q.taken.every((t) => t < 0))
    loose.forEach((p, i) => {
      const at = looks.length ? looks[(i * 5 + 1) % looks.length] : beats[i % Math.max(1, beats.length)]
      if (at) this.put(p, at.x + (i % 3) * 0.8 * (i >= looks.length ? 1 : 0), at.z, p.rng() * 6.28)
    })
    this.squads.forEach((s, i) => {
      if (!beats.length) return
      s.beat = Math.floor((i * beats.length) / this.squads.length)
      const at = beats[s.beat]
      // (one step apart; their places in the file they find by walking)
      s.people.forEach((p, k) => {
        const a = (k * Math.PI * 2) / s.people.length
        this.put(p, at.x + Math.sin(a) * 0.8, at.z + Math.cos(a) * 0.8, 0)
        p.left = 1 + i * 2
      })
      this.startTrail(s)
    })
  }

  /** Something was built or taken away here: only whom it concerns is moved, everybody else goes on as they were. */
  reground(grid: WalkGrid, beats: readonly Seen[]): void {
    this.grid = grid
    this.beats = beats
    for (const s of this.squads) s.beat = Math.min(s.beat, Math.max(0, beats.length - 1))
    for (const q of this.places) {
      if (q.seats.some((s) => !grid.free(s.x, s.z))) {
        for (const id of q.taken) if (id >= 0) this.drop(this.people[id])
        q.taken.fill(CLOSED)
      } else if (q.taken[0] === CLOSED) q.taken.fill(-1)
    }
    for (const p of this.people) {
      const { body: b, way } = p
      if (!grid.free(b.x, b.z)) this.put(p, b.x, b.z, b.yaw)
      let open = true
      for (let i = 0, x = b.x, z = b.z; i < way.length && open; i += 2) {
        open = grid.clear(x, z, way[i], way[i + 1])
        x = way[i]
        z = way[i + 1]
      }
      if (open) continue
      const round = grid.path(b.x, b.z, way[way.length - 2], way[way.length - 1])
      if (round) p.way = round
      else this.drop(p)
    }
  }

  /** They have nowhere to be: they think of something in a moment. */
  private drop(p: Person): void {
    this.leave(p)
    p.way = []
    p.stuck = 0
    p.left = 0.4 + p.rng()
  }

  private startTrail(s: Squad): void {
    const { x, z } = s.people[0].body
    for (let i = 0; i < CRUMBS; i++) s.trail.set([x, z], i * 2)
  }

  private put(p: Person, x: number, z: number, yaw: number): void {
    const at = this.grid.nearestFree(x, z) ?? { x, z }
    Object.assign(p.body, { x: at.x, z: at.z, yaw: wrap(yaw), vx: 0, vz: 0, speed: 0, state: 'idle', partner: -1, speaking: false })
  }

  private take(p: Person, place: number, seat: number): void {
    this.leave(p)
    p.place = place
    p.seat = seat
    this.places[place].taken[seat] = p.body.id
  }

  private leave(p: Person): void {
    if (p.place >= 0) this.places[p.place].taken[p.seat] = -1
    p.place = p.seat = -1
  }

  /** `camera`: where the picture is taken from; nobody stands in front of the lens. */
  update(dt: number, player: Player | null, camera: Seen | null = null): void {
    if (!(dt > 0)) return
    const whole = Math.min(dt, 0.25)
    const n = Math.ceil(whole / CROWD.step - 1e-9)
    for (let i = 0; i < n; i++) this.step(whole / n, player, camera)
  }

  private step(dt: number, player: Player | null, camera: Seen | null): void {
    this.time += dt
    this.searched = false
    for (const p of this.people) {
      const b = p.body
      const fromX = b.x
      const fromZ = b.z
      b.clock += dt
      b.stateT += dt
      b.partner = -1
      b.speaking = false
      this.wx = this.wz = 0
      let accel: number = CROWD.accel
      if (player) this.watch(p, dt, player)
      if (p.aside > 0) {
        p.aside -= dt
        this.wx = p.asideX * CROWD.dodge
        this.wz = p.asideZ * CROWD.dodge
        accel = CROWD.dodgeAccel
        if (player) this.face(b, Math.atan2(player.x - b.x, player.z - b.z), dt)
        this.become(b, 'walk')
      } else if (player && (b.attending || p.after > 0)) {
        p.after -= dt
        this.face(b, Math.atan2(player.x - b.x, player.z - b.z), dt)
        this.become(b, 'idle')
      } else if (p.squad && p.rank) this.follow(p, dt)
      else if (p.way.length) this.walk(p, dt)
      else this.dwell(p, dt)
      this.go(b, dt, accel)
      this.apart(p, player, camera)
      b.vx = (b.x - fromX) / dt
      b.vz = (b.z - fromZ) / dt
      b.speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz)
      b.walked += b.speed * dt
      if (p.squad && !p.rank) this.crumb(p.squad)
    }
  }

  // --- the player

  private watch(p: Person, dt: number, player: Player): void {
    const b = p.body
    const dx = b.x - player.x
    const dz = b.z - player.z
    const d = Math.sqrt(dx * dx + dz * dz)
    if (player.speed > CROWD.calm) {
      b.attending = false
      if (p.aside > 0 || d > player.speed * CROWD.ahead + 1) return
      const sin = Math.sin(player.yaw)
      const cos = Math.cos(player.yaw)
      const along = dx * sin + dz * cos
      const off = dx * cos - dz * sin
      if (along < 0.1 || along > player.speed * CROWD.ahead || Math.abs(off) > CROWD.lane) return
      // off the line on the side they stand on, or on the other one if there is a wall
      let side = off < 0 ? -1 : 1
      const need = CROWD.lane + 0.25 - Math.abs(off)
      if (!this.grid.free(b.x + cos * side * need, b.z - sin * side * need)) side = -side
      p.asideX = cos * side
      p.asideZ = -sin * side
      p.aside = 0.2 + need / CROWD.dodge
      p.after = CROWD.after
      return
    }
    if (b.attending) {
      p.greeted += dt
      if (d > CROWD.forget || p.greeted > CROWD.patience) {
        b.attending = false
        p.met = this.time
      }
    } else if (d < CROWD.notice && p.aside <= 0 && this.time - p.met > CROWD.again && this.first(p, d, player)) {
      b.attending = true
      p.greeted = 0
      p.after = 0
    }
  }

  /** One of a group greets, not all of them at once. */
  private first(p: Person, d: number, player: Player): boolean {
    const { x, z } = p.body
    for (const o of this.people) {
      if (o === p || !(o.body.attending || apartSq(o.body, player.x, player.z) < d * d)) continue
      if (apartSq(o.body, x, z) < 2.6 * 2.6 && this.time - o.met > CROWD.again) return false
    }
    return true
  }

  // --- what they are about

  private walk(p: Person, dt: number): void {
    const { body: b, way } = p
    const last = way.length === 2
    const dx = way[0] - b.x
    const dz = way[1] - b.z
    const d = Math.sqrt(dx * dx + dz * dz)
    if (d < (last ? 0.12 : 0.5) || (last && p.stuck > 0.8 && d < 1.3)) {
      way.shift()
      way.shift()
      p.stuck = 0
      if (!way.length) this.arrive(p)
      return
    }
    this.become(b, 'walk')
    this.steer(p, dx, dz, d, p.squad ? CROWD.march : p.pace, last, dt)
    // (measured on the last step: is there any headway?)
    p.stuck = (b.vx * dx + b.vz * dz) / d > 0.2 ? Math.max(0, p.stuck - dt * 2) : p.stuck + dt
    if (p.stuck < CROWD.stuck) return
    this.drop(p)
  }

  private arrive(p: Person): void {
    p.left = between(p.rng, p.squad ? CROWD.stay.halt : p.place < 0 ? CROWD.stay.look : CROWD.stay[this.places[p.place].kind])
  }

  private dwell(p: Person, dt: number): void {
    const b = p.body
    p.left -= dt
    const place = p.place < 0 ? null : this.places[p.place]
    if (place) {
      const seat = place.seats[p.seat]
      const dx = seat.x - b.x
      const dz = seat.z - b.z
      const d = Math.sqrt(dx * dx + dz * dz)
      // stepped away from it for somebody: back again
      if (d > 0.15) {
        const v = Math.min(0.8, d * 2)
        this.wx = (dx / d) * v
        this.wz = (dz / d) * v
      }
      this.face(b, seat.yaw, dt)
      if (place.kind === 'talk' && d < 0.6) this.talk(p, place)
      else this.become(b, 'idle')
    } else this.become(b, 'idle')
    if (p.left <= 0) this.next(p)
  }

  private talk(p: Person, place: Place): void {
    const b = p.body
    const word = Math.floor(this.time / CROWD.word + place.x)
    let here = 0
    let mine = 0
    for (const id of place.taken) {
      const o = id < 0 ? null : this.people[id]
      if (!o || o.way.length) continue
      if (o === p) mine = here
      else b.partner = id
      here++
    }
    if (here < 2) {
      // nobody has come: not for ever
      this.become(b, 'idle')
      p.left = Math.min(p.left, CROWD.stay.alone)
      return
    }
    b.speaking = ((word % here) + here) % here === mine
    this.become(b, 'converse')
  }

  /** Somewhere else: company if somebody waits for it, or a place to look about. */
  private next(p: Person): void {
    if (this.searched) return
    const b = p.body
    let x: number
    let z: number
    let place = -1
    let seat = -1
    if (p.squad) {
      if (this.beats.length < 2) return void (p.left = 5)
      const s = p.squad
      const from = this.beats[s.beat]
      const busy = (i: number): boolean => this.squads.some((o) => o !== s && o.beat === i)
      let to = s.beat
      for (let t = 0; t < 8 && (to === s.beat || busy(to)); t++) to = Math.floor(p.rng() * this.beats.length)
      if (to === s.beat) return void (p.left = 3)
      s.beat = to
      ;({ x, z } = this.beats[to] ?? from)
    } else {
      let best = Infinity
      const talks = p.rng() < 0.62
      for (let i = 0; i < this.places.length; i++) {
        const q = this.places[i]
        const k = q.taken.indexOf(-1)
        if (i === p.place || k < 0) continue
        const waiting = q.kind === 'talk' && q.taken.some((id) => id >= 0)
        const far = Math.sqrt(apartSq(q, b.x, b.z))
        const rank = Math.abs(far - 14) * (0.4 + p.rng()) + ((q.kind === 'talk') === talks ? 0 : 25) - (waiting ? (talks ? 30 : 12) : 0)
        if (rank < best) {
          best = rank
          place = i
          seat = k
        }
      }
      if (place < 0) return void (p.left = 4)
      ;({ x, z } = this.places[place].seats[seat])
    }
    this.searched = true
    this.searches++
    const way = this.grid.path(b.x, b.z, x, z)
    if (!way) return void (p.left = 2 + p.rng() * 3)
    if (place >= 0) this.take(p, place, seat)
    p.way = way
    p.stuck = 0
  }

  // --- in file

  private crumb(s: Squad): void {
    const { x, z } = s.people[0].body
    const dx = x - s.trail[s.head * 2]
    const dz = z - s.trail[s.head * 2 + 1]
    if (dx * dx + dz * dz < CRUMB * CRUMB) return
    s.head = (s.head + 1) % CRUMBS
    s.trail[s.head * 2] = x
    s.trail[s.head * 2 + 1] = z
  }

  private follow(p: Person, dt: number): void {
    const { body: b } = p
    const s = p.squad!
    const k = (s.head - Math.round((p.rank * CROWD.file) / CRUMB) + CRUMBS) % CRUMBS
    const dx = s.trail[k * 2] - b.x
    const dz = s.trail[k * 2 + 1] - b.z
    const d = Math.sqrt(dx * dx + dz * dz)
    const lead = s.people[0].body
    if (d < 0.3 && lead.speed < 0.3) {
      this.become(b, 'idle')
      this.face(b, lead.yaw, dt)
      return
    }
    this.become(b, 'walk')
    this.steer(p, dx, dz, d, clamp(d * 2.2, 0.3, CROWD.hurry), false, dt)
  }

  // --- the body on the ground

  /** Towards `dx, dz`, round whoever is in the way: always to the right, so two who meet pass each other. */
  private steer(p: Person, dx: number, dz: number, d: number, top: number, last: boolean, dt: number): void {
    const b = p.body
    if (d < 1e-6) return
    const ux = dx / d
    const uz = dz / d
    this.wx = ux
    this.wz = uz
    for (const o of this.people) if (o !== p && (!p.squad || o.squad !== p.squad)) this.round(b, o.body, ux, uz, d)
    for (const o of this.others) this.round(b, o, ux, uz, d)
    const hx = this.wx
    const hz = this.wz
    const want = Math.atan2(hx, hz)
    this.face(b, want, dt)
    const l = Math.sqrt(hx * hx + hz * hz) || 1
    // slow into a turn and into the last step
    const v = top * Math.max(0.12, Math.cos(wrap(want - b.yaw))) * (last ? clamp(d / 0.7, 0.25, 1) : 1)
    this.wx = (hx / l) * v
    this.wz = (hz / l) * v
  }

  /** Turns the wish round somebody ahead. */
  private round(b: Body, o: Seen, ux: number, uz: number, d: number): void {
    const ox = o.x - b.x
    const oz = o.z - b.z
    const l = ox * ox + oz * oz
    if (l > 4 || l < 1e-6) return
    const far = Math.sqrt(l)
    const ahead = (ox * ux + oz * uz) / far
    if (ahead < 0.35 || far > d + 0.4) return
    const k = ahead * Math.min(1, 2 - far) * 1.2
    this.wx -= uz * k
    this.wz += ux * k
  }

  private go(b: Body, dt: number, accel: number): void {
    const dx = this.wx - b.vx
    const dz = this.wz - b.vz
    const d = Math.sqrt(dx * dx + dz * dz)
    const k = d > accel * dt ? (accel * dt) / d : 1
    const vx = b.vx + dx * k
    const vz = b.vz + dz * k
    if (Math.abs(vx) + Math.abs(vz) > 1e-3) this.move(b, vx * dt, vz * dt)
  }

  private move(b: Body, dx: number, dz: number): void {
    const { grid } = this
    // (somebody who has been built over may walk out)
    if (grid.free(b.x + dx, b.z + dz) || !grid.free(b.x, b.z)) {
      b.x += dx
      b.z += dz
    } else if (grid.free(b.x + dx, b.z)) b.x += dx
    else if (grid.free(b.x, b.z + dz)) b.z += dz
  }

  private apart(p: Person, player: Player | null, camera: Seen | null): void {
    const b = p.body
    for (const o of this.people) if (o !== p) this.off(b, o.body, CROWD.gap, 0.25)
    for (const o of this.others) this.off(b, o, CROWD.gap, 0.9)
    if (camera) this.off(b, camera, CROWD.cameraGap, 0.15)
    if (player) this.off(b, player, CROWD.playerGap, 1)
  }

  private off(b: Body, o: Seen, gap: number, share: number): void {
    const dx = b.x - o.x
    const dz = b.z - o.z
    const sq = dx * dx + dz * dz
    if (sq >= gap * gap) return
    const d = Math.sqrt(sq)
    if (d < 1e-4) return this.move(b, gap * share, 0)
    const k = ((gap - d) / d) * share
    this.move(b, dx * k, dz * k)
  }

  private face(b: Body, yaw: number, dt: number): void {
    const d = wrap(yaw - b.yaw)
    const most = Math.min(CROWD.turn, Math.abs(d) * 6 + 0.1) * dt
    b.yaw = wrap(b.yaw + clamp(d, -most, most))
  }

  private become(b: Body, s: Body['state']): void {
    if (b.state === s) return
    b.state = s
    b.stateT = 0
  }

  info() {
    let talking = 0
    let walking = 0
    let greeting = 0
    let aside = 0
    for (const { body, aside: a } of this.people) {
      if (body.attending) greeting++
      else if (a > 0) aside++
      else if (body.state === 'converse') talking++
      else if (body.speed > 0.2) walking++
    }
    return { people: this.people.length, talking, walking, greeting, aside, squads: this.squads.length, searches: this.searches }
  }
}

// The people's day (pure): work, walk, meet, look up when the player comes, talk when asked to. No drawing in here.
import { makeRng, type Rng } from '../../core/index.ts'
import { BRUSH, Ways } from './site.ts'
import type { ActId, CitySite, Person, Point, Station } from './types.ts'

export const ROUTINE = {
  /** m/s of a stroll, and how much people differ */
  walk: 1.2,
  spread: 0.14,
  /** rad/s a body turns at most */
  turn: 4.2,
  /** Metres from which somebody notices the player, and at which they lose interest. */
  notice: 3.4,
  forget: 4.4,
  /** Seconds they stand by for a player who says nothing, and until they greet the same player again. */
  attend: 7,
  again: 45,
  greet: 2.2,
  /** Between two greetings by anybody: a crowd does not all shout at once. */
  hush: 2.6,
  /** Nobody comes closer than this to the player or stands in another. */
  room: 0.95,
  /** Metres from which heads turn after the player. */
  look: 5.5,
} as const

type Doing = 'station' | 'walk' | 'greet' | 'attend' | 'talk'

/** One of the people, as they are now. */
export interface Mind {
  readonly person: Person
  x: number
  z: number
  yaw: number
  act: ActId
  /** Seconds into `act`. */
  actTime: number
  /** m/s really walked. */
  speed: number
  /** Where the head turns to, from the way the body faces (+ = to its own left, as yaw). */
  look: number
  doing: Doing
  readonly pace: number
  /** @internal */ at: number
  /** @internal */ left: number
  /** @internal */ path: Point[]
  /** How near the next corner they have come, and seconds since that got any better. @internal */ best: number
  /** @internal */ idle: number
  /** @internal */ since: number
  /** @internal */ waited: number
  /** @internal */ near: boolean
}

export interface RoutineEvents {
  /** Somebody greets the player who came up. */
  onGreet?: (mind: Mind) => void
}

/** Ways to go when the straight one is walled off (radians from it). */
const SLIDES = [0, 0.5, -0.5, 1, -1, 1.5, -1.5]

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export class Routine {
  readonly minds: readonly Mind[]
  private readonly site: CitySite
  private readonly ways: Ways
  private readonly rng: Rng
  private readonly events: RoutineEvents
  private readonly byId: ReadonlyMap<string, Mind>
  private time = 0
  private lastGreet = -Infinity
  private talking: Mind | null = null

  constructor(people: readonly Person[], site: CitySite, seed: number, events: RoutineEvents = {}) {
    this.site = site
    this.ways = new Ways(site)
    this.events = events
    this.rng = makeRng(Math.imul(seed | 0, 4093) + 21)
    this.minds = people.map((person) => {
      // (everybody is at home in their day already when the city opens; partners at the same place)
      const s = person.stations[0]
      return {
        person, x: s.x, z: s.z, yaw: s.yaw, act: s.act, actTime: this.rng() * 5, speed: 0, look: 0, doing: 'station',
        pace: ROUTINE.walk * (1 + (this.rng() * 2 - 1) * ROUTINE.spread), at: 0, left: this.stay(s) * (0.3 + 0.7 * this.rng()),
        path: [], best: Infinity, idle: 0, since: -Infinity, waited: 0, near: false,
      }
    })
    this.byId = new Map(this.minds.map((m) => [m.person.id, m]))
  }

  get(id: string): Mind | undefined {
    return this.byId.get(id)
  }

  /** Somebody stops for a talk, until `endTalk`. */
  talk(id: string): Mind | null {
    const m = this.byId.get(id)
    if (!m) return null
    if (this.talking && this.talking !== m) this.endTalk()
    this.talking = m
    m.since = this.time
    this.to(m, 'talk', 'talk')
    return m
  }

  endTalk(): void {
    const m = this.talking
    this.talking = null
    if (m) {
      m.waited = 0
      this.to(m, 'attend', 'idle')
    }
  }

  private stay(s: Station): number {
    return s.stay[0] + (s.stay[1] - s.stay[0]) * this.rng()
  }

  private to(m: Mind, doing: Doing, act: ActId): void {
    m.doing = doing
    this.play(m, act)
  }

  private play(m: Mind, act: ActId): void {
    if (m.act === act) return
    m.act = act
    m.actTime = 0
  }

  /** `player`: null while nobody walks here. */
  update(dt: number, player: Point | null): void {
    let left = Math.min(0.25, Math.max(0, dt))
    while (left > 1e-6) {
      const step = Math.min(left, 1 / 20)
      left -= step
      this.time += step
      for (const m of this.minds) this.step(m, step, player)
    }
  }

  private step(m: Mind, dt: number, player: Point | null): void {
    m.actTime += dt
    const px = player ? player.x - m.x : 0
    const pz = player ? player.z - m.z : 0
    const far = player ? Math.hypot(px, pz) : Infinity
    m.near = far < (m.near ? ROUTINE.forget : ROUTINE.notice)
    const toPlayer = Math.atan2(px, pz)
    const was = { x: m.x, z: m.z }

    if (m.near && m.doing !== 'greet' && m.doing !== 'talk' && m.doing !== 'attend'
      && this.time - m.since > ROUTINE.again && this.time - this.lastGreet > ROUTINE.hush) {
      m.since = this.lastGreet = this.time
      this.to(m, 'greet', 'greet')
      this.events.onGreet?.(m)
    }

    if (m.doing === 'greet') {
      this.turn(m, toPlayer, dt)
      if (m.actTime >= ROUTINE.greet) {
        m.waited = 0
        this.to(m, 'attend', 'idle')
      }
    } else if (m.doing === 'talk') {
      this.turn(m, toPlayer, dt)
    } else if (m.doing === 'attend') {
      if (m.near) this.turn(m, toPlayer, dt)
      m.waited += dt
      if (!m.near || m.waited > ROUTINE.attend) this.resume(m)
    } else if (m.doing === 'station') this.stand(m, dt)
    else this.walk(m, dt, player)

    if (!(dt > 0)) return
    m.speed = Math.hypot(m.x - was.x, m.z - was.z) / dt
    // heads: at the player, else at whom they talk with, else ahead
    let look = 0
    if (far < ROUTINE.look && m.act !== 'hammer') look = wrap(toPlayer - m.yaw)
    // (nobody turns their head backwards)
    if (Math.abs(look) > 1.9) look = 0
    look = Math.max(-1.05, Math.min(1.05, look))
    m.look += (look - m.look) * (1 - Math.exp(-dt * 5))
  }

  /** Back to what they were at. */
  private resume(m: Mind): void {
    const s = m.person.stations[m.at]
    if (Math.hypot(m.x - s.x, m.z - s.z) < 0.15) this.to(m, 'station', s.chat ? 'idle' : s.act)
    else this.setOff(m)
  }

  private setOff(m: Mind): void {
    const s = m.person.stations[m.at]
    m.path = this.ways.find(m, s)
    m.best = Infinity
    // (no way there: the next place, after a while)
    if (m.path.length) this.to(m, 'walk', 'walk')
    else {
      m.left = 3
      this.to(m, 'station', 'idle')
    }
  }

  private stand(m: Mind, dt: number): void {
    const s = m.person.stations[m.at]
    const here = Math.hypot(m.x - s.x, m.z - s.z) < 0.3
    if (here) this.turn(m, s.yaw, dt)
    if (here && s.chat && m.person.partner) {
      const other = this.byId.get(m.person.partner)
      const there = !!other && other.at === m.at && other.doing === 'station' && Math.hypot(other.x - m.x, other.z - m.z) < 2.2
      // one speaks, the other listens; whoever is first waits a while
      const mine = (Math.floor(this.time / 5) + (m.person.id < m.person.partner ? 0 : 1)) % 2 === 0
      this.play(m, there && mine ? 'talk' : 'idle')
      m.waited = there ? 0 : m.waited + dt
      if (there) m.left -= dt
      else if (m.waited > 25) m.left = 0
    } else {
      if (here) this.play(m, s.act)
      m.left -= dt
    }
    if (m.left > 0) return
    this.elsewhere(m)
  }

  /** Somebody else stands where `m` means to stand. */
  private taken(m: Mind, p: Point): boolean {
    return this.minds.some((o) => o !== m && o.doing !== 'walk' && Math.hypot(o.x - p.x, o.z - p.z) < 0.7)
  }

  /** Give this errand up and go on with the next one. */
  private elsewhere(m: Mind): void {
    m.at = (m.at + 1) % m.person.stations.length
    m.left = this.stay(m.person.stations[m.at])
    m.waited = m.idle = 0
    this.setOff(m)
  }

  private walk(m: Mind, dt: number, player: Point | null): void {
    const next = m.path[0]
    if (!next) return this.resume(m)
    const dx = next.x - m.x
    const dz = next.z - m.z
    const d = Math.hypot(dx, dz)
    const last = m.path.length === 1
    if (d < m.best - 0.05) {
      m.best = d
      m.idle = 0
    } else m.idle += dt
    // held up: past this corner if the next can be seen, else another errand
    if (m.idle > 1.5 && !last && this.ways.straight(m, m.path[1])) {
      m.path.shift()
      m.best = Infinity
      m.idle = 0
      return
    }
    if (m.idle > 3 || (last && d < 1.6 && this.taken(m, next))) return this.elsewhere(m)
    if (d < (last ? 0.06 : 0.35)) {
      m.path.shift()
      m.best = Infinity
      m.idle = 0
      if (last) {
        const s = m.person.stations[m.at]
        this.to(m, 'station', s.chat ? 'idle' : s.act)
      }
      return
    }
    let gx = dx / d
    let gz = dz / d
    let wait = false
    // step round whoever is in the way, to the right (held up too long: straight on, close by them); stop short of the player
    for (const o of [...this.minds, ...(player ? [player] : [])]) {
      if (o === m || (m.idle > 1.2 && o !== player)) continue
      const ox = o.x - m.x
      const oz = o.z - m.z
      const far = Math.hypot(ox, oz)
      const ahead = ox * gx + oz * gz
      if (far > 1.7 || far < 1e-4 || ahead < 0.05) continue
      if (o === player && far < ROUTINE.room) wait = true
      const side = 1 - Math.min(1, Math.max(0, (far - 0.6) / 1.1))
      const [rx, rz] = [-gz, gx]
      gx += rx * side * 0.9
      gz += rz * side * 0.9
    }
    this.turn(m, Math.atan2(gx, gz), dt)
    if (wait) {
      this.play(m, 'idle')
      return
    }
    // feet go where the body faces: no sliding sideways
    const facing = Math.cos(wrap(Math.atan2(gx, gz) - m.yaw))
    const v = m.pace * Math.max(0, facing) * (last ? Math.min(1, 0.35 + d) : 1)
    const step = Math.min(d, v * dt)
    const face = last && d < 0.5
    const vx = face ? dx / d : Math.sin(m.yaw)
    const vz = face ? dz / d : Math.cos(m.yaw)
    let nx = m.x + vx * step
    let nz = m.z + vz * step
    if (!this.site.walkable(nx, nz, BRUSH)) {
      // along the wall, whichever way leads on best
      const on = Math.atan2(dx, dz)
      const turn = SLIDES.find((a) => this.site.walkable(m.x + Math.sin(on + a) * step, m.z + Math.cos(on + a) * step, BRUSH))
      if (turn === undefined) return
      nx = m.x + Math.sin(on + turn) * step
      nz = m.z + Math.cos(on + turn) * step
    }
    this.play(m, 'walk')
    m.x = nx
    m.z = nz
  }

  private turn(m: Mind, yaw: number, dt: number): void {
    const by = wrap(yaw - m.yaw)
    const most = Math.min(ROUTINE.turn, 1.2 + Math.abs(by) * 4) * dt
    m.yaw = wrap(m.yaw + Math.max(-most, Math.min(most, by)))
  }
}

// Siege engines that stand on the field (pure): every number, the battering ram's road and swing, the trebuchet's cycle, and
// its shots, which are told on the ground from the moment they are aimed until they come down. No page, no Three.
import { clamp, type FactionId } from '../../bases/core/index.ts'
import { makeRam, stepRamSwing, strikeRam, type RamState } from '../../bases/city-expansion/siege-engines-props/rules.ts'

export const RAM = {
  hp: 1000,
  /** m/s along the gate road, and how much of the road (m) lies behind it when it comes into sight */
  speed: 3.2,
  ahead: 25,
  /** m to a side of the road's middle, so that two find room before one gate, and from its middle to the gate's face */
  aside: 2.2,
  stop: 4.1,
  /** seconds between two blows, and the share of the gate's whole strength each takes */
  every: 2.8,
  blow: 0.05,
  radius: 1.5,
} as const

export const TREBUCHET = {
  hp: 620,
  speed: 2.8,
  radius: 1.9,
  /** seconds: winding the arm down; the aim held, while the ground is marked already; the arm going over; the shot's flight */
  wind: 4.6,
  tell: 1.1,
  swing: 0.4,
  flight: 2.2,
  /** it cannot throw nearer or farther than this */
  near: 9,
  far: 80,
  /** its axle's height, the long arm and the short one, and how far the arm is turned: wound down, and let go */
  axle: 3.5,
  arm: 4.7,
  short: 1.35,
  cocked: -0.72,
  spent: 1.75,
} as const

/** Seconds from the first mark on the ground to the blow: at a run, some fifteen metres. */
export const WARNING = TREBUCHET.tell + TREBUCHET.swing + TREBUCHET.flight

export interface ShotDef {
  /** m of ground it strikes, its damage and shove */
  r: number
  damage: number
  knock: number
  /** seconds the ground burns on, if it does */
  burns: number
}

/** Stone hits hardest, Flame leaves fire lying, Tide breaks widest, Gale throws people about. */
export const SHOTS: Readonly<Record<FactionId, ShotDef>> = {
  stone: { r: 3.3, damage: 34, knock: 9, burns: 0 },
  flame: { r: 3.1, damage: 24, knock: 4, burns: 3 },
  tide: { r: 4, damage: 26, knock: 6, burns: 0 },
  gale: { r: 3.6, damage: 20, knock: 14, burns: 0 },
}
/** Fire on the ground: seconds between two burns, damage of each. */
export const EMBERS = { every: 0.6, damage: 5 } as const

/** A beaten engine breaks down, lies there, and sinks away. */
export const WRECK = { fall: 0.7, lie: 4, gone: 6 } as const

export type EngineKind = 'ram' | 'trebuchet'
export type EngineState = 'rolling' | 'working' | 'down' | 'gone'
export interface Point { x: number; z: number }

export interface Engine extends Point {
  readonly index: number
  readonly kind: EngineKind
  readonly way: readonly Point[]
  readonly maxHp: number
  hp: number
  yaw: number
  /** the way it looks once it stands */
  readonly face: number
  state: EngineState
  /** seconds in this state, and metres rolled */
  t: number
  rolled: number
  /** the ram's log */
  readonly log: RamState
  /** the trebuchet: seconds into its cycle, its arm from wound down (0) to let go (1), the shot it holds, how many it threw */
  clock: number
  arm: number
  shot: Shot | null
  thrown: number
  wait: number
  blows: number
}

/** `yaw`: the way it looks once it stands. `rest`: seconds before its first blow or throw. */
export function makeEngine(index: number, kind: EngineKind, way: readonly Point[], yaw: number, rest = 0): Engine {
  const hp = kind === 'ram' ? RAM.hp : TREBUCHET.hp
  return { index, kind, way, maxHp: hp, hp, yaw, face: yaw, x: way[0].x, z: way[0].z, state: way.length > 1 ? 'rolling' : 'working', t: 0, rolled: 0, log: makeRam(), clock: 0, arm: 1, shot: null, thrown: 0, wait: rest, blows: 0 }
}

export const stands = (e: Engine): boolean => e.state === 'rolling' || e.state === 'working'
export const radiusOf = (e: Engine): number => (e.kind === 'ram' ? RAM.radius : TREBUCHET.radius)

const turnTo = (from: number, to: number, k: number): number => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k

/** One tick of rolling. True on the tick it arrives. */
export function roll(e: Engine, dt: number): boolean {
  e.rolled += (e.kind === 'ram' ? RAM.speed : TREBUCHET.speed) * dt
  let left = e.rolled
  for (let i = 1; i < e.way.length; i++) {
    const a = e.way[i - 1]
    const b = e.way[i]
    const d = Math.hypot(b.x - a.x, b.z - a.z)
    if (left < d) {
      const k = left / d
      e.x = a.x + (b.x - a.x) * k
      e.z = a.z + (b.z - a.z) * k
      e.yaw = turnTo(e.yaw, Math.atan2(b.x - a.x, b.z - a.z), Math.min(1, dt * 2.5))
      return false
    }
    left -= d
  }
  const end = e.way[e.way.length - 1]
  e.x = end.x
  e.z = end.z
  e.state = 'working'
  e.t = 0
  return true
}

/** One tick at the gate. True on the tick the head lands. */
export function batter(e: Engine, dt: number): boolean {
  e.yaw = turnTo(e.yaw, e.face, Math.min(1, dt * 4))
  if ((e.wait -= dt) <= 0 && strikeRam(e.log)) e.wait = RAM.every
  if (!stepRamSwing(e.log, dt)) return false
  e.blows++
  return true
}

// ---- shots ----

export type ShotState = 'idle' | 'told' | 'air' | 'burning'
export interface Shot extends Point {
  state: ShotState
  /** where it comes down, and how wide */
  y: number
  r: number
  /** where it left the arm */
  fromX: number
  fromY: number
  fromZ: number
  /** seconds since the ground was marked, in the air, and burning */
  told: number
  t: number
  tick: number
}

export interface ThrowHost {
  /** Whom to throw at: fills `out` and says whether there is anybody. */
  aim(e: Engine, out: Shot): boolean
  /** height of the ground an engine stands on */
  ground(x: number, z: number): number
  release(e: Engine, s: Shot): void
  land(s: Shot): void
  burn(s: Shot): void
}

/** The end of the long arm, `arm` of the way over. `y` over the ground it stands on. */
export function tip(e: Engine, out: { x: number; y: number; z: number }): void {
  const T = TREBUCHET
  const a = armAngle(e.arm)
  const ahead = -Math.cos(a) * T.arm
  out.x = e.x + Math.sin(e.yaw) * ahead
  out.y = T.axle + Math.sin(a) * T.arm
  out.z = e.z + Math.cos(e.yaw) * ahead
}
export const armAngle = (arm: number): number => TREBUCHET.cocked + (TREBUCHET.spent - TREBUCHET.cocked) * arm

/** A shot in the air: straight over the ground, and a bow up and down over it. */
export function shotAt(s: Shot, out: { x: number; y: number; z: number }): void {
  const k = clamp(s.t / TREBUCHET.flight, 0, 1)
  const high = clamp(Math.sqrt((s.x - s.fromX) ** 2 + (s.z - s.fromZ) ** 2) * 0.3, 6, 15)
  out.x = s.fromX + (s.x - s.fromX) * k
  out.y = s.fromY + (s.y - s.fromY) * k + 4 * high * k * (1 - k)
  out.z = s.fromZ + (s.z - s.fromZ) * k
}

/** How near a marked blow is, 0..1. */
export const nearness = (s: Shot): number => (s.state === 'burning' ? 1 : clamp(s.told / WARNING, 0, 1))
export const inShot = (s: Shot, x: number, z: number, room = 0): boolean => (x - s.x) ** 2 + (z - s.z) ** 2 < (s.r + room) ** 2

const smooth = (t: number): number => t * t * (3 - 2 * t)
const from = { x: 0, y: 0, z: 0 }

/** All shots of one fight, made up front. */
export class ShotField {
  readonly faction: FactionId
  readonly list: readonly Shot[]
  private readonly host: ThrowHost

  constructor(faction: FactionId, host: ThrowHost, most = 8) {
    this.faction = faction
    this.host = host
    this.list = Array.from({ length: most }, () => ({ state: 'idle' as const, x: 0, y: 0, z: 0, r: SHOTS[faction].r, fromX: 0, fromY: 0, fromZ: 0, told: 0, t: 0, tick: 0 }))
  }

  /** One tick of a trebuchet that stands: wound down, aimed, let go. */
  work(e: Engine, dt: number): void {
    const T = TREBUCHET
    if (e.wait > 0) {
      // (its first shot is still being laid)
      e.wait -= dt
      e.arm = Math.max(0, e.arm - dt / T.wind)
      return
    }
    e.clock += dt
    if (!e.shot) {
      e.arm = Math.min(e.arm, 1 - smooth(Math.min(1, e.clock / T.wind)))
      if (e.clock < T.wind) return
      const s = this.list.find((q) => q.state === 'idle')
      if (!s || !this.host.aim(e, s)) {
        // (nobody to throw at: asked again in half a second)
        e.clock = T.wind - 0.5
        return
      }
      s.state = 'told'
      s.told = s.t = s.tick = 0
      e.shot = s
      e.clock = T.wind
    }
    const s = e.shot
    e.yaw = turnTo(e.yaw, Math.atan2(s.x - e.x, s.z - e.z), Math.min(1, dt * 3))
    e.arm = clamp((e.clock - T.wind - T.tell) / T.swing, 0, 1) ** 2
    if (e.clock < T.wind + T.tell + T.swing) return
    e.arm = 1
    tip(e, from)
    s.fromX = from.x
    s.fromY = from.y + this.host.ground(e.x, e.z)
    s.fromZ = from.z
    s.state = 'air'
    s.t = 0
    e.shot = null
    e.clock = 0
    e.thrown++
    this.host.release(e, s)
  }

  /** An engine that falls keeps its shot: the ground it had marked is safe again. */
  drop(e: Engine): void {
    if (e.shot) e.shot.state = 'idle'
    e.shot = null
  }

  step(dt: number): void {
    const { burns } = SHOTS[this.faction]
    for (const s of this.list) {
      if (s.state === 'idle') continue
      s.told += dt
      if (s.state === 'told') continue
      s.t += dt
      if (s.state === 'air') {
        if (s.t < TREBUCHET.flight) continue
        s.state = burns > 0 ? 'burning' : 'idle'
        s.t = 0
        s.tick = EMBERS.every
        this.host.land(s)
      } else {
        if ((s.tick -= dt) <= 0) {
          s.tick += EMBERS.every
          this.host.burn(s)
        }
        if (s.t >= burns) s.state = 'idle'
      }
    }
  }

  clear(): void {
    for (const s of this.list) s.state = 'idle'
  }
}

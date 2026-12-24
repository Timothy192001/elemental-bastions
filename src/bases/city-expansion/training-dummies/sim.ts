// What a blow does to a target (pure: no DOM, no three.js): damage, how the thing swings, what the element leaves on it,
// and the count of a practice bout. Angles in radians, in the target's own space (x across, z out of its face).
import { clamp, type FactionId } from '../../core/index.ts'
import { BODY, FACE_Y, isRound, type TargetKind, type TargetSpot } from './plan.ts'

export type StrikeKind = 'light' | 'heavy' | 'finisher' | 'shot'

/** A blow. Points and directions are in the world's space where the module takes them, in the yard's here. */
export interface TargetHit {
  /** What the blow is made of; left out or null: fists, feet or steel. */
  element?: FactionId | null
  /** Damage before the target's armour or element. */
  power: number
  strike?: StrikeKind
  /** Where it landed; left out: the middle of the side it came from. */
  point?: { x: number; y: number; z: number }
  /** Which way it was going; left out: into the target's face. */
  dir?: { x: number; y?: number; z: number }
}

export interface TargetState {
  readonly spot: TargetSpot
  hp: number
  readonly maxHp: number
  /** Lean about the foot, forward along x / z, and how fast; turn about the post. */
  tx: number
  tz: number
  vx: number
  vz: number
  turn: number
  spin: number
  /** A runner's place on its rail, its clock, and seconds it still hangs shaken. */
  slide: number
  clock: number
  shaken: number
  /** Seconds left lying down; 0: up. */
  down: number
  fallX: number
  fallZ: number
  /** What the elements left, 0..1, and the light of the last blow. */
  scorch: number
  wet: number
  dust: number
  flash: number
  flashOf: FactionId | null
  /** False while nothing about it changes. */
  awake: boolean
}

export const SIM = {
  hp: { dummy: 600, armoured: 900, quintain: 700, core: 1200, butt: 500, runner: 400 } as Readonly<Record<TargetKind, number>>,
  /** Damage taken. */
  takes: { dummy: 1, armoured: 0.8, quintain: 1, core: 1, butt: 1, runner: 1 } as Readonly<Record<TargetKind, number>>,
  /** A core struck by the element it is weak to, and by the one it stands up to (the game's own edge). */
  weak: 1.12,
  strong: 0.92,
  /** How hard each strike throws a target (rad/s), and how much of it each kind feels. */
  push: { light: 2.3, heavy: 4.2, finisher: 6, shot: 1.7 } as Readonly<Record<StrikeKind, number>>,
  give: { dummy: 1, armoured: 0.8, quintain: 0.22, core: 0.16, butt: 0.2, runner: 0.9 } as Readonly<Record<TargetKind, number>>,
  /** Power that counts as an ordinary blow, and how far more or less goes. */
  usual: 20,
  /** The sprung foot: stiffness (rad/s) and damping; the furthest lean while standing. */
  omega: 9.5,
  damping: 0.17,
  most: 0.72,
  /** Spun by a blow this far off its middle (1/s per metre), and how that dies away. */
  twist: 5.5,
  twistDrag: { dummy: 3.2, armoured: 3.4, quintain: 0.75, core: 8, butt: 8, runner: 4 } as Readonly<Record<TargetKind, number>>,
  /** Seconds down, and how far over it lies. */
  down: 2.6,
  rise: 0.7,
  lie: 1.28,
  /** Health comes back after this long left alone, in this time. */
  rest: 5,
  mend: 1.5,
  /** Seconds each trace lasts. */
  fade: { scorch: 14, wet: 9, dust: 11 },
  flash: 0.22,
  /** A combo ends after this long without a blow; the damage a second is counted over `dpsOver`. */
  combo: 1.5,
  dpsOver: 5,
  step: 1 / 120,
} as const

/** Which element each one is strong against. */
export const BEATS: Readonly<Record<FactionId, FactionId>> = { tide: 'flame', flame: 'gale', gale: 'stone', stone: 'tide' }

export function newTarget(spot: TargetSpot): TargetState {
  const maxHp = SIM.hp[spot.kind]
  return {
    spot, hp: maxHp, maxHp, tx: 0, tz: 0, vx: 0, vz: 0, turn: 0, spin: 0, slide: spot.travel * Math.sin(spot.phase * Math.PI * 2),
    clock: spot.phase, shaken: 0, down: 0, fallX: 0, fallZ: -1, scorch: 0, wet: 0, dust: 0, flash: 0, flashOf: null, awake: true,
  }
}

/** What a target makes of an element: the core's weak and strong sides, 1 for everything else. */
export function elementEdge(kind: TargetKind, core: FactionId, element: FactionId | null): number {
  if (kind !== 'core' || !element) return 1
  return BEATS[element] === core ? SIM.weak : BEATS[core] === element ? SIM.strong : 1
}

/** Rings of a round target, from the middle: 10 for the inmost, 1 for the rim, 0 for a miss of the rings. */
export function ringScore(r: number, radius: number): number {
  if (!(r >= 0) || r > radius) return 0
  return Math.max(1, 10 - Math.floor((r / radius) * 10))
}

/** Where a target stands now: a runner is somewhere along its rail. */
export const placeOf = (s: TargetState): { x: number; z: number } => ({ x: s.spot.x + s.slide, z: s.spot.z })

export interface Landed {
  damage: number
  edge: number
  /** Rings hit on a round target; null on the others. */
  score: number | null
  /** This blow put it down. */
  downed: boolean
  point: { x: number; y: number; z: number }
  dir: { x: number; y: number; z: number }
}

/** A blow lands (yard space). Null when there is nothing to hit: it is down, or the numbers are no numbers. */
export function land(s: TargetState, hit: TargetHit, core: FactionId): Landed | null {
  if (s.down > 0 || !Number.isFinite(hit.power) || hit.power < 0) return null
  const { kind, yaw } = s.spot
  const element = hit.element ?? null
  const strike = hit.strike ?? 'light'
  const at = placeOf(s)
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  let dx = hit.dir?.x ?? -fx
  let dz = hit.dir?.z ?? -fz
  const flat = Math.hypot(dx, dz)
  if (!(flat > 1e-6)) {
    dx = -fx
    dz = -fz
  } else {
    dx /= flat
    dz /= flat
  }
  const body = BODY[kind]
  const size = body.radius * s.spot.scale
  const point = hit.point
    ? { ...hit.point }
    : isRound(kind)
      ? { x: at.x + fx * 0.14, y: FACE_Y[kind], z: at.z + fz * 0.14 }
      : { x: at.x - dx * Math.min(size, 0.3), y: 1.25 * s.spot.scale, z: at.z - dz * Math.min(size, 0.3) }

  const edge = elementEdge(kind, core, element)
  const damage = hit.power * SIM.takes[kind] * edge
  s.hp = Math.max(0, s.hp - damage)
  s.awake = true
  s.shaken = SIM.rest

  // into its own space: the push, and how far to one side of the post it went in
  const lx = dx * fz - dz * fx
  const lz = dx * fx + dz * fz
  const k = SIM.push[strike] * SIM.give[kind] * clamp(hit.power / SIM.usual, 0.5, 1.7)
  const high = clamp(point.y / 1.3, 0.45, 1.25)
  s.vx += lx * k * high
  s.vz += lz * k * high
  const off = clamp((point.z - at.z) * dx - (point.x - at.x) * dz, -1.05, 1.05)
  s.spin += off * SIM.twist * (kind === 'quintain' ? 1.5 : kind === 'butt' || kind === 'core' ? 0.06 : 0.7) * clamp(k / SIM.give[kind] / 2.3, 0.5, 2.6)

  s.flash = 1
  s.flashOf = element
  const mark = strike === 'light' ? 0.22 : strike === 'shot' ? 0.3 : 0.5
  if (element === 'flame') {
    s.scorch = Math.min(1, s.scorch + mark * (1 - s.wet * 0.6))
    s.wet = Math.max(0, s.wet - mark)
  } else if (element === 'tide') {
    s.wet = Math.min(1, s.wet + mark * 1.3)
    s.dust = Math.max(0, s.dust - mark)
  } else if (element === 'stone') s.dust = Math.min(1, s.dust + mark)
  else if (element === 'gale') s.dust = Math.max(0, s.dust - mark * 1.5)

  let score: number | null = null
  if (isRound(kind)) score = ringScore(Math.hypot(point.x - at.x, point.y - FACE_Y[kind]), size)

  const downed = s.hp <= 0
  if (downed) {
    s.down = SIM.down
    s.fallX = lx
    s.fallZ = lz
  }
  return { damage, edge, score, downed, point, dir: { x: dx, y: hit.dir?.y ?? 0, z: dz } }
}

/** Lies this far over when beaten: figures all the way, heavy things only sag. */
const lieOf = (k: TargetKind): number => (k === 'dummy' || k === 'armoured' ? SIM.lie : k === 'core' ? 0.1 : k === 'runner' ? 0.5 : 0.16)

function tick(s: TargetState, dt: number): void {
  const { kind } = s.spot
  let goalX = 0
  let goalZ = 0
  let w: number = SIM.omega
  let d: number = SIM.damping
  if (s.down > 0) {
    s.down = Math.max(0, s.down - dt)
    // (falls, lies, and in the last part comes back up on its spring)
    if (s.down > SIM.rise) {
      const lie = lieOf(kind)
      goalX = s.fallX * lie
      goalZ = s.fallZ * lie
      w = 5.2
      d = 0.62
    } else {
      w = 6.5
      d = 0.6
    }
    if (s.down === 0) s.hp = s.maxHp
  }
  s.vx += (-(s.tx - goalX) * w * w - 2 * d * w * s.vx) * dt
  s.vz += (-(s.tz - goalZ) * w * w - 2 * d * w * s.vz) * dt
  s.tx += s.vx * dt
  s.tz += s.vz * dt
  const lean = Math.hypot(s.tx, s.tz)
  const most = s.down > 0 ? 1.36 : SIM.most
  if (lean > most) {
    // the foot is at its stop: back with a dull knock
    const nx = s.tx / lean
    const nz = s.tz / lean
    s.tx = nx * most
    s.tz = nz * most
    const out = s.vx * nx + s.vz * nz
    if (out > 0) {
      s.vx -= nx * out * 1.3
      s.vz -= nz * out * 1.3
    }
  }
  s.spin -= s.spin * Math.min(1, SIM.twistDrag[kind] * dt)
  // everything but the free beam turns back to its front
  if (kind !== 'quintain') s.spin -= s.turn * 60 * dt
  s.turn += s.spin * dt
}

/** Moves a target on by `dt` seconds, however long that is. */
export function stepTarget(s: TargetState, dt: number): void {
  if (!(dt > 0)) return
  const { kind } = s.spot
  const whole = Math.min(dt, 0.25)
  if (s.awake) {
    const n = Math.max(1, Math.ceil(whole / SIM.step - 1e-6))
    for (let i = 0; i < n; i++) tick(s, whole / n)
    s.scorch = Math.max(0, s.scorch - dt / SIM.fade.scorch)
    s.wet = Math.max(0, s.wet - dt / SIM.fade.wet)
    s.dust = Math.max(0, s.dust - dt / SIM.fade.dust)
    s.flash = Math.max(0, s.flash - dt / SIM.flash)
    if (s.shaken > 0) s.shaken = Math.max(0, s.shaken - dt)
    else if (s.down === 0) s.hp = Math.min(s.maxHp, s.hp + (s.maxHp / SIM.mend) * dt)
    const still = Math.abs(s.vx) + Math.abs(s.vz) + Math.abs(s.spin) < 0.004 && Math.abs(s.tx) + Math.abs(s.tz) < 0.0008
    if (still && s.down === 0 && s.hp === s.maxHp && s.scorch + s.wet + s.dust + s.flash === 0) {
      s.awake = false
      s.tx = s.tz = s.vx = s.vz = s.spin = 0
      if (kind !== 'quintain') s.turn = 0
    }
  }
  if (s.spot.travel > 0 && s.down === 0) {
    // (a struck runner slows on its rail for a moment)
    s.clock += dt * 0.16 * (s.shaken > SIM.rest - 0.6 ? 0.25 : 1)
    s.slide = s.spot.travel * Math.sin(s.clock * Math.PI * 2)
  }
}

// ---- the bout ----

export interface BoutStats {
  hits: number
  damage: number
  /** Blows in a row, the best run so far, and the damage of the run now. */
  combo: number
  bestCombo: number
  comboDamage: number
  /** Damage a second over the last few seconds. */
  dps: number
  shots: number
  /** Shots that struck a target, and the rings they scored. */
  struck: number
  rings: number
  best: number
  downs: number
}

/** The count of a practice bout. */
export class Bout {
  private readonly log: { t: number; d: number }[] = []
  private s: BoutStats = Bout.empty()
  private since = Infinity
  private time = 0

  static empty(): BoutStats {
    return { hits: 0, damage: 0, combo: 0, bestCombo: 0, comboDamage: 0, dps: 0, shots: 0, struck: 0, rings: 0, best: 0, downs: 0 }
  }

  /** Counts a blow and tells how many in a row that makes. */
  add(l: Landed, shot: boolean): number {
    const s = this.s
    s.hits++
    s.damage += l.damage
    s.combo++
    s.comboDamage += l.damage
    s.bestCombo = Math.max(s.bestCombo, s.combo)
    if (l.downed) s.downs++
    if (shot) s.struck++
    if (l.score !== null && shot) {
      s.rings += l.score
      s.best = Math.max(s.best, l.score)
    }
    this.since = 0
    this.log.push({ t: this.time, d: l.damage })
    return s.combo
  }

  shot(): void {
    this.s.shots++
  }

  update(dt: number): void {
    this.time += dt
    this.since += dt
    if (this.s.combo > 0 && this.since > SIM.combo) {
      this.s.combo = 0
      this.s.comboDamage = 0
    }
    while (this.log.length > 0 && this.log[0].t < this.time - SIM.dpsOver) this.log.shift()
  }

  read(): BoutStats {
    let sum = 0
    for (const h of this.log) sum += h.d
    // (over the time since the first of them, so the first blows of a bout do not read as next to nothing)
    const over = this.log.length > 0 ? clamp(this.time - this.log[0].t, 1, SIM.dpsOver) : 1
    return { ...this.s, dps: sum / over }
  }

  reset(): void {
    this.s = Bout.empty()
    this.log.length = 0
    this.since = Infinity
  }
}

// ---- shots ----

export const SHOT = {
  /** Metres a second; an arrow, and each faction's bolt. */
  speed: { none: 38, stone: 21, flame: 25, tide: 28, gale: 34 },
  /** How much of gravity each feels. */
  fall: { none: 0.6, stone: 0.8, flame: 0.12, tide: 0.4, gale: 0 },
  gravity: 9.8,
  /** Seconds one flies at most. */
  life: 3,
} as const

export interface Shot {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  element: FactionId | null
  power: number
  strike: StrikeKind
  age: number
}

export const speedOf = (e: FactionId | null): number => SHOT.speed[e ?? 'none']
export const fallOf = (e: FactionId | null): number => SHOT.fall[e ?? 'none'] * SHOT.gravity

/** The way to send a shot from `a` so that it comes down on `b`; `move` is how fast `b` slides along x. */
export function aimShot(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, element: FactionId | null): { vx: number; vy: number; vz: number; time: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const time = Math.max(0.02, Math.hypot(dx, dy, dz) / speedOf(element))
  return { vx: dx / time, vy: dy / time + (fallOf(element) * time) / 2, vz: dz / time, time }
}

/**
 * How far along the way from `a` to `b` (0..1) a target is struck; -1: not at all. Round targets are flat faces, the
 * others upright posts of their own thickness.
 */
export function crossing(s: TargetState, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  if (s.down > 0) return -1
  const { kind, scale, yaw } = s.spot
  const px = s.spot.x + s.slide
  const pz = s.spot.z
  if (isRound(kind)) {
    const nx = Math.sin(yaw)
    const nz = Math.cos(yaw)
    const da = (ax - px) * nx + (az - pz) * nz - 0.14
    const db = (bx - px) * nx + (bz - pz) * nz - 0.14
    if (da < 0 || db > 0 || da === db) return -1
    const t = da / (da - db)
    const x = ax + (bx - ax) * t - px
    const z = az + (bz - az) * t - pz
    const y = ay + (by - ay) * t - FACE_Y[kind]
    return Math.hypot(x * nz - z * nx, y) <= BODY[kind].radius ? t : -1
  }
  const r = (kind === 'quintain' ? 0.24 : kind === 'core' ? 0.42 : 0.26) * scale
  const dx = bx - ax
  const dz = bz - az
  const A = dx * dx + dz * dz
  const cx = ax - px
  const cz = az - pz
  const C = cx * cx + cz * cz - r * r
  let t = 0
  if (C > 0) {
    const B = cx * dx + cz * dz
    const q = B * B - A * C
    if (A < 1e-12 || q < 0 || B >= 0) return -1
    t = (-B - Math.sqrt(q)) / A
    if (t < 0 || t > 1) return -1
  }
  const y = ay + (by - ay) * t
  return y >= 0 && y <= BODY[kind].height * scale ? t : -1
}

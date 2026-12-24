// The raid on the city, wave by wave (pure: no DOM, no Three, no chance but its seed). Raiders march down the gate road:
// blades hack at the gate or at whoever has come out of it, torches stop short and throw fire pots, rams break the gate.
// What their blows do is told through `RaidHost`; what they suffer comes in through `hurt`.
import { clamp, makeRng } from '../../core/index.ts'
import type { WallFoe } from '../../city-expansion/wall-defense/index.ts'

export const RAID = {
  // Set by whole raids played without a picture (`raid.test.ts`): a garrison left alone loses the gate in the second or
  // third wave; crewed cannons, timber, portcullis and drops hold all five. Nobody has played it yet.
  waves: 5,
  /** blades and torches of the first wave, and how many more each time; rams per wave */
  men: 14,
  more: 7,
  torches: 0.3,
  rams: [0, 1, 1, 2, 3],
  /** they come out of the haze this far from the city's middle, a rank every `every` s */
  from: 104,
  rank: 6,
  every: 1.6,
  /** seconds before the first wave and between two */
  muster: 14,
  rest: 26,
  /** where they stop: at the gate's turrets, a throw away, and the ram's middle */
  gate: 45.3,
  throwAt: 61,
  ram: 47.2,
  health: { blade: 180, torch: 140, ram: 1350 },
  speed: { blade: 3, torch: 2.7, ram: 1.5 },
  /** damage and seconds between two blows; a pot's is on a wall part */
  blade: { gate: 6, man: 14, every: 1.3, sees: 9, reach: 1.7 },
  torch: { wall: 60, every: 6, flight: 1.7 },
  siege: { gate: 75, every: 2.6 },
  /** the fallen lie this long (s) */
  lie: 5,
  /** gate's health is this many times a wall part's (`WALLS.gateHp`) */
  wallHp: 1300,
} as const

export type RaiderKind = 'blade' | 'torch' | 'ram'
export type RaidPhase = 'muster' | 'wave' | 'rest' | 'held' | 'lost'

/** Drawn as one of the wall garrison's figures (`GarrisonVisuals`), but for the rams. */
export interface Raider extends WallFoe {
  kind: RaiderKind
  role: 'guard' | 'caster'
  post: null
  y: number
  vx: number
  vz: number
  vy: number
  r: number
  yaw: number
  hp: number
  most: number
  /** seconds: slowed, held, burning, until the next blow, since the last, dead */
  slow: number
  drag: number
  stun: number
  burn: number
  wait: number
  since: number
  dead: number
  stride: number
  lane: number
  arrived: boolean
}

export interface RaidBlow {
  damage: number
  knock?: number
  launch?: number
  burn?: number
  /** seconds, and the share of the speed it takes */
  slow?: number
  drag?: number
  stagger?: number
  dirX?: number
  dirZ?: number
}

export interface FirePot {
  x: number
  z: number
  toX: number
  toZ: number
  toY: number
  t: number
  /** what it was thrown at: a wall part's or a building's id */
  at: string
}

export interface PotTarget { id: string; x: number; y: number; z: number }

export interface RaidHost {
  /** a blow on the gate */
  onGate: (damage: number, by: 'blade' | 'ram', at: Raider) => void
  /** a pot has come down */
  onPot: (pot: FirePot) => void
  /** what can be thrown at now */
  targets: () => readonly PotTarget[]
  /** the defenders out in the field, and what a blade does to one */
  field: () => readonly { id: number; x: number; z: number }[]
  onMan: (id: number, damage: number) => void
  onPhase?: (phase: RaidPhase, wave: number) => void
}

export const waveMen = (wave: number): number => RAID.men + (wave - 1) * RAID.more
export const waveRams = (wave: number): number => RAID.rams[Math.min(wave, RAID.rams.length) - 1] ?? 0

const GRAVITY = 20

export class Raid {
  readonly raiders: Raider[] = []
  readonly pots: FirePot[] = []
  phase: RaidPhase = 'muster'
  /** the wave being fought, or the last one beaten */
  wave = 0
  /** seconds until the next wave comes */
  left: number = RAID.muster
  felled = 0
  private readonly host: RaidHost
  private readonly rnd: () => number
  private next = 1
  private owed: RaiderKind[] = []
  private until = 0

  constructor(host: RaidHost, seed = 1) {
    this.host = host
    this.rnd = makeRng(seed * 131 + 17)
  }

  get living(): Raider[] {
    return this.raiders.filter((r) => r.hp > 0)
  }

  /** Raiders of this wave still to beat, those on their way too. */
  get remaining(): number {
    return this.living.length + this.owed.length
  }

  get over(): boolean {
    return this.phase === 'held' || this.phase === 'lost'
  }

  /** The next wave at once. */
  sound(): boolean {
    if (this.phase !== 'muster' && this.phase !== 'rest') return false
    this.left = 0
    return true
  }

  /** The gate has fallen. */
  lose(): void {
    if (!this.over) this.enter('lost')
  }

  hurt(id: number, b: RaidBlow): void {
    const r = this.raiders.find((o) => o.id === id)
    if (!r || r.hp <= 0) return
    const heavy = r.kind === 'ram' ? 0.15 : 1
    r.hp -= b.damage
    r.burn = Math.max(r.burn, b.burn ?? 0)
    if ((b.slow ?? 0) > 0) {
      r.drag = Math.max(r.slow > 0 ? r.drag : 0, b.drag ?? 0.5)
      r.slow = Math.max(r.slow, b.slow!)
    }
    r.stun = Math.max(r.stun, (b.stagger ?? 0) * (r.kind === 'ram' ? 0.4 : 1))
    r.vx += (b.dirX ?? 0) * (b.knock ?? 0) * heavy
    r.vz += (b.dirZ ?? 0) * (b.knock ?? 0) * heavy
    if (r.kind !== 'ram') r.vy = Math.max(r.vy, b.launch ?? 0)
    if (r.hp <= 0) this.felled++
  }

  update(dt: number): void {
    const time = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25)
    for (let left = time; left > 1e-9; left -= 1 / 30) this.step(Math.min(left, 1 / 30))
  }

  private enter(phase: RaidPhase): void {
    this.phase = phase
    this.host.onPhase?.(phase, this.wave)
  }

  private step(dt: number): void {
    if (this.phase === 'muster' || this.phase === 'rest') {
      this.left -= dt
      if (this.left <= 0) this.begin()
    }
    if (this.owed.length && (this.until -= dt) <= 0) this.rank()
    for (const r of this.raiders) r.hp > 0 ? this.act(r, dt) : this.lie(r, dt)
    this.part()
    for (let i = this.raiders.length - 1; i >= 0; i--) if (this.raiders[i].dead > RAID.lie) this.raiders.splice(i, 1)
    for (let i = this.pots.length - 1; i >= 0; i--) {
      const p = this.pots[i]
      p.t += dt
      if (p.t < RAID.torch.flight) continue
      this.pots.splice(i, 1)
      this.host.onPot(p)
    }
    if (this.phase === 'wave' && !this.owed.length && !this.raiders.some((r) => r.hp > 0)) {
      this.left = RAID.rest
      this.enter(this.wave >= RAID.waves ? 'held' : 'rest')
    }
  }

  private begin(): void {
    this.wave++
    const men = waveMen(this.wave)
    const torches = Math.round(men * RAID.torches)
    this.owed = Array.from({ length: men }, (_, i) => (i % Math.ceil(men / torches) === 2 ? 'torch' : 'blade'))
    // (the rams come behind the first ranks, under their cover)
    for (let i = 0; i < waveRams(this.wave); i++) this.owed.splice(RAID.rank * (i + 1), 0, 'ram')
    this.until = 0
    this.enter('wave')
  }

  private rank(): void {
    this.until = RAID.every
    this.owed.splice(0, RAID.rank).forEach((kind, i) => {
      const lane = (i - (RAID.rank - 1) / 2) * 2.4 + (this.rnd() - 0.5)
      const ram = kind === 'ram'
      this.raiders.push({
        id: this.next++, kind, role: kind === 'torch' ? 'caster' : 'guard', post: null,
        x: ram ? (this.next % 2 ? 2 : -2) : lane * 1.4, z: RAID.from + this.rnd() * 3, y: 0, vx: 0, vz: 0, vy: 0, yaw: Math.PI,
        r: ram ? 1.5 : 0.45, breacher: ram, hp: RAID.health[kind], most: RAID.health[kind], slow: 0, drag: 0, stun: 0, burn: 0,
        wait: this.rnd() * 2, since: 9, dead: 0, stride: this.rnd() * 5, lane: ram ? (this.next % 2 ? 2 : -2) : lane, arrived: false,
      })
    })
  }

  private lie(r: Raider, dt: number): void {
    r.dead += dt
    this.fall(r, dt)
    r.vx = r.vz = 0
  }

  private fall(r: Raider, dt: number): void {
    r.vy -= GRAVITY * dt
    r.y = Math.max(0, r.y + r.vy * dt)
    if (r.y === 0) r.vy = 0
  }

  private act(r: Raider, dt: number): void {
    r.slow = Math.max(0, r.slow - dt)
    r.stun = Math.max(0, r.stun - dt)
    r.since += dt
    r.wait -= dt
    if (r.burn > 0) {
      r.burn -= dt
      r.hp -= 6 * dt
      if (r.hp <= 0) {
        this.felled++
        return
      }
    }
    this.fall(r, dt)
    let [toX, toZ]: number[] = [r.lane, r.kind === 'torch' ? RAID.throwAt : r.kind === 'ram' ? RAID.ram : RAID.gate]
    let man: { id: number; x: number; z: number } | null = null
    if (r.kind === 'blade') {
      let near: number = RAID.blade.sees
      for (const m of this.host.field()) {
        const d = Math.hypot(m.x - r.x, m.z - r.z)
        if (d < near && m.z > RAID.gate - 1) [near, man] = [d, m]
      }
      if (man) [toX, toZ] = [man.x, man.z]
      else {
        // two ranks deep before a gate no wider than ten metres; between its turrets nobody can pass anyway
        toX = clamp(r.lane * 0.68, -4.4, 4.4)
      }
    }
    const dx = toX - r.x
    const dz = toZ - r.z
    const d = Math.hypot(dx, dz)
    const reach = r.kind === 'blade' ? (man ? RAID.blade.reach * 0.8 : 0.6) : 0.4
    const free = r.stun <= 0 && r.y === 0
    const v = !free || d < reach ? 0 : RAID.speed[r.kind] * (r.slow > 0 ? 1 - r.drag : 1)
    const k = 1 - Math.exp(-(free ? 5 : 2.5) * dt)
    r.vx += ((d > 0 ? (dx / d) * v : 0) - r.vx) * k
    r.vz += ((d > 0 ? (dz / d) * v : 0) - r.vz) * k
    r.x = clamp(r.x + r.vx * dt, -40, 40)
    r.z = clamp(r.z + r.vz * dt, r.kind === 'ram' ? RAID.ram : RAID.gate - 0.4, RAID.from + 8)
    r.stride += Math.hypot(r.vx, r.vz) * dt
    const face = v > 0 || man ? Math.atan2(dx, dz) : Math.PI
    const turn = Math.atan2(Math.sin(face - r.yaw), Math.cos(face - r.yaw))
    r.yaw += turn * Math.min(1, dt * 7)
    // (somebody stands in the way: it is as good as being there, or a crowd would never strike)
    r.arrived = d < reach || (!man && r.kind === 'blade' && r.z < RAID.gate + 2.1)
    if (!free || r.wait > 0) return
    if (r.kind === 'torch') {
      if (r.arrived || r.z < RAID.throwAt + 3) this.lob(r)
    } else if (r.kind === 'ram') {
      if (!r.arrived) return
      r.wait = RAID.siege.every
      r.since = 0
      this.host.onGate(RAID.siege.gate, 'ram', r)
    } else if (man && d < RAID.blade.reach) {
      r.wait = RAID.blade.every
      r.since = 0
      this.host.onMan(man.id, RAID.blade.man)
    } else if (!man && r.arrived) {
      r.wait = RAID.blade.every
      r.since = 0
      this.host.onGate(RAID.blade.gate, 'blade', r)
    }
  }

  private lob(r: Raider): void {
    r.wait = RAID.torch.every * (0.8 + this.rnd() * 0.4)
    const all = this.host.targets()
    if (!all.length) return
    const t = all[Math.floor(this.rnd() * all.length)]
    r.since = 0
    this.pots.push({ x: r.x, z: r.z, toX: t.x + (this.rnd() - 0.5), toZ: t.z + (this.rnd() - 0.5), toY: t.y, t: 0, at: t.id })
  }

  /** Nobody stands in anybody. */
  private part(): void {
    const all = this.raiders
    for (let i = 0; i < all.length; i++) {
      const a = all[i]
      if (a.hp <= 0) continue
      for (let j = i + 1; j < all.length; j++) {
        const b = all[j]
        if (b.hp <= 0) continue
        const dx = b.x - a.x
        const dz = b.z - a.z
        const far = a.r + b.r
        if (Math.abs(dx) >= far || Math.abs(dz) >= far) continue
        const d = Math.hypot(dx, dz) || 0.01
        if (d >= far) continue
        const half = ((far - d) / d) * 0.25
        const [ka, kb] = [a.kind === 'ram' ? 0 : 1, b.kind === 'ram' ? 0 : 1]
        a.x -= dx * half * ka
        a.z = Math.max(RAID.gate - 0.4, a.z - dz * half * ka)
        b.x += dx * half * kb
        b.z = Math.max(RAID.gate - 0.4, b.z + dz * half * kb)
      }
    }
  }
}

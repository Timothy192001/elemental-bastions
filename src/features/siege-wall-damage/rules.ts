// Progressive siege wall damage, impact debris/dust bursts, flickering fire embers, and Defend repair-crew visuals.
// Pure rules and fixed-capacity typed-array pools: no DOM, no Three.js, zero per-frame allocations.
import type { WallPart } from '../../bases/siege/walls/index.ts'

/** Visual damage tiers crossed as wall/gate HP falls past 75%, 50%, 25%, and 0% (breached). */
export type WallDamageTier = 'intact' | 'chipped' | 'cracked' | 'critical' | 'breached'

export const DAMAGE_TIERS: readonly WallDamageTier[] = ['intact', 'chipped', 'cracked', 'critical', 'breached']

export const SIEGE_WALL_DAMAGE = {
  /** HP fraction thresholds (0-1) for progressive visual damage stages. */
  chippedAt: 0.75,
  crackedAt: 0.5,
  criticalAt: 0.25,
  /** Wall sections below this HP share emit flickering siege fire embers and rising dark smoke. */
  emberThreshold: 0.4,
  /** Fixed capacities for pre-allocated visual pools (zero per-frame allocations). */
  debrisPool: 96,
  dustPool: 64,
  emberPool: 72,
  sparkPool: 48,
  /** Minimum relative HP drop to register as a discrete impact burst. */
  minImpactRatio: 0.001,
  /** Impact classification thresholds (share of maxHp in one step). */
  mediumImpactRatio: 0.03,
  heavyImpactRatio: 0.08,
  /** Gravity for falling stone chunks and hammer sparks (m/s^2). */
  gravity: 17.5,
  /** Seconds between ambient fire ember spawns per burning wall section. */
  emberInterval: 0.14,
  /** Seconds between ambient smoke puff spawns per heavily damaged wall section. */
  smokeInterval: 0.42,
  /** Seconds between hammer spark bursts per wall section being repaired. */
  sparkInterval: 0.36,
} as const

export type ImpactSeverity = 'light' | 'medium' | 'heavy'

/** Maps a wall or gate HP fraction (0-1) to its progressive damage tier. */
export function tierOf(hpShare: number): WallDamageTier {
  if (!(hpShare > 0)) return 'breached'
  if (hpShare <= SIEGE_WALL_DAMAGE.criticalAt) return 'critical'
  if (hpShare <= SIEGE_WALL_DAMAGE.crackedAt) return 'cracked'
  if (hpShare <= SIEGE_WALL_DAMAGE.chippedAt) return 'chipped'
  return 'intact'
}

export function tierIndex(tier: WallDamageTier): number {
  switch (tier) {
    case 'intact': return 0
    case 'chipped': return 1
    case 'cracked': return 2
    case 'critical': return 3
    case 'breached': return 4
  }
}

/** Classifies a single-step HP drop relative to maxHp. */
export function impactSeverity(dropRatio: number): ImpactSeverity {
  if (dropRatio >= SIEGE_WALL_DAMAGE.heavyImpactRatio) return 'heavy'
  if (dropRatio >= SIEGE_WALL_DAMAGE.mediumImpactRatio) return 'medium'
  return 'light'
}

/** Fire ember intensity (0-1) for a wall section: 0 above 40% HP unless actively burning. */
export function emberIntensity(hpShare: number, burnLeft: number): number {
  const clamped = hpShare <= 0 ? 0 : hpShare >= 1 ? 1 : hpShare
  let level = 0
  if (clamped < SIEGE_WALL_DAMAGE.emberThreshold) {
    // Ramps from 0.25 just under 40% HP up to 1.0 near breach, smoldering at 0.75 when breached.
    if (clamped <= 0) level = 0.75
    else level = 0.25 + 0.75 * (1 - clamped / SIEGE_WALL_DAMAGE.emberThreshold)
  }
  if (burnLeft > 0) {
    const burnBoost = burnLeft >= 2 ? 1 : 0.4 + 0.3 * burnLeft
    if (burnBoost > level) level = burnBoost
  }
  return level
}

/** Lightweight read-only view of a wall part for pure simulation and testing. */
export type WallPartLike = Pick<WallPart, 'id' | 'kind' | 'box' | 'outX' | 'outZ' | 'hp' | 'maxHp' | 'burnLeft'>

/** Deterministic fast PRNG (xorshift32) with zero heap allocations. */
class FastRng {
  private s: number
  constructor(seed: number) {
    this.s = (seed | 0) || 0x6d2b79f5
  }
  next(): number {
    let x = this.s
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.s = x
    return (x >>> 0) / 4294967296
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }
}

/** Pre-allocated structure-of-arrays particle pool for debris chunks. */
export class DebrisPool {
  readonly capacity: number
  readonly active: Uint8Array
  readonly x: Float32Array
  readonly y: Float32Array
  readonly z: Float32Array
  readonly vx: Float32Array
  readonly vy: Float32Array
  readonly vz: Float32Array
  readonly rx: Float32Array
  readonly ry: Float32Array
  readonly rz: Float32Array
  readonly spin: Float32Array
  readonly size: Float32Array
  readonly age: Float32Array
  readonly life: Float32Array
  readonly groundY: Float32Array
  /** 0 = stone, 1 = dark scorched stone, 2 = gate timber splinter */
  readonly kind: Uint8Array
  private cursor = 0
  activeCount = 0

  constructor(capacity = SIEGE_WALL_DAMAGE.debrisPool) {
    this.capacity = capacity
    this.active = new Uint8Array(capacity)
    this.x = new Float32Array(capacity)
    this.y = new Float32Array(capacity)
    this.z = new Float32Array(capacity)
    this.vx = new Float32Array(capacity)
    this.vy = new Float32Array(capacity)
    this.vz = new Float32Array(capacity)
    this.rx = new Float32Array(capacity)
    this.ry = new Float32Array(capacity)
    this.rz = new Float32Array(capacity)
    this.spin = new Float32Array(capacity)
    this.size = new Float32Array(capacity)
    this.age = new Float32Array(capacity)
    this.life = new Float32Array(capacity)
    this.groundY = new Float32Array(capacity)
    this.kind = new Uint8Array(capacity)
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    size: number, life: number, groundY: number, kind: number,
    rx: number, ry: number, rz: number, spin: number,
  ): void {
    const i = this.cursor
    this.cursor = (this.cursor + 1) % this.capacity
    this.active[i] = 1
    this.x[i] = x
    this.y[i] = y
    this.z[i] = z
    this.vx[i] = vx
    this.vy[i] = vy
    this.vz[i] = vz
    this.rx[i] = rx
    this.ry[i] = ry
    this.rz[i] = rz
    this.spin[i] = spin
    this.size[i] = size
    this.age[i] = 0
    this.life[i] = life
    this.groundY[i] = groundY
    this.kind[i] = kind
  }

  step(dt: number): void {
    const g = SIEGE_WALL_DAMAGE.gravity
    let count = 0
    for (let i = 0; i < this.capacity; i++) {
      if (!this.active[i]) continue
      const nextAge = this.age[i] + dt
      if (nextAge >= this.life[i]) {
        this.active[i] = 0
        continue
      }
      this.age[i] = nextAge
      this.vy[i] -= g * dt
      this.x[i] += this.vx[i] * dt
      this.y[i] += this.vy[i] * dt
      this.z[i] += this.vz[i] * dt
      const floor = this.groundY[i] + this.size[i] * 0.4
      if (this.y[i] < floor) {
        this.y[i] = floor
        if (this.vy[i] < -1.2) {
          this.vy[i] = -this.vy[i] * 0.32
          this.vx[i] *= 0.62
          this.vz[i] *= 0.62
          this.spin[i] *= 0.55
        } else {
          this.vy[i] = 0
          this.vx[i] *= 0.78
          this.vz[i] *= 0.78
          this.spin[i] *= 0.6
        }
      }
      const sp = this.spin[i] * dt
      this.rx[i] += sp
      this.ry[i] += sp * 0.7
      this.rz[i] += sp * 0.4
      count++
    }
    this.activeCount = count
  }

  clear(): void {
    this.active.fill(0)
    this.activeCount = 0
    this.cursor = 0
  }
}

/** Pre-allocated pool for rising dust plumes and dark siege smoke puffs. */
export class DustPool {
  readonly capacity: number
  readonly active: Uint8Array
  readonly x: Float32Array
  readonly y: Float32Array
  readonly z: Float32Array
  readonly vx: Float32Array
  readonly vy: Float32Array
  readonly vz: Float32Array
  readonly size: Float32Array
  readonly grow: Float32Array
  readonly age: Float32Array
  readonly life: Float32Array
  /** 0 = stone impact dust (pale), 1 = siege fire smoke (dark soot) */
  readonly kind: Uint8Array
  private cursor = 0
  activeCount = 0

  constructor(capacity = SIEGE_WALL_DAMAGE.dustPool) {
    this.capacity = capacity
    this.active = new Uint8Array(capacity)
    this.x = new Float32Array(capacity)
    this.y = new Float32Array(capacity)
    this.z = new Float32Array(capacity)
    this.vx = new Float32Array(capacity)
    this.vy = new Float32Array(capacity)
    this.vz = new Float32Array(capacity)
    this.size = new Float32Array(capacity)
    this.grow = new Float32Array(capacity)
    this.age = new Float32Array(capacity)
    this.life = new Float32Array(capacity)
    this.kind = new Uint8Array(capacity)
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    size: number, grow: number, life: number, kind: number,
  ): void {
    const i = this.cursor
    this.cursor = (this.cursor + 1) % this.capacity
    this.active[i] = 1
    this.x[i] = x
    this.y[i] = y
    this.z[i] = z
    this.vx[i] = vx
    this.vy[i] = vy
    this.vz[i] = vz
    this.size[i] = size
    this.grow[i] = grow
    this.age[i] = 0
    this.life[i] = life
    this.kind[i] = kind
  }

  step(dt: number, windX: number, windZ: number): void {
    let count = 0
    for (let i = 0; i < this.capacity; i++) {
      if (!this.active[i]) continue
      const nextAge = this.age[i] + dt
      if (nextAge >= this.life[i]) {
        this.active[i] = 0
        continue
      }
      this.age[i] = nextAge
      this.vx[i] += (windX * 1.4 - this.vx[i]) * Math.min(1, dt * 1.5)
      this.vz[i] += (windZ * 1.4 - this.vz[i]) * Math.min(1, dt * 1.5)
      this.x[i] += this.vx[i] * dt
      this.y[i] += this.vy[i] * dt
      this.z[i] += this.vz[i] * dt
      this.size[i] += this.grow[i] * dt
      count++
    }
    this.activeCount = count
  }

  clear(): void {
    this.active.fill(0)
    this.activeCount = 0
    this.cursor = 0
  }
}

/** Pre-allocated pool for flickering fire embers and repair hammer sparks. */
export class EmberSparkPool {
  readonly capacity: number
  readonly active: Uint8Array
  readonly x: Float32Array
  readonly y: Float32Array
  readonly z: Float32Array
  readonly vx: Float32Array
  readonly vy: Float32Array
  readonly vz: Float32Array
  readonly size: Float32Array
  readonly age: Float32Array
  readonly life: Float32Array
  readonly phase: Float32Array
  /** 0 = rising fire ember (buoyant), 1 = repair hammer spark (ballistic arc) */
  readonly kind: Uint8Array
  private cursor = 0
  activeCount = 0

  constructor(capacity: number) {
    this.capacity = capacity
    this.active = new Uint8Array(capacity)
    this.x = new Float32Array(capacity)
    this.y = new Float32Array(capacity)
    this.z = new Float32Array(capacity)
    this.vx = new Float32Array(capacity)
    this.vy = new Float32Array(capacity)
    this.vz = new Float32Array(capacity)
    this.size = new Float32Array(capacity)
    this.age = new Float32Array(capacity)
    this.life = new Float32Array(capacity)
    this.phase = new Float32Array(capacity)
    this.kind = new Uint8Array(capacity)
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    size: number, life: number, phase: number, kind: number,
  ): void {
    const i = this.cursor
    this.cursor = (this.cursor + 1) % this.capacity
    this.active[i] = 1
    this.x[i] = x
    this.y[i] = y
    this.z[i] = z
    this.vx[i] = vx
    this.vy[i] = vy
    this.vz[i] = vz
    this.size[i] = size
    this.age[i] = 0
    this.life[i] = life
    this.phase[i] = phase
    this.kind[i] = kind
  }

  step(dt: number, windX: number, windZ: number, time: number): void {
    const g = SIEGE_WALL_DAMAGE.gravity * 0.72
    let count = 0
    for (let i = 0; i < this.capacity; i++) {
      if (!this.active[i]) continue
      const nextAge = this.age[i] + dt
      if (nextAge >= this.life[i]) {
        this.active[i] = 0
        continue
      }
      this.age[i] = nextAge
      if (this.kind[i] === 0) {
        // Rising fire ember with gentle curl and wind drift
        const sway = Math.sin(time * 7 + this.phase[i]) * 0.6
        this.x[i] += (this.vx[i] + windX * 0.9 + sway * 0.35) * dt
        this.y[i] += this.vy[i] * dt
        this.z[i] += (this.vz[i] + windZ * 0.9 + Math.cos(time * 6 + this.phase[i]) * 0.3) * dt
      } else {
        // Ballistic repair hammer spark
        this.vy[i] -= g * dt
        this.x[i] += this.vx[i] * dt
        this.y[i] += this.vy[i] * dt
        this.z[i] += this.vz[i] * dt
      }
      count++
    }
    this.activeCount = count
  }

  clear(): void {
    this.active.fill(0)
    this.activeCount = 0
    this.cursor = 0
  }
}

export interface WallDamageSimOptions {
  wallHeight?: number
  seed?: number
  groundAt?: (x: number, z: number) => number
  windX?: number
  windZ?: number
}

/**
 * Pure simulation coordinator for progressive siege wall damage, pooled impact debris/dust,
 * fire embers (<40% HP), and Defend between-wave repair visuals (timber bracing + hammer sparks).
 * Allocates all buffers once in the constructor; `step()` performs zero allocations.
 */
export class SiegeWallDamageSim {
  readonly partCount: number
  readonly wallHeight: number
  readonly debris: DebrisPool
  readonly dust: DustPool
  readonly embers: EmberSparkPool
  readonly sparks: EmberSparkPool

  /** Per-part pre-allocated state arrays. */
  readonly prevHp: Float32Array
  readonly tier: Uint8Array
  readonly damageRatio: Float32Array
  readonly emberLevel: Float32Array
  readonly repairLevel: Float32Array
  readonly braceAlpha: Float32Array
  readonly impactFlash: Float32Array
  private readonly emberClock: Float32Array
  private readonly smokeClock: Float32Array
  private readonly sparkClock: Float32Array

  /** Summary counters for inspection and tests. */
  impactsTriggered = 0
  breachesTriggered = 0
  repairSparksTriggered = 0
  time = 0

  private readonly rng: FastRng
  private readonly groundAt: (x: number, z: number) => number
  private readonly windX: number
  private readonly windZ: number

  constructor(parts: readonly WallPartLike[], o: WallDamageSimOptions = {}) {
    this.partCount = parts.length
    this.wallHeight = o.wallHeight ?? 7
    this.groundAt = o.groundAt ?? (() => 0)
    this.windX = o.windX ?? 0.65
    this.windZ = o.windZ ?? 0.35
    this.rng = new FastRng(o.seed ?? 1337)

    this.debris = new DebrisPool(SIEGE_WALL_DAMAGE.debrisPool)
    this.dust = new DustPool(SIEGE_WALL_DAMAGE.dustPool)
    this.embers = new EmberSparkPool(SIEGE_WALL_DAMAGE.emberPool)
    this.sparks = new EmberSparkPool(SIEGE_WALL_DAMAGE.sparkPool)

    this.prevHp = new Float32Array(this.partCount)
    this.tier = new Uint8Array(this.partCount)
    this.damageRatio = new Float32Array(this.partCount)
    this.emberLevel = new Float32Array(this.partCount)
    this.repairLevel = new Float32Array(this.partCount)
    this.braceAlpha = new Float32Array(this.partCount)
    this.impactFlash = new Float32Array(this.partCount)
    this.emberClock = new Float32Array(this.partCount)
    this.smokeClock = new Float32Array(this.partCount)
    this.sparkClock = new Float32Array(this.partCount)

    for (let i = 0; i < this.partCount; i++) {
      const p = parts[i]
      const share = p.maxHp > 0 ? p.hp / p.maxHp : 0
      this.prevHp[i] = p.hp
      this.tier[i] = tierIndex(tierOf(share))
      this.damageRatio[i] = 1 - Math.max(0, Math.min(1, share))
      this.emberLevel[i] = emberIntensity(share, p.burnLeft)
      this.emberClock[i] = this.rng.range(0, SIEGE_WALL_DAMAGE.emberInterval)
      this.smokeClock[i] = this.rng.range(0, SIEGE_WALL_DAMAGE.smokeInterval)
      this.sparkClock[i] = this.rng.range(0, SIEGE_WALL_DAMAGE.sparkInterval)
    }
  }

  /**
   * Advances damage tiers, impact debris/dust bursts, fire embers/smoke, and repair-crew visuals.
   * Zero heap allocations per call.
   */
  step(parts: readonly WallPartLike[], dt: number, defendRepairLull: boolean, reduceMotion = false): void {
    const step = dt > 0.1 ? 0.1 : dt < 0 ? 0 : dt
    if (step <= 0) return
    this.time += step

    const n = parts.length < this.partCount ? parts.length : this.partCount
    const density = reduceMotion ? 0.45 : 1

    for (let i = 0; i < n; i++) {
      const p = parts[i]
      const maxHp = p.maxHp > 0 ? p.maxHp : 1
      const hp = p.hp < 0 ? 0 : p.hp > maxHp ? maxHp : p.hp
      const share = hp / maxHp
      const delta = this.prevHp[i] - hp
      this.prevHp[i] = hp

      const nextTier = tierIndex(tierOf(share))
      const prevTier = this.tier[i]
      this.tier[i] = nextTier
      this.damageRatio[i] = 1 - share
      this.emberLevel[i] = emberIntensity(share, p.burnLeft)

      if (this.impactFlash[i] > 0) {
        const f = this.impactFlash[i] - step * 3.5
        this.impactFlash[i] = f > 0 ? f : 0
      }

      const cx = (p.box.minX + p.box.maxX) * 0.5
      const cz = (p.box.minZ + p.box.maxZ) * 0.5
      const spanX = p.box.maxX - p.box.minX
      const spanZ = p.box.maxZ - p.box.minZ
      const gy = this.groundAt(cx, cz)

      // 1. Impact detection -> pooled stone debris bursts & rising dust plumes
      const dropRatio = delta / maxHp
      if (dropRatio >= SIEGE_WALL_DAMAGE.minImpactRatio) {
        const sev = impactSeverity(dropRatio)
        this.impactsTriggered++
        this.impactFlash[i] = sev === 'heavy' ? 1 : sev === 'medium' ? 0.72 : 0.45
        const crossedTier = nextTier > prevTier
        if (nextTier === 4 && prevTier < 4) this.breachesTriggered++
        this.emitImpact(p, cx, gy, cz, spanX, spanZ, sev, crossedTier, density)
      }

      // 2. Heavily damaged (<40% HP) or burning -> flickering embers + rising smoke
      const eLevel = this.emberLevel[i]
      if (eLevel > 0) {
        this.emberClock[i] -= step * (0.65 + eLevel * 0.85) * density
        if (this.emberClock[i] <= 0) {
          this.emberClock[i] = SIEGE_WALL_DAMAGE.emberInterval * this.rng.range(0.65, 1.35)
          this.emitEmber(p, cx, gy, cz, spanX, spanZ, eLevel)
        }
        this.smokeClock[i] -= step * (0.6 + eLevel * 0.7) * density
        if (this.smokeClock[i] <= 0) {
          this.smokeClock[i] = SIEGE_WALL_DAMAGE.smokeInterval * this.rng.range(0.75, 1.35)
          this.emitSmoke(p, cx, gy, cz, spanX, spanZ, eLevel)
        }
      }

      // 3. Defend between-wave repair activity (healing HP or lull with damaged walls)
      const isHealing = delta < -0.01
      const activeRepair = (isHealing || (defendRepairLull && share < 0.96)) && share > 0
      if (activeRepair) {
        const nextRepair = this.repairLevel[i] + step * 2.2
        this.repairLevel[i] = nextRepair > 1 ? 1 : nextRepair
        const nextBrace = this.braceAlpha[i] + step * 1.4
        this.braceAlpha[i] = nextBrace > 1 ? 1 : nextBrace

        this.sparkClock[i] -= step * (isHealing ? 1.3 : 0.75) * density
        if (this.sparkClock[i] <= 0) {
          this.sparkClock[i] = SIEGE_WALL_DAMAGE.sparkInterval * this.rng.range(0.6, 1.45)
          this.emitRepairSparks(p, cx, gy, cz, spanX, spanZ)
        }
      } else {
        if (this.repairLevel[i] > 0) {
          const r = this.repairLevel[i] - step * 1.6
          this.repairLevel[i] = r > 0 ? r : 0
        }
        // Timber bracing lingers lightly on patched walls until fully restored or breached
        const targetBrace = share <= 0 || share >= 0.99 ? 0 : this.braceAlpha[i] > 0.35 ? 0.55 : this.braceAlpha[i]
        if (this.braceAlpha[i] > targetBrace) {
          const b = this.braceAlpha[i] - step * 0.9
          this.braceAlpha[i] = b > targetBrace ? b : targetBrace
        }
      }
    }

    this.debris.step(step)
    this.dust.step(step, this.windX, this.windZ)
    this.embers.step(step, this.windX, this.windZ, this.time)
    this.sparks.step(step, this.windX, this.windZ, this.time)
  }

  private emitImpact(
    p: WallPartLike,
    cx: number, gy: number, cz: number,
    spanX: number, spanZ: number,
    severity: ImpactSeverity,
    crossedTier: boolean,
    density: number,
  ): void {
    const baseChunks = severity === 'heavy' ? 12 : severity === 'medium' ? 7 : 4
    const extra = crossedTier ? 6 : 0
    const chunks = Math.max(2, Math.round((baseChunks + extra) * density))
    const dusts = Math.max(1, Math.round((severity === 'heavy' ? 6 : severity === 'medium' ? 4 : 2) * density))

    const outX = p.outX
    const outZ = p.outZ
    // Position impact along the outer face of the wall/gate
    const along = this.rng.range(-0.38, 0.38)
    const faceX = cx + outX * (spanX * 0.5 + 0.15) + (outX === 0 ? along * spanX : 0)
    const faceZ = cz + outZ * (spanZ * 0.5 + 0.15) + (outZ === 0 ? along * spanZ : 0)
    const hitY = gy + this.wallHeight * this.rng.range(0.24, 0.72)
    const isGate = p.kind === 'gate'

    for (let k = 0; k < chunks; k++) {
      const speed = severity === 'heavy' ? this.rng.range(4.2, 8.8) : severity === 'medium' ? this.rng.range(2.8, 6.2) : this.rng.range(1.8, 4.4)
      const spreadX = this.rng.range(-2.6, 2.6)
      const spreadZ = this.rng.range(-2.6, 2.6)
      const vx = outX * speed + spreadX
      const vz = outZ * speed + spreadZ
      const vy = this.rng.range(2.2, severity === 'heavy' ? 7.2 : 5.0)
      const size = this.rng.range(0.16, severity === 'heavy' ? 0.52 : 0.36)
      const life = this.rng.range(1.1, 2.3)
      const kind = isGate ? 2 : this.rng.next() < 0.35 ? 1 : 0
      this.debris.spawn(
        faceX + this.rng.range(-0.7, 0.7),
        hitY + this.rng.range(-0.8, 0.8),
        faceZ + this.rng.range(-0.7, 0.7),
        vx, vy, vz, size, life, gy, kind,
        this.rng.range(0, 6.28), this.rng.range(0, 6.28), this.rng.range(0, 6.28),
        this.rng.range(-7, 7),
      )
    }

    for (let k = 0; k < dusts; k++) {
      const vx = outX * this.rng.range(0.6, 2.2) + this.rng.range(-0.8, 0.8)
      const vz = outZ * this.rng.range(0.6, 2.2) + this.rng.range(-0.8, 0.8)
      const vy = this.rng.range(1.1, severity === 'heavy' ? 2.8 : 2.0)
      const size = this.rng.range(0.8, severity === 'heavy' ? 1.8 : 1.3)
      const grow = this.rng.range(0.9, 1.7)
      const life = this.rng.range(1.3, 2.6)
      this.dust.spawn(
        faceX + this.rng.range(-1.0, 1.0),
        hitY + this.rng.range(-0.9, 0.5),
        faceZ + this.rng.range(-1.0, 1.0),
        vx, vy, vz, size, grow, life, 0,
      )
    }
  }

  private emitEmber(
    p: WallPartLike,
    cx: number, gy: number, cz: number,
    spanX: number, spanZ: number,
    level: number,
  ): void {
    const along = this.rng.range(-0.42, 0.42)
    const x = cx + p.outX * (spanX * 0.46) + (p.outX === 0 ? along * spanX : 0) + this.rng.range(-0.4, 0.4)
    const z = cz + p.outZ * (spanZ * 0.46) + (p.outZ === 0 ? along * spanZ : 0) + this.rng.range(-0.4, 0.4)
    const y = gy + this.wallHeight * this.rng.range(0.15, 0.78)
    this.embers.spawn(
      x, y, z,
      this.rng.range(-0.45, 0.45),
      this.rng.range(1.4, 2.9 + level * 1.1),
      this.rng.range(-0.45, 0.45),
      this.rng.range(0.08, 0.16 + level * 0.05),
      this.rng.range(0.9, 1.9),
      this.rng.range(0, 6.28),
      0,
    )
  }

  private emitSmoke(
    p: WallPartLike,
    cx: number, gy: number, cz: number,
    spanX: number, spanZ: number,
    level: number,
  ): void {
    const along = this.rng.range(-0.36, 0.36)
    const x = cx + p.outX * (spanX * 0.42) + (p.outX === 0 ? along * spanX : 0)
    const z = cz + p.outZ * (spanZ * 0.42) + (p.outZ === 0 ? along * spanZ : 0)
    const y = gy + this.wallHeight * this.rng.range(0.35, 0.85)
    this.dust.spawn(
      x, y, z,
      this.windX * 0.5 + this.rng.range(-0.3, 0.3),
      this.rng.range(1.2, 2.1 + level * 0.7),
      this.windZ * 0.5 + this.rng.range(-0.3, 0.3),
      this.rng.range(0.75, 1.35),
      this.rng.range(0.7, 1.3),
      this.rng.range(1.8, 3.2),
      1,
    )
  }

  private emitRepairSparks(
    p: WallPartLike,
    cx: number, gy: number, cz: number,
    spanX: number, spanZ: number,
  ): void {
    // Sparks appear on the inner defender side of the wall/gate where crews brace & hammer
    const along = this.rng.range(-0.35, 0.35)
    const inX = -p.outX
    const inZ = -p.outZ
    const sx = cx + inX * (spanX * 0.52 + 0.35) + (inX === 0 ? along * spanX : 0)
    const sz = cz + inZ * (spanZ * 0.52 + 0.35) + (inZ === 0 ? along * spanZ : 0)
    const sy = gy + this.rng.range(1.1, 2.4)
    const count = 3
    for (let k = 0; k < count; k++) {
      this.sparks.spawn(
        sx, sy, sz,
        inX * this.rng.range(0.8, 2.4) + this.rng.range(-1.8, 1.8),
        this.rng.range(2.2, 4.4),
        inZ * this.rng.range(0.8, 2.4) + this.rng.range(-1.8, 1.8),
        this.rng.range(0.06, 0.11),
        this.rng.range(0.28, 0.55),
        this.rng.range(0, 6.28),
        1,
      )
    }
    this.repairSparksTriggered++
  }

  clear(): void {
    this.debris.clear()
    this.dust.clear()
    this.embers.clear()
    this.sparks.clear()
  }
}

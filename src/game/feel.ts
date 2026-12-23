import * as THREE from 'three'
import { HIT_PAUSE, HIT_STOP_MAX, stopAllowed } from './assist.ts' // combat-depth 16
import { shakes, stackTrauma } from './camera.ts'
import { HIT_FEEL, KICK, addKick, holdFor, impulse, settle, stopSpeed, type HitTier } from './hit-feel.ts'

const TRAUMA_DECAY_PER_SEC = 1.5
const MAX_TRAUMA = 1.0
const MAX_HIT_STOP_SEC = HIT_STOP_MAX // combat-depth 16: the D3 table's cap (assist.ts), was 0.12
const MAX_SHAKE_OFFSET = 0.35
const MAX_SHAKE_ROLL_DEG = 3.0
const BUZZ_MIN_INTERVAL_MS = 80
const NOISE_TABLE_SIZE = 256

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  if (value <= 0) return 0
  if (value >= 1) return 1
  return value
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t)
}

function hash1D(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export class GameFeel {
  private readonly camera: THREE.PerspectiveCamera
  private readonly noiseTable: Float64Array
  private readonly appliedWorldOffset = new THREE.Vector3()

  public shakeEnabled = true
  public vibrationEnabled = true
  public intensity = 1.0
  // Reduce Motion (settings): shake is scaled down.
  public reduceMotion = prefersReducedMotion()

  /** A phone: a small picture close to the eyes moves less (set by game.ts). */
  public phone = false

  private trauma = 0
  private hitStopRemaining = 0
  private hitStopTotal = 0
  // the knock (right, up on screen), the push in and the narrower view: springs at rest, set swinging by a blow
  private kickX = 0
  private kickY = 0
  private kickVX = 0
  private kickVY = 0
  private pushX = 0
  private pushV = 0
  private fovX = 0
  private fovV = 0
  // seconds since the last hit-stop started (small ones do not chain: assist.ts `stopAllowed`)
  private sinceStop = 99
  private noiseCursor = 0
  private lastBuzzMs = -Infinity
  private appliedRollRad = 0
  private isApplied = false

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera
    this.noiseTable = new Float64Array(NOISE_TABLE_SIZE)
    for (let i = 0; i < NOISE_TABLE_SIZE; i++) this.noiseTable[i] = hash1D(i) * 2 - 1
  }

  public addTrauma(amount: number): void {
    // camera shake is only for big hits (MASTER_PLAN 2.8): small knocks do not shake at all
    if (!Number.isFinite(amount) || !shakes(amount)) return
    // look plan Step 52.3: shakes on top of each other add only a share, up to a cap
    this.trauma = Math.min(MAX_TRAUMA, stackTrauma(this.trauma, amount))
  }

  /** How hard the camera shakes now (0..1). */
  public get shaking(): number {
    return this.shakeEnabled ? this.trauma * Math.min(1, this.intensity) : 0
  }

  public hitStop(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) return
    const capped = Math.min(MAX_HIT_STOP_SEC, seconds)
    if (this.hitStopRemaining <= 0 && !stopAllowed(capped, this.sinceStop, this.hitStopTotal)) return
    if (capped > this.hitStopRemaining) {
      if (this.hitStopRemaining <= 0) this.sinceStop = 0
      this.hitStopRemaining = this.hitStopTotal = capped
    }
  }

  public timeScale(): number {
    return stopSpeed(this.hitStopRemaining, this.hitStopTotal, holdFor(this.hitStopTotal))
  }

  /** Controller rumble (set by game.ts to the Input's `rumble`): length in ms, strength 0..1. */
  public rumble: ((ms: number, strong: number) => void) | null = null

  public buzz(pattern: number | number[]): void {
    if (!this.vibrationEnabled) return
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (now - this.lastBuzzMs < BUZZ_MIN_INTERVAL_MS) return
    if (this.rumble) {
      const parts = Array.isArray(pattern) ? pattern : [pattern]
      const ms = parts.reduce((a, b) => a + b, 0)
      this.rumble(ms, Math.min(1, 0.35 + ms / 120))
      this.lastBuzzMs = now
    }
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
    try {
      const ok = navigator.vibrate(pattern)
      if (ok !== false) this.lastBuzzMs = now
    } catch {
      // Ignore restricted/unsupported vibration calls
    }
  }

  /** The player's blow landed clean. (`right`, `up`): the way it goes on screen (hit-feel.ts `kickOnScreen`).
   *  `k`: how much harder or softer this one is meant to be felt (an exported move's own numbers, motion-hooks.ts). */
  public onHit(tier: HitTier, right: number, up: number, k?: { shake: number; stop: number }): void {
    const f = HIT_FEEL[tier]
    const shake = k?.shake ?? 1
    this.addTrauma(f.trauma * shake)
    this.kick(right, up, f.kick * shake)
    this.pushIn(f.push * shake, f.fov * shake)
    this.hitStop(f.stop * (k?.stop ?? 1))
    this.buzz(f.buzz)
  }

  /** A blow landed clean on the player. (The world holds only a moment: being hit must not feel like lag.) */
  public onPlayerHurt(tier: HitTier, right: number, up: number): void {
    this.addTrauma(tier === 'light' ? 0.3 : tier === 'medium' ? 0.42 : 0.55)
    this.kick(right, up, HIT_FEEL[tier].kick * 1.25)
    this.hitStop(HIT_PAUSE.hurt) // smoothness pass: was 0.06
    this.buzz(tier === 'light' ? 22 : [35, 20, 45])
  }

  /** Caught on a guard, either way round: a short dull knock, no hold. */
  public onBlocked(right: number, up: number): void {
    this.kick(right, up, HIT_FEEL.medium.kick)
    this.buzz(10)
  }

  /** A guard breaks, or two blows meet: the picture jumps in on it. */
  public onClash(right: number, up: number): void {
    this.onHit('finisher', right, up)
  }

  /** The picture is knocked `m` metres that way and springs back. */
  public kick(right: number, up: number, m: number): void {
    const v = impulse(m, KICK.smooth)
    ;[this.kickVX, this.kickVY] = addKick(this.kickVX, this.kickVY, right * v, up * v, KICK.cap, KICK.smooth)
  }

  /** The picture pushes in `m` metres and narrows by `deg` degrees, and eases back out. */
  public pushIn(m: number, deg: number): void {
    this.pushV = Math.min(impulse(KICK.pushCap, KICK.pushSmooth), this.pushV + impulse(m, KICK.pushSmooth))
    this.fovV = Math.min(impulse(KICK.fovCap, KICK.pushSmooth), this.fovV + impulse(deg, KICK.pushSmooth))
  }

  /** How far the camera is pushed in now (m), and how much narrower it looks (degrees). */
  public get push(): number {
    return this.pushX * this.pushK()
  }
  public get narrow(): number {
    return this.fovX * this.pushK()
  }
  private pushK(): number {
    return this.shakeEnabled && !this.reduceMotion ? clamp01(this.intensity) : 0
  }

  public onStructureDestroyed(): void {
    this.addTrauma(0.62)
    this.hitStop(0.07)
    this.buzz([25, 15, 35, 15, 50])
  }

  public onCoreDestroyed(): void {
    this.addTrauma(0.95)
    this.hitStop(0.12)
    this.buzz([60, 30, 80, 30, 120])
  }

  /** For the test hook: the hold still to go and the world's speed in it, the knock and the push now. */
  public info(): { stop: number; speed: number; trauma: number; kick: number; push: number; narrow: number } {
    const r = (v: number) => +v.toFixed(4)
    return { stop: r(this.hitStopRemaining), speed: r(this.timeScale()), trauma: r(this.trauma), kick: r(Math.hypot(this.kickX, this.kickY)), push: r(this.push), narrow: r(this.narrow) }
  }

  public remove(): void {
    if (!this.isApplied) return
    this.camera.position.sub(this.appliedWorldOffset)
    this.appliedWorldOffset.set(0, 0, 0)
    if (this.appliedRollRad !== 0) {
      this.camera.rotateZ(-this.appliedRollRad)
      this.appliedRollRad = 0
    }
    this.isApplied = false
  }

  public apply(dt: number): void {
    if (this.isApplied) this.remove()
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0
    if (this.hitStopRemaining > 0) this.hitStopRemaining = Math.max(0, this.hitStopRemaining - safeDt)
    this.sinceStop += safeDt
    if (this.trauma > 0 && safeDt > 0) this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY_PER_SEC * safeDt)
    if (safeDt > 0) this.noiseCursor += safeDt * (11.5 + this.trauma * 10.0)
    ;[this.kickX, this.kickVX] = settle(this.kickX, this.kickVX, KICK.smooth, safeDt)
    ;[this.kickY, this.kickVY] = settle(this.kickY, this.kickVY, KICK.smooth, safeDt)
    const out = Math.hypot(this.kickX, this.kickY)
    if (out > KICK.most) {
      this.kickX *= KICK.most / out
      this.kickY *= KICK.most / out
    }
    ;[this.pushX, this.pushV] = settle(this.pushX, this.pushV, KICK.pushSmooth, safeDt)
    ;[this.fovX, this.fovV] = settle(this.fovX, this.fovV, KICK.pushSmooth, safeDt)
    if (!this.shakeEnabled) return

    const scale = clamp01(this.intensity) * (this.reduceMotion ? KICK.calm : 1) * (this.phone ? KICK.phone : 1)
    const shakeAmount = this.trauma * this.trauma * scale
    let x = this.kickX * scale
    let y = this.kickY * scale
    if (shakeAmount > 0) {
      x += this.sampleValueNoise(this.noiseCursor) * MAX_SHAKE_OFFSET * shakeAmount
      y += this.sampleValueNoise(this.noiseCursor + 37.7) * MAX_SHAKE_OFFSET * shakeAmount
    }
    const d = Math.hypot(x, y)
    if (d < 1e-5) return
    if (d > KICK.reach) {
      x *= KICK.reach / d
      y *= KICK.reach / d
    }
    const bx = this.camera.position.x, by = this.camera.position.y, bz = this.camera.position.z
    this.camera.translateX(x)
    this.camera.translateY(y)
    this.appliedWorldOffset.set(this.camera.position.x - bx, this.camera.position.y - by, this.camera.position.z - bz)
    const rollRad = this.sampleValueNoise(this.noiseCursor + 89.3) * THREE.MathUtils.degToRad(MAX_SHAKE_ROLL_DEG) * shakeAmount
    this.camera.rotateZ(rollRad)
    this.appliedRollRad = rollRad
    this.isApplied = true
  }

  private sampleValueNoise(coord: number): number {
    const wrapped = ((coord % NOISE_TABLE_SIZE) + NOISE_TABLE_SIZE) % NOISE_TABLE_SIZE
    const i0 = Math.floor(wrapped) % NOISE_TABLE_SIZE
    const i1 = (i0 + 1) % NOISE_TABLE_SIZE
    const frac = smoothstep(wrapped - Math.floor(wrapped))
    const a = this.noiseTable[i0]
    const b = this.noiseTable[i1]
    return a + (b - a) * frac
  }
}
// Gemini loop guidance: feel.remove() before the game positions the camera; simDt = rawDt * feel.timeScale(); feel.apply(rawDt) after camera placement.
// Unverified by Gemini: rotateZ/remove ordering if camera quaternion is overwritten each frame; device vibration; preset tuning.

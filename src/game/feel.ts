import * as THREE from 'three'
import { HIT_PAUSE, HIT_STOP, HIT_STOP_MAX, stopAllowed } from './assist.ts' // combat-depth 16
import { shakes, stackTrauma } from './camera.ts'

const TRAUMA_DECAY_PER_SEC = 1.5
const MAX_TRAUMA = 1.0
const MAX_HIT_STOP_SEC = HIT_STOP_MAX // combat-depth 16: the D3 table's cap (assist.ts), was 0.12
const HIT_STOP_TIME_SCALE = HIT_PAUSE.scale // smoothness pass (Tim 12 Dec): was 0.05, a near freeze
const MAX_SHAKE_OFFSET = 0.35
const MAX_SHAKE_ROLL_DEG = 3.0
const REDUCED_MOTION_SHAKE_SCALE = 0.3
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
  private readonly offsetLocal = new THREE.Vector3()
  private readonly appliedWorldOffset = new THREE.Vector3()

  public shakeEnabled = true
  public vibrationEnabled = true
  public intensity = 1.0
  // Reduce Motion (settings): shake is scaled down.
  public reduceMotion = prefersReducedMotion()

  private trauma = 0
  private hitStopRemaining = 0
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
    if (this.hitStopRemaining <= 0 && !stopAllowed(capped, this.sinceStop)) return
    if (capped > this.hitStopRemaining) {
      if (this.hitStopRemaining <= 0) this.sinceStop = 0
      this.hitStopRemaining = capped
    }
  }

  public timeScale(): number {
    return this.hitStopRemaining > 0 ? HIT_STOP_TIME_SCALE : 1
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

  /** `k`: how much harder or softer this one is meant to be felt (an exported move's own numbers, motion-hooks.ts) */
  public onHit(heavy: boolean, k?: { shake: number; stop: number }): void {
    const shake = k?.shake ?? 1
    const stop = k?.stop ?? 1
    if (heavy) {
      this.addTrauma(0.45 * shake)
      this.hitStop(HIT_STOP.heavy * stop) // combat-depth 16: was 0.055
      this.buzz([18, 12, 26])
    } else {
      this.addTrauma(0.2 * shake)
      this.hitStop(HIT_STOP.light * stop) // combat-depth 16: was 0.025
      this.buzz(14)
    }
  }

  public onPlayerHurt(): void {
    this.addTrauma(0.55)
    this.hitStop(HIT_PAUSE.hurt) // smoothness pass: was 0.06
    this.buzz([35, 20, 45])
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
    if (!this.shakeEnabled || this.trauma <= 0) return

    const motionScale = this.reduceMotion ? REDUCED_MOTION_SHAKE_SCALE : 1.0
    const shakeAmount = this.trauma * this.trauma * clamp01(this.intensity) * motionScale
    if (shakeAmount <= 0.00001) return

    const nx = this.sampleValueNoise(this.noiseCursor)
    const ny = this.sampleValueNoise(this.noiseCursor + 37.7)
    const nRoll = this.sampleValueNoise(this.noiseCursor + 89.3)
    const maxRollRad = THREE.MathUtils.degToRad(MAX_SHAKE_ROLL_DEG)

    this.offsetLocal.set(nx * MAX_SHAKE_OFFSET * shakeAmount, ny * MAX_SHAKE_OFFSET * shakeAmount, 0)
    const bx = this.camera.position.x, by = this.camera.position.y, bz = this.camera.position.z
    this.camera.translateX(this.offsetLocal.x)
    this.camera.translateY(this.offsetLocal.y)
    this.appliedWorldOffset.set(this.camera.position.x - bx, this.camera.position.y - by, this.camera.position.z - bz)
    const rollRad = nRoll * maxRollRad * shakeAmount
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

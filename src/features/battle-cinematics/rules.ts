// Pure rules, math, and state machines for battle hit-feedback, KO slow-mo,
// victory/defeat camera orbit, and match-summary stats. Zero DOM, zero Three.js,
// and zero per-frame allocations in step functions.
import type { ElementId } from '../../game/elements.ts'

export type CalloutKind = 'hit' | 'crit' | 'parry' | 'ko'

export interface FactionTint {
  readonly fill: string
  readonly glow: string
  readonly edge: string
}

/** High-contrast faction tints for crisp readability over bright and dark arenas. */
export const FACTION_TINTS: Readonly<Record<ElementId, FactionTint>> = {
  fire: { fill: '#ff9b52', glow: 'rgba(255, 112, 48, 0.55)', edge: '#3b1106' },
  water: { fill: '#7ce8ff', glow: 'rgba(64, 206, 255, 0.55)', edge: '#072433' },
  earth: { fill: '#b8f27c', glow: 'rgba(128, 214, 72, 0.52)', edge: '#15290b' },
  air: { fill: '#f0f7ff', glow: 'rgba(196, 226, 255, 0.55)', edge: '#172330' },
}

export const CALLOUT_LIMITS = {
  poolSize: 18,
  phoneVisibleMax: 6,
  desktopVisibleMax: 14,
  phoneMaxWidth: 860,
  phoneMaxHeight: 430,
  phoneMinGapSec: 0.07,
  critThreshold: 32,
  lifeHit: 0.72,
  lifeCrit: 0.96,
  lifeParry: 0.88,
  lifeKo: 1.05,
} as const

export interface CalloutMotionOut {
  rise: number
  scale: number
  alpha: number
}

/** Computes floating callout rise (px), scale, and opacity into a pre-allocated output object. */
export function calloutMotion(t: number, life: number, kind: CalloutKind, out: CalloutMotionOut): CalloutMotionOut {
  const safeLife = life > 0.001 ? life : 0.001
  const elapsed = t < 0 ? 0 : t
  const p = elapsed >= safeLife ? 1 : elapsed / safeLife
  const easeOut = 1 - (1 - p) * (1 - p)
  const peakRise = kind === 'ko' ? 54 : kind === 'crit' || kind === 'parry' ? 46 : 34
  out.rise = peakRise * easeOut

  const punchPeak = kind === 'ko' ? 1.42 : kind === 'crit' ? 1.34 : kind === 'parry' ? 1.28 : 1.14
  const popDur = kind === 'hit' ? 0.07 : 0.1
  if (elapsed < popDur) {
    const u = elapsed / popDur
    out.scale = u < 0.55 ? 0.82 + (punchPeak - 0.82) * (u / 0.55) : punchPeak - (punchPeak - 1) * ((u - 0.55) / 0.45)
  } else {
    out.scale = 1
  }

  if (p >= 1) out.alpha = 0
  else if (p > 0.62) out.alpha = 1 - (p - 0.62) / 0.38
  else out.alpha = 1
  return out
}

export function classifyCallout(
  amount: number,
  opts?: { crit?: boolean; heavy?: boolean; parry?: boolean; ko?: boolean },
): CalloutKind {
  if (opts?.ko) return 'ko'
  if (opts?.parry) return 'parry'
  if (opts?.crit || opts?.heavy || amount >= CALLOUT_LIMITS.critThreshold) return 'crit'
  return 'hit'
}

export function calloutLife(kind: CalloutKind): number {
  if (kind === 'ko') return CALLOUT_LIMITS.lifeKo
  if (kind === 'crit') return CALLOUT_LIMITS.lifeCrit
  if (kind === 'parry') return CALLOUT_LIMITS.lifeParry
  return CALLOUT_LIMITS.lifeHit
}

export function formatCalloutLabel(kind: CalloutKind, amount: number): string {
  if (kind === 'parry') return 'PARRY'
  if (kind === 'ko') return 'KO!'
  const safe = Number.isFinite(amount) ? Math.max(1, Math.round(amount)) : 1
  const text = safe >= 1000 ? `${(safe / 1000).toFixed(1)}k` : String(safe)
  return kind === 'crit' ? `${text}!` : text
}

export function isPhoneViewport(width: number, height: number): boolean {
  return width <= CALLOUT_LIMITS.phoneMaxWidth || height <= CALLOUT_LIMITS.phoneMaxHeight
}

/** Subtle ~0.35s slow-mo finisher pulse on Arena KO or Siege wave/boss finisher. */
export const SLOWMO_CONFIG = {
  duration: 0.35,
  minScale: 0.28,
  cooldown: 1.5,
} as const

export interface SlowMoPulse {
  remaining: number
  duration: number
  minScale: number
  cooldown: number
}

export function createSlowMoPulse(): SlowMoPulse {
  return { remaining: 0, duration: SLOWMO_CONFIG.duration, minScale: SLOWMO_CONFIG.minScale, cooldown: 0 }
}

export function triggerSlowMo(
  state: SlowMoPulse,
  reduceMotion: boolean,
  duration = SLOWMO_CONFIG.duration,
  minScale = SLOWMO_CONFIG.minScale,
): boolean {
  if (reduceMotion) return false
  if (state.cooldown > 0) return false
  state.remaining = duration
  state.duration = duration
  state.minScale = minScale
  state.cooldown = SLOWMO_CONFIG.cooldown
  return true
}

/** Advances the slow-mo pulse by real seconds and returns the current time-scale multiplier (0.28..1). */
export function stepSlowMo(state: SlowMoPulse, rawDt: number, reduceMotion: boolean): number {
  const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, 0.1) : 0
  if (state.cooldown > 0) state.cooldown = Math.max(0, state.cooldown - dt)
  if (reduceMotion || state.remaining <= 0 || state.duration <= 0) {
    state.remaining = 0
    return 1
  }
  state.remaining = Math.max(0, state.remaining - dt)
  const progress = 1 - state.remaining / state.duration
  // Hold deepest slow-mo for first 35%, then cubic ease-out smoothly back to 1.0
  if (progress <= 0.35) return state.minScale
  const u = (progress - 0.35) / 0.65
  const ease = 1 - (1 - u) * (1 - u) * (1 - u)
  return state.minScale + (1 - state.minScale) * ease
}

export function resetSlowMo(state: SlowMoPulse): void {
  state.remaining = 0
  state.cooldown = 0
}

/** Victory / defeat camera orbit around the hero and surviving squad. */
export const ORBIT_CONFIG = {
  victory: { radius: 6.2, height: 2.35, speed: 0.32, aimY: 1.35 },
  defeat: { radius: 7.4, height: 3.05, speed: 0.16, aimY: 0.95 },
  blendSec: 0.85,
  minClearance: 0.9,
  allyRadius: 18,
  heroWeight: 0.72,
} as const

export interface Vec3Like {
  x: number
  y: number
  z: number
}

export interface OrbitState {
  active: boolean
  outcome: 'win' | 'lose'
  elapsed: number
  angle: number
  startEye: Vec3Like
  startAim: Vec3Like
}

export function createOrbitState(): OrbitState {
  return {
    active: false,
    outcome: 'win',
    elapsed: 0,
    angle: 0,
    startEye: { x: 0, y: 0, z: 0 },
    startAim: { x: 0, y: 0, z: 0 },
  }
}

export function beginOrbit(
  state: OrbitState,
  outcome: 'win' | 'lose',
  camPos: Vec3Like,
  camDir: Vec3Like,
  center: Vec3Like,
): void {
  state.active = true
  state.outcome = outcome
  state.elapsed = 0
  const dx = camPos.x - center.x
  const dz = camPos.z - center.z
  const dist = Math.hypot(dx, dz)
  state.angle = dist > 0.1 ? Math.atan2(dx, dz) : 0
  state.startEye.x = camPos.x
  state.startEye.y = camPos.y
  state.startEye.z = camPos.z
  const lookDist = Math.max(2, Math.hypot(dx, camPos.y - (center.y + 1.2), dz))
  state.startAim.x = camPos.x + camDir.x * lookDist
  state.startAim.y = camPos.y + camDir.y * lookDist
  state.startAim.z = camPos.z + camDir.z * lookDist
}

/** Computes a hero-biased center including nearby surviving squad members without allocating. */
export function computeSquadCenter(
  hero: Vec3Like,
  allies: readonly Vec3Like[],
  allyCount: number,
  out: Vec3Like,
): Vec3Like {
  let sx = 0
  let sy = 0
  let sz = 0
  let n = 0
  const maxR = ORBIT_CONFIG.allyRadius
  const count = Math.min(allyCount, allies.length)
  for (let i = 0; i < count; i++) {
    const a = allies[i]
    const d = Math.hypot(a.x - hero.x, a.z - hero.z)
    if (d > 0.25 && d <= maxR) {
      sx += a.x
      sy += a.y
      sz += a.z
      n++
    }
  }
  if (n === 0) {
    out.x = hero.x
    out.y = hero.y
    out.z = hero.z
    return out
  }
  const w = ORBIT_CONFIG.heroWeight
  const aw = 1 - w
  out.x = hero.x * w + (sx / n) * aw
  out.y = hero.y * w + (sy / n) * aw
  out.z = hero.z * w + (sz / n) * aw
  return out
}

export function stepOrbit(
  state: OrbitState,
  dt: number,
  center: Vec3Like,
  reduceMotion: boolean,
  groundAt: (x: number, z: number) => number,
  wallAt: ((x: number, z: number) => { x: number; z: number; r: number } | null) | null,
  outEye: Vec3Like,
  outAim: Vec3Like,
): void {
  const cfg = state.outcome === 'win' ? ORBIT_CONFIG.victory : ORBIT_CONFIG.defeat
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
  state.elapsed += safeDt
  if (!reduceMotion) state.angle += cfg.speed * safeDt

  let radius: number = cfg.radius
  let ex = center.x + Math.sin(state.angle) * radius
  let ez = center.z + Math.cos(state.angle) * radius
  if (wallAt) {
    const wall = wallAt(ex, ez)
    if (wall) {
      const distToWall = Math.hypot(ex - wall.x, ez - wall.z)
      if (distToWall < wall.r + 0.9) {
        radius = Math.max(3.2, radius * 0.62)
        ex = center.x + Math.sin(state.angle) * radius
        ez = center.z + Math.cos(state.angle) * radius
      }
    }
  }
  const targetEyeY = Math.max(center.y + cfg.height, groundAt(ex, ez) + ORBIT_CONFIG.minClearance)
  const targetAimX = center.x
  const targetAimY = center.y + cfg.aimY
  const targetAimZ = center.z

  const blend = reduceMotion ? 1 : Math.min(1, state.elapsed / ORBIT_CONFIG.blendSec)
  const k = blend * blend * (3 - 2 * blend)
  outEye.x = state.startEye.x + (ex - state.startEye.x) * k
  outEye.y = Math.max(
    state.startEye.y + (targetEyeY - state.startEye.y) * k,
    groundAt(outEye.x, state.startEye.z + (ez - state.startEye.z) * k) + ORBIT_CONFIG.minClearance,
  )
  outEye.z = state.startEye.z + (ez - state.startEye.z) * k
  outAim.x = state.startAim.x + (targetAimX - state.startAim.x) * k
  outAim.y = state.startAim.y + (targetAimY - state.startAim.y) * k
  outAim.z = state.startAim.z + (targetAimZ - state.startAim.z) * k
}

/** Match-summary ledger tracked across active gameplay. */
export const COMBO_WINDOW_SEC = 2.6

export interface MatchLedger {
  damageDealt: number
  hitsLanded: number
  currentCombo: number
  bestCombo: number
  comboTimer: number
  crits: number
  parries: number
  enemiesDefeated: number
  wavesCleared: number
  timeElapsed: number
}

export function createMatchLedger(): MatchLedger {
  return {
    damageDealt: 0,
    hitsLanded: 0,
    currentCombo: 0,
    bestCombo: 0,
    comboTimer: 0,
    crits: 0,
    parries: 0,
    enemiesDefeated: 0,
    wavesCleared: 0,
    timeElapsed: 0,
  }
}

export function resetLedger(l: MatchLedger): void {
  l.damageDealt = 0
  l.hitsLanded = 0
  l.currentCombo = 0
  l.bestCombo = 0
  l.comboTimer = 0
  l.crits = 0
  l.parries = 0
  l.enemiesDefeated = 0
  l.wavesCleared = 0
  l.timeElapsed = 0
}

export function recordHit(l: MatchLedger, amount: number, isCrit: boolean): void {
  const dmg = Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0
  if (dmg <= 0) return
  l.damageDealt += dmg
  l.hitsLanded += 1
  if (isCrit) l.crits += 1
  l.currentCombo += 1
  l.comboTimer = COMBO_WINDOW_SEC
  if (l.currentCombo > l.bestCombo) l.bestCombo = l.currentCombo
}

export function recordParry(l: MatchLedger): void {
  l.parries += 1
}

export function recordEnemyDefeated(l: MatchLedger): void {
  l.enemiesDefeated += 1
}

export function recordWaveCleared(l: MatchLedger, waveNumber?: number): void {
  if (typeof waveNumber === 'number' && Number.isFinite(waveNumber) && waveNumber > l.wavesCleared) {
    l.wavesCleared = Math.floor(waveNumber)
  } else {
    l.wavesCleared += 1
  }
}

export function stepLedger(l: MatchLedger, dt: number, activePlay: boolean): void {
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
  if (activePlay) l.timeElapsed += safeDt
  if (l.comboTimer > 0) {
    l.comboTimer -= safeDt
    if (l.comboTimer <= 0) {
      l.comboTimer = 0
      l.currentCombo = 0
    }
  }
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

export function formatWhole(n: number): string {
  const v = Math.max(0, Math.round(Number.isFinite(n) ? n : 0))
  return v.toLocaleString('en-US')
}

export interface SummaryStatRow {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly sub?: string
}

export function buildSummaryRows(l: MatchLedger): SummaryStatRow[] {
  const comboSub = l.bestCombo > 1 ? `${l.bestCombo}x best` : l.crits > 0 ? `${l.crits} crit` : undefined
  const parrySub = l.parries > 0 ? `${l.parries} parries` : undefined
  return [
    { id: 'damage', label: 'Damage dealt', value: formatWhole(l.damageDealt), sub: parrySub },
    { id: 'hits', label: 'Hits / Combo', value: formatWhole(l.hitsLanded), sub: comboSub },
    { id: 'kills', label: 'Enemies defeated', value: formatWhole(l.enemiesDefeated) },
    { id: 'waves', label: 'Waves cleared', value: String(Math.max(0, l.wavesCleared)) },
    { id: 'time', label: 'Time elapsed', value: formatDuration(l.timeElapsed) },
  ]
}

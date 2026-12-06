import * as THREE from 'three'

export type Quality = 'auto' | 'low' | 'medium' | 'high'
export type ConcreteTier = 'low' | 'medium' | 'high'

export interface PerfGovernorOpts {
  light?: THREE.DirectionalLight
  onTier?: (tier: ConcreteTier) => void
}

const RING_CAPACITY = 240
const WINDOW_SEC = 2.0
const BACKGROUND_FRAME_SEC = 0.25
const DROP_FPS_THRESHOLD = 50
const DROP_HOLD_SEC = 3.0
const RISE_FPS_THRESHOLD = 58
const RISE_HOLD_SEC = 8.0
const COOLDOWN_SEC = 5.0
const BOUNCE_WINDOW_SEC = 60.0
const MAX_BOUNCES_PER_MIN = 3
const HUD_UPDATE_INTERVAL_MS = 250

const TIER_ORDER: ConcreteTier[] = ['low', 'medium', 'high']

function detectInitialTier(): ConcreteTier {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'high'
  const touchPoints = navigator.maxTouchPoints ?? 0
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  const hasTouchStart = 'ontouchstart' in window
  if (touchPoints > 0 || coarsePointer || hasTouchStart) return 'medium'
  return 'high'
}

export class PerfGovernor {
  private readonly renderer: THREE.WebGLRenderer
  private readonly light?: THREE.DirectionalLight
  private readonly onTier?: (tier: ConcreteTier) => void
  private readonly dtRing = new Float64Array(RING_CAPACITY)
  private ringHead = 0
  private ringCount = 0
  private ringSum = 0
  private mode: Quality = 'auto'
  private currentTier: ConcreteTier
  private lockedTier: ConcreteTier | null = null
  private belowThresholdSec = 0
  private aboveThresholdSec = 0
  private sinceChangeSec = COOLDOWN_SEC
  private readonly changeTimestamps = new Float64Array(MAX_BOUNCES_PER_MIN + 2)
  private changeCount = 0
  private elapsedSec = 0
  private hudEl: HTMLDivElement | null = null
  private lastHudUpdateMs = -Infinity
  private lastDisplayedFps = -1

  constructor(renderer: THREE.WebGLRenderer, opts: PerfGovernorOpts = {}) {
    this.renderer = renderer
    this.light = opts.light
    this.onTier = opts.onTier
    this.currentTier = detectInitialTier()
    this.applyTier(this.currentTier, true)
  }

  get tier(): ConcreteTier {
    return this.currentTier
  }

  get fps(): number {
    if (this.ringCount === 0 || this.ringSum <= 0) return 60
    return this.ringCount / this.ringSum
  }

  setMode(mode: Quality): void {
    this.mode = mode
    this.belowThresholdSec = 0
    this.aboveThresholdSec = 0
    if (mode === 'auto') {
      const target = this.lockedTier ?? this.currentTier
      this.applyTier(target, false)
      return
    }
    this.lockedTier = null
    this.changeCount = 0
    this.sinceChangeSec = COOLDOWN_SEC
    this.applyTier(mode, false)
  }

  frame(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return
    if (dtSeconds > BACKGROUND_FRAME_SEC) return
    this.elapsedSec += dtSeconds
    this.sinceChangeSec += dtSeconds
    if (this.ringCount < RING_CAPACITY) {
      const idx = (this.ringHead + this.ringCount) % RING_CAPACITY
      this.dtRing[idx] = dtSeconds
      this.ringCount++
      this.ringSum += dtSeconds
    } else {
      this.ringSum -= this.dtRing[this.ringHead]
      this.dtRing[this.ringHead] = dtSeconds
      this.ringSum += dtSeconds
      this.ringHead = (this.ringHead + 1) % RING_CAPACITY
    }
    while (this.ringCount > 1 && this.ringSum > WINDOW_SEC) {
      this.ringSum -= this.dtRing[this.ringHead]
      this.ringHead = (this.ringHead + 1) % RING_CAPACITY
      this.ringCount--
    }
    if (this.mode === 'auto' && this.lockedTier === null) this.evaluateAuto(dtSeconds)
    if (this.hudEl) this.maybeUpdateHud()
  }

  fpsElement(): HTMLElement {
    if (this.hudEl) return this.hudEl
    const el = document.createElement('div')
    el.textContent = '60'
    el.setAttribute('aria-hidden', 'true')
    el.style.position = 'fixed'
    el.style.top = '8px'
    el.style.right = '8px'
    el.style.maxWidth = '56px'
    el.style.zIndex = '19'
    el.style.pointerEvents = 'none'
    el.style.fontFamily = 'monospace, sans-serif'
    el.style.fontSize = '11px'
    el.style.lineHeight = '1.2'
    el.style.padding = '2px 5px'
    el.style.borderRadius = '4px'
    el.style.background = 'rgba(0, 0, 0, 0.5)'
    el.style.color = '#e8f5e9'
    el.style.textAlign = 'right'
    el.style.boxSizing = 'border-box'
    this.hudEl = el
    return el
  }

  private evaluateAuto(dt: number): void {
    const avgFps = this.fps
    if (avgFps < DROP_FPS_THRESHOLD) {
      this.belowThresholdSec += dt
      this.aboveThresholdSec = 0
    } else if (avgFps > RISE_FPS_THRESHOLD) {
      this.aboveThresholdSec += dt
      this.belowThresholdSec = 0
    } else {
      this.belowThresholdSec = Math.max(0, this.belowThresholdSec - dt * 0.5)
      this.aboveThresholdSec = Math.max(0, this.aboveThresholdSec - dt * 0.5)
    }
    if (this.sinceChangeSec < COOLDOWN_SEC) return
    const idx = TIER_ORDER.indexOf(this.currentTier)
    if (this.belowThresholdSec >= DROP_HOLD_SEC && idx > 0) {
      this.belowThresholdSec = 0
      this.aboveThresholdSec = 0
      this.stepToTier(TIER_ORDER[idx - 1])
      return
    }
    if (this.aboveThresholdSec >= RISE_HOLD_SEC && idx < TIER_ORDER.length - 1) {
      this.aboveThresholdSec = 0
      this.belowThresholdSec = 0
      this.stepToTier(TIER_ORDER[idx + 1])
    }
  }

  private stepToTier(next: ConcreteTier): void {
    const prev = this.currentTier
    this.applyTier(next, false)
    this.sinceChangeSec = 0
    let write = 0
    for (let i = 0; i < this.changeCount; i++) {
      if (this.elapsedSec - this.changeTimestamps[i] <= BOUNCE_WINDOW_SEC) {
        this.changeTimestamps[write++] = this.changeTimestamps[i]
      }
    }
    this.changeCount = write
    if (this.changeCount < this.changeTimestamps.length) {
      this.changeTimestamps[this.changeCount++] = this.elapsedSec
    }
    if (this.changeCount > MAX_BOUNCES_PER_MIN) {
      const pIdx = TIER_ORDER.indexOf(prev)
      const nIdx = TIER_ORDER.indexOf(next)
      const lower = TIER_ORDER[Math.min(pIdx, nIdx)]
      this.lockedTier = lower
      if (this.currentTier !== lower) this.applyTier(lower, false)
    }
  }

  private applyTier(tier: ConcreteTier, silentCallback: boolean): void {
    this.currentTier = tier
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    if (tier === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 2))
      this.applyCanvasSize()
      this.renderer.shadowMap.enabled = true
      if (this.light) {
        this.light.castShadow = true
        this.configureShadowMap(2048)
      }
    } else if (tier === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5))
      this.applyCanvasSize()
      this.renderer.shadowMap.enabled = true
      if (this.light) {
        this.light.castShadow = true
        this.configureShadowMap(1024)
      }
    } else {
      this.renderer.setPixelRatio(1)
      this.applyCanvasSize()
      this.renderer.shadowMap.enabled = false
      if (this.light) this.light.castShadow = false
    }
    if (!silentCallback) this.onTier?.(tier)
  }

  private applyCanvasSize(): void {
    const dom = this.renderer.domElement
    if (!dom) return
    const width = Math.max(1, dom.clientWidth || window.innerWidth || 1)
    const height = Math.max(1, dom.clientHeight || window.innerHeight || 1)
    this.renderer.setSize(width, height, false)
  }

  private configureShadowMap(size: number): void {
    const shadow = this.light?.shadow
    if (!shadow) return
    if (shadow.mapSize.width !== size || shadow.mapSize.height !== size) {
      shadow.map?.dispose()
      shadow.map = null
      shadow.mapSize.set(size, size)
      shadow.needsUpdate = true
    }
  }

  private maybeUpdateHud(): void {
    if (!this.hudEl) return
    const now = typeof performance !== 'undefined' ? performance.now() : this.elapsedSec * 1000
    if (now - this.lastHudUpdateMs < HUD_UPDATE_INTERVAL_MS) return
    this.lastHudUpdateMs = now
    const rounded = Math.round(this.fps)
    if (rounded !== this.lastDisplayedFps) {
      this.lastDisplayedFps = rounded
      this.hudEl.textContent = String(rounded)
    }
  }
}

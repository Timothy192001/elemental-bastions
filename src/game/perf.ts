import * as THREE from 'three'
import type { Quality } from './settings.ts'

export type ConcreteTier = 'low' | 'medium' | 'high'

export interface PerfGovernorOpts {
  light?: THREE.DirectionalLight
  scene?: THREE.Scene
  onTier?: (tier: ConcreteTier) => void
}

const RING_CAPACITY = 240
const WINDOW_SEC = 2.0
const BACKGROUND_FRAME_SEC = 0.25
// Drop quality only when the game is clearly struggling (below ~42 fps for 4 s); every drop costs
// the player shadows or effects, and rebuilding them caused visible hitches.
const DROP_FPS_THRESHOLD = 42
const DROP_HOLD_SEC = 4.0
const RISE_FPS_THRESHOLD = 55
// medium -> low only below this
const LOW_FPS_THRESHOLD = 28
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
  private readonly scene?: THREE.Scene
  private readonly onTier?: (tier: ConcreteTier) => void
  private lastShadows: boolean | null = null
  private autoTop: ConcreteTier = 'high'
  /** Shadows drawn now (they can be built into the shaders but drawn empty, see applyTier). */
  shadowsDrawn = false
  /** The shadow camera's far plane while the map is drawn empty. */
  private shadowFar: number | null = null
  private readonly tierLog: { sec: number; tier: ConcreteTier }[] = []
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
    this.scene = opts.scene
    this.onTier = opts.onTier
    this.currentTier = detectInitialTier()
    // a phone's Auto never climbs to High (ambient occlusion, MSAA, twice the pixels): too heavy for a phone, and
    // stepping up built ~75 new shaders in the middle of a fight (speed pass); High can still be picked by hand
    this.autoTop = this.currentTier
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
    this.ensureFpsStyles()
    const el = document.createElement('div')
    el.className = 'eb-fps'
    el.textContent = '60'
    el.setAttribute('aria-hidden', 'true')
    this.hudEl = el
    return el
  }

  getMode(): Quality {
    return this.mode
  }

  tierHistory(): { sec: number; tier: ConcreteTier }[] {
    return this.tierLog.slice()
  }

  clearTierHistory(): void {
    this.tierLog.length = 0
  }

  autoDebug(): {
    below: number
    above: number
    since: number
    locked: ConcreteTier | null
    ring: number
    sum: number
  } {
    return {
      below: this.belowThresholdSec,
      above: this.aboveThresholdSec,
      since: this.sinceChangeSec,
      locked: this.lockedTier,
      ring: this.ringCount,
      sum: this.ringSum,
    }
  }

  private evaluateAuto(dt: number): void {
    const avgFps = this.fps
    // Going all the way down to low (no shadows, no effects) needs a much worse frame rate.
    const dropAt = this.currentTier === 'medium' ? LOW_FPS_THRESHOLD : DROP_FPS_THRESHOLD
    // A hidden or background tab is throttled by the browser: its frame rate says nothing about
    // the game, so never lower quality because of it.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (avgFps < dropAt) {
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
    if (this.aboveThresholdSec >= RISE_HOLD_SEC && idx < TIER_ORDER.indexOf(this.autoTop)) {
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
    const prev = this.currentTier
    this.currentTier = tier
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    const wantShadows = tier !== 'low'
    if (tier === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 2))
      if (this.light) this.configureShadowMap(2048)
    } else if (tier === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5))
      if (this.light) this.configureShadowMap(1024)
    } else {
      this.renderer.setPixelRatio(1)
    }
    this.applyCanvasSize()
    // In Auto, once shadows are built into the shaders they stay built in: a tier without shadows draws nothing
    // into the shadow map instead (its camera sees no layer, and the map is not redrawn). Turning shadows
    // on / off for real rebuilds every lit material, a freeze of seconds on a phone in the middle of a fight
    // (speed pass). Picking a tier by hand still turns them off for real.
    const keep = this.mode === 'auto' && this.lastShadows === true
    const compiled = keep || wantShadows
    this.renderer.shadowMap.enabled = compiled
    if (this.light) {
      this.light.castShadow = compiled
      // an empty map: the shadow box shrinks to a sliver of sky 1 m from the sun, so nothing is drawn into it and
      // every ground point lies past it (lit); drawn once, then the shadow pass is skipped
      const cam = this.light.shadow.camera as THREE.OrthographicCamera
      if (wantShadows) {
        if (this.shadowFar !== null) cam.far = this.shadowFar
        this.shadowFar = null
      } else if (compiled && this.shadowFar === null) {
        this.shadowFar = cam.far
        cam.far = cam.near + 0.001
      }
      cam.updateProjectionMatrix()
    }
    this.renderer.shadowMap.autoUpdate = wantShadows
    this.renderer.shadowMap.needsUpdate = true
    this.shadowsDrawn = wantShadows
    if (this.lastShadows !== compiled) {
      this.lastShadows = compiled
      this.recompileMaterials()
    }
    if (!silentCallback) {
      if (prev !== tier) this.tierLog.push({ sec: this.elapsedSec, tier })
      this.onTier?.(tier)
    }
  }

  private recompileMaterials(): void {
    if (!this.scene) return
    this.scene.traverse((obj) => {
      const mat = (obj as THREE.Mesh).material
      if (!mat) return
      if (Array.isArray(mat)) {
        for (const item of mat) item.needsUpdate = true
      } else {
        mat.needsUpdate = true
      }
    })
  }

  private ensureFpsStyles(): void {
    if (document.getElementById('eb-fps-css')) return
    const style = document.createElement('style')
    style.id = 'eb-fps-css'
    style.textContent = `
      .eb-fps {
        position: fixed;
        top: max(14px, env(safe-area-inset-top));
        right: max(156px, calc(env(safe-area-inset-right) + 148px));
        z-index: 19;
        max-width: 56px;
        padding: 2px 5px;
        border-radius: 4px;
        background: rgba(0, 0, 0, 0.5);
        color: #e8f5e9;
        font: 11px/1.2 monospace, sans-serif;
        text-align: right;
        pointer-events: none;
        box-sizing: border-box;
      }
      @media (pointer: coarse), (max-width: 760px) {
        .eb-fps {
          top: max(218px, calc(env(safe-area-inset-top) + 210px));
          left: max(114px, calc(env(safe-area-inset-left) + 106px));
          right: auto;
        }
      }
      @media (orientation: landscape) and (max-height: 500px) {
        .eb-fps {
          top: max(164px, calc(env(safe-area-inset-top) + 156px));
          left: max(8px, env(safe-area-inset-left));
          right: auto;
        }
      }
    `
    document.head.append(style)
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

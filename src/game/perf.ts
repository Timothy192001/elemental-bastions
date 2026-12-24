import * as THREE from 'three'
import type { Quality } from './settings.ts'
import { BUDGET, LOAD_SHED, budgetSpent, budgetStep, crowdShare, frameStats, newBudget, resetBudget, restBudget, shed, stepBudget, type Budget, type FrameStats } from './frame-budget.ts'

export type ConcreteTier = 'low' | 'medium' | 'high'

export interface PerfGovernorOpts {
  light?: THREE.DirectionalLight
  scene?: THREE.Scene
  onTier?: (tier: ConcreteTier) => void
  /** the pixel ratio changed within a tier (frame-budget.ts): size whatever is as big as the picture */
  onScale?: () => void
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
  private readonly onScale?: () => void
  /** A touch device's frame budget (frame-budget.ts), used in Auto; null on a computer. */
  private readonly budget: Budget | null
  private shadowFrame = 0
  private forced = false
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
    this.onScale = opts.onScale
    this.currentTier = detectInitialTier()
    this.budget = this.currentTier === 'medium' ? newBudget('medium') : null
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
    if (this.budget) resetBudget(this.budget, this.currentTier)
    shed(1)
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

  /** A new match: the load's frames say nothing about it. */
  newMatch(): void {
    this.belowThresholdSec = 0
    this.aboveThresholdSec = 0
    this.ringHead = this.ringCount = this.ringSum = 0
    if (this.budget) restBudget(this.budget)
    shed(1)
  }

  /**
   * One frame's time, before it is drawn (a new size empties the canvas). `judged`: the frame says something about the
   * phone; the load, menus and a paused match do not, they only show on the readout.
   */
  frame(dtSeconds: number, judged = true): void {
    this.paceShadows() // (also in a frame that is not counted: after a stall the shadows are the oldest)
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
    if (judged && this.mode === 'auto' && !this.forced) {
      this.spend(dtSeconds)
      if (this.lockedTier === null) this.evaluateAuto(dtSeconds)
    }
    if (this.hudEl) this.maybeUpdateHud()
  }

  /** The frame budget's part of a frame: particles at once, pixels and shadows step by step. */
  private spend(dt: number): void {
    const b = this.budget
    if (!b || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
    const was = budgetStep(b).res
    const changed = stepBudget(b, dt)
    shed(Math.min(b.share, crowdShare(LOAD_SHED.live)))
    if (changed && budgetStep(b).res !== was) this.rescale()
  }

  /** Shadows every other frame while the budget says so; the map keeps its own view of the sun meanwhile, so they lie still. */
  private paceShadows(): void {
    const every = this.budget && this.mode === 'auto' ? budgetStep(this.budget).shadowEvery : 1
    if (!this.shadowsDrawn || !this.renderer.shadowMap.enabled) return
    this.renderer.shadowMap.autoUpdate = every === 1
    if (every > 1 && ++this.shadowFrame % every === 0) this.renderer.shadowMap.needsUpdate = true
  }

  /** The tier's pixel ratio, less what the budget takes. */
  private ratio(): number {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    const most = this.currentTier === 'high' ? 2 : this.currentTier === 'medium' ? 1.5 : 1
    const k = this.budget && this.mode === 'auto' ? budgetStep(this.budget).res : 1
    return Math.min(dpr, most) * k
  }

  private rescale(): void {
    this.renderer.setPixelRatio(this.ratio())
    this.applyCanvasSize()
    this.onScale?.()
  }

  /** Test hook (phone-perf.cjs): stand on one step with one share of the particles; null: by the frames again. */
  forceBudget(step: number | null, share = 1): void {
    this.forced = step !== null
    if (!this.budget) return
    resetBudget(this.budget, this.currentTier)
    if (step !== null) this.budget.step = Math.max(0, Math.min(step, BUDGET.steps[this.budget.tier].length - 1))
    shed(share)
    this.rescale()
  }

  /** Frame times of the last two seconds and what the budget does about them (test hook, phone-perf.cjs). */
  telemetry(): FrameStats & { step: number; steps: number; res: number; shadowEvery: number; share: number; capped: number; goalMs: number; downs: number; ups: number; live: number } {
    const times: number[] = []
    for (let i = 0; i < this.ringCount; i++) times.push(this.dtRing[(this.ringHead + i) % RING_CAPACITY])
    const b = this.budget
    const s = b ? budgetStep(b) : { res: 1, shadowEvery: 1 }
    return { ...frameStats(times), step: b?.step ?? 0, steps: b ? BUDGET.steps[b.tier].length : 1, res: s.res, shadowEvery: s.shadowEvery, share: +LOAD_SHED.share.toFixed(3), capped: +(b?.capped ?? 0).toFixed(1), goalMs: +((b?.goal ?? BUDGET.goal) * 1000).toFixed(2), downs: b?.downs ?? 0, ups: b?.ups ?? 0, live: LOAD_SHED.live }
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
    // (a phone gives up particles and pixels first: a tier less is another picture)
    if (this.belowThresholdSec >= DROP_HOLD_SEC && idx > 0 && (!this.budget || budgetSpent(this.budget))) {
      this.belowThresholdSec = 0
      this.aboveThresholdSec = 0
      this.stepToTier(TIER_ORDER[idx - 1])
      return
    }
    if (this.aboveThresholdSec >= RISE_HOLD_SEC && (!this.budget || this.budget.step === 0) && idx < TIER_ORDER.indexOf(this.autoTop)) {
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
    if (this.budget && prev !== tier) resetBudget(this.budget, tier)
    const wantShadows = tier !== 'low'
    if (tier === 'high') {
      if (this.light) this.configureShadowMap(2048)
    } else if (tier === 'medium') {
      if (this.light) this.configureShadowMap(1024)
    }
    this.renderer.setPixelRatio(this.ratio())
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

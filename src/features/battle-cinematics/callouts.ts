// Pooled floating hit/crit/parry/KO callouts.
// Pre-allocates DOM nodes once at mount; zero allocations and zero layout reads in update().
import * as THREE from 'three'
import type { ElementId } from '../../game/elements.ts'
import {
  CALLOUT_LIMITS,
  FACTION_TINTS,
  calloutLife,
  calloutMotion,
  formatCalloutLabel,
  isPhoneViewport,
  type CalloutKind,
  type CalloutMotionOut,
} from './rules.ts'

interface CalloutSlot {
  el: HTMLDivElement
  active: boolean
  kind: CalloutKind
  wx: number
  wy: number
  wz: number
  ox: number
  oy: number
  elapsed: number
  life: number
  order: number
}

const TMP_V = new THREE.Vector3()
const MOTION_OUT: CalloutMotionOut = { rise: 0, scale: 1, alpha: 1 }

export class CalloutPool {
  private readonly layer: HTMLDivElement
  private readonly slots: CalloutSlot[] = []
  private readonly onResize: () => void
  private vw = 1280
  private vh = 720
  private phone = false
  private order = 0
  private clock = 0
  private lastHitAt = -99

  constructor(parent: HTMLElement) {
    const doc = parent.ownerDocument || document
    this.layer = doc.createElement('div')
    this.layer.className = 'ebbc-layer'
    this.layer.setAttribute('aria-hidden', 'true')

    for (let i = 0; i < CALLOUT_LIMITS.poolSize; i++) {
      const el = doc.createElement('div')
      el.className = 'ebbc-num'
      el.style.opacity = '0'
      el.style.transform = 'translate3d(-9999px, -9999px, 0) scale(1)'
      this.layer.appendChild(el)
      this.slots.push({
        el,
        active: false,
        kind: 'hit',
        wx: 0,
        wy: 0,
        wz: 0,
        ox: 0,
        oy: 0,
        elapsed: 0,
        life: CALLOUT_LIMITS.lifeHit,
        order: 0,
      })
    }
    parent.appendChild(this.layer)

    this.onResize = () => this.measure()
    this.measure()
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', this.onResize, { passive: true })
    }
  }

  private measure(): void {
    if (typeof window === 'undefined') return
    this.vw = window.innerWidth || 1280
    this.vh = window.innerHeight || 720
    this.phone = isPhoneViewport(this.vw, this.vh)
  }

  private activeCount(): number {
    let n = 0
    for (let i = 0; i < this.slots.length; i++) if (this.slots[i].active) n++
    return n
  }

  private pickSlot(priority: CalloutKind): CalloutSlot | null {
    const cap = this.phone ? CALLOUT_LIMITS.phoneVisibleMax : CALLOUT_LIMITS.desktopVisibleMax
    let free: CalloutSlot | null = null
    let oldestHit: CalloutSlot | null = null
    let oldestAny: CalloutSlot | null = null
    let live = 0

    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      if (!s.active) {
        if (!free) free = s
        continue
      }
      live++
      if (!oldestAny || s.order < oldestAny.order) oldestAny = s
      if (s.kind === 'hit' && (!oldestHit || s.order < oldestHit.order)) oldestHit = s
    }

    if (live < cap && free) return free
    if (priority === 'hit' && live >= cap) return oldestHit
    return oldestHit ?? oldestAny ?? free
  }

  spawn(kind: CalloutKind, x: number, y: number, z: number, amount: number, element: ElementId): void {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return
    // On small phone screens, throttle plain hit spam so crits/parries/KOs stay crisp
    if (this.phone && kind === 'hit' && this.clock - this.lastHitAt < CALLOUT_LIMITS.phoneMinGapSec) return
    const slot = this.pickSlot(kind)
    if (!slot) return

    if (kind === 'hit') this.lastHitAt = this.clock
    slot.active = true
    slot.kind = kind
    slot.wx = x
    slot.wy = y
    slot.wz = z
    const spread = this.phone ? 10 : 18
    const jitter = ((++this.order * 37) % 100) / 50 - 1
    slot.ox = jitter * spread
    slot.oy = kind === 'parry' ? -18 : kind === 'ko' ? -24 : -8
    slot.elapsed = 0
    slot.life = calloutLife(kind)
    slot.order = this.order

    const tint = FACTION_TINTS[element] ?? FACTION_TINTS.fire
    const { el } = slot
    el.dataset.kind = kind
    el.textContent = formatCalloutLabel(kind, amount)
    el.style.setProperty('--ebbc-fill', tint.fill)
    el.style.setProperty('--ebbc-glow', tint.glow)
    el.style.setProperty('--ebbc-edge', tint.edge)
  }

  update(dt: number, camera: THREE.PerspectiveCamera | null): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
    this.clock += safeDt
    const w = this.vw
    const h = this.vh

    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      if (!s.active) continue
      s.elapsed += safeDt
      if (s.elapsed >= s.life || !camera) {
        s.active = false
        s.el.style.opacity = '0'
        s.el.style.transform = 'translate3d(-9999px, -9999px, 0) scale(1)'
        continue
      }

      TMP_V.set(s.wx, s.wy + 1.55, s.wz).project(camera)
      if (TMP_V.z < -1 || TMP_V.z > 1) {
        s.el.style.opacity = '0'
        continue
      }
      const m = calloutMotion(s.elapsed, s.life, s.kind, MOTION_OUT)
      const sx = Math.round((TMP_V.x * 0.5 + 0.5) * w + s.ox)
      const sy = Math.round((-TMP_V.y * 0.5 + 0.5) * h + s.oy - m.rise)
      s.el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%) scale(${m.scale.toFixed(3)})`
      s.el.style.opacity = m.alpha.toFixed(3)
    }
  }

  clear(): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      if (!s.active) continue
      s.active = false
      s.el.style.opacity = '0'
      s.el.style.transform = 'translate3d(-9999px, -9999px, 0) scale(1)'
    }
  }

  get liveCount(): number {
    return this.activeCount()
  }

  dispose(): void {
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('resize', this.onResize)
    }
    this.clear()
    this.layer.remove()
  }
}

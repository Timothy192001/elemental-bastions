export type ElementId = 'fire' | 'water' | 'earth' | 'air'

export type Project = (x: number, y: number, z: number) => {
  sx: number
  sy: number
  visible: boolean
}

export interface CombatTextOptions {
  colors?: Partial<Record<ElementId, string>>
  maxNumbers?: number
  maxFeed?: number
}

export interface DamageCallOptions {
  crit?: boolean
  heal?: boolean
  toPlayer?: boolean
}

export interface KillParticipant {
  name: string
  faction: ElementId
}

export interface KillCallOptions {
  byPlayer?: boolean
  playerDied?: boolean
}

interface NumberSlot {
  el: HTMLDivElement
  active: boolean
  wx: number
  wy: number
  wz: number
  ox: number
  amount: number
  element: ElementId
  crit: boolean
  heal: boolean
  toPlayer: boolean
  elapsed: number
  life: number
  spawnOrder: number
  key: string
  expiresAt: number
}

interface FeedRow {
  el: HTMLDivElement
  age: number
  maxAge: number
}

const DEFAULT_COLORS: Record<ElementId, string> = {
  fire: '#ff8a3d',
  water: '#5ce1ff',
  earth: '#a7e86b',
  air: '#e6f4ff',
}

const DEFAULT_LIFE = 0.9
const CRIT_LIFE = 1.2
const FEED_LIFE = 4.0
const MERGE_WINDOW_S = 0.25
const MERGE_RADIUS = 1.5
const STYLE_ID = 'ebc-combat-text-style'

export function formatAmount(n: number): string {
  const safe = Number.isFinite(n) ? n : 0
  const rounded = Math.round(safe)
  const normalized = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded
  const abs = Math.abs(normalized)
  const sign = normalized < 0 ? '-' : ''
  if (abs >= 1000) {
    const kVal = Math.round(abs / 100) / 10
    if (kVal >= 1000) {
      return `${sign}${(kVal / 1000).toFixed(1)}M`
    }
    const str = kVal % 1 === 0 ? `${kVal.toFixed(0)}k` : `${kVal.toFixed(1)}k`
    return `${sign}${str}`
  }
  return `${sign}${abs}`
}

export function numberMotion(
  t: number,
  life: number,
): { rise: number; scale: number; alpha: number } {
  const safeLife = life > 0.0001 ? life : 0.0001
  const clampedT = t < 0 ? 0 : t
  const progress = clampedT / safeLife
  const riseProgress = progress >= 1 ? 1 : progress
  const easeOut = 1 - (1 - riseProgress) * (1 - riseProgress)
  const rise = 40 * easeOut
  let scale = 1.0
  const popDur = 0.08
  if (clampedT < popDur) {
    const p = clampedT / popDur
    if (p < 0.6) {
      scale = 1.0 + 0.25 * (p / 0.6)
    } else {
      scale = 1.25 - 0.25 * ((p - 0.6) / 0.4)
    }
  }
  let alpha = 1.0
  if (progress >= 1) {
    alpha = 0
  } else if (progress > 0.65) {
    const fadeP = (progress - 0.65) / 0.35
    alpha = 1 - (fadeP < 0 ? 0 : fadeP > 1 ? 1 : fadeP)
  }
  return { rise, scale, alpha }
}

export function mergeKey(x: number, z: number, element: ElementId, now: number): string {
  const bucketTime = Math.floor((Number.isFinite(now) ? now : 0) / MERGE_WINDOW_S)
  const gx = Math.round((Number.isFinite(x) ? x : 0) / MERGE_RADIUS)
  const gz = Math.round((Number.isFinite(z) ? z : 0) / MERGE_RADIUS)
  return `${element}:${gx}:${gz}:${bucketTime}`
}

function injectStyles(doc: Document): HTMLStyleElement {
  const existing = doc.getElementById(STYLE_ID) as HTMLStyleElement | null
  if (existing) return existing
  const style = doc.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
.ebc-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 30;
  overflow: hidden;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-weight: 800;
  user-select: none;
  -webkit-user-select: none;
}
.ebc-num {
  position: fixed;
  top: 0;
  left: 0;
  pointer-events: none;
  white-space: nowrap;
  line-height: 1;
  font-size: 18px;
  letter-spacing: 0.02em;
  text-shadow:
    -1.5px -1.5px 0 rgba(0, 0, 0, 0.9),
     1.5px -1.5px 0 rgba(0, 0, 0, 0.9),
    -1.5px  1.5px 0 rgba(0, 0, 0, 0.9),
     1.5px  1.5px 0 rgba(0, 0, 0, 0.9),
     0 3px 8px rgba(0, 0, 0, 0.75);
  will-change: transform, opacity;
}
.ebc-num--crit {
  font-size: 23.4px;
  font-weight: 900;
}
.ebc-num--player {
  font-size: 20.5px;
}
.ebc-feed {
  position: fixed;
  top: calc(env(safe-area-inset-top) + 10px);
  left: calc(env(safe-area-inset-left) + 10px);
  pointer-events: none;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-width: min(320px, calc(100vw - 24px));
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-weight: 800;
  font-size: 12.5px;
  line-height: 1.25;
}
.ebc-feed-row {
  padding: 4px 8px;
  border-radius: 6px;
  background: rgba(10, 12, 18, 0.62);
  color: #f3f6fa;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95);
  border-left: 3px solid rgba(255, 255, 255, 0.25);
  transition: opacity 0.1s linear;
  will-change: opacity;
}
.ebc-feed-row--player {
  background: rgba(34, 48, 28, 0.76);
  border-left-color: #8dff78;
}
.ebc-feed-row--died {
  background: rgba(66, 16, 20, 0.78);
  border-left-color: #ff4a4a;
}
@media (prefers-reduced-motion: reduce) {
  .ebc-num {
    transition: none;
  }
}
`
  doc.head.appendChild(style)
  return style
}

function detectReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export class CombatText {
  private readonly parent: HTMLElement
  private readonly project: Project
  private readonly colors: Record<ElementId, string>
  private readonly maxNumbers: number
  private readonly maxFeed: number
  private readonly styleEl: HTMLStyleElement
  private readonly numLayer: HTMLDivElement
  private readonly feedLayer: HTMLDivElement
  private readonly slots: NumberSlot[] = []
  private readonly feedRows: FeedRow[] = []
  private readonly reducedMotion: boolean

  private enabled = true
  private clock = 0
  private orderCounter = 0

  constructor(parent: HTMLElement, project: Project, opts?: CombatTextOptions) {
    this.parent = parent
    this.project = project
    this.colors = {
      fire: opts?.colors?.fire ?? DEFAULT_COLORS.fire,
      water: opts?.colors?.water ?? DEFAULT_COLORS.water,
      earth: opts?.colors?.earth ?? DEFAULT_COLORS.earth,
      air: opts?.colors?.air ?? DEFAULT_COLORS.air,
    }
    this.maxNumbers = Math.max(1, Math.floor(opts?.maxNumbers ?? 24))
    this.maxFeed = Math.max(1, Math.floor(opts?.maxFeed ?? 4))
    this.reducedMotion = detectReducedMotion()

    const doc = parent.ownerDocument || document
    this.styleEl = injectStyles(doc)

    this.numLayer = doc.createElement('div')
    this.numLayer.className = 'ebc-layer'

    this.feedLayer = doc.createElement('div')
    this.feedLayer.className = 'ebc-feed'

    for (let i = 0; i < this.maxNumbers; i++) {
      const el = doc.createElement('div')
      el.className = 'ebc-num'
      el.style.opacity = '0'
      el.style.transform = 'translate3d(-9999px, -9999px, 0) scale(1)'
      this.numLayer.appendChild(el)
      this.slots.push({
        el,
        active: false,
        wx: 0,
        wy: 0,
        wz: 0,
        ox: 0,
        amount: 0,
        element: 'fire',
        crit: false,
        heal: false,
        toPlayer: false,
        elapsed: 0,
        life: DEFAULT_LIFE,
        spawnOrder: 0,
        key: '',
        expiresAt: 0,
      })
    }

    this.parent.appendChild(this.numLayer)
    this.parent.appendChild(this.feedLayer)
  }

  public damage(
    x: number,
    y: number,
    z: number,
    amount: number,
    element: ElementId,
    opts?: DamageCallOptions,
  ): void {
    if (!this.enabled) return
    const crit = Boolean(opts?.crit)
    const heal = Boolean(opts?.heal)
    const toPlayer = Boolean(opts?.toPlayer)
    const life = crit ? CRIT_LIFE : DEFAULT_LIFE
    const key = mergeKey(x, z, element, this.clock)

    let target: NumberSlot | null = null
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      if (s.active && s.key === key && this.clock <= s.expiresAt) {
        target = s
        break
      }
    }

    if (target) {
      target.amount += amount
      target.wx = x
      target.wy = y
      target.wz = z
      target.crit = target.crit || crit
      target.heal = target.heal || heal
      target.toPlayer = target.toPlayer || toPlayer
      target.life = Math.max(target.life, life)
      target.elapsed = 0
      target.expiresAt = this.clock + MERGE_WINDOW_S
      this.renderNumberLabel(target)
      return
    }

    target = this.pickSlot()
    target.active = true
    target.wx = x
    target.wy = y
    target.wz = z
    target.ox = (Math.random() * 2 - 1) * 12
    target.amount = amount
    target.element = element
    target.crit = crit
    target.heal = heal
    target.toPlayer = toPlayer
    target.elapsed = 0
    target.life = life
    target.spawnOrder = ++this.orderCounter
    target.key = key
    target.expiresAt = this.clock + MERGE_WINDOW_S
    this.renderNumberLabel(target)
  }

  public kill(
    killer: KillParticipant | null,
    victim: KillParticipant,
    opts?: KillCallOptions,
  ): void {
    if (!this.enabled) return
    const doc = this.parent.ownerDocument || document
    const rowEl = doc.createElement('div')
    rowEl.className = 'ebc-feed-row'
    if (opts?.byPlayer) rowEl.classList.add('ebc-feed-row--player')
    if (opts?.playerDied) rowEl.classList.add('ebc-feed-row--died')

    if (!killer) {
      const skull = doc.createElement('span')
      skull.textContent = '☠ '
      const vSpan = doc.createElement('span')
      vSpan.textContent = victim.name
      vSpan.style.color = this.colors[victim.faction]
      rowEl.appendChild(skull)
      rowEl.appendChild(vSpan)
    } else {
      const kSpan = doc.createElement('span')
      kSpan.textContent = killer.name
      kSpan.style.color = this.colors[killer.faction]
      const mid = doc.createElement('span')
      mid.textContent = ' ⚔ '
      const vSpan = doc.createElement('span')
      vSpan.textContent = victim.name
      vSpan.style.color = this.colors[victim.faction]
      rowEl.appendChild(kSpan)
      rowEl.appendChild(mid)
      rowEl.appendChild(vSpan)
    }

    this.feedLayer.insertBefore(rowEl, this.feedLayer.firstChild)
    this.feedRows.unshift({ el: rowEl, age: 0, maxAge: FEED_LIFE })

    while (this.feedRows.length > this.maxFeed) {
      const removed = this.feedRows.pop()
      if (removed) removed.el.remove()
    }
  }

  public update(dt: number): void {
    if (!this.enabled) return
    const step = dt > 0 ? dt : 0
    this.clock += step

    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      if (!s.active) continue
      s.elapsed += step
      if (s.elapsed >= s.life) {
        s.active = false
        s.el.style.opacity = '0'
        s.el.style.transform = 'translate3d(-9999px, -9999px, 0) scale(1)'
        continue
      }
      const proj = this.project(s.wx, s.wy, s.wz)
      if (!proj.visible) {
        s.el.style.opacity = '0'
        continue
      }
      const motion = numberMotion(s.elapsed, s.life)
      const rise = this.reducedMotion ? 0 : motion.rise
      const baseScale = this.reducedMotion ? 1 : motion.scale
      const critMult = s.crit ? 1.3 : 1.0
      const finalScale = baseScale * critMult
      const xPx = proj.sx + s.ox
      const yPx = proj.sy - rise
      s.el.style.opacity = motion.alpha.toFixed(3)
      s.el.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, 0) translate(-50%, -50%) scale(${finalScale.toFixed(3)})`
    }

    for (let i = this.feedRows.length - 1; i >= 0; i--) {
      const row = this.feedRows[i]
      row.age += step
      if (row.age >= row.maxAge) {
        row.el.remove()
        this.feedRows.splice(i, 1)
        continue
      }
      const fadeStart = row.maxAge * 0.75
      if (row.age > fadeStart) {
        const alpha = 1 - (row.age - fadeStart) / (row.maxAge - fadeStart)
        row.el.style.opacity = (alpha < 0 ? 0 : alpha).toFixed(3)
      }
    }
  }

  public clear(): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      s.active = false
      s.key = ''
      s.el.style.opacity = '0'
      s.el.style.transform = 'translate3d(-9999px, -9999px, 0) scale(1)'
    }
    for (let i = 0; i < this.feedRows.length; i++) {
      this.feedRows[i].el.remove()
    }
    this.feedRows.length = 0
  }

  public setEnabled(v: boolean): void {
    this.enabled = v
    this.numLayer.style.display = v ? '' : 'none'
    this.feedLayer.style.display = v ? '' : 'none'
  }

  public dispose(): void {
    this.clear()
    this.numLayer.remove()
    this.feedLayer.remove()
    if (this.styleEl.parentNode) {
      this.styleEl.remove()
    }
  }

  private pickSlot(): NumberSlot {
    for (let i = 0; i < this.slots.length; i++) {
      if (!this.slots[i].active) return this.slots[i]
    }
    let oldest = this.slots[0]
    for (let i = 1; i < this.slots.length; i++) {
      if (this.slots[i].spawnOrder < oldest.spawnOrder) {
        oldest = this.slots[i]
      }
    }
    return oldest
  }

  private renderNumberLabel(s: NumberSlot): void {
    const formatted = formatAmount(s.amount)
    const prefix = s.heal ? '+' : ''
    const suffix = s.crit ? '!' : ''
    s.el.textContent = `${prefix}${formatted}${suffix}`
    let color = this.colors[s.element]
    if (s.heal) {
      color = '#5dff8a'
    } else if (s.toPlayer) {
      color = '#ff4a4a'
    }
    s.el.style.color = color
    s.el.classList.toggle('ebc-num--crit', s.crit)
    s.el.classList.toggle('ebc-num--player', s.toPlayer && !s.heal && !s.crit)
  }
}

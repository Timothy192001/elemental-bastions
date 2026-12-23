/** Hit marks on screen (`ebhc-` CSS): four short strokes that snap out from where the player's blow landed and are gone
 *  in a fifth of a second, so a hit is read without looking away from the fight. White: it landed; gold and wider: a
 *  heavy one; a blue bracket: it was blocked; red: it felled them. Page elements, pooled; hidden with Damage numbers. */
import type { HitTier } from './hit-feel.ts'

export type ConfirmKind = 'light' | 'heavy' | 'block' | 'fell'

export const CONFIRM = {
  pool: 4,
  life: { light: 0.16, heavy: 0.24, block: 0.2, fell: 0.3 } as Record<ConfirmKind, number>,
  /** px from the middle: where the strokes start and how far they fly */
  from: { light: 7, heavy: 10, block: 9, fell: 10 } as Record<ConfirmKind, number>,
  fly: { light: 6, heavy: 12, block: 3, fell: 14 } as Record<ConfirmKind, number>,
} as const

export function confirmKind(tier: HitTier, fell: boolean): ConfirmKind {
  return fell ? 'fell' : tier === 'heavy' || tier === 'finisher' ? 'heavy' : 'light'
}

/** A mark `t` s old: how far out its strokes are (px) and how clearly it shows (0 = over). */
export function confirmAt(kind: ConfirmKind, t: number): { out: number; alpha: number } {
  const u = t / CONFIRM.life[kind]
  if (u < 0 || u >= 1) return { out: 0, alpha: 0 }
  const e = 1 - (1 - u) ** 3
  return { out: CONFIRM.from[kind] + CONFIRM.fly[kind] * e, alpha: u < 0.4 ? 1 : 1 - (u - 0.4) / 0.6 }
}

const CSS = `
.ebhc{position:absolute;left:0;top:0;width:0;height:0;z-index:5;pointer-events:none;display:none;will-change:transform,opacity;color:#fff}
.ebhc i{position:absolute;left:-1.25px;top:0;width:2.5px;height:9px;border-radius:2px;background:currentColor;box-shadow:0 0 3px rgba(0,0,0,.8);transform-origin:50% 0}
.ebhc[data-k=heavy]{color:#ffd76a}.ebhc[data-k=heavy] i{height:13px;width:3px}
.ebhc[data-k=fell]{color:#ff6a4d}.ebhc[data-k=fell] i{height:14px;width:3px}
.ebhc[data-k=block]{color:#a9c8e6}.ebhc[data-k=block] i{height:3px;width:13px;left:-6.5px}
`

interface Mark {
  el: HTMLElement
  lines: HTMLElement[]
  kind: ConfirmKind
  t: number
  x: number
  y: number
  z: number
}

export class HitConfirm {
  private readonly marks: Mark[] = []
  private enabled = true
  private shown = 0

  constructor(parent: HTMLElement) {
    if (!document.getElementById('ebhc-css')) {
      const s = document.createElement('style')
      s.id = 'ebhc-css'
      s.textContent = CSS
      document.head.append(s)
    }
    for (let i = 0; i < CONFIRM.pool; i++) {
      const el = document.createElement('div')
      el.className = 'ebhc'
      el.setAttribute('aria-hidden', 'true')
      el.innerHTML = '<i></i><i></i><i></i><i></i>'
      parent.append(el)
      this.marks.push({ el, lines: [...el.children] as HTMLElement[], kind: 'light', t: 99, x: 0, y: 0, z: 0 })
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (!on) this.clear()
  }

  show(kind: ConfirmKind, x: number, y: number, z: number): void {
    if (!this.enabled) return
    const m = this.marks.reduce((a, b) => (b.t / CONFIRM.life[b.kind] > a.t / CONFIRM.life[a.kind] ? b : a))
    m.kind = kind
    m.t = 0
    m.x = x
    m.y = y
    m.z = z
    m.el.dataset.k = kind
    this.shown++
  }

  /** Every frame on real time; `project` puts a place in the world on the page. */
  update(dt: number, project: (x: number, y: number, z: number) => { sx: number; sy: number; visible: boolean }): void {
    for (const m of this.marks) {
      if (m.t >= CONFIRM.life[m.kind]) {
        if (m.el.style.display !== 'none') m.el.style.display = 'none'
        continue
      }
      const { out, alpha } = confirmAt(m.kind, m.t)
      m.t += dt
      const at = project(m.x, m.y, m.z)
      m.el.style.display = at.visible && alpha > 0 ? 'block' : 'none'
      m.el.style.opacity = alpha.toFixed(2)
      m.el.style.transform = `translate(${at.sx.toFixed(1)}px,${at.sy.toFixed(1)}px)`
      for (let i = 0; i < 4; i++) m.lines[i].style.transform = `rotate(${45 + i * 90}deg) translateY(${out.toFixed(1)}px)`
    }
  }

  clear(): void {
    for (const m of this.marks) {
      m.t = 99
      m.el.style.display = 'none'
    }
  }

  info(): { shown: number; live: number } {
    return { shown: this.shown, live: this.marks.filter((m) => m.t < CONFIRM.life[m.kind]).length }
  }
}

// The move wheel (Tim, 12 Dec): a round icon by the element buttons (phone) or at the bottom right (computer, key V).
// Press it and every move both element buttons can hold opens round the screen; tap one, or slide onto one and let
// go, and that button takes it. On a computer hold V, move the mouse towards a move (or press its number) and let V
// go. The step-by-step Swap (swipes, R / T, the D-pad) works as before. Rules: wheel.ts. CSS prefix `ebu-`.
import { ELEMENTS } from './elements.ts'
import { WHEEL, isCurrent, wheelPick, wheelSpot, type WheelMove } from './wheel.ts'
import type { KitSlot } from './kit.ts'

export interface WheelHost {
  /** can the wheel open now (playing, not paused, alive, no Harmony Storm) */
  ready(): boolean
  moves(): WheelMove[]
  now(): { attack: KitSlot; skill: KitSlot; harmonyI: number; harmonist: boolean }
  pick(m: WheelMove): void
}

const CSS = `
.ebu-btn { position: fixed; z-index: 6; width: 48px; height: 48px; padding: 0; border-radius: 50%;
  border: 2px solid rgba(243, 230, 200, 0.7); background: rgba(20, 17, 14, 0.78); color: #f3e6c8;
  display: none; place-items: center; touch-action: none; cursor: pointer; pointer-events: auto;
  right: max(16px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom)); }
.ebu-btn svg { width: 30px; height: 30px; }
.ebu-btn kbd { position: absolute; right: -4px; bottom: -4px; font: 700 10px/1 "Avenir Next", "Segoe UI", sans-serif;
  background: #e2b84a; color: #14110e; border-radius: 4px; padding: 2px 4px; }
body[data-state='play'] .ebu-btn { display: grid; }
body.ebf-paused .ebu-btn { display: none; }
/* on a touch phone: just left of the element buttons, level with their top row */
body.eb-phone .ebu-btn { right: calc(max(12px, env(safe-area-inset-right)) + 334px); bottom: calc(max(12px, env(safe-area-inset-bottom)) + 66px); }
body.eb-phone.eb-simple .ebu-btn { right: calc(max(12px, env(safe-area-inset-right)) + 216px); bottom: calc(max(12px, env(safe-area-inset-bottom)) + 112px); }
body.eb-phone .ebu-btn kbd { display: none; }
.ebu-wheel { position: fixed; inset: 0; z-index: 17; touch-action: none; pointer-events: auto;
  background: rgba(8, 7, 6, 0.66);
  font-family: "Avenir Next", "Segoe UI", sans-serif; color: #f3e6c8; }
.ebu-wheel[hidden] { display: none; }
.ebu-mid { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); text-align: center;
  font-size: 13px; line-height: 1.35; color: #e7d7b4; pointer-events: none; max-width: 220px; }
.ebu-mid b { display: block; font: 600 20px/1.1 "Iowan Old Style", Georgia, serif; color: var(--ebu-accent, #e2b84a); }
.ebu-item { position: absolute; transform: translate(-50%, -50%); min-width: 92px; max-width: 132px; padding: 7px 10px;
  border-radius: 12px; border: 1px solid rgba(243, 230, 200, 0.35); background: rgba(20, 17, 14, 0.9);
  color: inherit; font: 600 14px/1.15 "Avenir Next", "Segoe UI", sans-serif; text-align: center; cursor: pointer; }
.ebu-item small { display: block; margin-top: 2px; font-size: 10px; font-weight: 500; letter-spacing: 0.04em;
  text-transform: uppercase; color: #bfae8c; }
.ebu-item.skill { border-style: dashed; }
.ebu-item.now { border: 2px solid var(--ebu-el, #e2b84a); box-shadow: inset 0 0 0 2px rgba(0, 0, 0, 0.3); }
.ebu-item.aim { background: var(--ebu-el, #e2b84a); color: #14110e; transform: translate(-50%, -50%) scale(1.08); }
.ebu-item.aim small { color: #2a2218; }
.ebu-item i { font-style: normal; font-size: 10px; opacity: 0.7; margin-right: 4px; }
body.eb-phone .ebu-item i { display: none; }
@media (max-height: 430px) { .ebu-item { min-width: 80px; padding: 5px 8px; font-size: 13px; } .ebu-mid b { font-size: 17px; } }
`

const ICON = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" stroke-width="2"/>
<circle cx="16" cy="16" r="3.2" fill="currentColor"/>${[0, 60, 120, 180, 240, 300]
  .map((a) => `<circle cx="${(16 + Math.sin((a * Math.PI) / 180) * 8.6).toFixed(1)}" cy="${(16 - Math.cos((a * Math.PI) / 180) * 8.6).toFixed(1)}" r="1.9" fill="currentColor"/>`)
  .join('')}</svg>`

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`

export class MoveWheel {
  readonly button: HTMLButtonElement
  private wheel: HTMLDivElement
  private mid: HTMLDivElement
  private items: HTMLButtonElement[] = []
  private moves: WheelMove[] = []
  private aim = -1
  private open = false
  /** how it was opened: a finger or mouse on the icon (`pointerId`), or the V key */
  private by: { kind: 'pointer'; id: number; t: number; moved: boolean } | { kind: 'key'; x: number; y: number } | null = null
  opens = 0
  picks = 0

  constructor(private readonly host: WheelHost) {
    if (!document.getElementById('ebu-css')) {
      const s = document.createElement('style')
      s.id = 'ebu-css'
      s.textContent = CSS
      document.head.append(s)
    }
    this.button = document.createElement('button')
    this.button.type = 'button'
    this.button.id = 'ebu-btn'
    this.button.className = 'ebu-btn'
    this.button.innerHTML = `${ICON}<kbd>V</kbd>`
    this.button.title = 'Move wheel (hold V)'
    this.button.setAttribute('aria-label', 'Move wheel: pick any move')
    this.wheel = document.createElement('div')
    this.wheel.id = 'ebu-wheel'
    this.wheel.className = 'ebu-wheel'
    this.wheel.hidden = true
    this.wheel.setAttribute('role', 'dialog')
    this.wheel.setAttribute('aria-label', 'Move wheel')
    this.mid = document.createElement('div')
    this.mid.className = 'ebu-mid'
    this.wheel.append(this.mid)
    document.body.append(this.button, this.wheel)
    this.bind()
  }

  get isOpen(): boolean {
    return this.open
  }

  private bind(): void {
    const b = this.button
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (this.open) return this.close()
      if (!this.show()) return
      this.by = { kind: 'pointer', id: e.pointerId, t: performance.now(), moved: false }
      // keep following this finger even once it leaves the icon
      this.wheel.setPointerCapture?.(e.pointerId)
    })
    for (const ev of ['click', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'contextmenu']) b.addEventListener(ev, (e) => e.stopPropagation())
    const w = this.wheel
    w.addEventListener('pointermove', (e) => {
      e.stopPropagation()
      if (!this.open) return
      if (this.by?.kind === 'pointer' && e.pointerId === this.by.id) this.by.moved = true
      this.aimAt(e.clientX, e.clientY)
    })
    w.addEventListener('pointerup', (e) => {
      e.stopPropagation()
      if (!this.open) return
      const by = this.by
      // the finger that opened it: slid onto a move and let go picks it; a quick tap leaves the wheel open
      if (by?.kind === 'pointer' && e.pointerId === by.id) {
        const held = (performance.now() - by.t) / 1000 >= WHEEL.hold
        this.by = null
        if (by.moved && held && this.aim >= 0) this.choose(this.aim)
        return
      }
    })
    w.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      if (!this.open || this.by) return
      // a second tap: on a move picks it, anywhere else closes
      const i = this.itemAt(e.target)
      if (i >= 0) this.choose(i)
      else this.close()
    })
    for (const ev of ['click', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'contextmenu', 'wheel']) {
      w.addEventListener(ev, (e) => e.stopPropagation())
    }
    // the computer: hold V, aim with the mouse (the camera holds still), let go; 1-9 pick directly; Esc closes
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !this.open) {
          if (!this.show()) return
          e.preventDefault()
          this.by = { kind: 'key', x: 0, y: 0 }
          return
        }
        if (!this.open) return
        if (e.code === 'KeyV') {
          e.preventDefault()
          e.stopImmediatePropagation()
          return
        }
        const d = /^Digit([1-9])$/.exec(e.code)
        if (d) {
          e.preventDefault()
          e.stopImmediatePropagation()
          const i = Number(d[1]) - 1
          if (i < this.moves.length) this.choose(i)
          return
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopImmediatePropagation()
          this.close()
        }
      },
      true,
    )
    window.addEventListener(
      'keyup',
      (e) => {
        if (e.code !== 'KeyV' || !this.open || this.by?.kind !== 'key') return
        e.preventDefault()
        if (this.aim >= 0) this.choose(this.aim)
        else this.close()
      },
      true,
    )
    window.addEventListener(
      'mousemove',
      (e) => {
        if (!this.open || this.by?.kind !== 'key') return
        e.stopImmediatePropagation() // the camera does not turn while aiming
        const by = this.by
        if (document.pointerLockElement) {
          const r = WHEEL.mouseReach
          by.x = Math.max(-r, Math.min(r, by.x + e.movementX))
          by.y = Math.max(-r, Math.min(r, by.y + e.movementY))
          const { rx, ry } = this.size()
          this.aimAt(innerWidth / 2 + (by.x / r) * rx, innerHeight / 2 + (by.y / r) * ry)
        } else this.aimAt(e.clientX, e.clientY)
      },
      true,
    )
  }

  private size(): { rx: number; ry: number } {
    const s = Math.min(innerWidth, innerHeight)
    // clear of the top row (settings, help, pause) and the screen's edges
    return { rx: Math.min(innerWidth / 2 - 76, s * WHEEL.rx), ry: Math.min(innerHeight / 2 - 72, s * WHEEL.ry) }
  }

  /** Open the wheel with the moves as they are now. False when it cannot open. */
  private show(): boolean {
    if (!this.host.ready()) return false
    this.moves = this.host.moves()
    const now = this.host.now()
    const { rx, ry } = this.size()
    const n = this.moves.length
    for (const it of this.items) it.remove()
    this.items = this.moves.map((m, i) => {
      const s = wheelSpot(i, n, rx, ry)
      const it = document.createElement('button')
      it.type = 'button'
      it.className = `ebu-item ${m.button}`
      it.classList.toggle('now', isCurrent(m, now.attack, now.skill, now.harmonyI, now.harmonist))
      it.style.left = `calc(50% + ${s.x.toFixed(0)}px)`
      it.style.top = `calc(50% + ${s.y.toFixed(0)}px)`
      it.style.setProperty('--ebu-el', hex(ELEMENTS[m.el].accent))
      it.dataset.i = String(i)
      it.innerHTML = `<i>${i + 1}</i>${m.name}<small>${m.button === 'attack' ? 'Attack button' : 'Skill button'}</small>`
      this.wheel.append(it)
      return it
    })
    this.mid.innerHTML = `<b>Pick a move</b>${matchMedia('(pointer: coarse)').matches ? 'Tap one, or slide onto it and let go. Tap here to close.' : 'Move the mouse to one and let go of V, or press its number.'}`
    this.wheel.style.setProperty('--ebu-accent', hex(ELEMENTS[this.moves[0]?.el ?? 'earth'].accent))
    this.aim = -1
    this.wheel.hidden = false
    this.open = true
    this.opens++
    return true
  }

  private aimAt(x: number, y: number): void {
    const { rx, ry } = this.size()
    const i = wheelPick(x - innerWidth / 2, y - innerHeight / 2, this.moves.length, rx, ry)
    if (i === this.aim) return
    this.aim = i
    this.items.forEach((it, k) => it.classList.toggle('aim', k === i))
  }

  private itemAt(t: EventTarget | null): number {
    const it = (t as HTMLElement | null)?.closest?.('.ebu-item') as HTMLElement | null
    return it ? Number(it.dataset.i) : -1
  }

  private choose(i: number): void {
    const m = this.moves[i]
    this.close()
    if (!m || !this.host.ready()) return
    this.host.pick(m)
    this.picks++
  }

  close(): void {
    if (!this.open) return
    this.open = false
    this.by = null
    this.aim = -1
    this.wheel.hidden = true
  }

  info(): { open: boolean; opens: number; picks: number; moves: string[] } {
    return { open: this.open, opens: this.opens, picks: this.picks, moves: this.moves.map((m) => m.name) }
  }
}

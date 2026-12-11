// The move wheel (Tim, 11 Dec: "keep where you can shuffle through but also have a little icon somewhere that
// when you hold there is a wheel full of moves so that way you can just tap and switch"). A round icon by the
// buttons (and the B key) opens a ring of every move: attacks on the top half, skills on the bottom half. Tap a
// move (or slide onto it and let go) and it goes on its button. The match keeps running, slowed, while it is open.
// CSS prefix `ebw2-`. DOM only: the game gives the moves and takes the pick.

export interface WheelMove {
  /** which element button it goes on */
  button: 'attack' | 'skill'
  /** an id the game understands (a kit slot, or a Harmonist move index) */
  id: string
  name: string
  /** on its button now */
  on: boolean
}

export interface MoveWheelOptions {
  moves: () => WheelMove[]
  pick: (m: WheelMove) => void
  /** told when the wheel opens and closes (the game slows time and drops pointer lock) */
  onOpen: (open: boolean) => void
  /** may the wheel open now (in a match, not paused) */
  allowed: () => boolean
}

const CSS = `
.ebw2-icon {
  position: fixed;
  z-index: 7;
  right: max(14px, env(safe-area-inset-right));
  bottom: calc(max(12px, env(safe-area-inset-bottom)) + 188px);
  width: 54px; height: 54px; border-radius: 50%;
  display: none; place-items: center; padding: 0;
  background: rgba(20, 17, 14, 0.78); border: 2px solid #e2b84a; color: #f3e6c8;
  font: 700 11px/1.05 "Avenir Next", "Segoe UI", sans-serif; text-align: center;
  touch-action: none; cursor: pointer; user-select: none; -webkit-user-select: none;
}
.ebw2-icon svg { width: 26px; height: 26px; display: block; margin: 0 auto 1px; }
body[data-state='play'] .ebw2-icon { display: grid; }
body.ebf-paused .ebw2-icon { display: none; }
body.eb-simple .ebw2-icon { bottom: calc(max(12px, env(safe-area-inset-bottom)) + 182px); }
@media (pointer: fine) { .ebw2-icon { bottom: max(120px, calc(env(safe-area-inset-bottom) + 120px)); } }
.ebw2-wrap {
  position: fixed; inset: 0; z-index: 17; display: grid; place-items: center;
  background: radial-gradient(circle, rgba(8, 7, 6, 0.55), rgba(8, 7, 6, 0.25));
  touch-action: none; user-select: none; -webkit-user-select: none;
}
.ebw2-ring { position: relative; width: min(78vmin, 420px); height: min(78vmin, 420px); }
.ebw2-mid {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: 34%; height: 34%; border-radius: 50%; display: grid; place-items: center; text-align: center;
  background: rgba(20, 17, 14, 0.9); border: 1px solid rgba(243, 230, 200, 0.4); color: #f3e6c8;
  font: 600 12px/1.25 "Avenir Next", "Segoe UI", sans-serif; padding: 8px;
}
.ebw2-mid b { display: block; color: #e2b84a; font: 600 15px/1.1 "Iowan Old Style", Georgia, serif; margin-bottom: 3px; }
.ebw2-opt {
  position: absolute; transform: translate(-50%, -50%);
  min-width: 86px; max-width: 120px; padding: 8px 8px; border-radius: 12px;
  background: rgba(20, 17, 14, 0.92); color: #f3e6c8; border: 1px solid rgba(243, 230, 200, 0.45);
  font: 600 13px/1.1 "Avenir Next", "Segoe UI", sans-serif; text-align: center; cursor: pointer;
}
.ebw2-opt small { display: block; font-size: 10px; font-weight: 500; opacity: 0.7; margin-top: 2px; }
.ebw2-opt.attack { border-color: rgba(243, 230, 200, 0.7); }
.ebw2-opt.skill { border-color: rgba(159, 211, 232, 0.8); }
.ebw2-opt.on { background: rgba(226, 184, 74, 0.28); border-color: #e2b84a; box-shadow: 0 0 0 2px rgba(226, 184, 74, 0.45); }
.ebw2-opt.hot { background: rgba(226, 184, 74, 0.55); color: #fff; transform: translate(-50%, -50%) scale(1.08); }
.ebw2-tag { position: absolute; left: 50%; transform: translateX(-50%); font: 700 10px/1 "Avenir Next", sans-serif; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(243, 230, 200, 0.7); }
`

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M3 12h6M15 12h6"/></svg>Moves'

/** Where each move sits: attacks spread over the top half, skills over the bottom half (angles from up, clockwise). */
export function wheelSpots(attacks: number, skills: number): { attack: number[]; skill: number[] } {
  const spread = (n: number, from: number, to: number) => Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 0.5)) / n)
  return { attack: spread(attacks, -90, 90), skill: spread(skills, 270, 90) }
}

export class MoveWheel {
  private icon: HTMLButtonElement
  private wrap: HTMLDivElement | null = null
  private opts: { el: HTMLButtonElement; m: WheelMove; x: number; y: number }[] = []
  private hot = -1
  private slid = false
  /** keyboard: the key is held; the wheel follows the mouse's moves (pointer lock) */
  private keyAim = { x: 0, y: 0 }

  constructor(private readonly o: MoveWheelOptions) {
    if (!document.getElementById('ebw2-css')) {
      const st = document.createElement('style')
      st.id = 'ebw2-css'
      st.textContent = CSS
      document.head.append(st)
    }
    this.icon = document.createElement('button')
    this.icon.type = 'button'
    this.icon.className = 'ebw2-icon'
    this.icon.setAttribute('aria-label', 'Move wheel: hold to pick a move')
    this.icon.title = 'Hold for the move wheel (B)'
    this.icon.innerHTML = ICON
    document.body.append(this.icon)
    // hold the icon (or tap it): the wheel opens; slide onto a move and let go, or tap a move
    this.icon.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (!this.o.allowed()) return
      this.slid = false
      this.open()
      try {
        this.icon.releasePointerCapture(e.pointerId)
      } catch {
        // nothing captured
      }
    })
    document.addEventListener('keydown', this.onKey, true)
    document.addEventListener('keyup', this.onKeyUp, true)
  }

  get isOpen(): boolean {
    return !!this.wrap
  }

  open(): void {
    if (this.wrap) return
    const moves = this.o.moves()
    if (!moves.length) return
    const wrap = document.createElement('div')
    wrap.className = 'ebw2-wrap'
    wrap.setAttribute('role', 'dialog')
    wrap.setAttribute('aria-label', 'Pick a move')
    const ring = document.createElement('div')
    ring.className = 'ebw2-ring'
    const mid = document.createElement('div')
    mid.className = 'ebw2-mid'
    mid.innerHTML = '<span><b>Moves</b>Tap one to put it on its button</span>'
    ring.append(mid)
    const tagA = document.createElement('div')
    tagA.className = 'ebw2-tag'
    tagA.style.top = '-18px'
    tagA.textContent = 'Attack button'
    const tagS = document.createElement('div')
    tagS.className = 'ebw2-tag'
    tagS.style.bottom = '-18px'
    tagS.textContent = 'Skill button'
    ring.append(tagA, tagS)
    const atk = moves.filter((m) => m.button === 'attack')
    const sk = moves.filter((m) => m.button === 'skill')
    const spots = wheelSpots(atk.length, sk.length)
    this.opts = []
    const place = (list: WheelMove[], angles: number[]) =>
      list.forEach((m, i) => {
        const a = (angles[i] * Math.PI) / 180
        const x = 50 + Math.sin(a) * 40
        const y = 50 - Math.cos(a) * 40
        const b = document.createElement('button')
        b.type = 'button'
        b.className = `ebw2-opt ${m.button}${m.on ? ' on' : ''}`
        b.style.left = `${x}%`
        b.style.top = `${y}%`
        b.innerHTML = `${m.name}<small>${m.on ? 'on its button' : m.button === 'attack' ? 'attack' : 'skill'}</small>`
        b.addEventListener('click', (e) => {
          e.stopPropagation()
          this.choose(m)
        })
        ring.append(b)
        this.opts.push({ el: b, m, x: Math.sin(a), y: -Math.cos(a) })
      })
    place(atk, spots.attack)
    place(sk, spots.skill)
    wrap.append(ring)
    // a tap outside the moves closes it; a finger sliding from the icon picks what it lets go on
    wrap.addEventListener('pointerdown', (e) => {
      if (e.target === wrap || e.target === ring) this.close()
    })
    const slide = (e: PointerEvent) => {
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ebw2-opt')
      const k = this.opts.findIndex((o) => o.el === hit)
      if (k >= 0) this.slid = true
      this.setHot(k)
    }
    const lift = (e: PointerEvent) => {
      if (!this.wrap) return
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ebw2-opt')
      const k = this.opts.findIndex((o) => o.el === hit)
      // a quick tap on the icon leaves the wheel open for a tap on a move
      if (k >= 0 && this.slid) this.choose(this.opts[k].m)
    }
    window.addEventListener('pointermove', slide)
    window.addEventListener('pointerup', lift)
    ;(wrap as HTMLDivElement & { off?: () => void }).off = () => {
      window.removeEventListener('pointermove', slide)
      window.removeEventListener('pointerup', lift)
    }
    for (const t of ['touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'wheel']) wrap.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
    document.body.append(wrap)
    this.wrap = wrap
    this.hot = -1
    this.keyAim = { x: 0, y: 0 }
    this.o.onOpen(true)
  }

  close(): void {
    if (!this.wrap) return
    ;(this.wrap as HTMLDivElement & { off?: () => void }).off?.()
    this.wrap.remove()
    this.wrap = null
    this.opts = []
    this.o.onOpen(false)
  }

  private choose(m: WheelMove): void {
    this.o.pick(m)
    this.close()
  }

  private setHot(k: number): void {
    if (k === this.hot) return
    if (this.hot >= 0) this.opts[this.hot]?.el.classList.remove('hot')
    this.hot = k
    if (k >= 0) this.opts[k]?.el.classList.add('hot')
  }

  /** Mouse moves while the key holds the wheel (pointer lock): aim at the move in that direction. */
  aim(dx: number, dy: number): void {
    if (!this.wrap) return
    this.keyAim.x = Math.max(-200, Math.min(200, this.keyAim.x + dx))
    this.keyAim.y = Math.max(-200, Math.min(200, this.keyAim.y + dy))
    const len = Math.hypot(this.keyAim.x, this.keyAim.y)
    if (len < 30) return this.setHot(-1)
    let best = -1
    let bestDot = -2
    this.opts.forEach((o, i) => {
      const d = (o.x * this.keyAim.x + o.y * this.keyAim.y) / len
      if (d > bestDot) {
        bestDot = d
        best = i
      }
    })
    this.setHot(best)
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.code === 'KeyB' && !e.repeat && !this.wrap && this.o.allowed()) {
      this.open()
      e.preventDefault()
    } else if (this.wrap && e.code === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      this.close()
    }
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code !== 'KeyB' || !this.wrap) return
    // let go of B on a move picks it; with nothing aimed the wheel stays open for a click
    if (this.hot >= 0) this.choose(this.opts[this.hot].m)
  }
}

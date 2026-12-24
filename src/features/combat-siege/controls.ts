// The five things this feature lets the player do, as keys and as a small row of buttons (`ebsx-` CSS) that shows only what
// means something now. The keys are ones neither a match nor the raid uses (raid: Q E R F G B V N 1-5 Space M).
import type { Act } from './types.ts'

export const ACT_KEYS: Readonly<Record<Act, { code: string; label: string; name: string }>> = {
  surge: { code: 'KeyU', label: 'U', name: 'Surge' },
  strike: { code: 'KeyJ', label: 'J', name: 'Strike' },
  guard: { code: 'KeyK', label: 'K', name: 'Guard' },
  flip: { code: 'KeyC', label: 'C', name: 'Flip' },
  trap: { code: 'KeyT', label: 'T', name: 'Lay a trap' },
}
/** In the row, left to right. The surge has a gauge of its own. */
const ROW: readonly Act[] = ['trap', 'flip', 'guard', 'strike']
const SAY = 4.5

const CSS = `
.ebsx-row{position:absolute;z-index:6;right:calc(max(12px,env(safe-area-inset-right)));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 68px);display:flex;gap:8px;pointer-events:none}
.ebsx-row button{pointer-events:auto;min-width:64px;min-height:48px;padding:4px 10px;border-radius:14px;border:1px solid rgba(243,230,200,.45);background:rgba(15,17,21,.86);color:#f3e6c8;
  font:600 13px/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebsx-row button[hidden]{display:none}
.ebsx-row button.on{background:#5b4520}
.ebsx-row kbd{display:block;font:inherit;font-size:11px;color:#d8c9a6}
.ebsx-say{position:absolute;z-index:6;left:50%;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 146px);transform:translateX(-50%);max-width:min(420px,56%);margin:0;padding:7px 14px;border-radius:12px;
  background:rgba(14,12,10,.8);color:#f3e6c8;font:500 14px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;pointer-events:none;opacity:0;transition:opacity .3s}
.ebsx-say.on{opacity:1}
@media (pointer:coarse){.ebsx-row kbd{display:none}}
@media (max-height:480px){.ebsx-row button{min-width:58px;font-size:12px;padding:4px 7px}.ebsx-row{gap:6px;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 58px)}.ebsx-say{font-size:12.5px;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 118px)}}
@media (prefers-reduced-motion:reduce){.ebsx-say{transition:none}}
`

const typing = (t: EventTarget | null): boolean => {
  const tag = (t as HTMLElement | null)?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

export class Controls {
  private readonly down = new Set<Act>()
  private readonly fresh = new Set<Act>()
  private readonly open = new Set<Act>()
  private readonly acts: ReadonlySet<Act>
  private readonly root: HTMLElement | null = null
  private readonly note: HTMLElement | null = null
  private readonly buttons = new Map<Act, HTMLButtonElement>()
  private left = 0
  private readonly live: () => boolean

  /** `acts`: the ones this fight has at all. `live`: false while a press means nothing (a pause). */
  constructor(hud: HTMLElement | null, acts: readonly Act[], live: () => boolean) {
    this.acts = new Set(acts)
    this.live = live
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('keydown', this.onKey, true)
      window.addEventListener('keyup', this.onUp, true)
      window.addEventListener('blur', this.letGo)
    }
    if (!hud) return
    if (!document.getElementById('ebsx-css')) {
      const style = document.createElement('style')
      style.id = 'ebsx-css'
      style.textContent = CSS
      document.head.append(style)
    }
    this.note = document.createElement('p')
    this.note.className = 'ebsx-say'
    this.note.setAttribute('role', 'status')
    hud.append(this.note)
    const row = ROW.filter((a) => this.acts.has(a))
    if (!row.length) return
    this.root = document.createElement('div')
    this.root.className = 'ebsx-row'
    for (const act of row) {
      const b = document.createElement('button')
      b.type = 'button'
      b.hidden = true
      b.setAttribute('data-act', act)
      b.innerHTML = `${ACT_KEYS[act].name}<kbd>${ACT_KEYS[act].label}</kbd>`
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        e.stopPropagation()
        // (sliding off a held Guard lets go of it, wherever the finger ends)
        b.setPointerCapture?.(e.pointerId)
        this.press(act)
        b.classList.add('on')
      })
      const up = (): void => {
        this.down.delete(act)
        b.classList.remove('on')
      }
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(type, up)
      // a keyboard's or a switch's press: the pointer's own has been taken already
      b.addEventListener('click', (e) => {
        if (e.detail === 0) this.tap(act)
      })
      this.buttons.set(act, b)
      this.root.append(b)
    }
    hud.append(this.root)
  }

  private press(act: Act): void {
    if (!this.live()) return
    if (!this.down.has(act)) this.fresh.add(act)
    this.down.add(act)
  }

  /** Pressed and let go of. */
  tap(act: Act): void {
    if (this.live()) this.fresh.add(act)
  }

  /** Held from now on, or let go. */
  hold(act: Act, on: boolean): void {
    if (on) this.press(act)
    else this.down.delete(act)
  }

  private actOf(e: KeyboardEvent): Act | null {
    for (const act of this.acts) if (ACT_KEYS[act].code === e.code) return act
    return null
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    const act = this.actOf(e)
    if (!act || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
    this.press(act)
  }

  private readonly onUp = (e: KeyboardEvent): void => {
    const act = this.actOf(e)
    if (act) this.down.delete(act)
  }

  private readonly letGo = (): void => {
    this.down.clear()
    this.fresh.clear()
  }

  pressed(act: Act): boolean {
    return this.fresh.has(act)
  }

  holding(act: Act): boolean {
    return this.down.has(act)
  }

  offer(act: Act, on: boolean): void {
    if (on === this.open.has(act)) return
    if (on) this.open.add(act)
    else {
      this.open.delete(act)
      this.down.delete(act)
    }
    const b = this.buttons.get(act)
    if (b) b.hidden = !on
  }

  say(text: string): void {
    if (!this.note) return
    this.note.textContent = text
    this.note.classList.add('on')
    this.left = SAY
  }

  /** At the end of a tick: its presses have been read. */
  update(dt: number): void {
    this.fresh.clear()
    if (this.left > 0 && (this.left -= dt) <= 0) this.note?.classList.remove('on')
  }

  dispose(): void {
    if (typeof window !== 'undefined' && window.removeEventListener) {
      window.removeEventListener('keydown', this.onKey, true)
      window.removeEventListener('keyup', this.onUp, true)
      window.removeEventListener('blur', this.letGo)
    }
    this.root?.remove()
    this.note?.remove()
    this.buttons.clear()
    this.letGo()
  }
}

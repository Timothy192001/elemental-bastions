// The hands in the hub: the base walker's own controls (WASD or arrows, Shift, a thumb on the left, drag to look, both
// sticks of a controller) with what the city needs on top: Jump (Space, the round button, A), Use (E, a tap, X or Y),
// Close (Esc, B), and a joystick to be seen under the thumb.
import { BUTTON, PAD_NAMES, isDown, padStyle } from '../../../game/gamepad.ts'
import { HANDS, WalkerControls } from '../../walker/index.ts'

export type HubDevice = 'keys' | 'touch' | 'pad'

export interface HubHands {
  moveX: number
  moveY: number
  sprint: boolean
  lookX: number
  lookY: number
  wheel: number
  jump: boolean
  use: boolean
  close: boolean
  /** a controller's way through an open panel: one up or down, and choose */
  step: -1 | 0 | 1
  choose: boolean
}

const CSS = `
.ebwh-stick { position: absolute; width: 116px; height: 116px; margin: -58px 0 0 -58px; border-radius: 50%; pointer-events: none;
  border: 1.5px solid rgba(255, 255, 255, 0.34); background: rgba(12, 15, 22, 0.24); opacity: 0; transition: opacity 0.18s; z-index: 3; }
.ebwh-stick[data-on] { opacity: 1; }
.ebwh-stick i { position: absolute; left: 50%; top: 50%; width: 50px; height: 50px; margin: -25px 0 0 -25px; border-radius: 50%;
  background: rgba(255, 255, 255, 0.5); box-shadow: 0 1px 8px rgba(0, 0, 0, 0.35); }
.ebwh-jump { position: absolute; right: calc(26px + env(safe-area-inset-right, 0px)); bottom: calc(30px + env(safe-area-inset-bottom, 0px));
  width: 72px; height: 72px; border-radius: 50%; border: 1.5px solid rgba(255, 255, 255, 0.4); background: rgba(12, 15, 22, 0.42);
  color: #fff; font: 600 14px/1 system-ui, sans-serif; touch-action: none; user-select: none; -webkit-user-select: none; z-index: 3; }
.ebwh-jump:active { background: rgba(255, 255, 255, 0.26); }
.ebwh-jump[hidden] { display: none; }
`

export class HubControls {
  /** what was used last: the prompt names its button */
  device: HubDevice
  /** a panel is open: A chooses in it, B and Esc close it, and Jump rests */
  panel = false
  private readonly el: HTMLElement
  private readonly walk: WalkerControls
  private readonly style = document.createElement('style')
  private readonly stick = document.createElement('div')
  private readonly knob = document.createElement('i')
  private readonly jumpButton = document.createElement('button')
  private on = true
  private jump = false
  private use = false
  private shut = false
  private thumb = -1
  private from = [0, 0]
  private readonly held = new Set<number>()
  private padId = ''

  constructor(el: HTMLElement, captureMouse: boolean) {
    this.el = el
    this.walk = new WalkerControls(el, { captureMouse })
    this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
    this.style.textContent = CSS
    document.head.append(this.style)
    this.stick.className = 'ebwh-stick'
    this.stick.append(this.knob)
    this.jumpButton.type = 'button'
    this.jumpButton.className = 'ebwh-jump'
    this.jumpButton.textContent = 'Jump'
    this.jumpButton.tabIndex = -1
    this.jumpButton.addEventListener('pointerdown', this.jumpDown)
    el.append(this.stick, this.jumpButton)
    el.addEventListener('pointerdown', this.down)
    el.addEventListener('pointermove', this.move)
    el.addEventListener('pointerup', this.up)
    el.addEventListener('pointercancel', this.up)
    window.addEventListener('keydown', this.key, true)
    this.show()
  }

  dispose(): void {
    this.walk.dispose()
    this.el.removeEventListener('pointerdown', this.down)
    this.el.removeEventListener('pointermove', this.move)
    this.el.removeEventListener('pointerup', this.up)
    this.el.removeEventListener('pointercancel', this.up)
    window.removeEventListener('keydown', this.key, true)
    this.stick.remove()
    this.jumpButton.remove()
    this.style.remove()
  }

  /** Off while the host shows a screen of its own: nothing is read, no key is held back. */
  enable(on: boolean): void {
    this.on = on
    this.walk.enable(on)
    this.jump = this.use = this.shut = false
    this.thumb = -1
    this.show()
  }

  /** The name of the button that uses a prompt. */
  get useName(): string {
    if (this.device === 'touch') return 'Tap'
    return this.device === 'pad' ? PAD_NAMES[padStyle(this.padId)].x : 'E'
  }

  /** What the hands did since the last call. */
  read(dt: number): HubHands {
    const w = this.walk.read(dt)
    const pad = this.pads()
    const out: HubHands = {
      moveX: w.moveX, moveY: w.moveY, sprint: w.sprint, lookX: w.lookX, lookY: w.lookY, wheel: w.wheel,
      jump: this.jump, use: this.use, close: this.shut, step: 0, choose: false,
    }
    this.jump = this.use = this.shut = false
    if (this.on && pad.size) {
      if (pad.has(BUTTON.x) || pad.has(BUTTON.y)) out.use = true
      if (this.panel) {
        out.choose = pad.has(BUTTON.a)
        out.close ||= pad.has(BUTTON.b)
        out.step = pad.has(BUTTON.up) ? -1 : pad.has(BUTTON.down) ? 1 : 0
      } else out.jump ||= pad.has(BUTTON.a)
    }
    if (this.panel) out.jump = false
    this.show()
    return out
  }

  /** The controller's buttons that went down since the last frame. */
  private pads(): Set<number> {
    const edges = new Set<number>()
    const list = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : []
    const pad = [...list].find((p) => p?.connected && p.mapping === 'standard')
    if (!pad) return edges
    for (const i of [BUTTON.a, BUTTON.b, BUTTON.x, BUTTON.y, BUTTON.up, BUTTON.down]) {
      const on = isDown(pad.buttons[i], i)
      if (on && !this.held.has(i)) edges.add(i)
      if (on) this.held.add(i)
      else this.held.delete(i)
    }
    if (edges.size || Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) > 0.5) {
      this.device = 'pad'
      this.padId = pad.id
    }
    return edges
  }

  private show(): void {
    // (under an open panel the thumb would miss it anyway)
    this.jumpButton.hidden = !this.on || this.device !== 'touch' || this.panel
    this.stick.toggleAttribute('data-on', this.on && this.thumb >= 0)
  }

  private jumpDown = (e: PointerEvent): void => {
    e.preventDefault()
    if (this.on) this.jump = true
  }

  private down = (e: PointerEvent): void => {
    if (!this.on) return
    this.device = e.pointerType === 'mouse' ? 'keys' : 'touch'
    if (e.pointerType === 'mouse' || this.thumb >= 0) return
    if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea')) return
    const r = this.el.getBoundingClientRect()
    if (e.clientX - r.left >= r.width * HANDS.walkSide) return
    this.thumb = e.pointerId
    this.from = [e.clientX, e.clientY]
    this.stick.style.left = `${e.clientX - r.left}px`
    this.stick.style.top = `${e.clientY - r.top}px`
    this.knob.style.transform = ''
    this.show()
  }

  private move = (e: PointerEvent): void => {
    if (e.pointerId !== this.thumb) return
    const dx = e.clientX - this.from[0]
    const dy = e.clientY - this.from[1]
    const k = Math.min(1, 44 / Math.max(1, Math.hypot(dx, dy)))
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`
  }

  private up = (e: PointerEvent): void => {
    if (e.pointerId === this.thumb) this.thumb = -1
    this.show()
  }

  private key = (e: KeyboardEvent): void => {
    if (!this.on || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'Escape') {
      // ours only while there is something of ours to close: else it is the host's pause
      if (!this.panel) return
      e.preventDefault()
      e.stopImmediatePropagation()
      this.shut = true
      return
    }
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
    this.device = 'keys'
    // (a button in focus keeps its own Space and Enter)
    const button = e.target instanceof HTMLElement && e.target.closest('button, a') !== null
    if (e.code === 'Space' && !button) {
      e.preventDefault()
      this.jump = true
    }
    if (e.code === 'KeyE' || (e.code === 'Enter' && !button)) this.use = true
  }
}

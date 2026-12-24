// The hands in the city, whatever they hold: thumbs (mobileCityPad.ts), keys and mouse (the base walker's own reader), a
// controller, and the buttons for what can be done here (interactButtonHud.ts). `read(dt)` once a frame.
//
// It has everything the walkable hub (EB OV-31) asks of its `HubControls`, so it can stand in for them, and its hands are
// a `WalkerInput`, a `HubInput` and a `RampartInput` at once.
import { BUTTON, PAD_NAMES, isDown, padStyle } from '../../../game/gamepad.ts'
import { WalkerControls } from '../../walker/index.ts'
import { type CityAction, type CityContext, type CityDevice, cityButtons, mainButton, noContext } from './cityContext.ts'
import { InteractButtonHud, type KeyNames } from './interactButtonHud.ts'
import { MobileCityPad } from './mobileCityPad.ts'
import { CITY_PAD } from './padRules.ts'

export interface CityHands {
  moveX: number
  moveY: number
  sprint: boolean
  /** px of look (right, down) and of wheel since the last frame */
  lookX: number
  lookY: number
  wheel: number
  jump: boolean
  /** E, the main button, X or Y: do what there is to do here (`interact` is the same, by the base walker's name) */
  use: boolean
  interact: boolean
  close: boolean
  /** a controller's way through an open panel */
  step: -1 | 0 | 1
  choose: boolean
  /** what was pressed, in order. `fire` comes again and again while it is held, each time the cannon is loaded. */
  actions: CityAction[]
}

export interface CityControlOptions {
  /** the positioned element over the picture; make the controls before anything else listens on it */
  element: HTMLElement
  /** a click captures the mouse */
  captureMouse?: boolean
  /** hide the wall's own Orders button and cannon prompt inside `element` (default: yes) */
  replaceHud?: boolean
}

const KEYS: KeyNames = { interact: 'E', climb: 'E', cannon: 'E', leave: 'E', fire: 'Space', orders: 'Q' }
const PAD_BUTTONS = [BUTTON.a, BUTTON.b, BUTTON.x, BUTTON.y, BUTTON.rt, BUTTON.up, BUTTON.down]

export class CityControls {
  device: CityDevice
  /** the hub sets it while a panel is open (as `context.panel`) */
  panel = false
  private readonly el: HTMLElement
  private readonly pad: MobileCityPad
  private readonly walk: WalkerControls
  private readonly hud: InteractButtonHud
  private ctx: CityContext = noContext()
  private on = true
  private actions: CityAction[] = []
  private jump = false
  private use = false
  private shut = false
  /** who holds Fire, and how long ago it was last pressed (s) */
  private readonly firing = new Set<string>()
  private since = Infinity
  private readonly held = new Set<number>()
  private padId = ''
  /** a mouse button that may yet turn out to be a click */
  private click: { id: number; way: number } | null = null

  constructor(o: CityControlOptions) {
    this.el = o.element
    this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
    this.el.toggleAttribute('data-ebcp-replace', o.replaceHud ?? true)
    // (first of all: the touches it takes must not reach the walker's own thumb reader)
    this.pad = new MobileCityPad(this.el, () => (this.device = 'touch'))
    this.walk = new WalkerControls(this.el, { captureMouse: o.captureMouse ?? false })
    this.hud = new InteractButtonHud(this.el, { press: this.press, release: (a) => a === 'fire' && this.firing.delete('button'), look: (dx, dy) => this.pad.look(dx, dy) })
    this.el.addEventListener('pointerdown', this.mouseDown)
    this.el.addEventListener('pointermove', this.mouseMove)
    this.el.addEventListener('pointerup', this.mouseUp)
    window.addEventListener('keydown', this.keyDown, true)
    window.addEventListener('keyup', this.keyUp, true)
    window.addEventListener('blur', this.lost)
    this.draw()
  }

  dispose(): void {
    this.el.removeAttribute('data-ebcp-replace')
    this.el.removeEventListener('pointerdown', this.mouseDown)
    this.el.removeEventListener('pointermove', this.mouseMove)
    this.el.removeEventListener('pointerup', this.mouseUp)
    window.removeEventListener('keydown', this.keyDown, true)
    window.removeEventListener('keyup', this.keyUp, true)
    window.removeEventListener('blur', this.lost)
    this.hud.dispose()
    this.walk.dispose()
    this.pad.dispose()
  }

  /** Off while the host shows a screen of its own: nothing is read, nothing is drawn, no key is held back. */
  enable(on: boolean): void {
    this.on = on
    this.walk.enable(on)
    this.pad.enable(on)
    this.lost()
    this.draw()
  }

  /** Once a frame, after the player moved: what there is to do where they stand. */
  context(c: CityContext): void {
    this.ctx = c
    // (a held Space or finger was meant for that cannon only)
    if (c.cannon?.state !== 'mine') this.dropFire()
    this.draw()
  }

  /** px of look from a finger on a button of the host's (the wall's throws: `onLook`). */
  look(dx: number, dy: number): void {
    this.pad.look(dx, dy)
  }

  /** The name of the button that uses a prompt. */
  get useName(): string {
    if (this.device === 'touch') return 'Tap'
    return this.device === 'pad' ? PAD_NAMES[padStyle(this.padId)].x : 'E'
  }

  /** What the hands did since the last call. */
  read(dt: number): CityHands {
    const w = this.walk.read(dt)
    const t = this.pad.read()
    const c = this.now
    const edges = this.controller()
    const out: CityHands = {
      moveX: w.moveX + t.moveX, moveY: w.moveY + t.moveY, sprint: w.sprint || t.sprint,
      lookX: w.lookX + t.lookX, lookY: w.lookY + t.lookY, wheel: w.wheel,
      jump: false, use: false, interact: false, close: false, step: 0, choose: false, actions: this.actions,
    }
    if (this.on && edges.size) {
      if (edges.has(BUTTON.x) || edges.has(BUTTON.y)) this.useHere()
      if (c.panel) {
        out.choose = edges.has(BUTTON.a)
        this.shut ||= edges.has(BUTTON.b)
        out.step = edges.has(BUTTON.up) ? -1 : edges.has(BUTTON.down) ? 1 : 0
      } else {
        if (edges.has(BUTTON.a) || edges.has(BUTTON.rt)) {
          if (this.mine) this.pullFire('pad')
          else if (edges.has(BUTTON.a)) this.jump = true
        }
        if (edges.has(BUTTON.b) && this.mine) this.useHere()
      }
    }
    if (!this.held.has(BUTTON.a) && !this.held.has(BUTTON.rt)) this.firing.delete('pad')
    this.since += dt
    if (this.mine && !c.panel && c.cannon!.load <= 0 && (this.firing.size || this.since < CITY_PAD.buffer)) {
      this.since = Infinity
      out.actions.push('fire')
    }
    out.jump = this.jump && !c.panel && !this.mine
    out.use = out.interact = this.use
    out.close = this.shut
    this.actions = []
    this.jump = this.use = this.shut = false
    this.draw()
    return out
  }

  private get now(): CityContext {
    return this.panel && !this.ctx.panel ? { ...this.ctx, panel: true } : this.ctx
  }

  private get mine(): boolean {
    return this.ctx.cannon?.state === 'mine'
  }

  private draw(): void {
    const c = this.now
    const names = PAD_NAMES[padStyle(this.padId)]
    const keys = this.device === 'pad' ? { interact: names.x, climb: names.x, cannon: names.x, leave: names.b, fire: names.rt } : KEYS
    this.hud.show(this.on ? cityButtons(c, this.device) : [], this.device, keys, !this.on)
    this.pad.show(this.on && this.device === 'touch' && !c.panel)
  }

  private press = (a: CityAction): void => {
    if (!this.on) return
    if (a === 'jump') this.jump = true
    else if (a === 'fire') this.pullFire('button')
    else if (a === 'orders') this.actions.push(a)
    else {
      this.actions.push(a)
      this.use = true
    }
  }

  private useHere(): void {
    const b = mainButton(this.now)
    if (b) this.press(b.action)
    // (the host may know of something that nobody told us about)
    else this.use = true
  }

  private pullFire(by: string): void {
    this.firing.add(by)
    this.since = 0
  }

  private dropFire(): void {
    this.firing.clear()
    this.since = Infinity
  }

  private lost = (): void => {
    this.dropFire()
    this.hud.letGo()
    this.click = null
    this.actions = []
    this.jump = this.use = this.shut = false
  }

  /** The controller's buttons that went down since the last frame. */
  private controller(): Set<number> {
    const edges = new Set<number>()
    const list = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : []
    const pad = [...list].find((p) => p?.connected && p.mapping === 'standard')
    if (!pad) {
      this.held.clear()
      return edges
    }
    for (const i of PAD_BUTTONS) {
      const down = isDown(pad.buttons[i], i)
      if (down && !this.held.has(i)) edges.add(i)
      if (down) this.held.add(i)
      else this.held.delete(i)
    }
    if (edges.size || Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) > 0.5) {
      this.device = 'pad'
      this.padId = pad.id
    }
    return edges
  }

  // at a cannon a click fires; a drag goes on looking about
  private mouseDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' || !this.on) return
    this.device = 'keys'
    if (e.button !== 0 || !this.mine || (e.target instanceof Element && e.target.closest('button, a, input, select, textarea'))) return
    if (document.pointerLockElement === this.el) this.pullFire('mouse')
    else this.click = { id: e.pointerId, way: 0 }
  }

  private mouseMove = (e: PointerEvent): void => {
    if (this.click?.id === e.pointerId) this.click.way += Math.hypot(e.movementX, e.movementY)
  }

  private mouseUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') this.firing.delete('mouse')
    if (this.click?.id !== e.pointerId) return
    if (this.click.way < CITY_PAD.click && this.mine) this.since = 0
    this.click = null
  }

  private keyDown = (e: KeyboardEvent): void => {
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey) return
    const c = this.now
    if (e.code === 'Escape') {
      // ours only while there is something of ours to close: else it is the host's pause
      if (!c.panel) return
      if (!e.repeat) this.shut = true
      this.keep(e)
      return
    }
    const at = e.target instanceof HTMLElement ? e.target : null
    if (at?.closest('input, textarea, select, [contenteditable]')) return
    this.device = 'keys'
    // (a button in focus keeps its own Space and Enter)
    const button = !!at?.closest('button, a')
    if (e.code === 'Space' && !button && !c.panel) {
      if (!e.repeat) {
        if (this.mine) this.pullFire('key')
        else this.jump = true
      }
      this.keep(e)
    } else if (e.code === 'KeyE' || (e.code === 'Enter' && !button)) {
      const here = mainButton(c) !== null
      if (!e.repeat) this.useHere()
      if (here) this.keep(e)
    } else if (e.code === 'KeyQ' && c.orders && !c.panel) {
      if (!e.repeat) this.press('orders')
      this.keep(e)
    }
  }

  private keyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') this.firing.delete('key')
  }

  /** This key is ours for now: whoever listens after us must not act on it a second time. */
  private keep(e: KeyboardEvent): void {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
}

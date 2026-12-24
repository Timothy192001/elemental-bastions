// The hands in a drill: the same keys, buttons and thumbs as in a match, turned into presses. Everything is held back from
// the city and the menu underneath while the drills are open.
import { PAGE_KEYS, newBendPad, stepBendPad } from '../../../game/bending-input.ts'
import type { BendMoveId } from '../../../game/bending-moves.ts'
import type { FlipDir } from '../../../game/flip-arc.ts'
import { BUTTON, isDown, padStyle } from '../../../game/gamepad.ts'
import { stepFlipAim, type FlipAim } from '../../../game/move.ts'
import { STICK, moveVector } from '../../../game/stick.ts'
import { keyStick, thumbStick } from '../../walker/index.ts'
import type { Device } from './drillHud.ts'
import type { DrillId, Press } from './drillSequence.ts'

export interface DrillHands {
  /** a drill runs: its presses are wanted */
  drill(): DrillId | null
  page(): readonly BendMoveId[]
  press(p: Press): void
  /** Escape, or Start on a controller: stop the drill, or leave */
  back(): void
  /** the controller in the panels: go to the next (1) or last (-1) button, press it */
  focus(step: 1 | -1): void
  click(): void
}

/** The page's button a key stands for, or -1. */
export const slotOfKey = (code: string): number => {
  for (const row of PAGE_KEYS) {
    const i = (row as readonly string[]).indexOf(code)
    if (i >= 0) return i
  }
  return -1
}

export class DrillInput {
  private readonly root: HTMLElement
  private readonly h: DrillHands
  private readonly keys = new Set<string>()
  private readonly aim: FlipAim = { dir: 'front', t: 0 }
  private readonly bend = newBendPad()
  private prev: boolean[] | null = null
  private navOn = false
  private thumb = -1
  private from = [0, 0]
  private at = [0, 0]
  dir: FlipDir = 'front'
  /** what the hands are on: a button of another kind changes it */
  device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
  /** how far the thumb's stick is pushed (right, down; at most 1 long), for the picture of it; null = let go */
  stick: readonly [number, number] | null = null

  constructor(root: HTMLElement, h: DrillHands) {
    this.root = root
    this.h = h
    root.addEventListener('pointerdown', this.down)
    root.addEventListener('pointermove', this.move)
    root.addEventListener('pointerup', this.up)
    root.addEventListener('pointercancel', this.up)
    root.addEventListener('contextmenu', this.menu)
    window.addEventListener('keydown', this.keyDown, true)
    window.addEventListener('keyup', this.keyUp, true)
    window.addEventListener('blur', this.release)
  }

  dispose(): void {
    window.removeEventListener('keydown', this.keyDown, true)
    window.removeEventListener('keyup', this.keyUp, true)
    window.removeEventListener('blur', this.release)
    // (the pointer's go with the root)
  }

  /** Which way a flip pressed now would go: the stick, and one let go of a moment ago. */
  private steer(dt: number, padX = 0, padY = 0): void {
    let [x, y] = keyStick(this.keys)
    if (this.thumb >= 0) {
      const t = thumbStick(this.at[0] - this.from[0], this.at[1] - this.from[1])
      x += t.x
      y += t.y
    }
    this.stick = this.thumb >= 0 ? [x, -y] : null
    this.dir = stepFlipAim(this.aim, y + padY, x + padX, dt)
  }

  /** Once a frame, before the drill's own step. */
  update(dt: number): void {
    const pad = typeof navigator.getGamepads === 'function' ? navigator.getGamepads().find((p) => p?.connected && p.mapping === 'standard') : null
    if (!pad) {
      this.prev = null
      return this.steer(dt)
    }
    const [sx, sy] = moveVector(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0), STICK.padDead, STICK.padFull)
    this.steer(dt, sx, sy)
    const down = pad.buttons.map((b, i) => isDown(b, i))
    // (buttons still held from before the panel opened are no presses)
    const prev = this.prev ?? down.map(() => true)
    this.prev = down
    const edge = (i: number): boolean => !!down[i] && !prev[i]
    if (down.some((_, i) => edge(i))) this.device = padStyle(pad.id)
    if (edge(BUTTON.start)) return this.h.back()
    const drill = this.h.drill()
    const page = this.h.page()
    const p = stepBendPad(this.bend, down, prev, page)
    if (!drill) {
      if (edge(BUTTON.b)) return this.h.back()
      if (edge(BUTTON.a)) return this.h.click()
      const nav = down[BUTTON.down] || down[BUTTON.right] || sy < -0.5 || sx > 0.5 ? 1 : down[BUTTON.up] || down[BUTTON.left] || sy > 0.5 || sx < -0.5 ? -1 : 0
      if (nav && !this.navOn) this.h.focus(nav)
      this.navOn = nav !== 0
      return
    }
    if (drill === 'combo' && p.punch) this.h.press({ kind: 'punch' })
    if (drill === 'flips' && p.jump) this.h.press({ kind: 'jump', dir: this.dir })
    if (drill === 'abilities') for (const id of p.moves) {
      const slot = page.indexOf(id)
      if (slot >= 0) this.h.press({ kind: 'move', slot })
    }
  }

  private readonly release = (): void => {
    this.keys.clear()
    this.thumb = -1
  }

  private readonly keyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.code === 'Escape') {
      e.preventDefault()
      if (!e.repeat) this.h.back()
      return
    }
    const drill = this.h.drill()
    // (in the panels Tab, Enter and Space are the page's own)
    if (!drill || e.code === 'Tab') return
    e.preventDefault()
    if (e.repeat) return
    this.device = 'keys'
    this.keys.add(e.code)
    if (drill === 'combo' && e.code === 'KeyJ') this.h.press({ kind: 'punch' })
    if (drill === 'flips' && e.code === 'Space') {
      this.steer(0)
      this.h.press({ kind: 'jump', dir: this.dir })
    }
    const slot = drill === 'abilities' ? slotOfKey(e.code) : -1
    if (slot >= 0) this.h.press({ kind: 'move', slot })
  }

  private readonly keyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code)
    // (a button that has the focus must not be clicked by a drill's Space)
    if (this.h.drill() && e.code === 'Space') e.preventDefault()
  }

  private readonly down = (e: PointerEvent): void => {
    const drill = this.h.drill()
    if (e.button > 0) return
    this.device = e.pointerType === 'mouse' ? 'keys' : 'touch'
    if (!drill) return
    const b = (e.target as Element).closest<HTMLElement>('button')
    if (b) {
      const act = b.dataset.press
      if (!act) return
      e.preventDefault()
      if (act === 'punch') this.h.press({ kind: 'punch' })
      else if (act === 'jump') {
        this.steer(0)
        this.h.press({ kind: 'jump', dir: this.dir })
      } else this.h.press({ kind: 'move', slot: Number(act) })
      return
    }
    // a click or a tap anywhere is a punch, as in a match; for the flips the left side is the stick
    if (drill === 'combo') return this.h.press({ kind: 'punch' })
    if (drill !== 'flips' || this.thumb >= 0 || e.clientX > innerWidth * 0.5) return
    this.thumb = e.pointerId
    this.from = [e.clientX, e.clientY]
    this.at = [e.clientX, e.clientY]
    this.root.style.setProperty('--sx', `${e.clientX}px`)
    this.root.style.setProperty('--sy', `${e.clientY}px`)
  }

  private readonly move = (e: PointerEvent): void => {
    if (e.pointerId === this.thumb) this.at = [e.clientX, e.clientY]
  }

  private readonly up = (e: PointerEvent): void => {
    if (e.pointerId === this.thumb) this.thumb = -1
  }

  private readonly menu = (e: Event): void => e.preventDefault()
}

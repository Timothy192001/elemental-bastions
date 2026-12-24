import { touchLookGain } from './camera.ts'
import { STICK, moveVector, stickPush } from './stick.ts'
import { makeChord, stepChord } from './surge.ts' // combat-depth 23
import type { PadWheelIn } from './move-wheel.ts'
import { BEND_HOST, type BendHost } from './bending-input.ts'
import { GESTURE, elementAct, jumpAct, readGesture, readLookTouch, type Gesture } from './touch-gesture.ts'
import { BUTTON, PAD, actionDown, actionPressed, deadzone, isDown, lookCurve, navDir, navPick, navRepeat, newFlick, stepFlick, type NavDir } from './gamepad.ts'

/** What the controller drives right now: the fight, or menus and dialogs. */
export type PadMode = 'play' | 'menu'

export class Input {
  forward = 0
  strafe = 0
  attack = false
  // combat-depth 11: the heavy attack (L / U, the controller's RT; phones through heavy-input.ts `heavyTouch`)
  heavy = false
  heavyTouch: (() => boolean) | null = null
  // the phone's round Block button (block-input.ts, Simple controls)
  blockTouch: (() => boolean) | null = null
  // combat-depth 23: the Surge button (V, the controller's LB+RB chord; phones through surge-input.ts `surgeTouch`)
  surge = false
  surgeTouch: (() => boolean) | null = null
  private padSurge = false
  private chord = makeChord()
  /** Block is held (K, or the Block button). */
  block = false
  sprint = false
  abilityEdge = false
  /** The Art button held down (E, right mouse, the Art button): the flamethrower burns while held. */
  ability = false
  private abilityHold = false
  /** Swap (R, the Swap button): step the Art button through the Art, the signature move and the two techniques. */
  swapEdge = false
  /** Simple phone controls: swipe down on the element button steps back to the previous move. */
  swapBackEdge = false
  /** The second element button (8.9, the skill: F, D-pad up, the phone's second element button): pressed, held, and its own swap (T, D-pad down, swipes). */
  skillEdge = false
  skill = false
  private skillHold = false
  skillSwapEdge = false
  skillSwapBackEdge = false
  /** Harmony Storm (9.6): G, right stick click, the phone's Storm button: call it, or land early. */
  stormEdge = false
  // Look plan Step 40: lock on / let go (Tab, middle click, right-stick click), switch target (-1 left, 1 right:
  // X / B, a right-stick flick, a sideways flick on the look area), a tap on the look area (screen px, null = none)
  lockEdge = false
  switchDir: -1 | 0 | 1 = 0
  tapAt: { x: number; y: number } | null = null
  /** set by the game while locked on: the right stick's sideways push switches targets instead of turning */
  lockedLook = false
  private flick = newFlick()
  private lookStart = { x: 0, y: 0, t: 0, travel: 0 }
  /** Simple phone controls: a dodge swiped on the Jump button goes to this screen side (-1 left, 1 right, 0 = by the stick). */
  dodgeSide = 0
  /** Simple phone controls (setting): Punch, the element button and Jump; the rest are swipes (touch-gesture.ts). */
  simple = false
  /** Jump and dodge presses (one tick each). */
  jumpEdge = false
  dodgeEdge = false
  /** Dash (Q, the Dash button, RB): a burst forward, or backward when the stick is pulled back. */
  dashEdge = false
  /** Dodge held down (a held dodge rolls, a tap sidesteps). */
  dodgeHeld = false
  private dodgeHold = false
  /** Jump is held down (hold in the air to bend-fly). */
  jumpHeld = false
  lookDx = 0
  lookDy = 0
  lookSensitivity = 1
  invertY = false
  wheel = 0
  clientX = 0
  clientY = 0
  primaryEdge = false
  pointerLocked = false
  /** A controller is plugged in (or was last used); the game shows controller hints. */
  padConnected = false
  /** The controller was the last thing used (hints follow it). */
  padActive = false
  /** the controller's name from the browser (padStyle reads PlayStation or Xbox from it) */
  padName = ''
  /** Test hook: a fake controller state ({ axes, buttons }) used instead of the real pads. */
  padScript: { id?: string; axes: number[]; buttons: boolean[] } | null = null
  private padPrev: boolean[] = []
  private padIndex = -1
  private padSprint = false
  private padMove = { x: 0, y: 0 }
  private padHeld = { attack: false, block: false, ability: false, jump: false, dodge: false }
  private padT = 0
  private navLast: NavDir | null = null
  private navTimer = 0
  private padFocus: HTMLElement | null = null
  /** Set by the in-page test hook. Overrides the stick and keys while it is set. */
  script: { forward: number; strafe: number; attack: boolean; heavy?: boolean; surge?: boolean; block?: boolean; jump?: boolean; dodge?: boolean; ability?: boolean; skill?: boolean; sprint?: boolean } | null = null
  private padSkill = false
  /** Tim 13 Dec: the controller's move wheel (move-wheel.ts stepPadWheel): D-pad left, the stronger stick, LB / RB or
   * D-pad up / down to step, A, B. Read each frame by game.ts. */
  readonly padWheel: PadWheelIn = { hold: false, pressed: false, toggle: false, sx: 0, sy: 0, step: 0, confirm: false, cancel: false }
  /** set by game.ts while the move wheel is open: the controller drives only the wheel then */
  wheelOpen = false

  private keys = new Set<string>()
  private stickId: number | null = null
  private stickOrigin = { x: 0, y: 0 }
  /** the usable screen's edges on the stick's side (px) */
  private stickEdge = { left: 0, bottom: 0 }
  private stickVec = { x: 0, y: 0 }
  private lookId: number | null = null
  private lookMoveAt = 0
  /** Step 50: a finger is on the look area now (the camera never follows the run then) */
  get lookTouching(): boolean {
    return this.lookId !== null
  }
  private lastLook = { x: 0, y: 0 }
  private attackHold = false
  private padHeavy = false // combat-depth 11
  /** false in the classic modes: RT is a second punch again (game.ts sets it at match start) */
  depthControls = true
  /** Trial 2 is being played (bending-input.ts sets it): its moves have the pad's shoulders and face buttons and
   * the keys round WASD, so none of their usual jobs is done here. Moving, looking, Punch, Jump and pause stay. */
  bending = false
  bendPad: BendHost['bendPad'] = null
  bendBlock: (() => boolean) | null = null
  private blockHold = false
  private jumpHold = false

  constructor(
    private canvas: HTMLCanvasElement,
    private shouldLock: () => boolean = () => false,
    private padMode: () => PadMode = () => 'play',
  ) {
    BEND_HOST.input = this
    window.addEventListener('gamepadconnected', (e) => {
      this.padConnected = true
      this.padIndex = (e as GamepadEvent).gamepad.index
    })
    window.addEventListener('gamepaddisconnected', () => {
      this.padConnected = this.readPad() !== null
      if (!this.padConnected) this.padActive = false
    })
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    canvas.addEventListener('mousedown', this.onMouseDown)
    window.addEventListener('mouseup', this.onMouseUp)
    window.addEventListener('mousemove', this.onMouseMove)
    window.addEventListener('wheel', this.onWheel, { passive: false })
    document.addEventListener('pointerlockchange', this.onLock)
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())

    const stick = document.getElementById('stick')
    const look = document.getElementById('lookpad')
    stick?.addEventListener('touchstart', this.onStickStart, { passive: false })
    stick?.addEventListener('touchmove', this.onStickMove, { passive: false })
    stick?.addEventListener('touchend', this.onStickEnd)
    stick?.addEventListener('touchcancel', this.onStickEnd)
    look?.addEventListener('touchstart', this.onLookStart, { passive: false })
    look?.addEventListener('touchmove', this.onLookMove, { passive: false })
    look?.addEventListener('touchend', this.onLookEnd)
    look?.addEventListener('touchcancel', this.onLookEnd)

    this.bindHold('btn-attack', (down) => {
      this.attackHold = down
    })
    this.bindHold('btn-art', (down) => {
      if (this.simple) return
      if (down) this.abilityEdge = true
      this.abilityHold = down
    })
    this.bindTap('btn-swap', () => {
      this.swapEdge = true
    })
    // Jump and dodge fire on touch-down, not on release, so they feel instant.
    this.bindHold('btn-block', (down) => {
      this.blockHold = down
    })
    let jumping = false
    this.bindHold('btn-jump', (down) => {
      // Trial 2 has no swipes: Jump acts on touch-down (and a press from there is let go of even if the match is over)
      if (down ? this.simple && !this.bending : !jumping) return
      jumping = down
      if (down) this.jumpEdge = true
      this.jumpHold = down
    })
    this.bindHold('btn-dodge', (down) => {
      if (down) this.dodgeEdge = true
      this.dodgeHold = down
    })
    this.bindHold('btn-dash', (down) => {
      if (down) this.dashEdge = true
    })
    // Simple phone controls: the element button and Jump read taps, holds and swipes.
    this.bindGesture('btn-art', (g, down) => {
      const act = elementAct(g)
      if (act === 'fire') {
        if (down) this.abilityEdge = true
        this.abilityHold = down
      } else if (act === 'next' && down) this.swapEdge = true
      else if (act === 'prev' && down) this.swapBackEdge = true
    })
    // the second element button (8.9): tap / hold uses the skill, swipes step through the skills, in
    // either layout (the classic layout has no second Swap button)
    this.bindGesture('btn-art2', (g, down) => {
      const act = elementAct(g)
      if (act === 'fire') {
        if (down) this.skillEdge = true
        this.skillHold = down
      } else if (act === 'next' && down) this.skillSwapEdge = true
      else if (act === 'prev' && down) this.skillSwapBackEdge = true
    }, true)
    this.bindGesture('btn-jump', (g, down) => {
      const act = jumpAct(g)
      if (act === 'jump') {
        if (down) this.jumpEdge = true
        this.jumpHold = down
      } else if (act === 'dodgeLeft' || act === 'dodgeRight') {
        if (down) {
          this.dodgeEdge = true
          this.dodgeSide = act === 'dodgeLeft' ? -1 : 1
        }
        this.dodgeHold = down
      } else if (act === 'dash') {
        if (down) this.dashEdge = true
      } else if (act === 'block') this.blockHold = down
    })
  }

  /** Presses being read as gestures (simple controls), by button id. */
  private gestures = new Map<string, { pointer: number; x0: number; y0: number; t0: number; g: Gesture; fn: (g: Gesture, down: boolean) => void }>()

  /**
   * Simple controls: read a press on a button as a tap, hold or swipe (touch-gesture.ts). fn(g, true) once
   * the press is decided, fn(g, false) when the finger lifts. A tap is decided on the lift, so it gets both
   * calls at once; a still finger becomes a hold after GESTURE.hold (checked in sample()).
   */
  private bindGesture(id: string, fn: (g: Gesture, down: boolean) => void, always = false): void {
    const el = document.getElementById(id)
    if (!el) return
    el.addEventListener('pointerdown', (e) => {
      if ((!this.simple || this.bending) && !always) return
      // Tim 16 Dec ("it didn't even let me use my element button ... or scroll through"): a press whose
      // release never came (an overlay opened, the button hid, the browser dropped the touch) used to keep its
      // entry here, and every later press on the button was ignored. A new finger now lets go of the old one.
      const old = this.gestures.get(id)
      if (old) {
        if (old.pointer === e.pointerId && old.g === 'wait') return
        this.gestures.delete(id)
        if (old.g !== 'wait') old.fn(old.g, false)
      }
      e.preventDefault()
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // a synthetic pointer cannot always be captured; moves still arrive while it stays on the button
      }
      this.gestures.set(id, { pointer: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), g: 'wait', fn })
    })
    el.addEventListener('pointermove', (e) => {
      const s = this.gestures.get(id)
      if (!s || s.pointer !== e.pointerId || s.g !== 'wait') return
      s.g = readGesture(e.clientX - s.x0, e.clientY - s.y0, (performance.now() - s.t0) / 1000, false)
      if (s.g !== 'wait') fn(s.g, true)
    })
    const up = (e: PointerEvent) => {
      const s = this.gestures.get(id)
      if (!s || s.pointer !== e.pointerId) return
      this.gestures.delete(id)
      if (s.g === 'wait') {
        s.g = e.type === 'pointercancel' ? 'hold' : readGesture(e.clientX - s.x0, e.clientY - s.y0, (performance.now() - s.t0) / 1000, true)
        if (e.type === 'pointercancel') return
        fn(s.g, true)
      }
      fn(s.g, false)
    }
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    // the capture lost without a pointerup (the button hidden or moved mid-press) counts as a let-go too
    el.addEventListener('lostpointercapture', (e) => {
      const s = this.gestures.get(id)
      if (!s || s.pointer !== e.pointerId) return
      this.gestures.delete(id)
      if (s.g !== 'wait') s.fn(s.g, false)
    })
  }

  /** A still finger held long enough becomes a hold. */
  private stepGestures(): void {
    if (this.gestures.size === 0) return
    const now = performance.now()
    for (const s of this.gestures.values()) {
      if (s.g === 'wait' && (now - s.t0) / 1000 >= GESTURE.hold) {
        s.g = 'hold'
        s.fn('hold', true)
      }
    }
  }

  /** Let go of every gesture press (the setting was turned off, or the window lost focus). */
  dropGestures(): void {
    for (const s of this.gestures.values()) if (s.g !== 'wait') s.fn(s.g, false)
    this.gestures.clear()
  }

  private bindHold(id: string, fn: (down: boolean) => void): void {
    const el = document.getElementById(id)
    if (!el) return
    const down = (e: Event) => {
      e.preventDefault()
      fn(true)
    }
    const up = (e: Event) => {
      e.preventDefault()
      fn(false)
    }
    el.addEventListener('touchstart', down, { passive: false })
    el.addEventListener('touchend', up)
    el.addEventListener('touchcancel', up)
    el.addEventListener('mousedown', down)
    el.addEventListener('mouseup', up)
    el.addEventListener('mouseleave', up)
  }

  private bindTap(id: string, fn: () => void): void {
    const el = document.getElementById(id)
    if (!el) return
    el.addEventListener('click', (e) => {
      e.preventDefault()
      fn()
    })
  }

  /** Sample axes once per frame and clear one-shot edges after the caller reads them. */
  sample(): void {
    this.pollPad()
    this.stepGestures()
    let kf = 0
    let ks = 0
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kf += 1
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kf -= 1
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ks += 1
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ks -= 1
    // look plan Step 33: sticks go through the move curve (radial dead zone, soft start, full outer zone);
    // the sprint still reads the raw push, as before
    const mag = Math.hypot(kf - this.padMove.y - this.stickVec.y, ks + this.padMove.x + this.stickVec.x)
    const [px, py] = moveVector(this.padMove.x, this.padMove.y, STICK.padDead, STICK.padFull)
    const [tx, ty] = moveVector(this.stickVec.x, this.stickVec.y)
    let f = kf - py - ty
    let s = ks + px + tx
    const cm = Math.hypot(f, s)
    if (cm > 1) {
      f /= cm
      s /= cm
    }
    this.forward = f
    this.strafe = s
    this.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || mag > PAD.sprintAt || this.padSprint
    const pad = this.padHeld
    this.attack = this.attackHold || this.keys.has('KeyJ') || pad.attack
    this.heavy = this.keys.has('KeyL') || this.keys.has('KeyU') || this.padHeavy || !!this.heavyTouch?.() // combat-depth 11
    this.surge = this.keys.has('KeyV') || this.padSurge || !!this.surgeTouch?.() // combat-depth 23
    this.block = this.blockHold || this.keys.has('KeyK') || pad.block || !!this.blockTouch?.()
    this.ability = this.abilityHold || this.keys.has('KeyE') || pad.ability
    this.skill = this.skillHold || this.keys.has('KeyF') || this.padSkill
    this.jumpHeld = this.jumpHold || this.keys.has('Space') || pad.jump
    this.dodgeHeld = this.dodgeHold || this.keys.has('KeyC') || pad.dodge
    if (this.bending) {
      // the bending moves have most keys: heavy L / U or D-pad left, Surge B or D-pad down
      this.block = !!this.bendBlock?.()
      this.surge = this.keys.has('KeyB') || this.padSurge || !!this.surgeTouch?.()
      this.ability = this.skill = this.dodgeHeld = false
    }
    this.pointerLocked = document.pointerLockElement === this.canvas
    if (this.script) {
      this.forward = this.script.forward
      this.strafe = this.script.strafe
      this.attack = this.script.attack
      this.heavy = !!this.script.heavy // combat-depth 11
      this.surge = !!this.script.surge // combat-depth 23
      this.block = !!this.script.block
      if (this.script.jump !== undefined) this.jumpHeld = this.script.jump
      if (this.script.dodge !== undefined) this.dodgeHeld = this.script.dodge
      if (this.script.ability !== undefined) this.ability = this.script.ability
      if (this.script.skill !== undefined) this.skill = this.script.skill
      if (this.script.sprint !== undefined) this.sprint = this.script.sprint
    }
  }

  clearEdges(): void {
    this.primaryEdge = false
    this.abilityEdge = false
    this.swapEdge = false
    this.swapBackEdge = false
    this.skillEdge = false
    this.skillSwapEdge = false
    this.skillSwapBackEdge = false
    this.stormEdge = false
    this.lockEdge = false
    this.switchDir = 0
    this.tapAt = null
    this.jumpEdge = false
    this.dodgeEdge = false
    this.dodgeSide = 0
    this.dashEdge = false
  }

  takeLook(): { dx: number; dy: number; wheel: number } {
    const scale = this.lookSensitivity
    const ySign = this.invertY ? -1 : 1
    const out = { dx: this.lookDx * scale, dy: this.lookDy * scale * ySign, wheel: this.wheel }
    this.lookDx = 0
    this.lookDy = 0
    this.wheel = 0
    return out
  }

  /** Shake the controller (from GameFeel.buzz). `strong` 0..1. */
  rumble(ms: number, strong: number): void {
    const gp = this.readPad() as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }) | null
    const act = gp?.vibrationActuator
    if (!act?.playEffect) return
    act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: Math.min(1, strong + 0.3) }).catch(() => {})
  }

  private readPad(): { id?: string; axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] } | null {
    if (this.padScript) {
      return { id: this.padScript.id, axes: this.padScript.axes, buttons: this.padScript.buttons.map((p) => ({ pressed: p, value: p ? 1 : 0 })) }
    }
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null
    const pads = navigator.getGamepads()
    const mine = this.padIndex >= 0 ? pads[this.padIndex] : null
    if (mine?.connected) return mine
    for (const gp of pads) {
      if (gp?.connected && gp.mapping === 'standard') {
        this.padIndex = gp.index
        return gp
      }
    }
    return null
  }

  // Read the controller once a frame: stick and held buttons feed sample(); presses set the same
  // one-shot edges as keys and touch buttons; in menus it moves focus and presses buttons instead.
  private pollPad(): void {
    const now = typeof performance !== 'undefined' ? performance.now() : 0
    const dt = this.padT ? Math.min(PAD.maxDt, (now - this.padT) / 1000) : 0
    this.padT = now
    const gp = this.readPad()
    const held = this.padHeld
    held.attack = held.block = held.ability = held.jump = held.dodge = false
    this.padHeavy = false // combat-depth 11
    this.padSurge = false // combat-depth 23
    this.padSkill = false
    this.padMove.x = 0
    this.padMove.y = 0
    const pw = this.padWheel
    pw.hold = pw.pressed = pw.toggle = pw.confirm = pw.cancel = false
    pw.sx = pw.sy = pw.step = 0
    if (!gp) {
      this.padPrev.length = 0
      this.padSprint = false
      return
    }
    this.padConnected = true
    this.padName = gp.id ?? ''
    const down: boolean[] = []
    for (let i = 0; i < Math.max(17, gp.buttons.length); i++) down[i] = isDown(gp.buttons[i], i)
    const prev = this.padPrev
    const [lx, ly] = deadzone(gp.axes[0] ?? 0, gp.axes[1] ?? 0)
    const [rx, ry] = deadzone(gp.axes[2] ?? 0, gp.axes[3] ?? 0)
    if (lx || ly || rx || ry || down.some((d, i) => d && !prev[i])) this.padActive = true
    const mode = this.padMode()
    if (mode === 'menu') {
      this.padSprint = false
      this.padMenu(down, prev, lx, ly, dt)
    } else {
      this.navLast = null
      if (this.padFocus) this.setFocus(null)
      // the move wheel (Tim 13 Dec): D-pad left held (a tap steps back a move) or Share / View opens it; while open the
      // controller only drives the wheel (move-wheel.ts stepPadWheel, run by game.ts)
      const tap = (b: number) => !!down[b] && !prev[b]
      pw.hold = !!down[BUTTON.left]
      pw.pressed = tap(BUTTON.left)
      pw.toggle = tap(BUTTON.back)
      const right = Math.hypot(rx, ry) >= Math.hypot(lx, ly)
      pw.sx = right ? rx : lx
      pw.sy = right ? ry : ly
      pw.step = tap(BUTTON.rb) || tap(BUTTON.down) ? 1 : tap(BUTTON.lb) || tap(BUTTON.up) ? -1 : 0
      pw.confirm = tap(BUTTON.a)
      pw.cancel = tap(BUTTON.b)
      if (this.wheelOpen) {
        this.padSprint = false
        this.padPrev = down
        return
      }
      // raw: the move curve (stick.ts) applies its own radial dead zone
      this.padMove.x = Math.max(-1, Math.min(1, gp.axes[0] ?? 0))
      this.padMove.y = Math.max(-1, Math.min(1, gp.axes[1] ?? 0))
      if (actionPressed(down, prev, 'sprint')) this.padSprint = true
      if (Math.hypot(lx, ly) < PAD.sprintKeep) this.padSprint = false
      // Step 40.3: locked on, a flick switches the target and the camera follows the lock, not the stick's x
      const flick = stepFlick(this.flick, gp.axes[2] ?? 0, dt)
      if (flick && this.lockedLook) this.switchDir = flick
      if (!this.lockedLook) this.lookDx += lookCurve(rx) * PAD.lookYaw * dt
      this.lookDy += lookCurve(ry) * PAD.lookPitch * dt
      if (this.bending) {
        // Trial 2: the shoulders and face buttons are its moves (bending-input.ts); no move wheel, skills or dashes
        pw.hold = pw.pressed = pw.toggle = pw.confirm = pw.cancel = false
        pw.sx = pw.sy = pw.step = 0
        const b = this.bendPad?.(down, prev, !!(lx || ly || rx || ry))
        held.attack = !!b?.attack
        held.jump = !!b?.jump
        if (b?.jumpEdge) this.jumpEdge = true
        this.padHeavy = !!down[BUTTON.left]
        this.padSurge = !!down[BUTTON.down]
        if (tap(BUTTON.up)) this.lockEdge = true
        if (tap(BUTTON.back)) this.stormEdge = true
        if (actionPressed(down, prev, 'pause')) this.sendKey('KeyP', 'p')
        this.padPrev = down
        return
      }
      // combat-depth 11: RT is the heavy (D13); X still punches
      this.padHeavy = this.depthControls && !!down[BUTTON.rt]
      held.attack = actionDown(down, 'strike') && !this.padHeavy
      held.block = actionDown(down, 'block')
      held.ability = actionDown(down, 'element')
      held.jump = actionDown(down, 'jump')
      held.dodge = actionDown(down, 'dodge')
      if (actionPressed(down, prev, 'jump')) this.jumpEdge = true
      if (actionPressed(down, prev, 'dodge')) this.dodgeEdge = true
      if (actionPressed(down, prev, 'element')) this.abilityEdge = true
      // combat-depth 23: LB alone swaps and RB alone dashes, LB+RB together is Surge (surge.ts stepChord)
      const ch = stepChord(this.chord, actionDown(down, 'swap'), actionDown(down, 'dash'), actionPressed(down, prev, 'swap'), actionPressed(down, prev, 'dash'), dt)
      this.padSurge = ch.surge
      if (ch.swap) this.swapEdge = true
      this.padSkill = actionDown(down, 'skill')
      if (actionPressed(down, prev, 'skill')) this.skillEdge = true
      if (actionPressed(down, prev, 'skillSwap')) this.skillSwapEdge = true
      // Tim 14 Dec: the D-pad steps through the attack moves (D-pad left's step back comes from the move wheel's
      // tap, so that holding it can open the wheel instead)
      if (actionPressed(down, prev, 'nextMove')) this.swapEdge = true
      if (ch.dash) this.dashEdge = true
      // the right-stick click calls the Harmony Storm when there is one to call; the game decides (Step 40.3)
      if (actionPressed(down, prev, 'storm')) {
        this.stormEdge = true
        this.lockEdge = true
      }
      if (actionPressed(down, prev, 'pause')) this.sendKey('KeyP', 'p')
    }
    this.padPrev = down
  }

  // Menus and dialogs: D-pad / left stick moves between buttons, A presses, B is Escape, Menu is P.
  private padMenu(down: boolean[], prev: boolean[], lx: number, ly: number, dt: number): void {
    const items = this.focusables()
    if (this.padFocus && !items.includes(this.padFocus)) this.setFocus(null)
    const dir = navDir(down, lx, ly)
    const rep = navRepeat(dir, this.navLast, this.navTimer, dt)
    this.navLast = dir
    this.navTimer = rep.timer
    // (an option that was drawn anew when it was picked is another element: the page's focus has moved on to it)
    const at = document.activeElement as HTMLElement
    const cur = this.padFocus ?? (items.includes(at) ? at : null)
    if (rep.move && dir) {
      if (!cur) this.setFocus(items[0] ?? null)
      else if (!this.adjust(cur, dir)) {
        const rects = items.map((el) => {
          const r = el.getBoundingClientRect()
          return { x: r.x, y: r.y, w: r.width, h: r.height }
        })
        const c = cur.getBoundingClientRect()
        const next = navPick({ x: c.x, y: c.y, w: c.width, h: c.height }, rects, dir)
        this.setFocus(next >= 0 ? items[next] : cur)
      }
    }
    const press = (b: number) => down[b] && !prev[b]
    if (press(BUTTON.a)) {
      const el = this.padFocus ?? cur ?? items[0]
      if (el) {
        this.setFocus(el)
        el.click()
      }
    }
    if (press(BUTTON.b)) this.sendKey('Escape', 'Escape', document)
    if (press(BUTTON.start)) this.sendKey('KeyP', 'p')
  }

  // Left / right on a slider or a list changes its value instead of moving focus.
  private adjust(el: HTMLElement, dir: NavDir): boolean {
    if (dir !== 'left' && dir !== 'right') return false
    if (el instanceof HTMLInputElement && el.type === 'range') {
      if (dir === 'right') el.stepUp()
      else el.stepDown()
    } else if (el instanceof HTMLSelectElement) {
      const n = el.selectedIndex + (dir === 'right' ? 1 : -1)
      if (n < 0 || n >= el.options.length) return true
      el.selectedIndex = n
    } else return false
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }

  // What the controller can reach: the controls of the top open dialog, else the visible page
  // controls outside the touch pad.
  private focusables(): HTMLElement[] {
    const dialogs = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].filter((d) => d.getClientRects().length > 0)
    const scope: ParentNode = dialogs[dialogs.length - 1] ?? document
    const all = scope.querySelectorAll<HTMLElement>('button, a[href], input, select, [tabindex]:not([tabindex="-1"])')
    const out: HTMLElement[] = []
    for (const el of all) {
      if ((el as HTMLButtonElement).disabled || el.closest('#touch, #pad, [hidden], [inert]')) continue
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight || getComputedStyle(el).visibility === 'hidden') continue
      out.push(el)
    }
    return out
  }

  private setFocus(el: HTMLElement | null): void {
    this.padFocus?.classList.remove('ebg-focus')
    this.padFocus = el
    if (!el) return
    el.classList.add('ebg-focus')
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: 'nearest' })
  }

  private sendKey(code: string, key: string, target: EventTarget = window): void {
    target.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true }))
    target.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true, cancelable: true }))
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return
    if (e.isTrusted) this.padActive = false
    this.keys.add(e.code)
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault()
    }
    if (e.code === 'Space') this.jumpEdge = true
    if (this.bending) {
      // the bending moves have the rest (bending-input.ts): lock on with H (or the wheel), switch with , and ., the Storm with N
      if (e.code === 'KeyH') this.lockEdge = true
      if (e.code === 'Comma') this.switchDir = -1
      if (e.code === 'Period') this.switchDir = 1
      if (e.code === 'KeyN') this.stormEdge = true
      if (e.code === 'Escape' && document.pointerLockElement) document.exitPointerLock()
      return
    }
    if (e.code === 'KeyC') this.dodgeEdge = true
    if (e.code === 'KeyQ') this.dashEdge = true
    if (e.code === 'KeyE') this.abilityEdge = true
    if (e.code === 'KeyR') this.swapEdge = true
    if (e.code === 'KeyF') this.skillEdge = true
    if (e.code === 'KeyT') this.skillSwapEdge = true
    if (e.code === 'KeyG') this.stormEdge = true
    if (e.code === 'Tab') {
      e.preventDefault()
      this.lockEdge = true
    }
    // Z opens the move wheel (move-wheel-hud.ts), so the lock switch is X (to the left) / B (to the right)
    if (e.code === 'KeyX') this.switchDir = -1
    if (e.code === 'KeyB') this.switchDir = 1
    if (e.code === 'Escape' && document.pointerLockElement) document.exitPointerLock()
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code)
  }

  private onBlur = (): void => {
    this.dropGestures()
    this.keys.clear()
    this.dodgeHold = false
    this.attackHold = false
    this.blockHold = false
    this.jumpHold = false
    this.abilityHold = false
    this.skillHold = false
    this.stickVec.x = 0
    this.stickVec.y = 0
    this.stickId = null
    this.lookId = null
    this.placeStick(0, 0)
  }

  private onMouseDown = (e: MouseEvent): void => {
    this.padActive = false
    if (e.button === 2) {
      e.preventDefault()
      if (this.bending) return
      this.abilityEdge = true
      this.abilityHold = true
      return
    }
    if (e.button === 1) {
      e.preventDefault()
      this.lockEdge = true
      return
    }
    if (e.button !== 0) return
    this.primaryEdge = true
    if (document.pointerLockElement === this.canvas) this.attackHold = true
    else if (this.shouldLock()) this.canvas.requestPointerLock()
    this.clientX = e.clientX
    this.clientY = e.clientY
  }

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) this.abilityHold = false
    if (e.button !== 0) return
    this.attackHold = false
    this.blockHold = false
  }

  private onMouseMove = (e: MouseEvent): void => {
    this.clientX = e.clientX
    this.clientY = e.clientY
    if (document.pointerLockElement === this.canvas) {
      this.lookDx += e.movementX
      this.lookDy += e.movementY
    }
  }

  private onWheel = (e: WheelEvent): void => {
    if (document.pointerLockElement !== this.canvas && !this.canvas.matches(':hover')) return
    e.preventDefault()
    this.wheel += e.deltaY
  }

  private onLock = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas
  }

  private onStickStart = (e: TouchEvent): void => {
    const t = e.changedTouches[0]
    // (a finger whose lift never came, taken by the system's own swipe or hidden under a menu, must not keep the stick)
    if (!t || this.held(e, this.stickId, t)) return
    e.preventDefault()
    this.stickId = t.identifier
    this.stickOrigin = { x: t.clientX, y: t.clientY }
    this.stickVec.x = 0
    this.stickVec.y = 0
    // the notch and the home bar: a thumb does not reach into them
    const pad = getComputedStyle(e.currentTarget as HTMLElement)
    this.stickEdge = { left: parseFloat(pad.paddingLeft) || 0, bottom: window.innerHeight - (parseFloat(pad.paddingBottom) || 0) }
    this.placeStick(0, 0)
  }

  private onStickMove = (e: TouchEvent): void => {
    const t = this.findTouch(e, this.stickId)
    if (!t) return
    e.preventDefault()
    const { x, y, ox, oy } = stickPush(this.stickOrigin.x, this.stickOrigin.y, t.clientX, t.clientY, this.stickEdge.left, this.stickEdge.bottom)
    this.stickOrigin = { x: ox, y: oy }
    // raw push (the knob follows the thumb); the move curve in `sample` makes the speed (Step 33)
    this.stickVec.x = x
    this.stickVec.y = y
    this.placeStick(t.clientX - ox, t.clientY - oy)
  }

  private onStickEnd = (e: TouchEvent): void => {
    for (const t of e.changedTouches) {
      if (t.identifier !== this.stickId) continue
      this.stickId = null
      this.stickVec.x = 0
      this.stickVec.y = 0
      this.placeStick(0, 0)
    }
  }

  private placeStick(x: number, y: number): void {
    const nub = document.getElementById('nub')
    const base = document.getElementById('stick-base')
    if (!nub || !base) return
    const show = this.stickId !== null
    nub.style.display = show ? 'block' : 'none'
    base.style.display = show ? 'block' : 'none'
    if (!show) return
    base.style.left = `${this.stickOrigin.x}px`
    base.style.top = `${this.stickOrigin.y}px`
    nub.style.left = `${this.stickOrigin.x + x}px`
    nub.style.top = `${this.stickOrigin.y + y}px`
  }

  private onLookStart = (e: TouchEvent): void => {
    const t = e.changedTouches[0]
    if (!t || this.held(e, this.lookId, t)) return
    this.lookId = t.identifier
    this.lastLook = { x: t.clientX, y: t.clientY }
    this.lookStart = { x: t.clientX, y: t.clientY, t: performance.now(), travel: 0 }
    this.lookMoveAt = performance.now()
  }

  private onLookMove = (e: TouchEvent): void => {
    const t = this.findTouch(e, this.lookId)
    if (!t) return
    e.preventDefault()
    // Step 50.3: slow drags precise, fast flicks turn far (camera.ts touchLookGain)
    const ddx = t.clientX - this.lastLook.x
    const ddy = t.clientY - this.lastLook.y
    const now = performance.now()
    const gain = touchLookGain(Math.hypot(ddx, ddy), now - this.lookMoveAt)
    this.lookMoveAt = now
    this.lookDx += ddx * gain
    this.lookDy += ddy * gain
    this.lookStart.travel += Math.hypot(t.clientX - this.lastLook.x, t.clientY - this.lastLook.y)
    this.lastLook = { x: t.clientX, y: t.clientY }
  }

  private onLookEnd = (e: TouchEvent): void => {
    const t = [...e.changedTouches].find((c) => c.identifier === this.lookId)
    if (!t) return
    this.lookId = null
    // Step 40.1: a tap locks on to the foe under it (or lets go); a quick sideways flick switches targets
    const st = this.lookStart
    const kind = readLookTouch(t.clientX - st.x, t.clientY - st.y, (performance.now() - st.t) / 1000, st.travel)
    if (kind === 'tap') this.tapAt = { x: t.clientX, y: t.clientY }
    else if (kind === 'left') this.switchDir = -1
    else if (kind === 'right') this.switchDir = 1
  }

  /** Whether another finger than `now` still has the job of `id`. (A browser may give a new finger a lost one's number.) */
  private held(e: TouchEvent, id: number | null, now: Touch): boolean {
    return id !== now.identifier && !!this.findTouch(e, id)
  }

  private findTouch(e: TouchEvent, id: number | null): Touch | null {
    if (id === null) return null
    for (const t of e.touches) if (t.identifier === id) return t
    return null
  }
}

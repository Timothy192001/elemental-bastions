export class Input {
  forward = 0
  strafe = 0
  attack = false
  /** Block is held (K, or the Block button). */
  block = false
  sprint = false
  summonEdge = false
  buildEdge = false
  placeEdge = false
  abilityEdge = false
  /** The Art button held down (E, right mouse, the Art button): the flamethrower burns while held. */
  ability = false
  private abilityHold = false
  /** Swap (R, the Swap button): switch the Art button between the Art and the signature move. */
  swapEdge = false
  /** Jump and dodge presses (one tick each). */
  jumpEdge = false
  dodgeEdge = false
  /** Dodge held down (a held dodge rolls, a tap sidesteps). */
  dodgeHeld = false
  private dodgeHold = false
  /** Jump is held down (hold in the air to bend-fly). */
  jumpHeld = false
  arm: 'wall' | 'tower' | null = null
  armEdge = false
  lookDx = 0
  lookDy = 0
  lookSensitivity = 1
  invertY = false
  wheel = 0
  clientX = 0
  clientY = 0
  primaryEdge = false
  pointerLocked = false
  /** Set by the in-page test hook. Overrides the stick and keys while it is set. */
  script: { forward: number; strafe: number; attack: boolean; block?: boolean; jump?: boolean; dodge?: boolean; ability?: boolean } | null = null

  private keys = new Set<string>()
  private stickId: number | null = null
  private stickOrigin = { x: 0, y: 0 }
  private stickVec = { x: 0, y: 0 }
  private lookId: number | null = null
  private lastLook = { x: 0, y: 0 }
  private attackHold = false
  private blockHold = false
  private jumpHold = false

  constructor(
    private canvas: HTMLCanvasElement,
    private shouldLock: () => boolean = () => false,
  ) {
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
    this.bindTap('btn-summon', () => {
      this.summonEdge = true
    })
    this.bindTap('btn-build', () => {
      this.buildEdge = true
    })
    this.bindTap('btn-place', () => {
      this.placeEdge = true
    })
    this.bindHold('btn-art', (down) => {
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
    this.bindHold('btn-jump', (down) => {
      if (down) this.jumpEdge = true
      this.jumpHold = down
    })
    this.bindHold('btn-dodge', (down) => {
      if (down) this.dodgeEdge = true
      this.dodgeHold = down
    })
    document.querySelectorAll<HTMLButtonElement>('[data-arm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const arm = btn.dataset.arm
        if (arm === 'wall' || arm === 'tower') this.chooseArm(arm)
      })
    })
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
    let f = 0
    let s = 0
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) s += 1
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) s -= 1
    f += -this.stickVec.y
    s += this.stickVec.x
    const mag = Math.hypot(f, s)
    if (mag > 1) {
      f /= mag
      s /= mag
    }
    this.forward = f
    this.strafe = s
    this.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || mag > 0.92
    this.attack = this.attackHold || this.keys.has('KeyJ')
    this.block = this.blockHold || this.keys.has('KeyK')
    this.ability = this.abilityHold || this.keys.has('KeyE')
    this.jumpHeld = this.jumpHold || this.keys.has('Space')
    this.dodgeHeld = this.dodgeHold || this.keys.has('KeyC')
    this.pointerLocked = document.pointerLockElement === this.canvas
    if (this.script) {
      this.forward = this.script.forward
      this.strafe = this.script.strafe
      this.attack = this.script.attack
      this.block = !!this.script.block
      if (this.script.jump !== undefined) this.jumpHeld = this.script.jump
      if (this.script.dodge !== undefined) this.dodgeHeld = this.script.dodge
      if (this.script.ability !== undefined) this.ability = this.script.ability
    }
  }

  clearEdges(): void {
    this.summonEdge = false
    this.buildEdge = false
    this.placeEdge = false
    this.primaryEdge = false
    this.abilityEdge = false
    this.swapEdge = false
    this.armEdge = false
    this.jumpEdge = false
    this.dodgeEdge = false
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

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return
    this.keys.add(e.code)
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault()
    }
    if (e.code === 'Space') this.jumpEdge = true
    if (e.code === 'KeyC') this.dodgeEdge = true
    if (e.code === 'KeyQ') this.summonEdge = true
    if (e.code === 'KeyB') this.buildEdge = true
    if (e.code === 'KeyF') this.placeEdge = true
    if (e.code === 'KeyE') this.abilityEdge = true
    if (e.code === 'KeyR') this.swapEdge = true
    if (e.code === 'Digit1') this.chooseArm('wall')
    if (e.code === 'Digit2') this.chooseArm('tower')
    if (e.code === 'Escape' && document.pointerLockElement) document.exitPointerLock()
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code)
  }

  private onBlur = (): void => {
    this.keys.clear()
    this.attackHold = false
    this.blockHold = false
    this.jumpHold = false
    this.abilityHold = false
    this.stickVec.x = 0
    this.stickVec.y = 0
    this.stickId = null
    this.lookId = null
    this.placeStick(0, 0)
  }

  private onMouseDown = (e: MouseEvent): void => {
    if (e.button === 2) {
      e.preventDefault()
      this.abilityEdge = true
      this.abilityHold = true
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
    if (!t || this.stickId !== null) return
    e.preventDefault()
    this.stickId = t.identifier
    this.stickOrigin = { x: t.clientX, y: t.clientY }
    this.placeStick(0, 0)
  }

  private onStickMove = (e: TouchEvent): void => {
    const t = this.findTouch(e, this.stickId)
    if (!t) return
    e.preventDefault()
    const radius = 56
    let x = (t.clientX - this.stickOrigin.x) / radius
    let y = (t.clientY - this.stickOrigin.y) / radius
    const mag = Math.hypot(x, y)
    if (mag > 1) {
      x /= mag
      y /= mag
    }
    const dead = 0.14
    this.stickVec.x = Math.abs(x) < dead ? 0 : x
    this.stickVec.y = Math.abs(y) < dead ? 0 : y
    this.placeStick(this.stickVec.x * radius, this.stickVec.y * radius)
  }

  private chooseArm(arm: 'wall' | 'tower'): void {
    this.arm = arm
    this.armEdge = true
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
    if (!t || this.lookId !== null) return
    this.lookId = t.identifier
    this.lastLook = { x: t.clientX, y: t.clientY }
  }

  private onLookMove = (e: TouchEvent): void => {
    const t = this.findTouch(e, this.lookId)
    if (!t) return
    e.preventDefault()
    this.lookDx += t.clientX - this.lastLook.x
    this.lookDy += t.clientY - this.lastLook.y
    this.lastLook = { x: t.clientX, y: t.clientY }
  }

  private onLookEnd = (e: TouchEvent): void => {
    if ([...e.changedTouches].some((t) => t.identifier === this.lookId)) this.lookId = null
  }

  private findTouch(e: TouchEvent, id: number | null): Touch | null {
    if (id === null) return null
    for (const t of e.touches) if (t.identifier === id) return t
    return null
  }
}

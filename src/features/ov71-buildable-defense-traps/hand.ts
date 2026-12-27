// A trap in the defender's hand: picked in the drawer, seen lying where the finger, the mouse or the middle of the view
// points, laid by a tap there. All of it is on the glass that is there already; a drag still looks about, the walking thumb
// still walks, and every button keeps its own press.
import * as THREE from 'three'
import type { Front } from './front.ts'
import { KINDS, TRAPS, type Spot, type TrapKind } from './rules.ts'
import { CSS, KEYS, SLIP, TrapTiles } from './tiles.ts'

export const HAND = {
  /** seconds until it is put back, unasked */
  most: 15,
  /** a tap is no longer than this (ms) */
  tap: 450,
  /** seconds the spot that was tapped is still shown when nothing can lie there */
  no: 1.1,
  /** where a phone's view points: up from the middle of the page (-1..1) */
  view: 0.05,
  /** seconds between two looks for where it would lie: the ground is dear to ask */
  look: 0.05,
  /** as far as a trap can be thrown from the eye (m) */
  far: 130,
} as const

/** Where the ray from an eye meets the ground, or null (the sky, or too far). `at` is written and given back. At most seven
 *  looks at the ground, which is flatter than any view of it: level by level the place is closed in on, from `y` on, the
 *  height it lay at last (two or three are enough then). */
export function meet(eye: THREE.Vector3, way: THREE.Vector3, ground: (x: number, z: number) => number, at: Spot, y: number = ground(eye.x, eye.z), far: number = HAND.far): Spot | null {
  if (way.y > -0.02) return null
  for (let i = 0; i < 7; i++) {
    const t = (y - eye.y) / way.y
    if (!(t > 0) || t > far) return null
    at.x = eye.x + way.x * t
    at.z = eye.z + way.z * t
    const next = ground(at.x, at.z)
    if (Math.abs(next - y) < 0.03) return at
    y = next
  }
  return at
}

/** The bare field: the fight's picture, and the parts of the page over it that only walk and look. */
const FIELD = 'canvas, #lookpad, #stick, .ebct-root'
const NOT = 'button, a, input, select, textarea, label, [role=button], [role=dialog], [aria-modal=true], .ebod'

export class TrapHand {
  readonly tiles: TrapTiles
  kind: TrapKind | null = null
  private readonly front: Front
  private readonly style = document.createElement('style')
  private left = 0
  /** the page's place it points at: the mouse's or a finger's; null: the middle of the view */
  private at: { x: number; y: number } | null = null
  private keep = 0
  private finger: { id: number; x: number; y: number; since: number } | null = null
  /** a mouse's press that laid one: the rest of that press is ours too */
  private eating = false
  private refused = false
  private wait = 0
  /** the height of the ground it was last over */
  private y = 0
  private readonly eye = new THREE.Vector3()
  private readonly way = new THREE.Vector3()
  private readonly spot: Spot = { x: 0, z: 0, ok: false }
  private readonly hit: Spot = { x: 0, z: 0, ok: false }
  private readonly was = new Float64Array(9)

  constructor(front: Front) {
    this.front = front
    this.style.textContent = CSS
    document.head.append(this.style)
    this.tiles = new TrapTiles(front.field, front.drawer, (kind) => this.take(kind))
    // (on the window and first, so before the fight's own)
    window.addEventListener('pointerdown', this.down, true)
    window.addEventListener('pointermove', this.move, true)
    window.addEventListener('pointerup', this.up, true)
    window.addEventListener('pointercancel', this.lost, true)
    for (const t of ['mousedown', 'mouseup', 'click'] as const) window.addEventListener(t, this.eat, true)
  }

  take(kind: TrapKind): void {
    if (!this.front.live || !this.front.field.next(kind)) return
    this.tiles.shut()
    this.kind = kind
    this.left = HAND.most
    this.at = null
    this.finger = null
    this.was[0] = NaN
    this.wait = 0
    this.refused = false
  }

  drop(): void {
    if (!this.kind) return
    this.kind = null
    this.finger = null
    this.tiles.tell(null)
    this.front.looks.hold(null)
  }

  /** Z, X and C while the tiles are to be seen; Enter lays and Escape puts back while one is carried. True: it was for us. */
  key(code: string): boolean {
    if (this.kind) {
      if (code === 'Enter' || code === 'NumpadEnter') this.lay()
      else if (code === 'Escape') this.drop()
      else return false
      return true
    }
    const kind = KINDS[KEYS.indexOf(code)]
    if (!kind || !this.tiles.seen) return false
    this.take(kind)
    return true
  }

  private onField(e: PointerEvent): boolean {
    const t = e.target
    if (!(t instanceof Element) || !t.closest(FIELD)) return false
    // (the walkable city's own page is a dialog itself)
    const bar = t.closest(NOT)
    return !bar || bar.matches('.ebct-root')
  }

  private down = (e: PointerEvent): void => {
    if (!this.kind || !this.onField(e)) return
    if (e.pointerType === 'mouse') {
      // (with the pointer locked, or on a button of the mouse, the press would be a blow)
      e.stopImmediatePropagation()
      this.eating = true
      if (e.button === 2) return this.drop()
      if (e.button !== 0) return
      if (!document.pointerLockElement) this.point(e.clientX, e.clientY)
      this.lay()
      return
    }
    if (this.finger) return
    this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY, since: e.timeStamp }
    this.point(e.clientX, e.clientY)
  }

  private move = (e: PointerEvent): void => {
    if (!this.kind) return
    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement) this.at = null
      else if (this.onField(e)) this.point(e.clientX, e.clientY)
      return
    }
    const f = this.finger
    if (f?.id !== e.pointerId || (e.clientX - f.x) ** 2 + (e.clientY - f.y) ** 2 <= SLIP * SLIP) return
    // it looks about, or walks
    this.finger = null
    this.at = null
  }

  private up = (e: PointerEvent): void => {
    const f = this.finger
    if (f?.id !== e.pointerId) return
    this.finger = null
    if (!this.kind) return
    if (e.timeStamp - f.since > HAND.tap) this.at = null
    else this.lay()
  }

  private lost = (e: PointerEvent): void => {
    if (this.finger?.id !== e.pointerId) return
    this.finger = null
    this.at = null
  }

  private eat = (e: MouseEvent): void => {
    if (!this.eating) return
    // (a new press begins with its pointer: whatever comes without one is not ours)
    if (e.type === 'click') this.eating = false
    else if (e.type === 'mouseup') setTimeout(() => (this.eating = false), 0)
    e.stopImmediatePropagation()
    e.preventDefault()
  }

  private point(x: number, y: number): void {
    if (this.at) {
      this.at.x = x
      this.at.y = y
    } else this.at = { x, y }
    this.keep = 0
    this.refused = false
  }

  /** Where it would lie now, into `spot`. */
  private look(): void {
    const { camera, canvas } = this.front.looks
    const { kind, spot, was } = this
    if (!kind) return
    if (!camera || !canvas) {
      spot.ok = false
      return
    }
    let x = 0
    let y: number = HAND.view
    if (this.at) {
      const { width, height } = canvas.getBoundingClientRect()
      x = (this.at.x / Math.max(1, width)) * 2 - 1
      y = 1 - (this.at.y / Math.max(1, height)) * 2
    }
    // (the eye and the finger where they were: so is the spot, but for a trap that has gone off since)
    const w = camera.matrixWorld.elements
    const p = camera.projectionMatrix.elements
    const same = was[0] === x && was[1] === y && was[2] === w[12] && was[3] === w[13] && was[4] === w[14] && was[5] === w[8] && was[6] === w[9] && was[7] === w[10] && was[8] === p[0]
    if (same) return
    was[0] = x
    was[1] = y
    was[2] = w[12]
    was[3] = w[13]
    was[4] = w[14]
    was[5] = w[8]
    was[6] = w[9]
    was[7] = w[10]
    was[8] = p[0]
    this.eye.setFromMatrixPosition(camera.matrixWorld)
    this.way.set(x, y, 0.5).unproject(camera).sub(this.eye).normalize()
    const hit = meet(this.eye, this.way, this.front.ground, this.hit, this.y)
    if (!hit) {
      spot.ok = false
      this.front.looks.hold(null)
      return
    }
    this.before(hit)
    this.front.field.find(kind, hit.x, hit.z, this.front.open, spot)
    this.y = this.front.looks.hold(kind, spot.x, spot.z, spot.ok, TRAPS[kind].reach)
  }

  /** On the wall or behind it, looking out: what is meant is the first ground beyond. */
  private before(hit: Spot): void {
    const { z, out } = this.front.line
    const { way } = this
    if ((hit.z - z) * out >= 0 || way.z * out < 0.05) return
    hit.x += (way.x / way.z) * (z - hit.z)
    hit.z = z
  }

  private lay(): void {
    const { kind, spot } = this
    if (!kind) return
    this.was[0] = NaN
    this.look()
    if (spot.ok && this.front.live && this.front.field.lay(kind, spot.x, spot.z)) return this.drop()
    this.refused = true
    this.keep = HAND.no
  }

  /** Once a frame, real seconds. */
  update(dt: number): void {
    const { front, tiles } = this
    tiles.update(dt, front.live)
    if (!this.kind) return
    this.left -= dt
    if (this.left <= 0 || !front.live || tiles.out) return this.drop()
    if (this.keep > 0 && (this.keep -= dt) <= 0) {
      this.refused = false
      if (!this.finger) this.at = null
    }
    if ((this.wait -= dt) <= 0) {
      this.wait = HAND.look
      this.look()
    }
    tiles.tell(this.kind, this.refused || !this.spot.ok ? `Not there. Tap open ${front.place}.` : `Tap the ${front.place} to lay it. Orders puts it back.`)
  }

  dispose(): void {
    this.drop()
    window.removeEventListener('pointerdown', this.down, true)
    window.removeEventListener('pointermove', this.move, true)
    window.removeEventListener('pointerup', this.up, true)
    window.removeEventListener('pointercancel', this.lost, true)
    for (const t of ['mousedown', 'mouseup', 'click'] as const) window.removeEventListener(t, this.eat, true)
    this.tiles.dispose()
    this.style.remove()
  }
}

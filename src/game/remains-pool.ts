// What stays on the field in a one-on-one (remains.ts): one static instanced mesh of rock (rubble, wall stumps,
// spike and slab stumps; in `EarthVisuals`) or of ice crystals (in `WaterVisuals`). A piece's matrix is written
// when it is laid and again only while it grows, breaks down or sinks away, so a field full of remains costs one
// draw call (plus its shadow) and no per-piece work in between. The oldest slot is reused first. The mesh uses
// a material and instancing set-up that is already drawn (and so compiled in the menu warm-up) by its owner:
// no shader program is ever built mid-match.
import * as THREE from 'three'
import { breaksNear, remainsScale } from './remains.ts'

export interface RemainsPiece {
  /** middle of the piece when whole */
  x: number
  y: number
  z: number
  q: THREE.Quaternion
  sx: number
  sy: number
  sz: number
  /** y scale once broken down (crystals), or the same as sy */
  stubSy: number
  /** s it grows up out of the ground (0 = laid as it is) */
  rise: number
  /** s it stands whole before it breaks down to `stubSy` (0 = never) */
  stand: number
  /** s it lives in all */
  life: number
  /** how far down along its own up axis its middle sits at a y scale of 1 (half the geometry's height) */
  half: number
}

interface Slot extends RemainsPiece {
  born: number
  /** 0 growing, 1 standing whole, 2 broken / low, 3 sinking, -1 empty */
  phase: number
}

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _up = new THREE.Vector3()
const _c = new THREE.Color()

export class RemainsPool {
  readonly mesh: THREE.InstancedMesh
  private readonly slots: Slot[] = []
  private cap: number
  private next = 0
  private used = 0
  private time = 0
  /** a piece breaks down (crystals: the game shatters it there) */
  onBreak: ((x: number, y: number, z: number, size: number) => void) | null = null
  /** sink time (s) */
  constructor(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, readonly max: number, private readonly sink: number, colour: boolean) {
    this.cap = max
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    _m.makeScale(0, 0, 0)
    const white = new THREE.Color(0xffffff)
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, _m)
      // per-piece colour from the start (as the chunks), so the program never changes when the first tint arrives
      if (colour) this.mesh.setColorAt(i, white)
    }
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.userData.construct = 'remains'
    scene.add(this.mesh)
  }

  /** Use `cap` slots (a tier's share). */
  setCap(cap: number): void {
    this.cap = Math.max(1, Math.min(this.max, cap))
    if (this.next >= this.cap) this.next = 0
  }

  /** Lay a piece (the oldest slot reused); `tint` 0xRRGGBB for a coloured pool. */
  add(p: RemainsPiece, tint = 0xffffff): number {
    const i = this.next
    this.next = (this.next + 1) % this.cap
    const s = (this.slots[i] ??= { ...p, q: new THREE.Quaternion(), born: 0, phase: -1 })
    const q = s.q
    Object.assign(s, p)
    s.q = q.copy(p.q)
    s.born = this.time
    s.phase = p.rise > 0 ? 0 : p.stand > 0 ? 1 : 2
    if (this.mesh.instanceColor) {
      this.mesh.setColorAt(i, _c.setHex(tint))
      this.mesh.instanceColor.needsUpdate = true
    }
    this.write(i, s, 0)
    if (i + 1 > this.used) {
      this.used = i + 1
      this.mesh.count = this.used
    }
    return i
  }

  /** Pieces standing (not empty). */
  live(): number {
    let n = 0
    for (let i = 0; i < this.used; i++) if (this.slots[i] && this.slots[i].phase >= 0) n++
    return n
  }

  /** Every live piece's middle and height (the test hook counts what is in view). */
  each(fn: (x: number, y: number, z: number, h: number) => void): void {
    for (let i = 0; i < this.used; i++) {
      const s = this.slots[i]
      if (!s || s.phase < 0) continue
      const sy = s.phase >= 2 ? s.stubSy : s.sy
      fn(s.x, s.y, s.z, sy * s.half * 2)
    }
  }

  /**
   * Pieces still standing whole (a tall crystal before its stand is over) within `clear` m of (x, z), past their
   * own half-width, break down to their stubs now (`onBreak` shatters them). The camera and the fighters call it
   * each tick: nothing has a collider, so a tall piece never stands inside a body or fills the screen. Returns
   * how many broke.
   */
  breakNear(x: number, z: number, clear: number): number {
    let n = 0
    for (let i = 0; i < this.used; i++) {
      const s = this.slots[i]
      if (!s || s.phase < 0 || s.phase > 1 || !(s.stand > 0)) continue
      if (!breaksNear(s.x - x, s.z - z, Math.max(s.sx, s.sz), clear)) continue
      s.phase = 2
      this.write(i, s, this.time - s.born)
      this.onBreak?.(s.x, s.y, s.z, Math.max(s.sx, s.sz) * 2)
      n++
    }
    return n
  }

  update(time: number): void {
    this.time = time
    let dirty = false
    for (let i = 0; i < this.used; i++) {
      const s = this.slots[i]
      if (!s || s.phase < 0) continue
      const age = time - s.born
      if (age >= s.life) {
        s.phase = -1
        _m.makeScale(0, 0, 0)
        this.mesh.setMatrixAt(i, _m)
        dirty = true
        continue
      }
      if (s.phase === 0) {
        if (age >= s.rise) s.phase = s.stand > 0 ? 1 : 2
        this.write(i, s, age)
        dirty = true
      } else if (s.phase === 1 && age >= s.stand) {
        s.phase = 2
        this.write(i, s, age)
        dirty = true
        this.onBreak?.(s.x, s.y, s.z, Math.max(s.sx, s.sz) * 2)
      } else if (age >= s.life - this.sink) {
        s.phase = 3
        this.write(i, s, age)
        dirty = true
      }
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true
  }

  private write(i: number, s: Slot, age: number): void {
    const k = remainsScale(age, s.life, this.sink, s.rise)
    const sy = (s.phase >= 2 ? s.stubSy : s.sy) * k
    // the piece keeps its foot where it was: a shorter (broken, growing or sinking) piece's middle comes down
    _up.set(0, 1, 0).applyQuaternion(s.q)
    const drop = (s.sy - sy) * s.half
    _p.set(s.x - _up.x * drop, s.y - _up.y * drop, s.z - _up.z * drop)
    const w = 0.4 + 0.6 * k
    _s.set(s.sx * (s.phase === 0 ? 1 : w), Math.max(1e-4, sy), s.sz * (s.phase === 0 ? 1 : w))
    this.mesh.setMatrixAt(i, _m.compose(_p, s.q, _s))
    this.mesh.instanceMatrix.needsUpdate = true
  }

  clear(): void {
    for (const s of this.slots) if (s) s.phase = -1
    _m.makeScale(0, 0, 0)
    for (let i = 0; i < this.used; i++) this.mesh.setMatrixAt(i, _m)
    this.mesh.instanceMatrix.needsUpdate = true
    this.used = 0
    this.next = 0
    this.mesh.count = 0
  }
}

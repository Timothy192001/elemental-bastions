// A body for everybody else in the base. The bodies are not made here: `make` is `createBaseHero` (hero/), or anything
// of that shape. One is made at a time, so that a party arriving together does not stop the picture.
import type * as THREE from 'three'
import type { CaptainState } from '../../../game/captain.ts'
import { animInterval } from '../../../game/smooth.ts'
import type { Visitor } from './client.ts'
import { PRESENCE } from './protocol.ts'

/** The part of a `BaseHero` that is used. */
export interface VisitorFigure {
  readonly root: THREE.Object3D
  readonly state: Pick<CaptainState, 'speed' | 'grounded' | 'vy' | 'turnRate' | 'lookYaw' | 'baseY'>
  update(dt: number, level?: number): void
  dispose(): void
}

export interface VisitorFiguresOptions {
  parent: THREE.Object3D
  /** e.g. `(v) => createBaseHero(v.faction, v.look)`; null = not to be had now, asked for again later */
  make: (v: Visitor) => Promise<VisitorFigure | null>
  /** bodies at the same time (a phone may want fewer than a full base): the nearest get them */
  most?: number
  groundAt?: (x: number, z: number) => number
}

export const FIGURES = {
  /** detail 0, 1, 2 up to these distances, 3 past them (m) */
  detail: [9, 17, 28] as readonly number[],
  /** who gets a body is looked at this often (s); one who has it keeps it unless another is this much nearer (m) */
  look: 0.5,
  keep: 3,
  /** a body that could not be had is asked for again after this long (s) */
  again: 5,
} as const

interface Entry {
  visitor: Visitor
  figure: VisitorFigure | null
  making: boolean
  here: boolean
  wait: number
  /** time its body has not lived through yet (s) */
  owed: number
  far: number
}

export class VisitorFigures {
  private readonly o: VisitorFiguresOptions
  private readonly most: number
  private readonly entries: Entry[] = []
  private busy = false
  private looked = 0
  private over = false

  constructor(o: VisitorFiguresOptions) {
    this.o = o
    this.most = o.most ?? PRESENCE.mostVisitors + 1
  }

  /** Bodies in the scene now. */
  get bodies(): number {
    let n = 0
    for (const e of this.entries) if (e.figure) n++
    return n
  }

  /** After `client.update`, once a frame. The camera's place decides detail and who comes first. */
  update(dt: number, visitors: readonly Visitor[], camX: number, camZ: number): void {
    if (this.over || !(dt > 0)) return
    this.match(visitors)
    this.looked -= dt
    const choose = this.looked <= 0
    if (choose) this.looked = FIGURES.look
    for (const e of this.entries) {
      e.far = Math.hypot(e.visitor.x - camX, e.visitor.z - camZ)
      e.wait -= dt
      const f = e.figure
      if (!f) continue
      const v = e.visitor
      const y = this.o.groundAt?.(v.x, v.z) ?? 0
      f.root.position.set(v.x, y, v.z)
      f.root.rotation.y = v.yaw
      // the walk over the ground is every frame's; the body itself moves as often as its distance deserves
      e.owed += dt
      if (e.owed + 1e-4 < animInterval(e.far, true)) continue
      const s = f.state
      s.speed = v.speed
      s.turnRate = v.turnRate
      s.grounded = true
      s.vy = s.lookYaw = 0
      s.baseY = y
      let level = 0
      while (level < FIGURES.detail.length && e.far > FIGURES.detail[level]) level++
      f.update(Math.min(e.owed, 0.1), level)
      e.owed = 0
    }
    if (choose) this.choose()
  }

  dispose(): void {
    this.over = true
    for (const e of this.entries) this.undress(e)
    this.entries.length = 0
  }

  private match(visitors: readonly Visitor[]): void {
    const list = this.entries
    for (const e of list) e.here = false
    for (const v of visitors) {
      let e: Entry | null = null
      for (const x of list) if (x.visitor === v) e = x
      if (e) e.here = true
      else list.push({ visitor: v, figure: null, making: false, here: true, wait: 0, owed: 0, far: 0 })
    }
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].here) continue
      this.undress(list[i])
      list.splice(i, 1)
    }
  }

  private choose(): void {
    let next: Entry | null = null
    for (const e of this.entries) {
      let nearer = 0
      const far = this.rank(e)
      for (const x of this.entries) if (x !== e && (this.rank(x) < far || (this.rank(x) === far && x.visitor.id < e.visitor.id))) nearer++
      if (nearer >= this.most) this.undress(e)
      else if (!e.figure && !e.making && e.wait <= 0 && (!next || e.far < next.far)) next = e
    }
    if (next && !this.busy) void this.dress(next)
  }
  private rank(e: Entry): number {
    return e.far - (e.figure || e.making ? FIGURES.keep : 0)
  }

  private async dress(e: Entry): Promise<void> {
    this.busy = e.making = true
    let f: VisitorFigure | null = null
    try {
      f = await this.o.make(e.visitor)
    } catch (err) {
      console.warn('A visitor could not be drawn:', err)
    }
    this.busy = e.making = false
    if (!f) {
      e.wait = FIGURES.again
      return
    }
    // (gone home meanwhile)
    if (this.over || !this.entries.includes(e)) return f.dispose()
    const v = e.visitor
    f.root.position.set(v.x, this.o.groundAt?.(v.x, v.z) ?? 0, v.z)
    f.root.rotation.y = v.yaw
    e.figure = f
    e.owed = 1 / 60
    this.o.parent.add(f.root)
    this.looked = 0 // (the next one at once)
  }

  private undress(e: Entry): void {
    if (!e.figure) return
    e.figure.root.removeFromParent()
    e.figure.dispose()
    e.figure = null
  }
}

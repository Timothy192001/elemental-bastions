// Each body's sweat, kept by its root and stepped from its animator (the one clock every captain has, in Base, Duel and
// every match): what the body does is read there, and what it leaves is written to its skin's uniform there. Nothing is
// made on a tick once a body is known: a record a body, made the first time it moves.
import type { Object3D, Vector4 } from 'three'
import { Exertion, type Working } from './rules.ts'
import { sweatUniform } from './shader.ts'

/** The most skin materials one body has (the head's skin; the hands share it). */
const MOST = 4
/** Ticks between looks for a body's skin while none has been found, and how many looks before giving up (a samurai). */
const LOOK_EVERY = 60
const LOOKS = 3
/** bodies the lab's read-out remembers */
const RING = 16

export interface SweatRecord {
  readonly ex: Exertion
  readonly seed: number
  animator: unknown
  readonly values: Vector4[]
  count: number
  looks: number
  wait: number
}

/** The sweat uniform a material carries (made the first time either the patch or a body asks for it). */
export function uniformOf(mat: { userData: Record<string, unknown> }): { value: Vector4 } {
  let u = mat.userData.astraSweat as { value: Vector4 } | undefined
  if (!u) mat.userData.astraSweat = u = sweatUniform(0)
  return u
}

const stack: Object3D[] = []

export class Tracker {
  private readonly bodies = new WeakMap<Object3D, SweatRecord>()
  private made = 0
  /** the last bodies met, held weakly (a body let go is forgotten here too) */
  private readonly ring: WeakRef<SweatRecord>[] = []
  /** a paused match: nobody works and nobody dries */
  paused = false
  /** 1: drops and fine film; 0: only the broad sheen (Low) */
  detail = 1

  /** The record of a body, if it has moved since it was made. */
  of(root: Object3D): SweatRecord | undefined {
    return this.bodies.get(root)
  }

  /** How many bodies have been met (for the tests and the lab). */
  get met(): number {
    return this.made
  }

  /** The levels of the last bodies met, newest last (the lab's read-out; not for a frame). */
  levels(): number[] {
    const out: number[] = []
    for (const w of this.ring) {
      const r = w.deref()
      if (r) out.push(Math.round(r.ex.level * 1000) / 1000)
    }
    return out
  }

  /** One tick of a body's animator. */
  tick(root: Object3D, animator: unknown, dt: number, s: Working): void {
    let r = this.bodies.get(root)
    if (!r) r = this.add(root)
    // a pooled body lent to somebody else gets a fresh animator: they start dry
    if (r.animator !== animator) {
      r.animator = animator
      r.ex.reset()
    }
    if (!this.paused) r.ex.step(dt, s)
    if (r.count === 0 && r.looks < LOOKS && --r.wait <= 0) this.look(root, r)
    if (r.count === 0) return
    const film = r.ex.film
    const beads = r.ex.beads
    const detail = this.detail
    for (let i = 0; i < r.count; i++) {
      const v = r.values[i]
      v.x = film
      v.y = beads
      v.z = detail
    }
  }

  /** A body handed to somebody new (`CaptainAnimator.sync`): dry again. */
  restart(root: Object3D): void {
    const r = this.bodies.get(root)
    if (!r) return
    r.ex.reset()
    for (let i = 0; i < r.count; i++) {
      r.values[i].x = 0
      r.values[i].y = 0
    }
  }

  private add(root: Object3D): SweatRecord {
    // each body its own scatter of drops (the golden ratio keeps neighbours apart)
    const n = ++this.made
    const seed = ((n * 0.618034) % 1) * 97 + 0.25
    const r: SweatRecord = { ex: new Exertion(), seed, animator: null, values: [], count: 0, looks: 0, wait: 0 }
    this.bodies.set(root, r)
    if (this.ring.length >= RING) this.ring.shift()
    this.ring.push(new WeakRef(r))
    return r
  }

  private look(root: Object3D, r: SweatRecord): void {
    r.looks++
    r.wait = LOOK_EVERY
    stack.length = 0
    stack.push(root)
    while (stack.length > 0 && r.count < MOST) {
      const o = stack.pop()!
      const mat = (o as { material?: unknown }).material as { userData?: Record<string, unknown> } | undefined
      if (mat && !Array.isArray(mat) && mat.userData?.heroSkin) {
        const v = uniformOf(mat as { userData: Record<string, unknown> }).value
        if (r.values.indexOf(v) < 0) {
          v.w = r.seed
          r.values.push(v)
          r.count = r.values.length
        }
      }
      for (let i = 0; i < o.children.length; i++) stack.push(o.children[i])
    }
    stack.length = 0
  }
}

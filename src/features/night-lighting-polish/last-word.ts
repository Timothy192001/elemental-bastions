// Numbers of a scene that somebody else sets, changed as it is drawn. A match writes some of its lights each frame and
// some only as it begins; whatever is found there that is not our own last word is taken as theirs, and what we write is
// worked out from theirs, never from ours. So nothing adds up, and it can all be given back at any time.
import * as THREE from 'three'

type Bag = Record<string, number>

/** One number: `bag[key]`. */
export class Num {
  /** theirs */
  base: number
  private mine: number
  private readonly bag: Bag
  private readonly key: string

  constructor(bag: object, key: string) {
    this.bag = bag as Bag
    this.key = key
    this.base = this.mine = this.bag[key]
  }

  read(): number {
    const now = this.bag[this.key]
    if (now !== this.mine) this.base = now
    return this.base
  }

  write(v: number): void {
    this.bag[this.key] = this.mine = v
  }

  back(): void {
    this.read()
    this.write(this.base)
  }
}

/** Three of them: a colour or a vector. Kept apart by kind and in plain arrays, so that a frame leaves no garbage. */
export class Three {
  /** theirs, as last read */
  readonly base = new Float64Array(3)
  private readonly mine = new Float64Array(3)
  private readonly colour: THREE.Color | null
  private readonly vector: THREE.Vector3 | null

  constructor(at: THREE.Color | THREE.Vector3) {
    this.colour = at instanceof THREE.Color ? at : null
    this.vector = at instanceof THREE.Color ? null : at
    this.mine.fill(NaN)
    this.read()
  }

  read(): Float64Array {
    const { base, mine, colour: c, vector: v } = this
    if (c) {
      if (c.r !== mine[0]) base[0] = c.r
      if (c.g !== mine[1]) base[1] = c.g
      if (c.b !== mine[2]) base[2] = c.b
    } else if (v) {
      if (v.x !== mine[0]) base[0] = v.x
      if (v.y !== mine[1]) base[1] = v.y
      if (v.z !== mine[2]) base[2] = v.z
    }
    return base
  }

  write(a: number, b: number, c: number): void {
    const { mine } = this
    mine[0] = a
    mine[1] = b
    mine[2] = c
    if (this.colour) {
      this.colour.r = a
      this.colour.g = b
      this.colour.b = c
    } else this.vector?.set(a, b, c)
  }

  /** From theirs a share of the way to one colour, and from there to the next. */
  lean(one: ArrayLike<number>, k: number, two: ArrayLike<number>, l: number, times = 1): void {
    const o = this.read()
    const x = o[0] + (one[0] - o[0]) * k
    const y = o[1] + (one[1] - o[1]) * k
    const z = o[2] + (one[2] - o[2]) * k
    this.write((x + (two[0] - x) * l) * times, (y + (two[1] - y) * l) * times, (z + (two[2] - z) * l) * times)
  }

  scale(k: number): void {
    const o = this.read()
    this.write(o[0] * k, o[1] * k, o[2] * k)
  }

  back(): void {
    const o = this.read()
    this.write(o[0], o[1], o[2])
  }
}

/** An empty object that is asked right before each draw, when three.js brings the scene's places up to date: after everything
 *  else has set its lights, before any light is read. Nothing of the scene's own hooks is touched (several features wrap those). */
export class Asked extends THREE.Object3D {
  private readonly say: () => void

  constructor(name: string, say: () => void) {
    super()
    this.name = name
    this.say = say
  }

  override updateMatrixWorld(force?: boolean): void {
    super.updateMatrixWorld(force)
    this.say()
  }
}

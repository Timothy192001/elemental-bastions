// The drawer's Particles setting, live, on all the pools there are: the sprites of `fx.ts` and `earth-debris.ts` (which
// read `LOAD_SHED`), the soft cards (`plumes()`), and in the walkable city the drifting motes, the chimneys' smoke, the
// forge's sparks and the cannons' puffs. Each keeps its shaders and its size; fewer of its particles are made or drawn.
import * as THREE from 'three'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import type { Plumes } from '../../game/plume-visuals.ts'

/** Lets `share` of what it is asked about through, evenly. */
export class Thinner {
  private owed = 0
  pass(share: number): boolean {
    if (share >= 1) return true
    this.owed += share
    if (this.owed < 0.999) return false
    this.owed -= 1
    return true
  }
}

type Shed = Pick<typeof LOAD_SHED, 'share' | 'grow' | 'cover'>

/** Puts the player's share on top of the frame budget's: whatever that writes is kept, and read back times `share()`.
 *  Returns what takes it off again. */
export function capShed(share: () => number, shed: Shed = LOAD_SHED): () => void {
  const asked = { share: shed.share, grow: shed.grow, cover: shed.cover }
  // (the same sums as `shed()` in frame-budget.ts, on the smaller share)
  const read: Record<keyof Shed, () => number> = {
    share: () => asked.share * share(),
    grow: () => asked.grow * Math.pow(share(), -0.22),
    cover: () => asked.cover - 0.4 * asked.share * (1 - share()),
  }
  const keys = ['share', 'grow', 'cover'] as const
  for (const k of keys) Object.defineProperty(shed, k, { configurable: true, enumerable: true, get: read[k], set: (v: number) => (asked[k] = v) })
  return () => {
    for (const k of keys) Object.defineProperty(shed, k, { configurable: true, enumerable: true, writable: true, value: asked[k] })
  }
}

/** What a card is told: thirteen numbers at most (`coil`). Named, for a list of them would be made for every particle. */
type Card = (a?: number, b?: number, c?: number, d?: number, e?: number, f?: number, g?: number, h?: number, i?: number, j?: number, k?: number, l?: number, m?: number) => void

const CARDS = ['flame', 'smoke', 'wisp', 'coil'] as const
type Cards = Pick<Plumes, (typeof CARDS)[number]>

/** Thins the cards of one pool (its bursts are made of the same four). A glow is a light, not a particle. */
export function capCards(pool: Cards, share: () => number): () => void {
  const thin = new Thinner()
  const own = pool as unknown as Record<string, Card>
  const made = CARDS.map((k) => {
    const was = own[k]
    const mine: Card = (a, b, c, d, e, f, g, h, i, j, l, m, n) => {
      if (thin.pass(share())) was.call(pool, a, b, c, d, e, f, g, h, i, j, l, m, n)
    }
    own[k] = mine
    return [k, mine] as const
  })
  return () => {
    // (the class's own method shows again)
    for (const [k, mine] of made) if (own[k] === mine) delete own[k]
  }
}

/** 0..n-1 in an order whose every beginning is spread over the whole. */
export function evenOrder(n: number): number[] {
  const bits = Math.ceil(Math.log2(Math.max(2, n)))
  const out: number[] = []
  for (let i = 0; i < 1 << bits; i++) {
    let r = 0
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b)
    if (r < n) out.push(r)
  }
  return out
}

/** Fixed cards: drawn from the first on, as many as the share says. */
const STILL = ['city-motes', 'city-smoke']
/** Rings of slots written as particles are made: the attribute whose fourth number is the life of one. */
const RINGS: Readonly<Record<string, string>> = { 'city-forge-sparks': 'aGo', 'wall-defense-puffs': 'iMove' }

interface Capped {
  apply(share: number): void
  undo(): void
}

function still(mesh: THREE.Mesh): Capped | null {
  const g = mesh.geometry
  if (!(g instanceof THREE.InstancedBufferGeometry) || !Number.isFinite(g.instanceCount)) return null
  const full = g.instanceCount
  // smoke is laid out chimney by chimney: mixed, so that fewer puffs thin every column instead of putting some out
  if (mesh.name === 'city-smoke') {
    const order = evenOrder(full)
    for (const a of Object.values(g.attributes)) {
      if (!(a instanceof THREE.InstancedBufferAttribute)) continue
      const from = a.array.slice()
      order.forEach((at, i) => a.array.set(from.subarray(at * a.itemSize, (at + 1) * a.itemSize), i * a.itemSize))
      a.needsUpdate = true
    }
  }
  return {
    apply: (share) => (g.instanceCount = full && Math.max(1, Math.round(full * share))),
    undo: () => (g.instanceCount = full),
  }
}

function ring(mesh: THREE.Mesh, attribute: string, share: () => number): Capped | null {
  const a = mesh.geometry.getAttribute(attribute) as THREE.InstancedBufferAttribute | undefined
  if (!a) return null
  const thin = new Thinner()
  const was = a.setXYZW
  // (one that is not to be is over before it is drawn)
  a.setXYZW = function (i, x, y, z, w) {
    return was.call(this, i, x, y, z, w <= 0 || thin.pass(share()) ? w : 1e-5)
  }
  return { apply: () => undefined, undo: () => (a.setXYZW = was) }
}

/** The pools that stand in one city's scene. */
export class CityParticles {
  private readonly pools = new Map<THREE.Object3D, Capped>()
  private readonly scene: THREE.Scene
  private readonly share: () => number
  private stood = -1
  private at = -1

  constructor(scene: THREE.Scene, share: () => number) {
    this.scene = scene
    this.share = share
  }

  /** Before a draw. The city's views and the raid come and go as children of the scene: then it looks through it anew. */
  update(): void {
    const share = this.share()
    const { length } = this.scene.children
    if (length === this.stood && share === this.at) return
    if (length !== this.stood) this.find()
    this.stood = length
    this.at = share
    for (const p of this.pools.values()) p.apply(share)
  }

  private find(): void {
    const seen = new Set<THREE.Object3D>()
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const attribute = RINGS[o.name]
      if (!attribute && !STILL.includes(o.name)) return
      seen.add(o)
      if (this.pools.has(o)) return
      const p = attribute ? ring(o, attribute, this.share) : still(o)
      if (p) this.pools.set(o, p)
    })
    for (const o of this.pools.keys()) if (!seen.has(o)) this.pools.delete(o)
  }

  undo(): void {
    for (const p of this.pools.values()) p.undo()
    this.pools.clear()
    this.stood = -1
  }
}

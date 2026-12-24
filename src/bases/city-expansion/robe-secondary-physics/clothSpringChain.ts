// Hanging cloth as short chains of points on damped springs. Pure numbers: no DOM, no three.js.
//
// The host says each frame where every point WOULD be if the cloth were stiff (its place in the clip's pose). A chain
// carries how far each point is away from there. Being carried (a run, a turn, a flip, a kick) leaves the points
// behind, air pushes them, a damped spring brings them home; then constraints have the last word: every link keeps its
// length, neighbouring panels stay together, and nothing goes into a leg, the trunk or the head.
//
// Everything lives in arrays made by `build`; `step` allocates nothing.

export interface LinkPreset {
  /** how quickly it swings (rad/s) and how soon it is still (share of critical damping) */
  speed: number
  damp: number
  /** the share of its own weight it feels when the body speeds up, turns or goes over (1 = all of it) */
  inertia: number
  /** m/s2 for each m/s of air past it */
  drag: number
  /** m/s2 with which it falls away from the pose when that does not hang straight down */
  sag: number
  /** m/s2 of flutter for each m/s of air past it */
  flutter: number
  /** the furthest it may swing, as a share of the link's length: away from the body, into it, to either side */
  out: number
  into: number
  side: number
}

export const SOLVER = {
  /** steps a second, close up and far off */
  rate: 120,
  farRate: 60,
  /** the most steps in one frame, and the longest frame that is not a pause (s) */
  most: 24,
  pause: 0.3,
  /** the pose's speed is taken over this long (s): a frame's jitter is no push */
  ease: 0.035,
  /** the hardest push it feels (m/s2), and the fastest a point leaves its place (m/s) */
  pushMost: 70,
  fastest: 7,
  /** put somewhere else, not carried there: further than this (m), and this much more per second of the frame (m/s) */
  leap: 1.5,
  leapSpeed: 30,
  /** rounds of constraints a step */
  rounds: 2,
  /** two tied points stay between these shares of the distance the pose gives them */
  tieLeast: 0.85,
  tieMost: 1.15,
  /** the share of the way out of the body cloth is moved in one round: out at once, but never with a snap */
  give: 0.35,
  /** air is felt up to here (m/s) */
  airMost: 16,
} as const

export interface ChainSpec {
  /** one for each link, from the body down */
  links: readonly LinkPreset[]
  /** its own beat, so that no two flutter in step (radians) */
  phase?: number
  /** how heavy its cloth is (1 = usual) */
  weight?: number
}

const TAU = Math.PI * 2
const finite = (v: number): number => (Number.isFinite(v) ? v : 0)

/** Collects chains, tied points and body capsules; `build` lays them out. */
export class ClothChainBuilder {
  readonly chains: { first: number; spec: ChainSpec }[] = []
  readonly ties: [number, number][] = []
  readonly capsules: number[] = []
  readonly keep: { node: number; capsule: number; clear: number }[] = []
  nodes = 0

  /** The chain's number; its points are `first` (where it hangs from) and one more for each link. */
  chain(spec: ChainSpec): { chain: number; first: number } {
    const first = this.nodes
    this.nodes += spec.links.length + 1
    this.chains.push({ first, spec })
    return { chain: this.chains.length - 1, first }
  }

  /** Two points that stay near each other (neighbouring panels of one robe). */
  tie(a: number, b: number): void {
    this.ties.push([a, b])
  }

  /** A capsule of the body, `radius` thick (m). */
  capsule(radius: number): number {
    this.capsules.push(radius)
    return this.capsules.length - 1
  }

  /**
   * Keeps a point out of a capsule. `rest`: how far it is from its middle line as the robe was made; cloth that was
   * made closer than the radius is held at that distance, not pushed off the body.
   */
  avoid(node: number, capsule: number, rest = Infinity): void {
    this.keep.push({ node, capsule, clear: Math.min(this.capsules[capsule], rest) })
  }

  build(): ClothSpringChains {
    return new ClothSpringChains(this)
  }
}

export class ClothSpringChains {
  readonly nodeCount: number
  readonly chainCount: number
  /** Written by the host before `step`: every point in the pose (world, m), xyz each. */
  readonly target: Float64Array
  /** ... for each chain, square to each other: unit vectors away from the body and along it, and its own "down". */
  readonly out: Float64Array
  readonly side: Float64Array
  readonly down: Float64Array
  /** ... the air at each chain (m/s) */
  readonly air: Float64Array
  /** ... the two ends of every capsule (world, m), xyz xyz each */
  readonly capsule: Float64Array
  /** Read by the host after `step`: where every point is (world, m). */
  readonly position: Float64Array

  private readonly first: Int32Array
  private readonly last: Int32Array
  private readonly phase: Float64Array
  private readonly beat: Float64Array
  private readonly chainOf: Int32Array
  /** the point it hangs on, or -1 for a chain's first */
  private readonly above: Int32Array
  private readonly k: Float64Array
  private readonly c: Float64Array
  private readonly inertia: Float64Array
  private readonly drag: Float64Array
  private readonly sag: Float64Array
  private readonly flutter: Float64Array
  private readonly mostOut: Float64Array
  private readonly mostInto: Float64Array
  private readonly mostSide: Float64Array

  /** away from its place in the pose, and how fast that changes */
  private readonly r: Float64Array
  private readonly w: Float64Array
  private readonly was: Float64Array
  private readonly speed: Float64Array
  private readonly push: Float64Array
  private readonly now: Float64Array
  private readonly before: Float64Array
  private readonly capWas: Float64Array
  /** each chain's three ways (out, side, down) as they were a frame ago */
  private readonly ways: Float64Array
  private readonly capNow: Float64Array

  private readonly tieA: Int32Array
  private readonly tieB: Int32Array
  private readonly keepNode: Int32Array
  private readonly keepCap: Int32Array
  private readonly keepClear: Float64Array
  private began = false

  constructor(b: ClothChainBuilder) {
    const n = (this.nodeCount = b.nodes)
    const m = (this.chainCount = b.chains.length)
    const f = (size: number): Float64Array => new Float64Array(size)
    this.target = f(n * 3)
    this.position = f(n * 3)
    this.r = f(n * 3)
    this.w = f(n * 3)
    this.was = f(n * 3)
    this.speed = f(n * 3)
    this.push = f(n * 3)
    this.now = f(n * 3)
    this.before = f(n * 3)
    this.out = f(m * 3)
    this.side = f(m * 3)
    this.down = f(m * 3)
    this.air = f(m * 3)
    this.ways = f(m * 9)
    this.first = new Int32Array(m)
    this.last = new Int32Array(m)
    this.phase = f(m)
    this.beat = f(m)
    this.chainOf = new Int32Array(n)
    this.above = new Int32Array(n).fill(-1)
    this.k = f(n)
    this.c = f(n)
    this.inertia = f(n)
    this.drag = f(n)
    this.sag = f(n)
    this.flutter = f(n)
    this.mostOut = f(n)
    this.mostInto = f(n)
    this.mostSide = f(n)
    b.chains.forEach(({ first, spec }, i) => {
      const heavy = spec.weight ?? 1
      this.first[i] = first
      this.last[i] = first + spec.links.length
      this.phase[i] = this.beat[i] = spec.phase ?? 0
      this.chainOf[first] = i
      spec.links.forEach((p, j) => {
        const at = first + j + 1
        const speed = p.speed / Math.sqrt(heavy)
        this.chainOf[at] = i
        this.above[at] = at - 1
        this.k[at] = speed * speed
        this.c[at] = 2 * p.damp * speed
        this.inertia[at] = p.inertia
        this.drag[at] = p.drag / heavy
        this.sag[at] = p.sag
        this.flutter[at] = p.flutter / heavy
        this.mostOut[at] = p.out
        this.mostInto[at] = p.into
        this.mostSide[at] = p.side
      })
    })
    this.capsule = f(b.capsules.length * 6)
    this.capWas = f(b.capsules.length * 6)
    this.capNow = f(b.capsules.length * 6)
    this.tieA = Int32Array.from(b.ties, (t) => t[0])
    this.tieB = Int32Array.from(b.ties, (t) => t[1])
    this.keepNode = Int32Array.from(b.keep, (x) => x.node)
    this.keepCap = Int32Array.from(b.keep, (x) => x.capsule)
    this.keepClear = Float64Array.from(b.keep, (x) => x.clear)
  }

  /** At rest, wherever the pose is next. */
  reset(): void {
    this.began = false
    this.r.fill(0)
    this.w.fill(0)
    this.speed.fill(0)
    this.push.fill(0)
    this.beat.set(this.phase)
  }

  /** How far a point is from its place in the pose (m). */
  offset(node: number): number {
    const i = node * 3
    return Math.sqrt(this.r[i] ** 2 + this.r[i + 1] ** 2 + this.r[i + 2] ** 2)
  }

  /** One frame. `size`: how many metres of the world one of the body's is; `far`: fewer steps, for a body far off. */
  step(dt: number, size = 1, far = false): void {
    if (!(dt > 0)) return
    if (!this.known()) return this.stay()
    if (!this.began || dt > SOLVER.pause || this.leapt(dt, size)) {
      this.reset()
      this.began = true
      this.was.set(this.target)
      this.capWas.set(this.capsule)
      this.position.set(this.target)
      this.remember()
      return
    }
    this.turnAlong()
    this.carry(dt)
    const steps = Math.min(SOLVER.most, Math.max(1, Math.ceil(dt * (far ? SOLVER.farRate : SOLVER.rate) - 1e-6)))
    const h = dt / steps
    for (let s = 1; s <= steps; s++) {
      const u = s / steps
      for (let i = 0; i < this.now.length; i++) this.now[i] = this.was[i] + (this.target[i] - this.was[i]) * u
      for (let i = 0; i < this.capNow.length; i++) this.capNow[i] = this.capWas[i] + (this.capsule[i] - this.capWas[i]) * u
      this.swing(h)
      for (let round = 0; round < SOLVER.rounds; round++) {
        this.limit()
        this.together()
        this.lengths()
        this.clear(size)
      }
      this.settle(h)
    }
    this.was.set(this.target)
    this.capWas.set(this.capsule)
    for (let i = 0; i < this.position.length; i++) this.position[i] = this.target[i] + this.r[i]
  }

  private known(): boolean {
    let sum = 0
    for (let i = 0; i < this.target.length; i++) sum += this.target[i]
    for (let i = 0; i < this.capsule.length; i++) sum += this.capsule[i]
    return Number.isFinite(sum)
  }

  /** No pose to hang on: nothing is drawn from nonsense, and the next good frame starts at rest. */
  private stay(): void {
    this.reset()
    for (let i = 0; i < this.position.length; i++) this.position[i] = finite(this.target[i])
  }

  private leapt(dt: number, size: number): boolean {
    const most = (SOLVER.leap + SOLVER.leapSpeed * dt) * size
    for (let c = 0; c < this.chainCount; c++) {
      const i = this.first[c] * 3
      const x = this.target[i] - this.was[i]
      const y = this.target[i + 1] - this.was[i + 1]
      const z = this.target[i + 2] - this.was[i + 2]
      if (x * x + y * y + z * z > most * most) return true
    }
    return false
  }

  private remember(): void {
    const { ways, out, side, down } = this
    for (let c = 0; c < this.chainCount; c++)
      for (let a = 0; a < 3; a++) {
        ways[c * 9 + a] = out[c * 3 + a]
        ways[c * 9 + 3 + a] = side[c * 3 + a]
        ways[c * 9 + 6 + a] = down[c * 3 + a]
      }
  }

  /**
   * A swing is the body's own: it turns with it. (Held to the world instead, a turning body would brake its own cloth,
   * and nothing would fly out in a spin. What a turn does to the cloth is in how it carries the points: `carry`.)
   */
  private turnAlong(): void {
    const { r, w, ways, out, side, down } = this
    for (let n = 0; n < this.nodeCount; n++) {
      if (this.above[n] < 0) continue
      const i = n * 3
      const v = this.chainOf[n] * 3
      const o = v * 3
      for (let which = 0; which < 2; which++) {
        const x = which ? w : r
        const a = x[i] * ways[o] + x[i + 1] * ways[o + 1] + x[i + 2] * ways[o + 2]
        const b = x[i] * ways[o + 3] + x[i + 1] * ways[o + 4] + x[i + 2] * ways[o + 5]
        const c = x[i] * ways[o + 6] + x[i + 1] * ways[o + 7] + x[i + 2] * ways[o + 8]
        for (let k = 0; k < 3; k++) x[i + k] = out[v + k] * a + side[v + k] * b + down[v + k] * c
      }
    }
    this.remember()
  }

  /** How the pose carries every point this frame: its speed, and the push that leaves the cloth behind. */
  private carry(dt: number): void {
    const { target, was, speed, push } = this
    const ease = 1 - Math.exp(-dt / SOLVER.ease)
    for (let n = 0; n < this.nodeCount; n++) {
      const i = n * 3
      let sum = 0
      for (let a = i; a < i + 3; a++) {
        const dv = ((target[a] - was[a]) / dt - speed[a]) * ease
        speed[a] += dv
        push[a] = -dv / dt
        sum += push[a] * push[a]
      }
      const cut = Math.min(1, SOLVER.pushMost / Math.max(1e-6, Math.sqrt(sum))) * this.inertia[n]
      push[i] *= cut
      push[i + 1] *= cut
      push[i + 2] *= cut
    }
  }

  private swing(h: number): void {
    const { r, w, speed, push, now, before, out, side, down, air } = this
    before.set(r)
    for (let c = 0; c < this.chainCount; c++) {
      const v = c * 3
      const top = this.first[c]
      // the air past the chain's end sets how fast it beats
      const e = this.last[c] * 3
      const past = Math.min(SOLVER.airMost, Math.sqrt((air[v] - speed[e]) ** 2 + (air[v + 1] - speed[e + 1]) ** 2 + (air[v + 2] - speed[e + 2]) ** 2))
      this.beat[c] += h * TAU * (0.55 + past * 0.13)
      for (let n = top + 1; n <= this.last[c]; n++) {
        const i = n * 3
        const p = i - 3
        // a wave that runs down the cloth: every link a little after the one above
        const lag = (n - top - 1) * 1.1
        const beat = this.beat[c] - lag
        const flap = past * this.flutter[n]
        const flapOut = flap * (0.6 * Math.sin(beat * 1.7 + 0.8) + 0.4 * Math.sin(beat * 2.9))
        const flapSide = flap * (0.65 * Math.sin(beat) + 0.35 * Math.sin(beat * 2.3 + 1.9))
        // stiffer toward the end of its reach, so that it eases into its limits
        const lx = now[i] - now[p]
        const ly = now[i + 1] - now[p + 1]
        const lz = now[i + 2] - now[p + 2]
        const long = Math.max(1e-6, Math.sqrt(lx * lx + ly * ly + lz * lz))
        const dx = r[i] - r[p]
        const dy = r[i + 1] - r[p + 1]
        const dz = r[i + 2] - r[p + 2]
        const reach = Math.sqrt(dx * dx + dy * dy + dz * dz) / (long * Math.max(1e-6, this.mostOut[n]))
        const k = this.k[n] * (1 + 0.6 * reach * reach)
        const { drag, sag } = this
        for (let a = 0; a < 3; a++) {
          const blow = Math.max(-SOLVER.airMost, Math.min(SOLVER.airMost, air[v + a] - speed[i + a]))
          const fall = sag[n] * ((a === 1 ? -1 : 0) - down[v + a])
          const f = -k * (r[i + a] - r[p + a]) + this.c[n] * w[p + a] + push[i + a] + drag[n] * blow + fall + flapOut * out[v + a] + flapSide * side[v + a]
          w[i + a] = (w[i + a] + f * h) / (1 + (this.c[n] + drag[n]) * h)
        }
        for (let a = 0; a < 3; a++) r[i + a] += w[i + a] * h
      }
    }
  }

  /** No link leans further out, in or aside than its cloth allows. */
  private limit(): void {
    const { r, now, out, side } = this
    for (let n = 0; n < this.nodeCount; n++) {
      if (this.above[n] < 0) continue
      const i = n * 3
      const p = i - 3
      const v = this.chainOf[n] * 3
      const long = Math.sqrt((now[i] - now[p]) ** 2 + (now[i + 1] - now[p + 1]) ** 2 + (now[i + 2] - now[p + 2]) ** 2)
      const dx = r[i] - r[p]
      const dy = r[i + 1] - r[p + 1]
      const dz = r[i + 2] - r[p + 2]
      const a = dx * out[v] + dy * out[v + 1] + dz * out[v + 2]
      const b = dx * side[v] + dy * side[v + 1] + dz * side[v + 2]
      const da = Math.max(-this.mostInto[n] * long, Math.min(this.mostOut[n] * long, a)) - a
      const db = Math.max(-this.mostSide[n] * long, Math.min(this.mostSide[n] * long, b)) - b
      r[i] += out[v] * da + side[v] * db
      r[i + 1] += out[v + 1] * da + side[v + 1] * db
      r[i + 2] += out[v + 2] * da + side[v + 2] * db
    }
  }

  /** Neighbouring panels neither part nor pile up. */
  private together(): void {
    const { r, now } = this
    for (let t = 0; t < this.tieA.length; t++) {
      const i = this.tieA[t] * 3
      const j = this.tieB[t] * 3
      const qx = now[i] - now[j]
      const qy = now[i + 1] - now[j + 1]
      const qz = now[i + 2] - now[j + 2]
      const x = qx + r[i] - r[j]
      const y = qy + r[i + 1] - r[j + 1]
      const z = qz + r[i + 2] - r[j + 2]
      const rest = Math.sqrt(qx * qx + qy * qy + qz * qz)
      const d = Math.sqrt(x * x + y * y + z * z)
      if (d < 1e-6) continue
      const want = Math.max(rest * SOLVER.tieLeast, Math.min(rest * SOLVER.tieMost, d))
      const k = ((want - d) / d) * 0.5
      r[i] += x * k
      r[i + 1] += y * k
      r[i + 2] += z * k
      r[j] -= x * k
      r[j + 1] -= y * k
      r[j + 2] -= z * k
    }
  }

  /** Cloth does not stretch: every link is as long as the pose has it, from the body down. */
  private lengths(): void {
    const { r, now } = this
    for (let n = 0; n < this.nodeCount; n++) {
      if (this.above[n] < 0) continue
      const i = n * 3
      const p = i - 3
      const lx = now[i] - now[p]
      const ly = now[i + 1] - now[p + 1]
      const lz = now[i + 2] - now[p + 2]
      const x = lx + r[i] - r[p]
      const y = ly + r[i + 1] - r[p + 1]
      const z = lz + r[i + 2] - r[p + 2]
      const d = Math.sqrt(x * x + y * y + z * z)
      if (d < 1e-6) continue
      const k = Math.sqrt(lx * lx + ly * ly + lz * lz) / d - 1
      r[i] += x * k
      r[i + 1] += y * k
      r[i + 2] += z * k
    }
  }

  /** Out of the legs, the trunk and the head. */
  private clear(size: number): void {
    const { r, now, capNow } = this
    for (let j = 0; j < this.keepNode.length; j++) {
      const i = this.keepNode[j] * 3
      const c = this.keepCap[j] * 6
      const ax = capNow[c]
      const ay = capNow[c + 1]
      const az = capNow[c + 2]
      const bx = capNow[c + 3] - ax
      const by = capNow[c + 4] - ay
      const bz = capNow[c + 5] - az
      const px = now[i] + r[i] - ax
      const py = now[i + 1] + r[i + 1] - ay
      const pz = now[i + 2] + r[i + 2] - az
      const u = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / Math.max(1e-9, bx * bx + by * by + bz * bz)))
      const x = px - bx * u
      const y = py - by * u
      const z = pz - bz * u
      const d = Math.sqrt(x * x + y * y + z * z)
      const clear = this.keepClear[j] * size
      if (d >= clear || d < 1e-6) continue
      const k = (clear / d - 1) * SOLVER.give
      r[i] += x * k
      r[i + 1] += y * k
      r[i + 2] += z * k
    }
  }

  /** What the constraints left of the step is the speed it goes on with. */
  private settle(h: number): void {
    const { r, w, before } = this
    for (let n = 0; n < this.nodeCount; n++) {
      if (this.above[n] < 0) continue
      const i = n * 3
      const x = (r[i] - before[i]) / h
      const y = (r[i + 1] - before[i + 1]) / h
      const z = (r[i + 2] - before[i + 2]) / h
      const cut = Math.min(1, SOLVER.fastest / Math.max(1e-6, Math.sqrt(x * x + y * y + z * z)))
      w[i] = x * cut
      w[i + 1] = y * cut
      w[i + 2] = z * cut
    }
  }
}

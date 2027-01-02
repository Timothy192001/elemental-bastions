// Where the front is (pure, no page, no Three): along each of the three roads from the camp to the wall, how far the
// attackers have come, where the garrison stands, and who holds each stretch of the road. Made once a siege; after that
// nothing is allocated: soldiers are counted into fixed arrays and the view is the same objects all along.

export const LANES = ['left', 'center', 'right'] as const
export type LaneId = (typeof LANES)[number]

/** Who holds a stretch. */
export const HOLD = { open: 0, attacker: 1, defender: 2, contested: 3 } as const
export type Hold = (typeof HOLD)[keyof typeof HOLD]

export const FRONT = {
  /** Stretches of each road from the camp's edge to the wall's face. */
  stretches: 12,
  /** s between two counts. */
  every: 0.25,
  /** how fast the front line is eased after where it is (1/s): it does not jump when one man runs ahead */
  ease: 2.4,
  /** m of the road's line a soldier further off than this is still counted to its nearest road, but not before the camp */
  behind: 4,
} as const

/** A road as the siege's field has it: its points from the camp towards the wall. */
export interface Road { readonly line: readonly { readonly x: number; readonly z: number }[] }

/** One road's front. The same object all along: read it, never keep what it says. */
export interface LaneFront {
  readonly id: LaneId
  /** z of the front line (m; the camp is at `from`, the wall's face at `to`). Eased. */
  readonly front: number
  /** z of the foremost attacker and of the garrison's nearest man on the road; NaN: nobody. */
  readonly attacker: number
  readonly defender: number
  /** soldiers of each side on this road outside the walls */
  readonly attackers: number
  readonly defenders: number
  /** who holds each stretch, camp first (`HOLD`) */
  readonly held: readonly number[]
  /** the share of the road the attackers have taken, 0 at the camp, 1 at the wall */
  readonly share: number
}

/** The whole front, the same object all along. */
export interface FrontView {
  /** 'outer' before the wall, 'inner' through it, 'closed' while it falls and after the end */
  readonly stage: 'outer' | 'inner' | 'closed'
  readonly from: number
  readonly to: number
  readonly lanes: readonly LaneFront[]
  /** s since the siege began */
  readonly time: number
}

interface Lane {
  id: LaneId
  front: number
  attacker: number
  defender: number
  attackers: number
  defenders: number
  held: Uint8Array
  share: number
}

// Keep the counters and typed arrays private. Readers get live accessors
// built once, even for the individual stretches.
function readLane(l: Lane): LaneFront {
  const held: number[] = []
  for (let i = 0; i < l.held.length; i++) {
    Object.defineProperty(held, i, { enumerable: true, get: () => l.held[i] })
  }
  return Object.freeze({
    id: l.id, held: Object.freeze(held),
    get front() { return l.front },
    get share() { return l.share },
    get attacker() { return l.attacker },
    get defender() { return l.defender },
    get attackers() { return l.attackers },
    get defenders() { return l.defenders },
  })
}

export class FrontLine implements FrontView {
  readonly view: FrontView
  stage: 'outer' | 'inner' | 'closed' = 'outer'
  readonly from: number
  readonly to: number
  readonly lanes: readonly LaneFront[]
  time = 0
  private readonly own: Lane[]
  /** each road's x at every whole metre from `from` to `to` */
  private readonly across: Float32Array
  private readonly rows: number
  /** per road and stretch, the men of each side counted this time */
  private readonly att: Uint16Array
  private readonly def: Uint16Array
  private readonly span: number
  private first = true

  constructor(roads: Readonly<Record<LaneId, Road>>, from: number, to: number) {
    this.from = from
    this.to = to
    this.span = Math.max(1, to - from)
    this.rows = Math.max(2, Math.ceil(this.span) + 1)
    this.across = new Float32Array(LANES.length * this.rows)
    for (let l = 0; l < LANES.length; l++) {
      const line = roads[LANES[l]].line
      for (let r = 0; r < this.rows; r++) this.across[l * this.rows + r] = xAt(line, from + r)
    }
    const n = FRONT.stretches
    this.att = new Uint16Array(LANES.length * n)
    this.def = new Uint16Array(LANES.length * n)
    this.own = LANES.map((id) => ({ id, front: from, attacker: NaN, defender: NaN, attackers: 0, defenders: 0, held: new Uint8Array(n), share: 0 }))
    this.lanes = Object.freeze(this.own.map(readLane))
    const source = this
    this.view = Object.freeze({
      from, to, lanes: this.lanes,
      get time() { return source.time },
      get stage() { return source.stage },
    })
  }

  /** The road a spot is on: the nearest of the three. */
  laneOf(x: number, z: number): number {
    let r = Math.round(z - this.from)
    if (r < 0) r = 0
    else if (r >= this.rows) r = this.rows - 1
    let best = 0
    let near = Infinity
    for (let l = 0; l < LANES.length; l++) {
      const d = Math.abs(x - this.across[l * this.rows + r])
      if (d < near) {
        near = d
        best = l
      }
    }
    return best
  }

  /** The stretch a z is in, 0 at the camp. */
  stretchOf(z: number): number {
    const k = Math.floor(((z - this.from) / this.span) * FRONT.stretches)
    return k < 0 ? 0 : k >= FRONT.stretches ? FRONT.stretches - 1 : k
  }

  /** A new count begins. */
  begin(): void {
    this.att.fill(0)
    this.def.fill(0)
    for (let i = 0; i < this.own.length; i++) {
      const l = this.own[i]
      l.attacker = l.defender = NaN
      l.attackers = l.defenders = 0
    }
  }

  // Pass the existing member across the module boundary. Passing both
  // coordinates separately can box two doubles per soldier on Node 22.
  track(attacker: boolean, member: { x: number; z: number }): void {
    this.add(attacker, member.x, member.z)
  }

  /** Somebody stands here. Men behind the camp's edge or past the wall's face are on no road. */
  add(attacker: boolean, x: number, z: number): void {
    if (z < this.from - FRONT.behind || z > this.to + 1) return
    const index = this.laneOf(x, z)
    const l = this.own[index]
    const k = index * FRONT.stretches + this.stretchOf(z)
    if (attacker) {
      if (!(l.attacker >= z)) l.attacker = z
      l.attackers++
      if (this.att[k] < 65535) this.att[k]++
    } else {
      if (!(l.defender <= z)) l.defender = z
      l.defenders++
      if (this.def[k] < 65535) this.def[k]++
    }
  }

  /** The count is done: `dt` s since the last one. */
  end(dt: number, stage: 'outer' | 'inner' | 'closed'): void {
    this.stage = stage
    this.time += dt
    const n = FRONT.stretches
    const k = this.first ? 1 : Math.min(1, dt * FRONT.ease)
    this.first = false
    for (let i = 0; i < this.own.length; i++) {
      const l = this.own[i]
      const want = stage === 'outer' ? this.target(l) : this.to
      l.front += (want - l.front) * (stage === 'outer' ? k : 1)
      l.share = Math.max(0, Math.min(1, (l.front - this.from) / this.span))
      const line = this.stretchOf(l.front)
      for (let s = 0; s < n; s++) {
        if (stage !== 'outer') {
          // (through the wall, or the wall falling: the whole road behind is the attackers')
          l.held[s] = HOLD.attacker
          continue
        }
        const a = this.att[i * n + s]
        const d = this.def[i * n + s]
        l.held[s] = a && d ? HOLD.contested : a ? HOLD.attacker : d ? HOLD.defender : s < line ? HOLD.attacker : s > line ? HOLD.defender : HOLD.open
      }
    }
  }

  /** Where the two armies meet on a road: halfway between the foremost attacker and the garrison's nearest man. */
  private target(l: Lane): number {
    const a = l.attacker
    const d = l.defender
    let z: number
    if (a === a && d === d) z = (a + d) / 2
    else if (a === a) z = a
    else if (d === d) z = Math.min(this.from, d)
    else z = l.front
    return z < this.from ? this.from : z > this.to ? this.to : z
  }
}

/** A road's x at a z, along its points (and straight on past its ends). */
export function xAt(line: readonly { readonly x: number; readonly z: number }[], z: number): number {
  if (!line.length) return 0
  if (line.length === 1) return line[0].x
  let i = 1
  while (i + 1 < line.length && z > line[i].z) i++
  const a = line[i - 1]
  const b = line[i]
  const dz = b.z - a.z
  return Math.abs(dz) < 1e-6 ? b.x : a.x + ((b.x - a.x) * (z - a.z)) / dz
}

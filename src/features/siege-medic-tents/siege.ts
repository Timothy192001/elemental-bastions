// The medic tents of one War Gate siege, Attack or Defend (pure): each side has two of its own. The defenders' stand in the
// yard, one to each side of where squads fall in behind the gate; the attackers' at the edge of their camp and at the first
// turn of the gate road, where the order Regroup brings squads together. They serve while the outer wall is fought for.
import { FACE, buildingBoxes } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { LANE_IDS, isOpen, type SiegeField } from '../../bases/siege/field/index.ts'
import { Patients, TENT, mended, nearestFree, pitch, pushOut, tentAt, type Camp, type Point, type Tent } from './rules.ts'

/** The yard, from the wall's outer face inwards and from the gate's middle to a side (m). */
export const YARD = { behind: 19.5, aside: 11 } as const
/** Somebody up on the wall walk stands beside no tent (m over the ground). */
const UP = 1

function toRoad(field: SiegeField, x: number, z: number): number {
  let best = Infinity
  for (const id of LANE_IDS) {
    const { line } = field.lanes[id]
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]
      const ex = line[i].x - a.x
      const ez = line[i].z - a.z
      const u = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)))
      best = Math.min(best, Math.hypot(x - a.x - ex * u, z - a.z - ez * u))
    }
  }
  return best
}

export function pitchCamps(m: SiegeMatch): Tent[] {
  const { field } = m.ground
  const out: Tent[] = []
  const put = (x: number, z: number, to: Point, side: Tent['side'], free: (x: number, z: number) => boolean): void => {
    const at = nearestFree(x, z, free)
    if (at) out.push(pitch(at, to, side))
  }
  const afield = (x: number, z: number): boolean => isOpen(field, x, z, TENT.room) && toRoad(field, x, z) >= TENT.road
  const [camp, turn] = field.lanes.center.line
  put(camp.x + 13, camp.z - 1, { x: camp.x, z: camp.z + 5 }, 'attacker', afield)
  put(turn.x - TENT.road, turn.z, turn, 'attacker', afield)
  const houses = buildingBoxes(m.ground.layout)
  const yard = (x: number, z: number): boolean => houses.every((b) => x < b.minX - TENT.room || x > b.maxX + TENT.room || z < b.minZ - TENT.room || z > b.maxZ + TENT.room)
  const z = FACE + YARD.behind
  for (const s of [1, -1]) put(s * YARD.aside, z, { x: 0, z: z - 3 }, 'defender', yard)
  return out
}

export class SiegeTents implements Followers, Camp {
  readonly match: SiegeMatch
  /** nobody new marches: the medics are not seen */
  readonly figures: readonly Figure[] = []
  readonly tents: readonly Tent[]
  readonly patients = new Patients()
  /** health given back so far, to each side */
  readonly given = { attacker: 0, defender: 0 }
  open = true
  private readonly own: SiegeMatch['collide']
  private readonly laid: SiegeMatch['collide']

  constructor(m: SiegeMatch) {
    this.match = m
    this.tents = pitchCamps(m)
    // (soldiers walk round a tent as they do round a rock; the match has no list to put one in)
    this.own = m.collide
    this.laid = (p, r, attacker) => {
      this.own.call(m, p, r, attacker)
      if (this.open) pushOut(this.tents, p, r)
    }
    m.collide = this.laid
    m.solidsKey++
  }

  step(dt: number): void {
    const { match: m, patients, tents } = this
    patients.n = 0
    for (const t of tents) t.busy = 0
    if (!this.open || !(dt > 0) || m.phase === 'intro_cutscene') return
    if (m.stage !== 'outer' || m.result) return this.pack()
    for (const b of m.bands.values()) {
      const side = b.q.side === 'attack' ? 'attacker' : 'defender'
      const list = b.q.members
      for (let i = 0; i < list.length; i++) {
        const s = list[i]
        if (s.hp >= s.maxHp || s.hitT < TENT.calm) continue
        const t = tentAt(tents, side, s.x, s.z)
        if (!t || (b.bodies.get(s.id)?.lift ?? 0) > UP) continue
        const hp = mended(s.hp, s.maxHp, dt)
        this.given[side] += hp - s.hp
        s.hp = hp
        t.busy++
        patients.add(s.x, 0, s.z)
      }
    }
  }

  /** The wall is open: from here on the fight is where the tents are, and nobody is nursed in it. */
  private pack(): void {
    this.open = false
    this.match.solidsKey++
  }

  /** What the player's fighter cannot walk through. */
  solids(out: { x: number; z: number; r: number }[]): void {
    if (this.open) for (const t of this.tents) out.push({ x: t.x, z: t.z, r: TENT.solid })
  }

  info(): Record<string, unknown> {
    return {
      id: 'siege-medic-tents', open: this.open, given: { attacker: Math.round(this.given.attacker), defender: Math.round(this.given.defender) },
      tents: this.tents.map((t) => ({ side: t.side, x: +t.x.toFixed(1), z: +t.z.toFixed(1), busy: t.busy })),
    }
  }

  dispose(): void {
    this.open = false
    this.patients.n = 0
    // (back to the class's own, unless somebody has laid theirs over ours since: ours then only passes on)
    const m = this.match as Partial<SiegeMatch>
    if (m.collide !== this.laid) return
    if (this.own === Object.getPrototypeOf(this.match).collide) delete m.collide
    else m.collide = this.own
  }
}

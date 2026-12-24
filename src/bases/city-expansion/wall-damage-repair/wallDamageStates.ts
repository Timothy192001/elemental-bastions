// How far each stretch of wall and the War Gate has gone, stage by stage, and how it is mended again. Pure.
//
// Health, elements and breaches are the siege walls' own (`src/bases/siege/walls/`): nothing of that is kept twice.
// This reads the live parts, so it does not matter who strikes them, and adds the one thing they lack: a way back.
import { clamp } from '../../core/index.ts'
import { WALLS, hitWall, type BreachOpening, type SiegeWalls, type WallBox, type WallEvent, type WallKind, type WallPart } from '../../siege/walls/index.ts'

/** From whole to down. `level` in the visuals is the place in this list. */
export type DamageStage = 'sound' | 'scarred' | 'cracked' | 'crumbling' | 'breached'
export const DAMAGE_STAGES: readonly DamageStage[] = ['sound', 'scarred', 'cracked', 'crumbling', 'breached']

export const WALL_DAMAGE = {
  /** At this share of its health or below, a part is at that stage. `cracked` is the siege walls' own line. */
  scarred: 0.88,
  cracked: WALLS.crackedAt as number,
  crumbling: 0.28,
  /** Field repairs go this far and no further; the rest waits for the end of the siege (`restoreAll`). */
  mendTo: { wall: 0.8, gate: 0.75 } as Readonly<Record<WallKind, number>>,
  /** Work to close a gap, as a share of the part's full health, and the health it stands up with. */
  closeWork: 0.45,
  closedAt: 0.25,
} as const

/** The stage for a share (0-1) of health left. */
export function stageOf(share: number): DamageStage {
  if (!(share > 0)) return 'breached'
  if (share <= WALL_DAMAGE.crumbling) return 'crumbling'
  if (share <= WALL_DAMAGE.cracked) return 'cracked'
  return share <= WALL_DAMAGE.scarred ? 'scarred' : 'sound'
}

export const stageLevel = (s: DamageStage): number => DAMAGE_STAGES.indexOf(s)

export interface WallRecord {
  readonly part: WallPart
  stage: DamageStage
  /** How much of a gap is filled again (0-1); only while breached. */
  closing: number
  /** Share of the part that is new work: fresh stone, boards and props. New damage knocks it out again. */
  patched: number
  /** Soot from the fires it has stood in (0-1); stays until the siege is over. */
  soot: number
}

export type WallDamageEvent =
  | { type: 'stage'; id: string; kind: WallKind; from: DamageStage; to: DamageStage }
  | { type: 'breach'; id: string; opening: BreachOpening }
  /** The gap is shut: the part stands again, weak. */
  | { type: 'closed'; id: string }

const amount = (n: number): number => (Number.isFinite(n) ? Math.max(0, n) : 0)
const within = (a: Readonly<WallBox>, b: Readonly<WallBox>): boolean =>
  a.minX >= b.minX - 1e-6 && a.maxX <= b.maxX + 1e-6 && a.minZ >= b.minZ - 1e-6 && a.maxZ <= b.maxZ + 1e-6

export class WallDamage {
  readonly walls: SiegeWalls
  readonly records: readonly WallRecord[]
  private readonly byId: ReadonlyMap<string, WallRecord>
  private readonly last: number[]

  constructor(walls: SiegeWalls) {
    this.walls = walls
    this.records = walls.parts.map((part) => ({ part, stage: stageOf(part.hp / part.maxHp), closing: 0, patched: 0, soot: 0 }))
    this.byId = new Map(this.records.map((r) => [r.part.id, r]))
    this.last = walls.parts.map((p) => p.hp)
  }

  record(id: string): WallRecord | undefined {
    return this.byId.get(id)
  }

  /** Reads what has been done to the walls since the last call. */
  update(dt: number): WallDamageEvent[] {
    const out: WallDamageEvent[] = []
    this.records.forEach((r, i) => {
      const p = r.part
      const lost = this.last[i] - p.hp
      this.last[i] = p.hp
      if (lost > 0) r.patched = Math.max(0, r.patched - lost / p.maxHp)
      if (p.burnLeft > 0) r.soot = Math.min(1, r.soot + amount(dt) / 8)
      const to = stageOf(p.hp / p.maxHp)
      if (to === r.stage) return
      const from = r.stage
      r.stage = to
      out.push({ type: 'stage', id: p.id, kind: p.kind, from, to })
      if (to === 'breached') {
        r.patched = r.closing = 0
        const opening = this.walls.openings.find((o) => o.id === p.id)
        if (opening) out.push({ type: 'breach', id: p.id, opening })
      } else if (from === 'breached') out.push({ type: 'closed', id: p.id })
    })
    return out
  }

  /** Work left for the crews on a part, in health; 0 when they can do no more. */
  workLeft(id: string): number {
    const r = this.byId.get(id)
    if (!r) return 0
    const { maxHp, hp, kind } = r.part
    const top = WALL_DAMAGE.mendTo[kind]
    if (hp > 0) return Math.max(0, top * maxHp - hp)
    return maxHp * ((1 - r.closing) * WALL_DAMAGE.closeWork + top - WALL_DAMAGE.closedAt)
  }

  /**
   * `work` health's worth of mending. A gap is filled first; it shuts only while `clear` says nobody stands in it.
   * Returns the walls' own events, for whoever draws from those.
   */
  mend(id: string, work: number, clear?: (o: BreachOpening) => boolean): WallEvent[] {
    const r = this.byId.get(id)
    let left = Math.min(amount(work), this.workLeft(id))
    if (!r || left <= 0) return []
    const p = r.part
    if (p.hp <= 0) {
      const need = (1 - r.closing) * WALL_DAMAGE.closeWork * p.maxHp
      if (left < need - 1e-6) {
        r.closing += left / (WALL_DAMAGE.closeWork * p.maxHp)
        return []
      }
      const opening = this.walls.openings.find((o) => o.id === id)
      if (opening && clear && !clear(opening)) {
        // (all but the last stone: it waits for them to be out of the way)
        r.closing = 0.999
        return []
      }
      left -= need
      this.shut(p)
      r.closing = 0
      r.patched = WALL_DAMAGE.closedAt
      p.hp = WALL_DAMAGE.closedAt * p.maxHp
    }
    this.raise(r, Math.min(p.maxHp, p.hp + left))
    // a blow of nothing brings the walls' own look up to date
    return hitWall(this.walls, id, 0).events
  }

  /** After the siege: everything whole again, soot washed off. */
  restoreAll(): WallEvent[] {
    const out: WallEvent[] = []
    this.records.forEach((r) => {
      const p = r.part
      if (p.hp <= 0) this.shut(p)
      p.burnLeft = p.frozenLeft = 0
      this.raise(r, p.maxHp)
      out.push(...hitWall(this.walls, p.id, 0).events)
      r.patched = r.closing = r.soot = 0
    })
    return out
  }

  private raise(r: WallRecord, hp: number): void {
    const i = this.records.indexOf(r)
    r.patched = clamp(r.patched + (hp - r.part.hp) / r.part.maxHp, 0, 1)
    this.last[i] += hp - r.part.hp
    r.part.hp = hp
  }

  /** The opening is gone and its stubs are one part again. With the last one the way in is shut: stage 1 again. */
  private shut(p: WallPart): void {
    const { walls } = this
    const i = walls.openings.findIndex((o) => o.id === p.id)
    if (i >= 0) walls.openings.splice(i, 1)
    walls.solids = [...walls.solids.filter((b) => !within(b, p.box)), { ...p.box }]
    if (!walls.openings.length) walls.stage = 1
  }
}

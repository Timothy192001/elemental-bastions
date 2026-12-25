// A tactic in the raid on the walkable base ("Defend"), and the raid's three waves. The tactic opens with one of the
// raid's own orders; the flank's two ambushes are led from here. Any other order (the Orders bar, the army's switch) ends it.
import { gunnerSpot, type OrderPlan, type Post, type Soldier } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import { AMBUSH, OPENING, RAID_ORDER, RAID_WAVES, ambushSpot, type Tactic } from './rules.ts'

/** Lays the three waves over the raid's own numbers, which everybody reads as they go. Returns what puts them back. */
export function layWaves(): () => void {
  const raid = RAID as unknown as { waves: number; men: number; more: number; rams: readonly number[]; muster: number; rest: number }
  const was = { waves: raid.waves, men: raid.men, more: raid.more, rams: raid.rams, muster: raid.muster, rest: raid.rest }
  Object.assign(raid, RAID_WAVES)
  return () => void Object.assign(raid, was)
}

export class RaidTactic {
  readonly tactic: Tactic
  /** the ambushes have been sprung */
  sprung = false
  private readonly d: CityDefense
  private known: OrderPlan | null = null
  private halves: { s: Soldier; way: number; i: number; post: Post; away: boolean }[] = []
  private wait = 0

  constructor(d: CityDefense, tactic: Tactic) {
    this.d = d
    this.tactic = tactic
    d.order(RAID_ORDER[tactic])
    if (d.raid.phase === 'muster') d.raid.left = Math.min(d.raid.left, OPENING)
    if (tactic !== 'hold') this.crew()
    if (tactic === 'flank') this.hide()
  }

  /** z of the gate's outer face */
  private get gate(): number {
    return this.d.walls.space.plan.gate.maxZ
  }

  /** Still what the garrison goes by. */
  get stands(): boolean {
    return this.known !== null && this.d.walls.posts === this.known
  }

  /** While the spears are out in the field the staffs serve the cannons over the gate road. */
  private crew(): void {
    const { cannons, garrison, posts } = this.d.walls
    if (!posts) return
    const guns = cannons.list.filter((c) => c.gunner === null && Math.abs(c.out) < 0.1).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))
    for (const post of posts.posts) {
      const s = garrison.living.find((m) => m.id === post.soldier)
      if (s?.role !== 'caster') continue
      const c = guns.shift()
      if (!c) return
      const at = gunnerSpot(c)
      Object.assign(post, { up: true, cannon: c.id })
      this.send(s, post, at, 'gunner')
    }
  }

  private hide(): void {
    const { walls } = this.d
    if (!walls.posts) return
    this.known = walls.posts
    const n = { [-1]: 0, 1: 0 } as Record<number, number>
    for (const post of walls.posts.posts) {
      const s = walls.garrison.living.find((m) => m.id === post.soldier)
      if (s?.role !== 'guard') continue
      const way = n[1] > n[-1] ? -1 : 1
      this.halves.push({ s, way, i: n[way]++, post, away: false })
    }
    this.place()
  }

  /** Everybody to where the ambush has them now. */
  private place(): void {
    for (const h of this.halves) if (!h.away) this.send(h.s, h.post, ambushSpot(h.way, h.i, this.gate, this.sprung), this.sprung ? 'charge' : 'shield')
  }

  private send(s: Soldier, post: Post, to: { x: number; z: number; yaw: number }, stance: Post['stance']): void {
    Object.assign(post, to)
    post.stance = stance
    s.path = null
    s.arrived = false
    s.stuck = s.retry = 0
  }

  /** Once a frame. */
  update(dt: number): void {
    if (!this.stands || (this.wait -= dt) > 0) return
    this.wait = AMBUSH.every
    const { raid } = this.d
    if (raid.over) return
    let near = Infinity
    for (const r of raid.raiders) if (r.hp > 0) near = Math.min(near, r.z - this.gate)
    // (between two waves they go back into hiding)
    const sprung = raid.phase === 'wave' && (this.sprung || near < AMBUSH.spring)
    if (sprung !== this.sprung) {
      this.sprung = sprung
      this.place()
    }
    for (const h of this.halves) {
      if (h.s.hp <= 0 || (h.away ? h.s.hp < AMBUSH.fit : h.s.hp >= AMBUSH.hurt)) continue
      h.away = !h.away
      if (h.away) this.send(h.s, h.post, { x: h.way * (2 + h.i * 1.1), z: this.d.walls.space.plan.gate.minZ - 6, yaw: 0 }, 'shield')
      else this.send(h.s, h.post, ambushSpot(h.way, h.i, this.gate, this.sprung), this.sprung ? 'charge' : 'shield')
    }
  }
}

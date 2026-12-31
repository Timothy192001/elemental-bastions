import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { LANE_IDS, type SiegeField } from '../../bases/siege/field/index.ts'
import { slotSpot } from '../../bases/siege/squads/index.ts'
import type { Paints } from '../../bases/city-details/street-props/goods.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type * as THREE from 'three'

export const EXTRA = 17
type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type Kit = Band['men'][number]
type Spot = { x: number; z: number }

// Match-local recruitment port also used by the field army. Levies count on the
// field and map but never come out of either player's permanent roster.
interface Muster {
  all: { defender: Kit[] }
  join(side: 'defender', company: { id: string; order: 'hold'; men: Kit[] }, x: number, z: number, yaw: number): Band
}

/** One post beside the road: which of the ten along it, on which side, and whose colours it wears. */
export interface Waypost { x: number; y: number; z: number; row: number; side: number; paints: Paints }

/** What another feature may give the pieces along the road (siege-waymarks does). Read once, as a siege's road is laid. */
export interface RoadLooks {
  /** the material of all of them; `dispose` lets go of what it brought */
  surface(faction: FactionId): { readonly material: THREE.MeshStandardMaterial; dispose(): void }
  paints(p: Paints, land: FactionId): Paints
  /** in place of the plain posts, with the prop kit's vertex attributes */
  posts(at: readonly Waypost[], seed: number, low: boolean, land: FactionId): THREE.BufferGeometry
}
export const roadside: { looks: RoadLooks | null } = { looks: null }

export function roadX(f: SiegeField, z: number): number {
  const line = f.lanes.center.line
  let i = 1
  while (i + 1 < line.length && z > line[i].z) i++
  const a = line[i - 1], b = line[i]
  return a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z)
}

// Before the host builds its road mesh. Keep the indices of the forks,
// traps, rally and assault points, which the other siege orders address.
export function extend(m: SiegeMatch): void {
  const f = m.ground.field
  f.camp.maxZ -= EXTRA
  for (const id of LANE_IDS) {
    const line = f.lanes[id].line
    const a = line[0], b = line[1]
    const old = a.z
    a.z = f.camp.maxZ
    // Keep the shoulder rocks the same distance from the new centreline.
    for (const c of f.cover) {
      if (c.lane !== id) continue
      const o = f.obstacles.find(r => r.id === c.rock)!
      if (o.a.z >= b.z) continue
      const dx = (a.x - b.x) * (b.z - o.a.z) * (1 / (b.z - a.z) - 1 / (b.z - old))
      o.a.x += dx
      o.b.x = o.a.x
      c.x = o.a.x
    }
  }
  for (const w of f.waypoints) {
    if (w.kind === 'camp') w.z = f.camp.minZ + 2
    if (w.kind === 'muster') w.z = f.camp.maxZ
  }
  for (const e of f.edges) {
    const a = m.commander.nodes.get(e.a)!, b = m.commander.nodes.get(e.b)!
    const dx = a.x - b.x, dz = a.z - b.z
    e.length = Math.sqrt(dx * dx + dz * dz)
  }

  // Low stone breastworks at the head of the staging ground. The world
  // instances these with its own rocks and both movement systems see them.
  for (const side of [-1, 1]) {
    const z = f.camp.maxZ + 19
    const x = roadX(f, z) + side * 8
    const id = 'march-' + side
    f.obstacles = [...f.obstacles, { id, kind: 'rock', a: { x, z }, b: { x: x + side * 2.4, z }, height: 1.55, radius: 1.12 }]
    f.cover = [...f.cover, { id: id + '-cover', lane: 'center', rock: id, x, z: z - 2 }]
  }
  for (const b of m.bands.values()) {
    const q = b.q
    if (q.side !== 'attack') continue
    for (const s of q.members) {
      s.z -= EXTRA
      s.tz = s.z
    }
    b.proxy.z -= EXTRA
    q.home.z = q.route[0].z = b.proxy.z
  }
  m.solidsKey++
}

interface Post {
  band: Band
  x: number
  z: number
  goal: Spot
  role: Kit['role']
}

// A new order or casualty may give a squad fresh standard slots. Keep the
// pavises shoulder to shoulder while the wall is still in good order.
function closeRanks(q: Band['q']): void {
  q.reach = Math.floor(q.members.length / 2) * 1.12
  for (let i = 0; i < q.slots.length; i++) {
    const slot = q.slots[i]
    slot.right = Math.ceil(i / 2) * (i % 2 ? 1.12 : -1.12)
    slot.back = 0
  }
}

const PREFIX = 'outwatch-'
export class Outwatch implements Followers {
  readonly figures = []
  readonly posts: Post[] = []
  private wait = 0
  private readonly match: SiegeMatch

  constructor(m: SiegeMatch) {
    this.match = m
    const f = m.ground.field
    const turn = f.lanes.center.line[1]
    const scouts = turn.z - 13
    this.deploy('scouts', 'vanguard', 5, roadX(f, scouts), scouts)
    this.deploy('wall', 'shieldbearer', 6, turn.x + 0.56, turn.z)
    for (const sign of [-1, 1]) {
      this.deploy('wing' + sign, 'ranged', 2, turn.x + sign * 8, turn.z + 4)
      const p = f.lanes[sign > 0 ? 'left' : 'right'].line[1]
      this.deploy('pass' + sign, 'vanguard', 3, p.x, p.z - 2)
    }

    // These outposts have no lane orders at the gate. Keep the commander's
    // estimate of available reserves accurate without copying its lists.
    const view = m.view
    m.view = () => {
      const v = view.call(m)
      let n = 0
      for (let i = 0; i < v.guards.length; i++) {
        const g = v.guards[i]
        if (!g.id.startsWith(PREFIX)) v.guards[n++] = g
      }
      v.guards.length = n
      return v
    }
  }

  private deploy(name: string, role: Kit['role'], size: number, x: number, z: number): void {
    const m = this.match
    const host = m as unknown as Muster
    const men = Array.from({ length: size }, (): Kit => ({ role, levy: true, tier: 1 }))
    const band = host.join('defender', { id: PREFIX + name, order: 'hold', men }, x, z, Math.PI)
    host.all.defender.push(...men)
    const q = band.q
    const wall = role === 'shieldbearer'
    q.spread = q.laidSpread = 1
    q.shape = 'line'
    if (wall) closeRanks(q)
    else q.reach = 1.72 * Math.floor(size / 2)
    q.home = { x, z: z + 9 }
    let hp = 0
    for (let i = 0; i < size; i++) {
      const s = q.members[i]
      const slot = q.slots[i]
      if (!wall) {
        slot.right = Math.ceil(i / 2) * (i % 2 ? 1.72 : -1.72)
        slot.back = Math.abs(slot.right) * 0.35
      }
      slotSpot(x, z, q.hx, q.hz, slot, s)
      m.collide(s, s.radius, false)
      s.hp = s.maxHp *= wall ? 0.32 : 0.24
      hp += s.hp
    }
    band.proxy.hp = hp
    this.posts.push({ band, role, x, z, goal: q.route[0] })
  }

  step(dt: number): void {
    const m = this.match
    if (!(dt > 0) || m.stage !== 'outer' || (this.wait -= dt) > 0) return
    this.wait = 0.2
    const squads = m.scene.squads
    const h = m.hero
    for (let i = 0; i < this.posts.length; i++) {
      const p = this.posts[i]
      const q = p.band.q
      if (q.broken || !q.members.length) continue
      if (p.role === 'shieldbearer') closeRanks(q)
      const scout = p.role === 'vanguard'
      const ranged = p.role === 'ranged'
      const reach = scout ? 17 : ranged ? 18 : 8
      let best = reach * reach
      let x = p.x, z = p.z
      for (let j = -1; j < squads.length; j++) {
        if (j < 0 && !h?.up) continue
        const t = j < 0 ? h! : squads[j]
        const dx = t.x - p.x, dz = t.z - p.z
        const d = dx * dx + dz * dz
        if (d >= best) continue
        best = d
        if (ranged) {
          // Enfilade the road, giving ground as the attackers close.
          x = p.x + Math.max(-3, Math.min(3, dx * 0.28))
          z = p.z + Math.max(0, Math.min(7, dz + 8))
        } else {
          x = p.x + (scout ? dx : Math.max(-3, Math.min(3, dx)))
          z = t.z
        }
      }
      const dx = x - p.goal.x, dz = z - p.goal.z
      if (dx * dx + dz * dz < 0.81) continue
      // A single reusable destination lets the native steering, morale and
      // stride code own every step, including a rout or a change of leader.
      p.goal.x = x
      p.goal.z = z
      q.arrived = false
    }
  }

  info() {
    return { id: 'outwatch', extra: EXTRA, left: this.posts.reduce((n, p) => n + p.band.q.members.length, 0) }
  }
}

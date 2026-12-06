/**
 * Command posts and reinforcement tickets (Battlefront style).
 * Pure rules: no Three.js, no DOM, no randomness. game.ts feeds it unit positions
 * and reads views / events back. Two teams (0 and 1); the game decides who is on which.
 *
 * Progress runs -1..1: positive = team 0 (blue), negative = team 1 (red), matching
 * Gemini's PostView so PostVisuals.sync(posts.views, dt) can take `views` as is.
 */

export type Team = 0 | 1
/** -1 = neutral. */
export type Owner = Team | -1

export interface PostDef {
  id: string
  name: string
  x: number
  z: number
  radius: number
}

export interface PostUnit {
  team: Team
  x: number
  z: number
  alive: boolean
}

/** Same shape as Gemini's PostView. The objects are updated in place every update(). */
export interface PostView {
  id: string
  name: string
  x: number
  z: number
  radius: number
  owner: Owner
  progress: number
  contested: boolean
}

export type PostEvent =
  | { type: 'captured'; postId: string; team: Team }
  /** The post was drained to neutral; `from` is the team that lost it. */
  | { type: 'neutralized'; postId: string; from: Team }
  | { type: 'contested'; postId: string }
  | { type: 'victory'; team: Team }
  | { type: 'draw' }

/** Every number in one place. */
export const POSTS = {
  startTickets: 150,
  /** One unit alone takes a post from neutral to captured in this long. */
  captureSeconds: 8,
  /** Speed multiplier is 1 + (units - 1) * perExtraUnit, capped at maxSpeedMult. */
  perExtraUnit: 1,
  maxSpeedMult: 3,
  /** An empty owned post climbs back to full ownership over this long (from neutral). */
  driftSeconds: 30,
  /** A partly taken, unowned post falls back to neutral over this long (from a full side). */
  drainSeconds: 12,
  /** The team owning fewer posts loses bleedAmount tickets every bleedEvery seconds. */
  bleedEvery: 4,
  bleedAmount: 1,
  deathCost: 1,
} as const

const EPS = 1e-9
const sign = (team: Team): number => (team === 0 ? 1 : -1)

export class Posts {
  /** Live views, one per post, in definition order. Treat as read-only. */
  readonly views: PostView[]
  /** Tickets per team. Treat as read-only; use onDeath() to spend one. */
  readonly tickets: [number, number]
  /** null while playing, a team once the match is decided, -1 for a draw. */
  winner: Owner | null = null

  private bleedClock = 0
  private bleedTeam: Owner = -1

  constructor(defs: readonly PostDef[], startOwners: readonly Owner[] = [], startTickets: number = POSTS.startTickets) {
    const seen = new Set<string>()
    this.views = defs.map((d, i) => {
      if (seen.has(d.id)) throw new Error(`duplicate post id: ${d.id}`)
      seen.add(d.id)
      const owner = startOwners[i] ?? -1
      return {
        id: d.id,
        name: d.name,
        x: d.x,
        z: d.z,
        radius: d.radius,
        owner,
        progress: owner === -1 ? 0 : sign(owner),
        contested: false,
      }
    })
    this.tickets = [startTickets, startTickets]
  }

  /** Advance the rules by dt seconds. Returns the events of this step (empty most frames). */
  update(dt: number, units: readonly PostUnit[]): PostEvent[] {
    const events: PostEvent[] = []
    if (this.winner !== null || !(dt > 0) || !Number.isFinite(dt)) return events
    for (const p of this.views) this.step(p, dt, units, events)
    this.bleed(dt)
    this.decide(events)
    return events
  }

  /** A unit of `team` died: that team loses a ticket. */
  onDeath(team: Team): void {
    if (this.winner !== null) return
    this.tickets[team] = Math.max(0, this.tickets[team] - POSTS.deathCost)
  }

  /** Posts a team can spawn at: owned and not contested. */
  spawnPoints(team: Team): PostView[] {
    return this.views.filter((p) => p.owner === team && !p.contested)
  }

  /** The owned, uncontested post closest to (x, z), or null (caller falls back to its base). */
  nearestSpawn(team: Team, x: number, z: number): PostView | null {
    let best: PostView | null = null
    let bestD = Infinity
    for (const p of this.views) {
      if (p.owner !== team || p.contested) continue
      const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z)
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
    return best
  }

  /** How many posts a team owns. */
  owned(team: Team): number {
    let n = 0
    for (const p of this.views) if (p.owner === team) n++
    return n
  }

  private step(p: PostView, dt: number, units: readonly PostUnit[], events: PostEvent[]): void {
    const r2 = p.radius * p.radius
    let n0 = 0
    let n1 = 0
    for (const u of units) {
      if (!u.alive) continue
      const dx = u.x - p.x
      const dz = u.z - p.z
      if (dx * dx + dz * dz > r2) continue
      if (u.team === 0) n0++
      else n1++
    }

    const contested = n0 > 0 && n1 > 0
    if (contested && !p.contested) events.push({ type: 'contested', postId: p.id })
    p.contested = contested
    if (contested) return

    const n = n0 + n1
    if (n > 0) {
      const team: Team = n0 > 0 ? 0 : 1
      const mult = Math.min(POSTS.maxSpeedMult, 1 + (n - 1) * POSTS.perExtraUnit)
      p.progress += sign(team) * mult * (dt / POSTS.captureSeconds)
    } else if (p.owner === -1) {
      // Nobody here and nobody owns it: a half-taken post falls back to neutral.
      const step = dt / POSTS.drainSeconds
      p.progress = p.progress > 0 ? Math.max(0, p.progress - step) : Math.min(0, p.progress + step)
    } else {
      // Nobody here, someone owns it: it drifts back to fully theirs.
      const home = sign(p.owner)
      const step = dt / POSTS.driftSeconds
      p.progress = home > 0 ? Math.min(home, p.progress + step) : Math.max(home, p.progress - step)
    }
    p.progress = Math.max(-1, Math.min(1, p.progress))

    // An owned post must be drained to neutral before the other team can take it.
    if (p.owner === 0 && p.progress <= EPS) {
      p.owner = -1
      events.push({ type: 'neutralized', postId: p.id, from: 0 })
    } else if (p.owner === 1 && p.progress >= -EPS) {
      p.owner = -1
      events.push({ type: 'neutralized', postId: p.id, from: 1 })
    }
    if (p.owner === -1) {
      if (p.progress >= 1 - EPS) this.capture(p, 0, events)
      else if (p.progress <= -1 + EPS) this.capture(p, 1, events)
    }
  }

  private capture(p: PostView, team: Team, events: PostEvent[]): void {
    p.owner = team
    p.progress = sign(team)
    events.push({ type: 'captured', postId: p.id, team })
  }

  /** The team owning fewer posts bleeds. Ties bleed no one. */
  private bleed(dt: number): void {
    const a = this.owned(0)
    const b = this.owned(1)
    const behind: Owner = a < b ? 0 : b < a ? 1 : -1
    if (behind !== this.bleedTeam) {
      this.bleedTeam = behind
      this.bleedClock = 0
    }
    if (behind === -1) return
    this.bleedClock += dt
    while (this.bleedClock >= POSTS.bleedEvery - EPS) {
      this.bleedClock -= POSTS.bleedEvery
      this.tickets[behind] = Math.max(0, this.tickets[behind] - POSTS.bleedAmount)
    }
  }

  /** A team loses when its tickets reach 0. Both at 0 in the same step is a draw. */
  private decide(events: PostEvent[]): void {
    const out0 = this.tickets[0] <= 0
    const out1 = this.tickets[1] <= 0
    if (out0 && out1) {
      this.winner = -1
      events.push({ type: 'draw' })
    } else if (out0 || out1) {
      const team: Team = out0 ? 1 : 0
      this.winner = team
      events.push({ type: 'victory', team })
    }
  }
}

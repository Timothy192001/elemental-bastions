/**
 * Command posts and reinforcement tickets (team shooter style), for 2 to 4 teams (MASTER_PLAN 5.2).
 * Pure rules: no Three.js, no DOM, no randomness. game.ts feeds it unit positions and reads views /
 * events back. Teams are the numbers from modes.ts `teamsFor` (0 = the player's team).
 *
 * A post has an owner (a team, or -1 = neutral) and a capture `progress` 0..1 held by `claim` (the team
 * whose bar it is). Taking a post someone else owns means draining their bar to neutral first, then
 * filling your own.
 */

export type Team = number
/** -1 = neutral. */
export type Owner = number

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

/** Updated in place every update(). */
export interface PostView {
  id: string
  name: string
  x: number
  z: number
  radius: number
  owner: Owner
  /** the team whose capture bar `progress` is (-1 = nobody's) */
  claim: Owner
  progress: number
  contested: boolean
}

export type PostEvent =
  | { type: 'captured'; postId: string; team: Team }
  /** The post was drained to neutral; `from` is the team that lost it. */
  | { type: 'neutralized'; postId: string; from: Team }
  | { type: 'contested'; postId: string }
  /** A team ran out of tickets. */
  | { type: 'out'; team: Team }
  | { type: 'victory'; team: Team }
  | { type: 'draw' }

/** Every number in one place. */
export const POSTS = {
  /** Tickets for each bastion on a team (a 2-bastion team gets twice as many). */
  ticketsPerBastion: 60,
  /** One unit alone takes a post from neutral to captured in this long. */
  captureSeconds: 8,
  /** Speed multiplier is 1 + (units - 1) * perExtraUnit, capped at maxSpeedMult. */
  perExtraUnit: 1,
  maxSpeedMult: 3,
  /** An empty owned post climbs back to full ownership over this long (from neutral). */
  driftSeconds: 30,
  /** A partly taken, unowned post falls back to neutral over this long (from full). */
  drainSeconds: 12,
  /** Every team owning fewer posts than the leader loses bleedAmount tickets every bleedEvery seconds. */
  bleedEvery: 6,
  bleedAmount: 1,
  deathCost: 1,
} as const

const EPS = 1e-9

export class Posts {
  /** Live views, one per post, in definition order. Treat as read-only. */
  readonly views: PostView[]
  /** Tickets per team. Treat as read-only; use onDeath() to spend one. */
  readonly tickets: number[]
  /** Tickets each team started with. */
  readonly startTickets: number[]
  /** null while playing, a team once the match is decided, -1 for a draw. */
  winner: Owner | null = null

  private bleedClock = 0
  private readonly counts: number[]
  private readonly outSeen: boolean[]

  /**
   * teams: how many teams (numbered 0..teams-1). startOwners: the owner of each post at the start.
   * tickets: each team's starting tickets.
   */
  constructor(defs: readonly PostDef[], startOwners: readonly Owner[], tickets: readonly number[]) {
    const seen = new Set<string>()
    this.views = defs.map((d, i) => {
      if (seen.has(d.id)) throw new Error(`duplicate post id: ${d.id}`)
      seen.add(d.id)
      const owner = startOwners[i] ?? -1
      return { id: d.id, name: d.name, x: d.x, z: d.z, radius: d.radius, owner, claim: owner, progress: owner === -1 ? 0 : 1, contested: false }
    })
    this.tickets = tickets.slice()
    this.startTickets = tickets.slice()
    this.counts = tickets.map(() => 0)
    this.outSeen = tickets.map((t) => t <= 0)
  }

  get teams(): number {
    return this.tickets.length
  }

  /** Is a team still in (tickets left)? */
  alive(team: Team): boolean {
    return (this.tickets[team] ?? 0) > 0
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
    if (this.winner !== null || this.tickets[team] === undefined) return
    this.tickets[team] = Math.max(0, this.tickets[team] - POSTS.deathCost)
  }

  /** Posts a team can spawn at: owned and not contested. */
  spawnPoints(team: Team): PostView[] {
    return this.views.filter((p) => p.owner === team && !p.contested)
  }

  /** The owned, uncontested post closest to (x, z), or null (the caller falls back to its base). */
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

  /** Teams that bleed right now: still in, and owning fewer posts than the leader. */
  bleeding(): Team[] {
    let lead = 0
    for (let t = 0; t < this.teams; t++) if (this.alive(t)) lead = Math.max(lead, this.owned(t))
    const out: Team[] = []
    for (let t = 0; t < this.teams; t++) if (this.alive(t) && this.owned(t) < lead) out.push(t)
    return out
  }

  private step(p: PostView, dt: number, units: readonly PostUnit[], events: PostEvent[]): void {
    const r2 = p.radius * p.radius
    const c = this.counts
    c.fill(0)
    let present = 0
    let team: Team = -1
    let n = 0
    for (const u of units) {
      if (!u.alive || c[u.team] === undefined) continue
      const dx = u.x - p.x
      const dz = u.z - p.z
      if (dx * dx + dz * dz > r2) continue
      if (c[u.team] === 0) present++
      c[u.team]++
      team = u.team
      n++
    }

    const contested = present > 1
    if (contested && !p.contested) events.push({ type: 'contested', postId: p.id })
    p.contested = contested
    if (contested) return

    if (present === 1) {
      const rate = Math.min(POSTS.maxSpeedMult, 1 + (n - 1) * POSTS.perExtraUnit) * (dt / POSTS.captureSeconds)
      if (p.owner === team) {
        p.claim = team
        p.progress = Math.min(1, p.progress + rate)
      } else if (p.owner !== -1) {
        // someone else's post: drain their bar first
        p.progress -= rate
        if (p.progress <= EPS) {
          events.push({ type: 'neutralized', postId: p.id, from: p.owner })
          p.owner = -1
          p.claim = -1
          p.progress = 0
        }
      } else if (p.claim === team || p.claim === -1 || p.progress <= EPS) {
        p.claim = team
        p.progress += rate
        if (p.progress >= 1 - EPS) {
          p.progress = 1
          p.owner = team
          events.push({ type: 'captured', postId: p.id, team })
        }
      } else {
        // another team's half-taken bar: wear it down first
        p.progress = Math.max(0, p.progress - rate)
        if (p.progress <= EPS) p.claim = -1
      }
      return
    }

    // nobody here
    if (p.owner === -1) {
      p.progress = Math.max(0, p.progress - dt / POSTS.drainSeconds)
      if (p.progress <= EPS) p.claim = -1
    } else {
      p.claim = p.owner
      p.progress = Math.min(1, p.progress + dt / POSTS.driftSeconds)
    }
  }

  private bleed(dt: number): void {
    const behind = this.bleeding()
    if (behind.length === 0) {
      this.bleedClock = 0
      return
    }
    this.bleedClock += dt
    while (this.bleedClock >= POSTS.bleedEvery - EPS) {
      this.bleedClock -= POSTS.bleedEvery
      for (const t of behind) this.tickets[t] = Math.max(0, this.tickets[t] - POSTS.bleedAmount)
    }
  }

  /** A team is out at 0 tickets. The last team in wins; if the last ones go out together, a draw. */
  private decide(events: PostEvent[]): void {
    const left: Team[] = []
    for (let t = 0; t < this.teams; t++) {
      if (this.alive(t)) left.push(t)
      else if (!this.outSeen[t]) {
        this.outSeen[t] = true
        events.push({ type: 'out', team: t })
      }
    }
    if (left.length === 1) {
      this.winner = left[0]
      events.push({ type: 'victory', team: left[0] })
    } else if (left.length === 0) {
      this.winner = -1
      events.push({ type: 'draw' })
    }
  }
}

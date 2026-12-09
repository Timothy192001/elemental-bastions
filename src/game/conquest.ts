// Pure Conquest layout and choices (MASTER_PLAN 5.2): where the command posts stand, who owns them at the
// start, each team's tickets, and which post a bot goes for. Tim's layout (Option 1): one post on each
// bastion's doorstep, owned by that bastion at the start, plus one in the centre.
import { BASE_POS, ELEMENTS, ORDER, type ElementId } from './elements.ts'
import { POSTS, type Owner, type PostDef, type PostView } from './posts.ts'

export const CONQUEST = {
  /** how far out from the centre a doorstep post stands, as a share of the base distance */
  doorstep: 0.52,
  /** capture radius (m) */
  radius: 7,
  centreRadius: 8,
  /** a bot prefers posts this much nearer (m) before it walks past one */
  postBias: 25,
  /** how strongly a raider prefers an enemy-held post (times postBias) */
  raidPull: 3,
}

export interface ConquestPost extends PostDef {
  /** whose doorstep it is (null = the centre) */
  home: ElementId | null
}

/** The posts for the map being played (the same array all game long; a map switch refills it). */
export const CONQUEST_POSTS: ConquestPost[] = []

/** Lay the posts out for this map: a gate post in front of each city, and one in the centre. */
export function applyMapPosts(centreName = 'Crossroads Shrine', share: number = CONQUEST.doorstep): void {
  CONQUEST_POSTS.length = 0
  for (const id of ORDER) {
    CONQUEST_POSTS.push({
      id: `door-${id}`,
      name: `${ELEMENTS[id].bastion} Gate`,
      x: BASE_POS[id].x * share,
      z: BASE_POS[id].z * share,
      radius: CONQUEST.radius,
      home: id,
    })
  }
  CONQUEST_POSTS.push({ id: 'centre', name: centreName, x: 0, z: 0, radius: CONQUEST.centreRadius, home: null })
}
applyMapPosts()

/** How many teams the match has (team numbers are 0..n-1). */
export function teamCount(teams: Record<ElementId, number>): number {
  return Math.max(...ORDER.map((id) => teams[id])) + 1
}

/** Owner of each post at the start: doorsteps belong to their bastion's team, the centre to nobody. */
export function startOwners(teams: Record<ElementId, number>): Owner[] {
  return CONQUEST_POSTS.map((p) => (p.home ? teams[p.home] : -1))
}

/** Starting tickets per team: POSTS.ticketsPerBastion for each bastion on it. */
export function startTickets(teams: Record<ElementId, number>): number[] {
  const out = new Array(teamCount(teams)).fill(0)
  for (const id of ORDER) out[teams[id]] += POSTS.ticketsPerBastion
  return out
}

/**
 * The post a bot of `team` at (x, z) goes for: the nearest one its team does not own, with posts being
 * taken from its team first (an owned post contested or with someone else's bar on it). If its team owns
 * everything: null (the caller hunts enemies instead).
 * `homePost` (its own doorstep) is preferred by `defender` bots. `raider` bots favour an enemy-held post
 * over the (usually crowded) neutral centre, so doorsteps change hands too.
 */
export function pickPost(
  posts: readonly PostView[],
  team: number,
  x: number,
  z: number,
  defender: boolean,
  homeId: string | null,
  raider = false,
): PostView | null {
  if (defender && homeId) {
    const home = posts.find((p) => p.id === homeId)
    if (home) return home
  }
  let best: PostView | null = null
  let bestScore = Infinity
  for (const p of posts) {
    const threatened = p.owner === team && (p.contested || p.progress < 0.999)
    if (p.owner === team && !threatened) continue
    let score = Math.hypot(p.x - x, p.z - z)
    if (threatened) score -= CONQUEST.postBias * 1.5
    else if (p.owner === -1) score -= CONQUEST.postBias * 0.5
    else if (raider && p.owner !== team) score -= CONQUEST.postBias * CONQUEST.raidPull
    if (score < bestScore) {
      bestScore = score
      best = p
    }
  }
  return best
}

/** Where a fallen fighter of `team` comes back: the owned, uncontested post nearest (x, z), or null (home). */
export function spawnPost(posts: readonly PostView[], team: number, x: number, z: number): PostView | null {
  let best: PostView | null = null
  let bestD = Infinity
  for (const p of posts) {
    if (p.owner !== team || p.contested) continue
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < bestD) {
      bestD = d
      best = p
    }
  }
  return best
}

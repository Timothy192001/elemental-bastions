// The five heroes of Last Stand (MASTER_PLAN 9.3). Pure rules, no DOM or Three.
//
// One hero per element plus the Harmonist. The player is one of them (their bastion's element, or the
// Harmonist when the setup's Bending is 'harmonist'); the game plays the other four as allies. Each ally
// has a post that follows the fight: the Earth hero holds the busiest gate, the Fire hero stands just
// behind it, the Water hero keeps near the most hurt teammate, the Air hero runs to whoever is down, the
// Harmonist stays with the player. A downed teammate close by comes first, and once the horde reaches
// the Heartstone's plaza everyone falls back to it.

import type { ElementId } from './elements.ts'

export type HeroId = ElementId | 'harmonist'
export const HERO_ORDER: readonly HeroId[] = ['fire', 'water', 'earth', 'air', 'harmonist']

export type HeroRole = 'damage' | 'support' | 'tank' | 'mobility' | 'flex'

export interface HeroDef {
  name: string
  role: HeroRole
  /** The element the hero bends with at the start (the Harmonist starts in fire and changes). */
  el: ElementId
  /** Short note for the setup panel and the hero card. */
  note: string
}

export const HEROES: Record<HeroId, HeroDef> = {
  fire: { name: 'Homura', role: 'damage', el: 'fire', note: 'clears crowds' },
  water: { name: 'Mizuki', role: 'support', el: 'water', note: 'heals with a water ring' },
  earth: { name: 'Iwao', role: 'tank', el: 'earth', note: 'holds the gate' },
  air: { name: 'Hayate', role: 'mobility', el: 'air', note: 'revives fastest' },
  harmonist: { name: 'Kanade', role: 'flex', el: 'fire', note: 'all four elements' },
}

export const HERO = {
  /** A downed teammate within this many metres pulls an ally to them... */
  reviveRange: 25,
  /** ...unless the ally is under this share of its health. */
  reviveMinHp: 0.3,
  /** Seconds to revive for each hero (the Air hero is quickest). */
  reviveTime: { fire: 3, water: 3, earth: 3, air: 2, harmonist: 3 } as Record<HeroId, number>,
  /** Foes this close to the Heartstone call everyone back to it (the plaza). */
  plaza: 16,
  /** The Water hero's healing ring: every `every` s, `time` s long, `radius` m, `heal` share of max health a second. */
  ring: { every: 20, time: 2, radius: 7, heal: 0.12 },
  /** Posts: the Earth hero this far out in front of the gate, the Fire hero this far behind it. */
  gateOut: 4,
  gateIn: 7,
  /** Foes within this of a gate count for "busiest". */
  gateCount: 30,
  /** An ally at its post fights foes that come within this of the post. */
  leash: 14,
  /**
   * Every Last Stand hero (the player too) against a captain's own numbers: five hold off a whole army, so they
   * are tougher and hit harder than a captain in a field battle (balance pass 9.7).
   */
  hp: 6,
  damage: 2.5,
  /** The Water hero follows a hurt teammate only under this share of health; otherwise she holds near the player. */
  hurtBelow: 0.85,
}

/** The player's hero from the setup: their bastion's element, or the Harmonist. */
export function playerHero(el: ElementId, harmonist: boolean): HeroId {
  return harmonist ? 'harmonist' : el
}

/** The four allies the game plays: every hero but the player's, in roster order. */
export function allyHeroes(player: HeroId): HeroId[] {
  return HERO_ORDER.filter((h) => h !== player)
}

/** Which city on the player's side each ally comes out of: a hero whose element city is on the side
 * goes home; the rest are shared so both cities field two heroes in all (the player counts). */
export function heroHomes(player: ElementId, partner: ElementId, allies: readonly HeroId[]): ElementId[] {
  const count: Record<string, number> = { [player]: 1, [partner]: 0 }
  const out: ElementId[] = allies.map(() => player)
  const free: number[] = []
  allies.forEach((h, i) => {
    if (h === player || h === partner) {
      out[i] = h
      count[h] += 1
    } else free.push(i)
  })
  for (const i of free) {
    const home = count[partner] < count[player] ? partner : player
    out[i] = home
    count[home] += 1
  }
  return out
}

export interface Spot {
  x: number
  z: number
}

export interface GateView extends Spot {
  /** Unit vector from the city centre out through the gate. */
  ox: number
  oz: number
  alive: boolean
}

export interface MateView extends Spot {
  alive: boolean
  hp: number
  maxHp: number
  player: boolean
  /** Can still be saved (downed and not bled out). */
  saveable: boolean
}

export interface PostWorld {
  heartstone: Spot
  gates: readonly GateView[]
  foes: readonly Spot[]
  mates: readonly MateView[]
}

/** Foes within `HERO.gateCount` of each gate. */
export function gateLoads(gates: readonly GateView[], foes: readonly Spot[]): number[] {
  return gates.map((g) => {
    let n = 0
    for (const f of foes) if (Math.hypot(f.x - g.x, f.z - g.z) < HERO.gateCount) n++
    return n
  })
}

/** The index of the gate with the most foes near it (the first one when it is quiet), -1 with none. */
export function busiestGate(gates: readonly GateView[], foes: readonly Spot[]): number {
  if (gates.length === 0) return -1
  const load = gateLoads(gates, foes)
  let best = 0
  for (let i = 1; i < load.length; i++) if (load[i] > load[best]) best = i
  return best
}

/** Have foes reached the Heartstone's plaza? Then everyone falls back to it. */
export function fallBack(heartstone: Spot, foes: readonly Spot[]): boolean {
  for (const f of foes) if (Math.hypot(f.x - heartstone.x, f.z - heartstone.z) < HERO.plaza) return true
  return false
}

/**
 * Where an ally hero stands when nothing calls it (the downed and the plaza come first, see `heroCall`).
 * `self` is the ally's own place.
 */
export function heroPost(hero: HeroId, self: Spot, w: PostWorld): Spot {
  const player = w.mates.find((m) => m.player)
  const gi = busiestGate(w.gates, w.foes)
  const gate = gi >= 0 ? w.gates[gi] : null
  switch (hero) {
    case 'earth':
      if (gate) return { x: gate.x + gate.ox * HERO.gateOut, z: gate.z + gate.oz * HERO.gateOut }
      return w.heartstone
    case 'fire':
      if (gate) return { x: gate.x - gate.ox * HERO.gateIn, z: gate.z - gate.oz * HERO.gateIn }
      return w.heartstone
    case 'water': {
      let worst: MateView | null = null
      for (const m of w.mates) {
        if (!m.alive || m.hp >= m.maxHp * HERO.hurtBelow) continue
        if (Math.hypot(m.x - self.x, m.z - self.z) < 0.5) continue // herself
        if (!worst || m.hp / m.maxHp < worst.hp / worst.maxHp) worst = m
      }
      if (worst) return { x: worst.x, z: worst.z }
      if (player && player.alive) return { x: player.x, z: player.z }
      return gate ? { x: gate.x - gate.ox * HERO.gateIn, z: gate.z - gate.oz * HERO.gateIn } : w.heartstone
    }
    case 'air': {
      let best: MateView | null = null
      let bd = Infinity
      for (const m of w.mates) {
        if (m.alive || !m.saveable) continue
        const d = Math.hypot(m.x - self.x, m.z - self.z)
        if (d < bd) {
          bd = d
          best = m
        }
      }
      if (best) return { x: best.x, z: best.z }
      // roam: between the player and the busiest gate
      if (player && player.alive && gate) return { x: (player.x + gate.x) / 2, z: (player.z + gate.z) / 2 }
      if (player && player.alive) return { x: player.x, z: player.z }
      return gate ?? w.heartstone
    }
    case 'harmonist':
      if (player && player.alive) return { x: player.x, z: player.z }
      return w.heartstone
  }
}

export type HeroCall = { kind: 'revive'; at: Spot } | { kind: 'fallback'; at: Spot } | null

/**
 * The calls that come before an ally's post: a downed teammate within `HERO.reviveRange` (unless the
 * ally is badly hurt), then the plaza fall-back.
 */
export function heroCall(self: Spot & { hp: number; maxHp: number }, w: PostWorld): HeroCall {
  if (self.hp > self.maxHp * HERO.reviveMinHp) {
    let best: MateView | null = null
    let bd = HERO.reviveRange
    for (const m of w.mates) {
      if (m.alive || !m.saveable) continue
      const d = Math.hypot(m.x - self.x, m.z - self.z)
      if (d < bd) {
        bd = d
        best = m
      }
    }
    if (best) return { kind: 'revive', at: { x: best.x, z: best.z } }
  }
  if (fallBack(w.heartstone, w.foes)) return { kind: 'fallback', at: w.heartstone }
  return null
}

/** How fast a revive fills with this hero helping (1 = the normal `STAND.revive` seconds). */
export function reviveRate(helper: HeroId | null, baseTime: number): number {
  if (!helper) return 1
  return baseTime / HERO.reviveTime[helper]
}

/** The Water hero's ring timer: returns the new timer and whether the ring is healing now. */
export function stepRing(t: number, dt: number): { t: number; healing: boolean; started: boolean } {
  const R = HERO.ring
  const was = t
  let n = t + dt
  if (n >= R.every) n -= R.every
  const started = was < R.every - R.time && n >= R.every - R.time
  return { t: n, healing: n >= R.every - R.time, started }
}

/** Health a ring gives a teammate at distance `d` over `dt` seconds. */
export function ringHeal(maxHp: number, d: number, dt: number): number {
  if (d > HERO.ring.radius) return 0
  return maxHp * HERO.ring.heal * dt
}

/** The downed look's slow red pulse, 0..1. */
export function downedPulse(t: number): number {
  return 0.5 + 0.5 * Math.sin(t * Math.PI * 1.2)
}

/** The hero card's line under the name: health, "Down · 12 s", or "Fallen". */
export function cardLine(alive: boolean, hpShare: number, bleedLeft: number): string {
  if (alive) return `${Math.round(Math.max(0, Math.min(1, hpShare)) * 100)}%`
  if (bleedLeft > 0) return `Down · ${Math.ceil(bleedLeft)} s`
  return 'Fallen'
}

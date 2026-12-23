// Combat depth Step 34 (D8): Challenge and standoff. Pure and deterministic from a seed: when a challenge may start,
// the foe's plan (feints, then the real attack), and how the player's release is judged. No DOM, no Three.

export type StandSkill = 'recruit' | 'samurai' | 'shogun' | 'master' | 'rival'
export type StandResult = 'pending' | 'win' | 'early' | 'feint' | 'late'

// ---- tuning ---------------------------------------------------------------
export const STANDOFF = {
  rangeMin: 6,
  rangeMax: 14,
  /** the foe has not hit anyone for this long */
  quiet: 3,
  /** keyboard / controller: hold block this long, standing still */
  holdStart: 0.6,
  /** both stand this far apart */
  distance: 5,
  /** the real attack comes this long after the start */
  delay: [1.4, 4.0] as const,
  /** the front foot slides this long before the blow: the tell; the release window opens with it */
  slide: 0.12,
  /** feints before the real attack */
  feints: { recruit: [0, 0], samurai: [1, 1], shogun: [2, 2], master: [2, 3], rival: [2, 3] } as Record<StandSkill, readonly [number, number]>,
  /** release window from the foot slide */
  window: { recruit: 0.5, samurai: 0.35, shogun: 0.25, master: 0.23, rival: 0.22 } as Record<StandSkill, number>,
  /** a feint's shout and shoulder twitch lasts this long */
  feintTime: 0.3,
  /** feints keep this far from each other and from the attack */
  feintGap: 0.45,
  /** win: share of max health the foe loses (soldiers die) */
  winShare: { captain: 0.4, rival: 0.25 },
  /** lose: share of the player's max health, stagger */
  loseShare: 0.2,
  loseStagger: 0.8,
  /** streak: up to this many soldiers charge one after another; release when each is this close */
  streak: 2,
  streakRange: 2.5,
  streakWindow: 0.45,
  /** bots within this range hold back for the standoff and this long after */
  holdBackRange: 20,
  holdBackAfter: 8,
  camera: 1.2,
}

/** small seeded random (mulberry32) so a seed gives the same standoff */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface StandPlan {
  /** seconds from the start: the foot slide (window opens) */
  slideAt: number
  /** the blow (contact) */
  attackAt: number
  window: number
  /** each feint's start */
  feints: number[]
}

export function makePlan(skill: StandSkill, seed: number): StandPlan {
  const r = seeded(seed)
  const [lo, hi] = STANDOFF.feints[skill]
  const n = lo + Math.floor(r() * (hi - lo + 1))
  const slideAt = STANDOFF.delay[0] + r() * (STANDOFF.delay[1] - STANDOFF.delay[0])
  const feints: number[] = []
  // feints spread before the slide, each at least feintGap apart and from the slide
  for (let i = 0; i < n; i++) {
    const slot = (slideAt - STANDOFF.feintGap) / n
    const at = 0.5 + slot * i + r() * Math.max(0, slot - STANDOFF.feintGap - 0.5 / n)
    if (at < slideAt - STANDOFF.feintGap) feints.push(+at.toFixed(3))
  }
  return { slideAt, attackAt: slideAt + STANDOFF.slide, window: STANDOFF.window[skill], feints }
}

/** Is a feint showing at time t? */
export function inFeint(plan: StandPlan, t: number): boolean {
  return plan.feints.some((f) => t >= f && t < f + STANDOFF.feintTime)
}

/** Judge the player's release (time since the start, or null while still holding) at time `now`. */
export function judge(plan: StandPlan, releaseAt: number | null, now: number): StandResult {
  const close = plan.slideAt + plan.window
  if (releaseAt === null) return now > close ? 'late' : 'pending'
  if (releaseAt >= plan.slideAt && releaseAt <= close) return 'win'
  if (releaseAt > close) return 'late'
  return inFeint(plan, releaseAt) ? 'feint' : 'early'
}

/** May a challenge start? */
export function canChallenge(dist: number, sinceFoeHit: number, captainLike: boolean): boolean {
  return captainLike && dist >= STANDOFF.rangeMin && dist <= STANDOFF.rangeMax && sinceFoeHit >= STANDOFF.quiet
}

/** Health the foe loses on a win ('soldier' dies: all of it). */
export function winDamage(kind: 'soldier' | 'captain' | 'rival', hp: number, maxHp: number): number {
  if (kind === 'soldier') return hp
  return Math.min(hp, maxHp * STANDOFF.winShare[kind])
}

/** A streak soldier: released while it is within range (and not too long after it came in). */
export function streakCut(dist: number, sinceInRange: number): boolean {
  return dist <= STANDOFF.streakRange && sinceInRange >= 0 && sinceInRange <= STANDOFF.streakWindow
}

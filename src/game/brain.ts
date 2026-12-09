import { RIVAL, type ElementId } from './elements.ts'
import { clamp } from './sim.ts'

/** Pure soldier decision logic: plain data in, plain data out. game.ts owns state and calls these on a throttle. */

export interface BrainUnit {
  id: number
  faction: ElementId
  role: string
  x: number
  z: number
  hp: number
  maxHp: number
  alive: boolean
}

export interface Point {
  x: number
  z: number
}

export const BRAIN = {
  thinkEvery: 0.1,
  engageRange: 11,
  leashRange: 13,
  nearRadius: 9,
  wDist: 1,
  wHp: 0.6,
  wRival: 0.2,
  wResist: 0.12,
  wMirror: 0.06,
  wPlayer: 0.3,
  wSticky: 0.25,
  wCrowd: 0.1,
  crowdFree: 2,
  wNoise: 0.06,
  retreatBelow: 0.3,
  retreatThreat: 8,
  retreatMin: 3.5,
  retreatSpan: 2,
  retreatCooldown: 6,
  retreatStandoff: 2.5,
  slotRadius: 4.5,
  slotStep: 1.05,
  slotArrive: 1.2,
  slotMaxOffset: 1.6,
  // staging and commit distances are from the rival core: outside its city wall (44 m, MASTER_PLAN 8.2)
  stageDist: 70,
  stageSlack: 3,
  commitDist: 58,
  gatherRadius: 10,
  pushedMargin: 8,
  groupMin: 2,
  groupIdeal: 3,
  groupPatience: 4,
  groupTimeout: 14,
  pushHold: 6,
} as const

export type BrainTuning = { readonly [K in keyof typeof BRAIN]: number }

export function hash01(a: number, b = 0): number {
  let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

export function elementEdge(attacker: ElementId, defender: ElementId, t: BrainTuning = BRAIN): number {
  let e = 0
  if (RIVAL[attacker] === defender) e += t.wRival
  if (defender === 'earth') e -= t.wResist
  else if (defender === attacker && (attacker === 'fire' || attacker === 'water')) e -= t.wMirror
  return e
}

export function scoreTarget(
  attacker: ElementId,
  target: BrainUnit,
  dist: number,
  sticky: boolean,
  crowd: number,
  noise: number,
  t: BrainTuning = BRAIN,
): number {
  let s = t.wDist * (1 - dist / t.engageRange)
  s += t.wHp * (1 - clamp(target.hp / Math.max(1, target.maxHp), 0, 1))
  s += elementEdge(attacker, target.faction, t)
  if (target.role === 'player') s += t.wPlayer
  if (sticky) s += t.wSticky
  s -= t.wCrowd * Math.max(0, crowd - t.crowdFree)
  s += noise * t.wNoise
  return s
}

export interface Attacker {
  id: number
  base: number
}

export interface AssessOptions {
  currentId: number
  attackers?: ReadonlyMap<number, readonly Attacker[]>
  seed: number
  /** Are two factions on the same side? Default: only the same faction. */
  friendly?: (a: ElementId, b: ElementId) => boolean
}

export interface Assessment<T extends BrainUnit> {
  target: T | null
  score: number
  nearestDist: number
  enemiesNear: number
}

export function assess<T extends BrainUnit>(
  self: BrainUnit,
  units: readonly T[],
  opt: AssessOptions,
  t: BrainTuning = BRAIN,
): Assessment<T> {
  let best: T | null = null
  let bestScore = -Infinity
  let nearest2 = Infinity
  let enemiesNear = 0
  const near2 = t.nearRadius * t.nearRadius
  const engage2 = t.engageRange * t.engageRange
  const leash2 = t.leashRange * t.leashRange
  for (const u of units) {
    if (!u.alive || u.id === self.id || u.faction === self.faction || opt.friendly?.(u.faction, self.faction)) continue
    const dx = u.x - self.x
    const dz = u.z - self.z
    const d2 = dx * dx + dz * dz
    if (d2 < nearest2) nearest2 = d2
    if (d2 <= near2) enemiesNear++
    const sticky = u.id === opt.currentId
    if (d2 > (sticky ? leash2 : engage2)) continue
    const list = opt.attackers?.get(u.id)
    let crowd = 0
    if (list) {
      for (const a of list) if (a.id !== self.id) crowd++
    }
    const noise = hash01(self.id * 1031 + u.id, opt.seed) - 0.5
    const s = scoreTarget(self.faction, u, Math.sqrt(d2), sticky, crowd, noise, t)
    if (s > bestScore) {
      bestScore = s
      best = u
    }
  }
  return { target: best, score: bestScore, nearestDist: Math.sqrt(nearest2), enemiesNear }
}

export interface RetreatInput {
  hpFrac: number
  defending: boolean
  nearestEnemy: number
  cooling: boolean
  seed: number
}

export function retreatDecision(
  i: RetreatInput,
  t: BrainTuning = BRAIN,
): { retreat: boolean; duration: number } {
  if (i.defending || i.cooling) return { retreat: false, duration: 0 }
  if (i.hpFrac >= t.retreatBelow) return { retreat: false, duration: 0 }
  if (i.nearestEnemy > t.retreatThreat) return { retreat: false, duration: 0 }
  return { retreat: true, duration: t.retreatMin + hash01(i.seed, 77) * t.retreatSpan }
}

export function retreatPoint(
  self: Point,
  rally: Point,
  towers: readonly Point[],
  t: BrainTuning = BRAIN,
): Point & { kind: 'core' | 'tower' } {
  let anchor: Point = rally
  let kind: 'core' | 'tower' = 'core'
  let bestD = Math.hypot(self.x - rally.x, self.z - rally.z)
  for (const tw of towers) {
    const d = Math.hypot(self.x - tw.x, self.z - tw.z)
    if (d < bestD) {
      bestD = d
      anchor = tw
      kind = 'tower'
    }
  }
  if (bestD <= t.retreatStandoff) return { x: self.x, z: self.z, kind }
  const k = t.retreatStandoff / bestD
  return { x: anchor.x + (self.x - anchor.x) * k, z: anchor.z + (self.z - anchor.z) * k, kind }
}

export function closeIn(
  wasClosing: boolean,
  distToSlot: number,
  distToTarget: number,
  t: BrainTuning = BRAIN,
): boolean {
  if (distToTarget <= t.slotRadius + 0.5) return true
  if (wasClosing) return distToTarget <= t.slotRadius + 3
  return distToSlot <= t.slotArrive
}

export function slotBase(self: Point, target: Point): number {
  return Math.atan2(self.x - target.x, self.z - target.z)
}

export function slotOffset(
  selfId: number,
  selfBase: number,
  others: readonly Attacker[],
  t: BrainTuning = BRAIN,
): Point {
  let n = 1
  let rank = 0
  for (const o of others) {
    if (o.id === selfId) continue
    n++
    const d = Math.atan2(Math.sin(o.base - selfBase), Math.cos(o.base - selfBase))
    if (d < 0 || (d === 0 && o.id < selfId)) rank++
  }
  const a = selfBase + clamp((rank - (n - 1) / 2) * t.slotStep, -t.slotMaxOffset, t.slotMaxOffset)
  return { x: Math.sin(a) * t.slotRadius, z: Math.cos(a) * t.slotRadius }
}

export interface GatherState {
  committed: boolean
  waited: number
  seed: number
}

export interface GatherResult {
  push: boolean
  commit: boolean
  x: number
  z: number
  near: number
  available: number
}

export function gatherDecision(
  self: BrainUnit,
  units: readonly BrainUnit[],
  core: Point,
  home: Point,
  st: GatherState,
  t: BrainTuning = BRAIN,
): GatherResult {
  const ux = home.x - core.x
  const uz = home.z - core.z
  const ul = Math.hypot(ux, uz) || 1
  const sx = core.x + (ux / ul) * t.stageDist
  const sz = core.z + (uz / ul) * t.stageDist
  const go = (commit: boolean, near: number, available: number): GatherResult => ({
    push: true,
    commit,
    x: sx,
    z: sz,
    near,
    available,
  })
  const dCore = Math.hypot(self.x - core.x, self.z - core.z)
  if (st.committed || dCore <= t.commitDist) return go(false, 0, 0)
  if (dCore > t.stageDist + t.stageSlack) return go(false, 0, 0)

  let near = 0
  let available = 0
  const gather2 = t.gatherRadius * t.gatherRadius
  const pushed = t.commitDist + t.pushedMargin
  const pushed2 = pushed * pushed
  for (const u of units) {
    if (!u.alive || u.id === self.id || u.faction !== self.faction || u.role === 'defend') continue
    if (u.role !== 'player') available++
    const ds = (u.x - sx) * (u.x - sx) + (u.z - sz) * (u.z - sz)
    const dc = (u.x - core.x) * (u.x - core.x) + (u.z - core.z) * (u.z - core.z)
    if (ds <= gather2 || dc <= pushed2) near++
  }
  const ideal = Math.min(t.groupIdeal, available)
  const minimum = Math.min(t.groupMin, available)
  const patience = t.groupPatience + hash01(st.seed, 5) * 1.5
  if (
    available === 0 ||
    near >= ideal ||
    (near >= minimum && st.waited >= patience) ||
    st.waited >= t.groupTimeout
  ) {
    return go(true, near, available)
  }
  return { push: false, commit: false, x: sx, z: sz, near, available }
}

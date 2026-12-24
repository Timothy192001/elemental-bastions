// The dust of a building site, in the faction's own element. It draws nothing itself: the soft cards come from the
// game's pool (`plume-visuals.ts`), or from whichever pool the host hands over.
import type { FactionId } from '../../core/index.ts'
import type { Plumes } from '../../../game/plume-visuals.ts'
import type { SiteBox } from './plan.ts'

/** What is used of the game's `Plumes`. */
export type DustCards = Pick<Plumes, 'count' | 'smoke' | 'flame' | 'wisp' | 'coil'>

/** Where a site stands, turned to the world. */
export interface DustSite {
  x: number
  y: number
  z: number
  yaw: number
  box: SiteBox
}

export type DustBurst = 'start' | 'swap' | 'topped' | 'strike'

interface DustLook {
  /** The dust itself, and the lighter part of it. */
  dust: readonly [number, number]
  strength: number
  /** How fast it goes up (m/s²). */
  lift: number
}

export const DUST_LOOK: Readonly<Record<FactionId, Readonly<DustLook>>> = {
  stone: { dust: [0xa58f6c, 0xc4b390], strength: 0.62, lift: 0.35 },
  tide: { dust: [0xdcebf0, 0xbfdde6], strength: 0.5, lift: 0.15 },
  flame: { dust: [0x5a504a, 0x80746a], strength: 0.55, lift: 1 },
  gale: { dust: [0xd3c8ac, 0xe6e4da], strength: 0.42, lift: 0.5 },
}

const AT = { x: 0, z: 0, ox: 0, oz: 0 }

/** A place on the outline, `off` metres out from it, and the way out from there. */
function onOutline(s: DustSite, u: number, off: number): typeof AT {
  const w = s.box.width, d = s.box.depth
  let p = u * 2 * (w + d)
  let x: number, z: number, ox = 0, oz = 0
  if (p < w) [x, z, oz] = [p - w / 2, d / 2 + off, 1]
  else if ((p -= w) < d) [x, z, ox] = [w / 2 + off, d / 2 - p, 1]
  else if ((p -= d) < w) [x, z, oz] = [w / 2 - p, -d / 2 - off, -1]
  else [x, z, ox] = [-w / 2 - off, p - w - d / 2, -1]
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw)
  AT.x = s.x + x * c + z * n
  AT.z = s.z - x * n + z * c
  AT.ox = ox * c + oz * n
  AT.oz = -ox * n + oz * c
  return AT
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a)

/** Billows are larger round a larger building, and a little more of them. */
const sizeOf = (s: DustSite): number => Math.min(2.4, Math.max(0.8, Math.sqrt(s.box.height * Math.sqrt(s.box.width * s.box.depth)) / 6))

function billow(c: DustCards, f: FactionId, s: DustSite, y: number, out: number, up: number, size: number, life: number, k = 1): void {
  const look = DUST_LOOK[f]
  const p = onOutline(s, Math.random(), 0.5)
  const v = rand(0.4, 1) * out
  c.smoke(p.x, s.y + y, p.z, p.ox * v + rand(-0.5, 0.5), up * rand(0.5, 1.2), p.oz * v + rand(-0.5, 0.5), life * rand(0.75, 1.25), size * rand(0.8, 1.3), s.y, look.dust[Math.random() < 0.6 ? 0 : 1], look.strength * k, look.lift)
}

/** The element's own part in it, `y` up the building. */
function accent(c: DustCards, f: FactionId, s: DustSite, y: number, k: number): void {
  const p = onOutline(s, Math.random(), 0.35)
  const Y = s.y + y
  switch (f) {
    case 'stone':
      // grit thrown off the course being laid, falling back
      c.smoke(p.x, Y, p.z, p.ox * rand(1, 2.6), rand(1, 2.6) * k, p.oz * rand(1, 2.6), 0.6, rand(0.25, 0.5), s.y, 0x7d6a4c, 0.8, -7)
      return
    case 'tide':
      // spray leaping up the wall, and cold mist off it
      if (Math.random() < 0.6) c.smoke(p.x, Y, p.z, p.ox * rand(0.6, 1.6), rand(2.5, 4.5) * k, p.oz * rand(0.6, 1.6), 0.7, rand(0.4, 0.8), s.y, 0xeef8fb, 0.66, -7)
      else c.smoke(p.x, Y, p.z, p.ox * 0.5, -0.3, p.oz * 0.5, 1.3, rand(0.9, 1.5), s.y, 0xd8eef5, 0.36, -0.1)
      return
    case 'flame':
      c.flame(p.x, Y, p.z, p.ox * 0.5, rand(1, 2.2) * k, p.oz * 0.5, rand(0.35, 0.6), rand(0.5, 0.95), s.y, 1.7, 2.4)
      return
    case 'gale': {
      const r = Math.hypot(s.box.width, s.box.depth) / 2 + rand(0.4, 1.4)
      if (Math.random() < 0.5) c.coil(s.x, Y, s.z, r, rand(3, 5), rand(0.8, 2) * k, rand(0.6, 0.95), rand(0.5, 0.95), s.y, rand(1, 1.8), 0xe8eef0, 0.6, 0.3)
      else c.wisp(p.x, Y, p.z, p.ox * 2 + p.oz * 3, rand(1.5, 3) * k, p.oz * 2 - p.ox * 3, 0.6, rand(0.4, 0.8), s.y, 4, 0xe4e8e6, 0.55)
    }
  }
}

export function dustBurst(c: DustCards, f: FactionId, s: DustSite, what: DustBurst): void {
  const k = sizeOf(s), high = s.box.height
  switch (what) {
    case 'start':
      for (let i = c.count(14 * k); i > 0; i--) billow(c, f, s, 0.25, 2.2, 0.5, 1.3 * k, 1.1)
      return
    case 'swap':
      // the thickest of it: all round, and as high as the building
      for (let i = c.count(30 * k); i > 0; i--) billow(c, f, s, rand(0.2, 1) * rand(0.3, 1) * high, 2, 1.5, 2.3 * k, 1.5)
      for (let i = c.count(10 * k); i > 0; i--) accent(c, f, s, rand(0.1, 0.6) * high, 1.3)
      return
    case 'topped':
      for (let i = c.count(38 * k); i > 0; i--) accent(c, f, s, high * rand(0.85, 1.02), 1.6)
      return
    case 'strike':
      for (let i = c.count(16 * k); i > 0; i--) billow(c, f, s, 0.25, 3, 0.4, 1.5 * k, 1.2, 0.8)
  }
}

/** Cards a second while the building rises. */
const A_SECOND = { dust: 22, accent: 26 } as const

/** The dust of one tick while the building rises, its last course `y` up; `owed` runs on from tick to tick. */
export function dustRise(c: DustCards, f: FactionId, s: DustSite, y: number, dt: number, owed: { dust: number; accent: number }): void {
  const k = sizeOf(s)
  owed.dust += dt * A_SECOND.dust * k
  owed.accent += dt * A_SECOND.accent * k
  for (; owed.dust >= 1; owed.dust--) if (c.count(1) > 0 && Math.random() < 0.85) billow(c, f, s, 0.3, 1.5, 0.8, 1.4 * k, 1.2, 0.85)
  for (; owed.accent >= 1; owed.accent--) accent(c, f, s, y, 0.8)
}

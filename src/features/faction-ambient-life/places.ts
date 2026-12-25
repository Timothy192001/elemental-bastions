// Where everything rises from (pure): real chimneys, fires, walls and yards of the city, and the air round it.
import { firePoint, type FirePlace, type SmokeVent } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { PLOT_RULES, type PlannedPlot } from '../../bases/city-details/district-composer/index.ts'
import type { Walkway } from '../../bases/city-details/walls-gates-towers/index.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { wallFlags } from '../../bases/integration/city-details/living-city.ts'
import { BIRDS, EMBER, FAR_SMOKE, FLUE_SMOKE, KETTLES, SPRAY, STREAMER } from './looks.ts'

export interface Spot {
  x: number
  y: number
  z: number
}

const TURN = Math.PI * 2
const GOLDEN = TURN * 0.381966

export const within = (rnd: () => number, [a, b]: readonly [number, number]): number => a + (b - a) * rnd()

/** Takes `count` spread through the list. */
export function spread<T>(list: readonly T[], count: number): T[] {
  return list.length <= count ? [...list] : Array.from({ length: count }, (_, i) => list[Math.floor((i * list.length) / count)])
}

/** The same things in a mixed order, so that the first few of them still show a little of everything: the Particles setting
 *  and the frame guard draw fewer by leaving out the last. */
export function mixed<T>(list: readonly T[], seed: number): T[] {
  const rnd = makeRng(seed)
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// ---- smoke

/** A chimney's pots stand this much over the same place on the roof's other side at least (m). */
const POT = 0.35

/** The mouths of the outer quarter's chimneys. Which houses have one, on which side and how high is drawn by lot as they are
 *  built (`pieces.ts`), so it is read off the finished stone: `trim` is that mesh's points, in world places. */
export function findFlues(trim: ArrayLike<number>, plots: readonly Pick<PlannedPlot, 'kind' | 'x' | 'y' | 'z' | 'yaw' | 'width' | 'depth' | 'height'>[]): Spot[] {
  const sides = plots.filter((p) => p.kind === 'house' || p.kind === 'longhouse' || p.kind === 'hall').flatMap((p) => {
    const { inset } = PLOT_RULES[p.kind]
    const [w, d] = [p.width - inset * 2 - 0.16, p.depth - inset * 2 - 0.16]
    const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)]
    return [-1, 1].map((k) => {
      const [x, z] = [w * 0.27 * k, -d * 0.16]
      return { x: p.x + x * c + z * s, z: p.z - x * s + z * c, y: -Infinity, eaves: p.y + p.height }
    })
  })
  for (let i = 0; i < trim.length; i += 3) {
    const y = trim[i + 1]
    if (y < 3) continue
    for (const a of sides) if (y > a.y && Math.abs(trim[i] - a.x) < 0.45 && Math.abs(trim[i + 2] - a.z) < 0.45) a.y = y
  }
  const out: Spot[] = []
  for (let i = 0; i < sides.length; i += 2) {
    const [a, b] = sides[i].y > sides[i + 1].y ? [sides[i], sides[i + 1]] : [sides[i + 1], sides[i]]
    if (a.y > a.eaves && a.y - Math.max(b.y, a.eaves) > POT) out.push({ x: a.x, y: a.y, z: a.z })
  }
  return out
}

/** Columns over those chimneys, and a few wide ones beyond the hills. */
export function smokePlan(flues: readonly Spot[], count: number, far: number, seed: number): SmokeVent[] {
  const rnd = makeRng(seed + 811)
  const start = rnd() * TURN
  return [
    ...spread(flues, count).map((f) => ({ ...f, scale: FLUE_SMOKE * (0.85 + rnd() * 0.3) })),
    ...Array.from({ length: far }, (_, i) => {
      const a = start + i * GOLDEN
      const r = within(rnd, FAR_SMOKE.out)
      return { x: Math.sin(a) * r, y: FAR_SMOKE.y, z: FAR_SMOKE.z + Math.cos(a) * r, scale: within(rnd, FAR_SMOKE.scale) }
    }),
  ]
}

// ---- birds

export interface Bird extends Spot {
  radius: number
  phase: number
  /** radians a second, below 0 the other way round */
  turn: number
  beat: number
  size: number
}

/** Each group turns in one column of air, its birds one above another. */
export function planBirds(faction: FactionId, seed: number, count: number): Bird[] {
  const rnd = makeRng(seed + 823)
  const look = BIRDS[faction]
  const start = rnd() * TURN
  const groups = KETTLES.map((k, i) => {
    const a = start + i * GOLDEN
    const out = within(rnd, k.out)
    return { x: Math.sin(a) * out, z: Math.cos(a) * out, way: i % 2 ? -1 : 1, k }
  })
  return Array.from({ length: count }, (_, i) => {
    const { x, z, way, k } = groups[i % groups.length]
    const radius = within(rnd, k.radius)
    return { x, y: within(rnd, k.high), z, radius, phase: rnd() * TURN, turn: (way * look.speed) / radius, beat: rnd() * TURN, size: look.size * (0.85 + rnd() * 0.3) }
  })
}

// ---- what drifts

/** One card of the drift: where it sets out, a number for its kind, and four of its own by lot (0..1). */
export interface Speck extends Spot {
  kind: number
  salt: readonly [number, number, number, number]
}

const salts = (rnd: () => number): Speck['salt'] => [rnd(), rnd(), rnd(), rnd()]

/** Off the braziers' bowls, and out of the forge's flue, which gets a share of its own. */
export function emberSpecks(fires: readonly FirePlace[], vents: readonly SmokeVent[], count: number, seed: number): Speck[] {
  const rnd = makeRng(seed + 829)
  const bowls = fires.filter((f) => f.kind === 'brazier').map(firePoint)
  const flues = vents.map(({ x, y, z }) => ({ x, y, z }))
  if (!bowls.length && !flues.length) return []
  const forge = !flues.length ? 0 : !bowls.length ? count : Math.round(count * EMBER.forge)
  return mixed(Array.from({ length: count }, (_, i) => {
    const flue = i < forge
    const at = flue ? flues[i % flues.length] : bowls[(i - forge) % bowls.length]
    return { ...at, kind: +flue, salt: salts(rnd) }
  }), seed + 830)
}

interface Run {
  ax: number
  az: number
  bx: number
  bz: number
  y: number
  length: number
}

/** The straight walks along the curtain wall. */
export function runs(walkways: readonly Walkway[]): Run[] {
  return walkways.flatMap(({ id, kind, from, to }) => {
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    return kind === 'deck' && id.endsWith('/walk') && length > 4 ? [{ ax: from.x, az: from.z, bx: to.x, bz: to.z, y: from.y, length }] : []
  })
}

/** Snow blown off the wall tops (kind 0) and sheets of spray that spill over them (kind 1). */
export function spraySpecks(walkways: readonly Walkway[], count: number, seed: number): Speck[] {
  const rnd = makeRng(seed + 839)
  const along = runs(walkways)
  const whole = along.reduce((n, r) => n + r.length, 0)
  if (!whole) return []
  const sheets = Math.round(count * SPRAY.mist)
  const plumes = Math.round(whole / SPRAY.every)
  return mixed(Array.from({ length: count }, (_, i) => {
    const mist = i < sheets
    // (both kinds round and round over the plumes, a few metres wide each)
    let at = Math.max(0, Math.min(0.9999, ((i % plumes) + 0.5 + (rnd() - 0.5) * (mist ? 0.3 : 0.45)) / plumes)) * whole
    const r = along.find((one) => (at -= one.length) < 0) ?? along[along.length - 1]
    const k = Math.min(1, Math.max(0, 1 + at / r.length))
    return { x: r.ax + (r.bx - r.ax) * k, y: r.y + (mist ? 1.5 : 1.3), z: r.az + (r.bz - r.az) * k, kind: +mist, salt: salts(rnd) }
  }), seed + 840)
}

/** Motes over the open floors, bundle by bundle. */
export function moteSpecks(yards: readonly { x: number; z: number }[], count: number, seed: number): Speck[] {
  const rnd = makeRng(seed + 853)
  if (!yards.length) return []
  return mixed(Array.from({ length: count }, (_, i) => ({ ...yards[i % yards.length], y: 0, kind: 0, salt: salts(rnd) })), seed + 854)
}

/** Three places to a yard, so that the light falls into it here and there. */
export function sunlitYards(zones: readonly { id: string; centre: { x: number; z: number }; bounds: { minX: number; maxX: number; minZ: number; maxZ: number } }[], seed: number): { x: number; z: number }[] {
  const rnd = makeRng(seed + 857)
  return zones.filter((z) => z.id !== 'citadel').flatMap(({ centre, bounds: b }) => {
    const start = rnd() * TURN
    return [0, 1].map((i) => {
      const a = start + i * Math.PI
      return { x: centre.x + Math.sin(a) * (b.maxX - b.minX) * 0.27, z: centre.z + Math.cos(a) * (b.maxZ - b.minZ) * 0.27 }
    })
  })
}

// ---- Gale's ribbons

/** On the parapet, clear of the flags that stand there already (`every`: metres between those). */
export function streamerSpots(walkways: readonly Walkway[], every: number, count: number): Spot[] {
  const flags = wallFlags(walkways, every)
  const free = wallFlags(walkways, 3.1).filter((p) => flags.every((f) => Math.hypot(f.x - p.x, f.z - p.z) > STREAMER.clear))
  return spread(free, count).map(({ x, y = 0, z }) => ({ x, y, z }))
}

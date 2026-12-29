// What the stone wears, as plain numbers (pure: no Three, no page). Which surfaces take the weathered stone and how
// strongly, what each arena leaves on it (moss, dust, soot), and what the weather and the hour lay over that (wet, frost
// and snow). The shader reads all of it from a handful of uniforms; nothing here ever changes a program.

/** The stone surfaces this feature dresses, told apart by their material's program key or their mesh's name. */
export type StoneKind = 'dressed' | 'small' | 'rubble'

/** How one kind of surface takes the carved stone. */
export interface KindLook {
  /** tile repeats per metre in world space */
  tile: number
  /** how much of the tile's own colour shows (0..1) */
  colour: number
  /** how strongly its relief tilts the light (0..1.5) */
  relief: number
  /** how much of the arena's layers (moss, dust, wet, snow, soot) it takes (0..1) */
  layers: number
}

export const KINDS: Readonly<Record<StoneKind, KindLook>> = {
  // the arenas' columns, temple wall and canyon stacks: big surfaces, the full stone
  dressed: { tile: 0.42, colour: 0.9, relief: 1, layers: 1 },
  // the Trial's lanterns, posts and torii feet: small parts, finer and softer
  small: { tile: 0.75, colour: 0.6, relief: 0.75, layers: 0.85 },
  // the ruins' fallen masonry, which has a scanned stone of its own under it
  rubble: { tile: 0.5, colour: 0.5, relief: 0.6, layers: 0.9 },
}

/** Which kind a material is, from its program key (before this feature's part) and its mesh's name; null: not stone. */
export function kindOf(key: string, name: string): StoneKind | null {
  if (key.includes('|eb-stone-pbr')) return null
  if (name === 'arena-stone') return 'dressed'
  // (another finish may have chained its own part onto the key since: `eb-arena-stone|...`)
  if (key === 'eb-arena-stone' || key.startsWith('eb-arena-stone|')) return name === 'trial-dressing' ? 'small' : 'dressed'
  if (key === 'eb-ruin-stone' || key.startsWith('eb-ruin-stone|')) return 'rubble'
  return null
}

/** The layers' strengths, 0..1 each. */
export interface Layers {
  wet: number
  snow: number
  scorch: number
  dust: number
  moss: number
  /** worn, pale rims */
  wear: number
  /** damp creeping up from the ground, metres */
  foot: number
}

/** What each arena leaves on its stone, with no weather. Maps not named here take `DEFAULT_ARENA` with their court's moss and dust. */
export const ARENAS: Readonly<Record<string, Layers>> = {
  // the Duel's courtyard on the Ruined Plain: sun-baked, dusty, the ruins burnt by the war that left them
  'ruined-plain': { wet: 0, snow: 0, scorch: 0.42, dust: 0.78, moss: 0.08, wear: 0.95, foot: 0.25 },
  // the Trial's drowned shrine: damp, mossy, its low stones dark with the flood's line
  'drowned-field': { wet: 0.22, snow: 0, scorch: 0, dust: 0.12, moss: 0.9, wear: 0.6, foot: 0.75 },
  // Trial 2's canyon meadow: wind-blown sand in every joint, a little lichen
  'tide-meadow': { wet: 0, snow: 0, scorch: 0, dust: 0.62, moss: 0.16, wear: 0.8, foot: 0.2 },
  // the caldera: volcanic heat has blackened its stone
  'kagami-caldera': { wet: 0.05, snow: 0, scorch: 0.5, dust: 0.4, moss: 0.2, wear: 0.7, foot: 0.3 },
}

export const DEFAULT_ARENA: Layers = { wet: 0, snow: 0, scorch: 0.1, dust: 0.45, moss: 0.3, wear: 0.75, foot: 0.3 }

/** The weather and the hour over the arena's own look. */
export const WEATHER = {
  /** rain: soaked through; dust turns to mud and washes off, frost melts */
  rain: { wet: 1, dustKeep: 0.25, snowKeep: 0, foot: 0.9 },
  /** mist: damp, a little darker, a sheen */
  mist: { wet: 0.42, dustKeep: 0.7, snowKeep: 0.6, foot: 0.6 },
  /** hoarfrost and a dusting of snow on the ledges, by the hour, in clear or misty weather */
  frost: { dawn: 0.5, night: 0.38 } as Readonly<Record<string, number>>,
  /** frost on a soot-black, still-warm stone does not lie */
  scorchMelts: 0.6,
} as const

/** How fast the layers follow their aim, per second: wetting is quick, drying slow, snow settles and melts slower still. */
export const EASE = { wetIn: 0.35, wetOut: 0.045, snowIn: 0.08, snowOut: 0.05, other: 0.6 } as const

/** The quality's share of the stone's work: three projections or the one the surface faces most, and how far the relief reaches. */
export const QUALITY: Readonly<Record<string, { tri: number; far: number; size: number }>> = {
  low: { tri: 0, far: 22, size: 256 },
  medium: { tri: 1, far: 40, size: 512 },
  high: { tri: 1, far: 70, size: 1024 },
}

/** The picture size for a quality setting; Auto picks by the device. */
export function tileSize(quality: string, touch: boolean): number {
  if (quality === 'auto') return touch ? QUALITY.medium.size : QUALITY.high.size
  return (QUALITY[quality] ?? QUALITY.medium).size
}

/** The quality the shader works at now: the tier Auto chose, or the setting. */
export function qualityOf(setting: string, tier: string | undefined): { tri: number; far: number; size: number } {
  const q = setting === 'auto' ? tier ?? 'medium' : setting
  return QUALITY[q] ?? QUALITY.medium
}

/**
 * Writes what the stone should wear into `out`, for an arena, the weather ('clear', 'rain', 'mist') and the hour.
 * `court`: the map's own court moss and dust, used for maps with no line in `ARENAS`. No allocation.
 */
export function aimFor(out: Layers, map: string, weather: string, hour: string, court: { moss: number; dust: number } | null): Layers {
  const a = ARENAS[map]
  const base = a ?? DEFAULT_ARENA
  out.wet = base.wet
  out.snow = base.snow
  out.scorch = base.scorch
  out.dust = a || !court ? base.dust : court.dust
  out.moss = a || !court ? base.moss : court.moss
  out.wear = base.wear
  out.foot = base.foot
  const w = weather === 'rain' ? WEATHER.rain : weather === 'mist' ? WEATHER.mist : null
  const frost = WEATHER.frost[hour] ?? 0
  out.snow = Math.max(out.snow, frost * (1 - out.scorch * WEATHER.scorchMelts))
  if (w) {
    out.wet = Math.max(out.wet, w.wet)
    out.dust *= w.dustKeep
    out.snow *= w.snowKeep
    out.foot = Math.max(out.foot, w.foot)
  }
  return out
}

/** One layer a step nearer its aim, quicker one way than the other. */
export function easeTo(now: number, aim: number, up: number, down: number, dt: number): number {
  const rate = aim > now ? up : down
  const k = 1 - Math.exp(-rate * dt)
  const next = now + (aim - now) * k
  return Math.abs(aim - next) < 1e-4 ? aim : next
}

/** Every layer of `now` a step nearer `aim`. Wetness follows the game's own rain at once (`rainNow` 0..1). No allocation. */
export function stepLayers(now: Layers, aim: Layers, rainNow: number, dt: number): void {
  const wetAim = Math.max(aim.wet, rainNow)
  now.wet = easeTo(now.wet, wetAim, EASE.wetIn, EASE.wetOut, dt)
  now.snow = easeTo(now.snow, aim.snow, EASE.snowIn, EASE.snowOut, dt)
  now.scorch = easeTo(now.scorch, aim.scorch, EASE.other, EASE.other, dt)
  now.dust = easeTo(now.dust, aim.dust, EASE.other, EASE.other, dt)
  now.moss = easeTo(now.moss, aim.moss, EASE.other, EASE.other, dt)
  now.wear = easeTo(now.wear, aim.wear, EASE.other, EASE.other, dt)
  now.foot = easeTo(now.foot, aim.foot, EASE.other, EASE.other, dt)
}

export function newLayers(): Layers {
  return { wet: 0, snow: 0, scorch: 0, dust: 0, moss: 0, wear: 0, foot: 0 }
}

/** Copies `from` into `to` (a new arena: no slow drift from the last one's look). */
export function copyLayers(to: Layers, from: Layers): void {
  to.wet = from.wet
  to.snow = from.snow
  to.scorch = from.scorch
  to.dust = from.dust
  to.moss = from.moss
  to.wear = from.wear
  to.foot = from.foot
}

// Every number of this feature, and what each thing in the city is made of (pure; colours are three.js's, no renderer).
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { CityQuality } from '../../bases/integration/city-details/plan.ts'

/** What the surface layer adds to a material's program key: whoever finds it leaves that material's colour and shine alone. */
export const LAYER_KEY = '|world-realism-v2'

/** The close-up surfaces, in the order of their layers in the picture. */
export const KINDS = ['stone', 'plaster', 'timber', 'metal', 'cloth', 'earth'] as const
export type Kind = (typeof KINDS)[number]

export interface Surface {
  /** which close-up; 'none' keeps the surface as it is and gives it only honest colour and shade */
  kind: Kind | 'none'
  /** repeats a metre */
  scale: number
  /** how far the close-up tilts the light, darkens in its hollows, and roughens */
  bump: number
  hollow: number
  rough: number
  /** share of the colour's own saturation that stays, and the brightest it may be (nothing real reflects more) */
  colour: number
  most: number
  /** dark where it meets the ground */
  foot: number
  /** metres the close-up is seen from; 0: from any distance (the hills) */
  far: number
}

const surface = (kind: Surface['kind'], scale: number, bump: number, hollow: number, rough: number, o: Partial<Surface> = {}): Surface =>
  ({ kind, scale, bump, hollow, rough, colour: 0.72, most: 0.62, foot: 0.66, far: 30, ...o })

export const SURFACES = {
  masonry: surface('stone', 0.8, 0.62, 0.5, 0.4),
  paving: surface('stone', 0.9, 0.55, 0.5, 0.45, { colour: 0.8, foot: 0 }),
  earth: surface('earth', 0.5, 0.9, 0.8, 0.25, { colour: 0.84, foot: 0 }),
  timber: surface('timber', 0.8, 0.45, 0.45, 0.3, { colour: 0.8, most: 0.42 }),
  metal: surface('metal', 1.2, 0.45, 0.6, 0.55, { colour: 0.86, most: 0.5 }),
  cloth: surface('cloth', 2.2, 0.55, 0.65, 0.2, { colour: 0.96, most: 0.56, foot: 0, far: 14 }),
  plaster: surface('plaster', 0.5, 0.65, 0.7, 0.25, { most: 0.55 }),
  leaves: surface('none', 1, 0, 0, 0, { colour: 0.82, most: 0.4, foot: 0 }),
  hills: surface('stone', 0.011, 0.9, 0.8, 0, { colour: 0.72, foot: 0, far: 0 }),
  plain: surface('none', 1, 0, 0, 0),
  /** people have their weave and hammered steel already: deep colour, never washed out */
  soldier: surface('none', 1, 0, 0, 0, { colour: 0.94, most: 0.46, foot: 0 }),
} as const satisfies Record<string, Surface>
export type SurfaceId = keyof typeof SURFACES

// By the material's name, else by the mesh's: the first pattern that fits.
const NAMES: readonly (readonly [RegExp, SurfaceId])[] = [
  [/^(eb-citizen|wall-defense-garrison)$/, 'soldier'],
  [/^city-hills$/, 'hills'],
  [/leaves|foliage/, 'leaves'],
  [/^(city-ground|city-field|city-land)$|soil|earth/, 'earth'],
  [/paving|paver|road|cobble|kerb|flagstone/, 'paving'],
  [/plaster|render|daub/, 'plaster'],
  [/timber|wood|plank|bark|poles|trim$|door$/, 'timber'],
  [/metal|iron|steel|bronze|brass|cannon/, 'metal'],
  [/cloth|banner|flag|canvas|awning|pennant/, 'cloth'],
  [/masonry|dressed|ashlar|rubble|stone|cap$|wall|chips|guardian|roof|tile/, 'masonry'],
]
/** Glass, water, light and air: what is not a solid surface. */
const LEAVE = /glow|flame|fire|water|lava|glass|window|smoke|mote|ember|wind$|spark|falls|pool|sky/

/** What a mesh is made of; null for what is left alone. */
export function surfaceOf(material: string, mesh = ''): SurfaceId | null {
  if (LEAVE.test(material)) return null
  for (const name of [material, mesh]) for (const [is, id] of NAMES) if (name && is.test(name)) return id
  return 'plain'
}

export interface Light {
  /** what the sun's colour goes towards, and how far */
  sun: number
  sunBy: number
  /** a cool sky over, the ground's own warmth from below */
  sky: number
  bounce: number
  rim: number
  /** times the city's own */
  key: number
  fill: number
  edge: number
  env: number
  exposure: number
  /** what the light from all round is multiplied by: the sky in the reflections is painted in one colour (red, for Flame),
   *  and every shaded side took it */
  shade: readonly [number, number, number]
  /** the haze's saturation, and times its density; the sky's saturation */
  haze: number
  air: number
  dome: number
}

// The four hours of light keep their faction: only the cast that made every surface one colour goes.
export const LIGHTS: Readonly<Record<FactionId, Light>> = {
  flame: { sun: 0xffc48e, sunBy: 0.85, sky: 0x8496c4, bounce: 0x8a5a40, rim: 0xff9a5a, key: 2.3, fill: 1.25, edge: 1.3, env: 1, exposure: 1.2, shade: [0.78, 1.06, 1.16], haze: 0.5, air: 0.8, dome: 0.66 },
  tide: { sun: 0xffecd2, sunBy: 0.85, sky: 0x9cb8dc, bounce: 0x7c8894, rim: 0xbfe6ff, key: 1.3, fill: 0.6, edge: 1.05, env: 0.62, exposure: 0.96, shade: [1.3, 0.96, 0.9], haze: 0.5, air: 0.8, dome: 0.68 },
  stone: { sun: 0xffe4c0, sunBy: 0.85, sky: 0x8facd8, bounce: 0x8a6a4c, rim: 0xffd6a0, key: 1.5, fill: 0.85, edge: 0.9, env: 0.74, exposure: 1.06, shade: [0.9, 1.03, 1.12], haze: 0.45, air: 0.78, dome: 0.68 },
  gale: { sun: 0xfff0d6, sunBy: 0.6, sky: 0x92b8e6, bounce: 0x94856c, rim: 0xffe9c0, key: 1.42, fill: 0.72, edge: 0.9, env: 0.74, exposure: 1, shade: [1, 1, 1.02], haze: 0.75, air: 0.75, dome: 0.9 },
}
/** How much of the light above holds under the moon. */
export const MOON = 0.22
/** How much of it a match takes: its maps have looks of their own. */
export const FIELD = 0.3
/** A match's daylight: warm sun on stone, blue skylight, and how far each goes there under a full sun. */
export const DAYLIGHT = { sun: 0xffe4c0, sunBy: 0.24, sky: 0x9cb8dc, skyBy: 0.28 } as const
/** Practice and the duels, by day and times the rest: more sun, less light from all round, so whatever stands or lies there
 *  has a lit side, a dark side and a shadow. `ground`: how dark it is where rocks and walls meet it (the game's own is 0.6). */
export const DUEL_DEPTH = { key: 1.08, fill: 0.74, env: 0.8, ground: 0.85 } as const
/** Practice's and the duels' sun shadow. `size`: the map's side in pixels, by whether the phone is on its lowest quality;
 *  `every`: on that quality the shadows are drawn again each so many pictures; `stamp`: what stays of the round dark spot
 *  under a fighter once their own shadow lies there. */
export const DUEL_SHADOW = { size: { low: 1024, other: 2048 }, every: 2, stamp: { low: 0.3, other: 0.45 } } as const
/** Braziers and torches, times their own; `night`: under the moon. */
export const FIRES = { day: 1.15, night: 1.1, colour: 0xff9a45, warm: 0.45 } as const

/** What drifts: shares of the pool, linear colours (over 1 glows under the tone curve). */
export type MoteKind = 'ember' | 'mist' | 'dust' | 'leaf'
export interface Motes {
  mix: Readonly<Record<MoteKind, number>>
  colour: Readonly<Record<MoteKind, number>>
}
export const MOTE_KINDS: readonly MoteKind[] = ['ember', 'mist', 'dust', 'leaf']
export const MOTES: Readonly<Record<FactionId, Motes>> = {
  flame: { mix: { ember: 0.62, mist: 0.08, dust: 0.3, leaf: 0 }, colour: { ember: 0xff7a26, mist: 0x5a4a48, dust: 0x9a8478, leaf: 0 } },
  tide: { mix: { ember: 0, mist: 0.4, dust: 0.6, leaf: 0 }, colour: { ember: 0, mist: 0xc4dcea, dust: 0xe8f6ff, leaf: 0 } },
  stone: { mix: { ember: 0, mist: 0.1, dust: 0.76, leaf: 0.14 }, colour: { ember: 0, mist: 0xb09a80, dust: 0xffe2b0, leaf: 0x7a6a2c } },
  gale: { mix: { ember: 0, mist: 0.06, dust: 0.44, leaf: 0.5 }, colour: { ember: 0, mist: 0xd4dce4, dust: 0xfff0d0, leaf: 0x8a9a48 } },
}

/** What each quality pays for. `fine`: a second, closer look at every surface. */
export const BUDGET: Readonly<Record<CityQuality, { pixels: number; fine: boolean; motes: number; people: number }>> = {
  low: { pixels: 128, fine: false, motes: 48, people: 48 },
  medium: { pixels: 256, fine: true, motes: 120, people: 96 },
  high: { pixels: 256, fine: true, motes: 200, people: 128 },
}

const LUMA = [0.2126, 0.7152, 0.0722] as const
/** Moves a colour (linear) towards its own grey: `share` of its saturation stays. */
export function mute<T extends { r: number; g: number; b: number }>(c: T, share: number): T {
  const y = c.r * LUMA[0] + c.g * LUMA[1] + c.b * LUMA[2]
  c.r = y + (c.r - y) * share
  c.g = y + (c.g - y) * share
  c.b = y + (c.b - y) * share
  return c
}
/** The same for a colour kept in a vector (the sky's). */
export function muteVector(v: THREE.Vector3, share: number): void {
  const y = v.x * LUMA[0] + v.y * LUMA[1] + v.z * LUMA[2]
  v.set(y + (v.x - y) * share, y + (v.y - y) * share, y + (v.z - y) * share)
}

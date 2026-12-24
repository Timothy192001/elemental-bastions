// Every choice a player has for their fortress, and what makes a stored one safe. Pure: no DOM, no Three, no storage.
// Looks only: nothing here changes a wall's hit points or a cannon's damage.
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'

export type PerFaction<T> = Readonly<Record<FactionId, T>>
export interface Choice { readonly id: string; readonly name: string }

// ---- masonry --------------------------------------------------------------------------------------------------------

/** How the stones are laid (`surfacePainter.ts`). */
export type Pattern = 'slab' | 'ashlar' | 'marble' | 'rubble' | 'brick' | 'columns' | 'tiles' | 'planks'
/** What a masonry adds to the bare wall (`wallParts.ts`). */
export type WallDress = 'icicles' | 'crystals' | 'buttresses' | 'ribs' | 'walkway' | 'plain'

export interface Masonry extends Choice {
  readonly note: string
  readonly pattern: Pattern
  readonly dress: WallDress
  /** The blocks' colours, one picked per block; 0xrrggbb. */
  readonly tones: readonly number[]
  readonly mortar: number
  readonly rough: number
  /** Snow, moss or ash: its colour, how much lies on ledges and how much creeps up from the ground (0-1). */
  readonly settle: { readonly color: number; readonly top: number; readonly foot: number }
}

export const MASONRY: PerFaction<readonly Masonry[]> = {
  tide: [
    {
      id: 'frosted-slate', name: 'Frosted slate', note: 'Long blue-grey courses under snow and icicles.', pattern: 'slab', dress: 'icicles',
      tones: [0x5d7182, 0x6b8091, 0x4f6272, 0x7890a0], mortar: 0x34424e, rough: 0.72, settle: { color: 0xeaf4fa, top: 0.95, foot: 0.4 },
    },
    {
      id: 'glacial-marble', name: 'Glacial marble', note: 'Great polished slabs, with ice growing at the foot.', pattern: 'marble', dress: 'crystals',
      tones: [0xd9e6ec, 0xcfdfe8, 0xe4edf0], mortar: 0x8fa9b8, rough: 0.34, settle: { color: 0xf4fafd, top: 0.4, foot: 0.1 },
    },
    {
      id: 'pearl-shellstone', name: 'Pearl shellstone', note: 'Small warm-white blocks cut from old reef.', pattern: 'brick', dress: 'plain',
      tones: [0xd8d2c4, 0xcbd3d0, 0xe0d6cc, 0xbccac9], mortar: 0x7f9094, rough: 0.55, settle: { color: 0x5f8f88, top: 0.15, foot: 0.65 },
    },
  ],
  stone: [
    {
      id: 'mossy-granite', name: 'Mossy granite', note: 'Heavy speckled blocks, green in every joint.', pattern: 'ashlar', dress: 'plain',
      tones: [0x7f8079, 0x8d8c84, 0x6f726c, 0x97938a], mortar: 0x474a3f, rough: 0.92, settle: { color: 0x55702f, top: 0.8, foot: 0.75 },
    },
    {
      id: 'sandstone-bastion', name: 'Sandstone bastion', note: 'Banded golden stone on deep buttresses.', pattern: 'ashlar', dress: 'buttresses',
      tones: [0xb8935c, 0xc4a26c, 0xa98250, 0xcdb07c], mortar: 0x77593a, rough: 0.9, settle: { color: 0xc9ab78, top: 0.45, foot: 0.4 },
    },
    {
      id: 'riverbed-cobble', name: 'Riverbed cobble', note: 'Round river stones set in dark mortar.', pattern: 'rubble', dress: 'plain',
      tones: [0x8a8478, 0x6e7274, 0x9c8a72, 0x5f625e], mortar: 0x3d3a34, rough: 0.86, settle: { color: 0x66733c, top: 0.4, foot: 0.45 },
    },
  ],
  flame: [
    {
      id: 'obsidian-basalt', name: 'Obsidian basalt', note: 'Upright columns with a glassy face.', pattern: 'columns', dress: 'plain',
      tones: [0x34313a, 0x2a282f, 0x413b43, 0x25242a], mortar: 0x0f0d10, rough: 0.36, settle: { color: 0x6c625c, top: 0.5, foot: 0.3 },
    },
    {
      id: 'forged-iron-ribs', name: 'Forged iron ribs', note: 'Dark blocks held by riveted iron.', pattern: 'ashlar', dress: 'ribs',
      tones: [0x5a4a45, 0x4c403d, 0x67534b, 0x443836], mortar: 0x1f1917, rough: 0.84, settle: { color: 0x54483f, top: 0.35, foot: 0.4 },
    },
    {
      id: 'kiln-brick', name: 'Kiln brick', note: 'Small red bricks, some burnt black.', pattern: 'brick', dress: 'plain',
      tones: [0x8c3f2a, 0x9d4a30, 0x763223, 0x4b2a24], mortar: 0x4d423b, rough: 0.88, settle: { color: 0x3b322d, top: 0.4, foot: 0.55 },
    },
  ],
  gale: [
    {
      id: 'pale-limestone', name: 'Pale limestone', note: 'Clean light courses, dry and wind-worn.', pattern: 'ashlar', dress: 'plain',
      tones: [0xd6cdb8, 0xe0d8c6, 0xc8bea8, 0xdcd2ba], mortar: 0x9b907c, rough: 0.88, settle: { color: 0xa5a878, top: 0.3, foot: 0.4 },
    },
    {
      id: 'cedar-walkways', name: 'Cedar timber walkways', note: 'Limestone carrying a railed cedar gallery.', pattern: 'ashlar', dress: 'walkway',
      tones: [0xcfc7b8, 0xbfb8ab, 0xd9d2c4], mortar: 0x8a8376, rough: 0.9, settle: { color: 0x8f9a62, top: 0.25, foot: 0.45 },
    },
    {
      id: 'chalk-fieldstone', name: 'Chalk fieldstone', note: 'Loose white stones fitted by hand.', pattern: 'rubble', dress: 'plain',
      tones: [0xe6e4dc, 0xd3d5d2, 0xc3c9ca, 0xeeeae0], mortar: 0x8d9294, rough: 0.94, settle: { color: 0x96a56a, top: 0.45, foot: 0.5 },
    },
  ],
}

// ---- shapes every faction's masons know -----------------------------------------------------------------------------

export const BATTLEMENTS = [
  { id: 'square', name: 'Square' },
  { id: 'forked', name: 'Forked' },
  { id: 'rounded', name: 'Rounded' },
  { id: 'pointed', name: 'Pointed' },
] as const satisfies readonly Choice[]
export type BattlementId = (typeof BATTLEMENTS)[number]['id']

export const TOWERS = [
  { id: 'round', name: 'Round' },
  { id: 'eight', name: 'Eight-sided' },
  { id: 'square', name: 'Square' },
] as const satisfies readonly Choice[]
export type TowerId = (typeof TOWERS)[number]['id']

export const ROOFS = [
  { id: 'spire', name: 'Spire' },
  { id: 'dome', name: 'Dome' },
  { id: 'tiered', name: 'Tiered' },
  { id: 'broad', name: 'Broad' },
  { id: 'open', name: 'Open deck' },
] as const satisfies readonly Choice[]
export type RoofId = (typeof ROOFS)[number]['id']

export const BEACONS = [
  { id: 'bowl', name: 'Brazier bowl' },
  { id: 'cage', name: 'Iron cage' },
  { id: 'pillar', name: 'Claw pillar' },
] as const satisfies readonly Choice[]
export type BeaconId = (typeof BEACONS)[number]['id']

export const GATES = [
  { id: 'banded', name: 'Banded timber' },
  { id: 'plated', name: 'Riveted plate' },
  { id: 'lattice', name: 'Iron lattice' },
  { id: 'crested', name: 'Crest doors' },
] as const satisfies readonly Choice[]
export type GateId = (typeof GATES)[number]['id']

export const CUTS = [
  { id: 'straight', name: 'Straight' },
  { id: 'swallow', name: 'Swallowtail' },
  { id: 'point', name: 'Pointed' },
] as const satisfies readonly Choice[]
export type CutId = (typeof CUTS)[number]['id']

// ---- colours --------------------------------------------------------------------------------------------------------

export interface Tone extends Choice { readonly color: number }

export const ROOF_TONES: PerFaction<readonly Tone[]> = {
  tide: [{ id: 'deep', name: 'Deepwater', color: 0x2b5f86 }, { id: 'teal', name: 'Lagoon', color: 0x2f7d7c }, { id: 'pewter', name: 'Pewter', color: 0x76838c }, { id: 'pearl', name: 'Pearl', color: 0xc9d6da }],
  stone: [{ id: 'moss', name: 'Moss', color: 0x566b36 }, { id: 'slate', name: 'Slate', color: 0x5b6166 }, { id: 'clay', name: 'Clay', color: 0xa0603a }, { id: 'verdigris', name: 'Verdigris', color: 0x5a9a80 }],
  flame: [{ id: 'crimson', name: 'Crimson', color: 0x8f2420 }, { id: 'soot', name: 'Soot', color: 0x3a3536 }, { id: 'copper', name: 'Copper', color: 0xb0623a }, { id: 'amber', name: 'Amber', color: 0xc08a34 }],
  gale: [{ id: 'sky', name: 'Sky', color: 0x6f97b4 }, { id: 'cedar', name: 'Cedar', color: 0x9a6a44 }, { id: 'dusk', name: 'Dusk', color: 0x6d6488 }, { id: 'straw', name: 'Straw', color: 0xc2a765 }],
}

/** What burns, flows, shines or whirls in a beacon. `color` is its edge, `core` its hot middle. */
export interface Glow extends Tone { readonly core: number }

export const GLOWS: PerFaction<readonly Glow[]> = {
  tide: [{ id: 'spring', name: 'Springlight', color: 0x2f9dff, core: 0xd8f6ff }, { id: 'reef', name: 'Reeflight', color: 0x18c9a8, core: 0xdcfff2 }, { id: 'moon', name: 'Moonwater', color: 0x8b8cff, core: 0xf0eeff }],
  stone: [{ id: 'jade', name: 'Jade', color: 0x4fd24a, core: 0xe6ffd0 }, { id: 'topaz', name: 'Topaz', color: 0xe0a32a, core: 0xfff2c4 }, { id: 'rose', name: 'Rose quartz', color: 0xe0709a, core: 0xffe4ee }],
  flame: [{ id: 'ember', name: 'Ember', color: 0xff5a12, core: 0xffe9a0 }, { id: 'white', name: 'White heat', color: 0xffb648, core: 0xfffdf0 }, { id: 'violet', name: 'Violet coal', color: 0xb43cff, core: 0xffd8ff }],
  gale: [{ id: 'dawn', name: 'Dawn wind', color: 0xf0c98a, core: 0xfffaea }, { id: 'cloud', name: 'Cloudlight', color: 0xb9d8ea, core: 0xffffff }, { id: 'storm', name: 'Stormglow', color: 0x7fa0ff, core: 0xeef3ff }],
}

export const CLOTHS = [
  { id: 'navy', name: 'Navy', color: 0x1d4170 },
  { id: 'sea', name: 'Sea', color: 0x1f7f86 },
  { id: 'forest', name: 'Forest', color: 0x2c5a2c },
  { id: 'ochre', name: 'Ochre', color: 0xb5802b },
  { id: 'scarlet', name: 'Scarlet', color: 0xa02220 },
  { id: 'soot', name: 'Soot', color: 0x2b2729 },
  { id: 'chalk', name: 'Chalk', color: 0xe4dfd2 },
  { id: 'mist', name: 'Mist', color: 0x7d9bb0 },
] as const satisfies readonly Tone[]
export type ClothId = (typeof CLOTHS)[number]['id']

export const THREADS = [
  { id: 'gold', name: 'Gold', color: 0xe0b04a },
  { id: 'silver', name: 'Silver', color: 0xcfd6dc },
  { id: 'copper', name: 'Copper', color: 0xc9784a },
  { id: 'bone', name: 'Bone', color: 0xf2ead6 },
] as const satisfies readonly Tone[]
export type ThreadId = (typeof THREADS)[number]['id']

// ---- crests ---------------------------------------------------------------------------------------------------------

/** An original emblem as one filled shape in a 100 x 100 box, even-odd; the screen and the cloth draw the same path. */
export interface Crest extends Choice { readonly path: string }

export const CRESTS: PerFaction<readonly Crest[]> = {
  tide: [
    { id: 'breaker', name: 'Breaker', path: 'M10 70C14 34 38 14 64 18C84 21 92 40 82 54C76 62 62 62 58 52C56 45 62 39 69 42C66 32 50 33 43 44C36 55 40 68 52 70ZM10 78H90V86H10Z' },
    { id: 'shell', name: 'Fan shell', path: 'M42 86H58L62 74H38ZM36 70L10 46L18 40L41 66ZM44 66L26 28L36 23L48 65ZM52 65L64 23L74 28L56 66ZM59 66L82 40L90 46L64 70ZM47 62L45 18H55L53 62Z' },
    { id: 'twin-drops', name: 'Twin drops', path: 'M36 12C48 32 56 42 56 54A20 20 0 0 1 16 54C16 42 24 32 36 12ZM70 44C78 58 84 64 84 73A14 14 0 0 1 56 73C56 64 62 58 70 44ZM28 54A8 8 0 0 0 36 62V67A13 13 0 0 1 23 54Z' },
    { id: 'floe', name: 'Broken floe', path: 'M50 10L62 34L50 46L38 34ZM34 38L46 50L34 62L10 50ZM66 38L90 50L66 62L54 50ZM50 54L62 66L50 90L38 66Z' },
  ],
  stone: [
    { id: 'cairn', name: 'Cairn', path: 'M16 72H84Q90 72 90 79T84 86H16Q10 86 10 79T16 72ZM25 54H72Q79 54 79 61T72 68H25Q18 68 18 61T25 54ZM36 37H66Q72 37 72 43.500T66 50H36Q30 50 30 43.500T36 37ZM43 16H56Q62 16 62 24.500T56 33H43Q37 33 37 24.500T43 16Z' },
    { id: 'twin-peaks', name: 'Twin peaks', path: 'M6 84L38 22L54 52L64 34L94 84ZM38 38L30 54L38 50L45 54Z' },
    { id: 'archway', name: 'Archway', path: 'M12 86V14H88V86H68V54A18 18 0 0 0 32 54V86ZM22 22V30H42V22ZM50 22V30H78V22Z' },
    { id: 'rootstone', name: 'Rootstone', path: 'M50 10L74 24V48L50 62L26 48V24ZM46 66H54V88H46ZM36 60L42 64L26 88H16ZM64 60L58 64L74 88H84Z' },
  ],
  flame: [
    { id: 'three-embers', name: 'Three embers', path: 'M50 8C64 26 68 36 60 52C56 60 44 60 40 52C32 36 44 28 50 8ZM22 38C34 50 38 58 33 69C29 77 18 76 15 69C10 58 18 52 22 38ZM78 38C82 52 90 58 85 69C82 76 71 77 67 69C62 58 66 50 78 38ZM18 82H82V90H18Z' },
    { id: 'anvil', name: 'Anvil spark', path: 'M8 46H86Q82 60 62 61V70L74 84H26L38 70V61Q16 60 8 46ZM50 8L54 22L68 26L54 30L50 42L46 30L32 26L46 22Z' },
    { id: 'lantern', name: 'Coal lantern', path: 'M40 10H60V18H70L78 32V74L70 86H30L22 74V32L30 18H40ZM32 34V72H68V34ZM50 38C60 50 61 56 57 63C54 68 46 68 43 63C39 56 46 50 50 38Z' },
    { id: 'furnace', name: 'Furnace mouth', path: 'M12 88V46A38 38 0 0 1 88 46V88ZM26 76H74V48A24 24 0 0 0 26 48ZM32 72L40 50L47 62L52 42L59 62L65 54L69 72Z' },
  ],
  gale: [
    { id: 'kite', name: 'Kite', path: 'M50 6L76 38L50 74L24 38ZM50 18L34 38H50ZM52 40V60L66 40ZM48 74H52L58 82L48 86L56 96H50L40 86L50 81Z' },
    { id: 'three-gusts', name: 'Three gusts', path: 'M10 30H60A10 10 0 1 0 50 20H42A18 18 0 1 1 60 38H10ZM10 46H78A12 12 0 1 1 66 58H74A4 4 0 1 0 78 54H10ZM10 62H46A12 12 0 1 1 34 74H42A4 4 0 1 0 46 70H10Z' },
    { id: 'feather', name: 'Feather', path: 'M84 10C86 44 72 66 40 74L22 92L16 86L30 70C30 38 50 16 84 10ZM72 24L38 62L42 64Z' },
    { id: 'chime', name: 'Wind chime', path: 'M18 12H82L74 24H26ZM28 28H36V66H28ZM46 28H54V84H46ZM64 28H72V58H64ZM32 70A5 5 0 1 0 32.100 70ZM68 62A5 5 0 1 0 68.100 62Z' },
  ],
}

// ---- cannons --------------------------------------------------------------------------------------------------------

export interface CannonSkin extends Choice {
  /** `signature` is the faction's own machine. */
  readonly body: 'long' | 'mortar' | 'signature'
  readonly barrel: number
  readonly bands: number
  readonly wood: number
}

const cannons = (own: string, barrel: number, bands: number, wood: number): readonly CannonSkin[] => [
  { id: 'signature', name: own, body: 'signature', barrel, bands, wood },
  { id: 'bronze', name: 'Cast bronze', body: 'long', barrel: 0xb07a3c, bands: 0xd8a85a, wood: 0x6b4527 },
  { id: 'black-iron', name: 'Black iron', body: 'long', barrel: 0x46484e, bands: 0x8a3a26, wood: 0x3d2a1d },
  { id: 'mortar', name: 'Squat mortar', body: 'mortar', barrel: 0x5f6468, bands: 0xb99a5c, wood: 0x59402b },
]
export const CANNONS: PerFaction<readonly CannonSkin[]> = {
  tide: cannons('Icebore', 0x9fb6c4, 0xdfeaf0, 0x4b5f6d),
  stone: cannons('Boulder thrower', 0x8b877b, 0x6f8a4a, 0x5a4630),
  flame: cannons('Furnace throat', 0x57484a, 0xc77a3a, 0x33231c),
  gale: cannons('Storm horn', 0xc9a35e, 0xe9dcc0, 0x8f6440),
}

// ---- a style --------------------------------------------------------------------------------------------------------

/** One fortress's whole look; ids only, so it stores small and survives a retuned colour. */
export interface WallStyle {
  readonly faction: FactionId
  readonly masonry: string
  readonly battlement: BattlementId
  readonly gate: GateId
  readonly tower: TowerId
  readonly roof: RoofId
  readonly roofTone: string
  readonly beacon: BeaconId
  readonly glow: string
  readonly crest: string
  readonly cloth: ClothId
  readonly thread: ThreadId
  readonly cut: CutId
  readonly cannon: string
}
export type StyleField = Exclude<keyof WallStyle, 'faction'>
export type StylePatch = Partial<Omit<WallStyle, 'faction'>>

/** The choices for each field; the first is what a damaged value falls back to. */
export function choicesFor(faction: FactionId): Readonly<Record<StyleField, readonly Choice[]>> {
  return {
    masonry: MASONRY[faction], battlement: BATTLEMENTS, gate: GATES, tower: TOWERS, roof: ROOFS, roofTone: ROOF_TONES[faction],
    beacon: BEACONS, glow: GLOWS[faction], crest: CRESTS[faction], cloth: CLOTHS, thread: THREADS, cut: CUTS, cannon: CANNONS[faction],
  }
}
export const STYLE_FIELDS = Object.keys(choicesFor('stone')) as readonly StyleField[]

/** Whole looks to start from. The first is how a new base stands. */
export interface StyleSet extends Choice { readonly style: Readonly<Required<StylePatch>> }

const set = (id: string, name: string, v: readonly [string, BattlementId, GateId, TowerId, RoofId, string, BeaconId, string, string, ClothId, ThreadId, CutId, string]): StyleSet => {
  const [masonry, battlement, gate, tower, roof, roofTone, beacon, glow, crest, cloth, thread, cut, cannon] = v
  return { id, name, style: { masonry, battlement, gate, tower, roof, roofTone, beacon, glow, crest, cloth, thread, cut, cannon } }
}

export const STYLE_SETS: PerFaction<readonly StyleSet[]> = {
  tide: [
    set('harbor-watch', 'Harbor Watch', ['frosted-slate', 'square', 'banded', 'round', 'spire', 'deep', 'bowl', 'spring', 'breaker', 'navy', 'silver', 'swallow', 'signature']),
    set('still-court', 'Still Court', ['glacial-marble', 'rounded', 'crested', 'round', 'dome', 'pearl', 'pillar', 'moon', 'shell', 'mist', 'bone', 'point', 'signature']),
    set('reef-wall', 'Reef Wall', ['pearl-shellstone', 'pointed', 'lattice', 'eight', 'tiered', 'teal', 'cage', 'reef', 'twin-drops', 'sea', 'gold', 'straight', 'bronze']),
  ],
  stone: [
    set('old-quarry', 'Old Quarry', ['mossy-granite', 'square', 'banded', 'square', 'broad', 'moss', 'bowl', 'jade', 'cairn', 'forest', 'bone', 'straight', 'signature']),
    set('sun-bastion', 'Sun Bastion', ['sandstone-bastion', 'pointed', 'plated', 'eight', 'open', 'clay', 'pillar', 'topaz', 'archway', 'ochre', 'bone', 'point', 'bronze']),
    set('ford-keep', 'Ford Keep', ['riverbed-cobble', 'rounded', 'lattice', 'round', 'spire', 'slate', 'cage', 'rose', 'twin-peaks', 'soot', 'copper', 'swallow', 'mortar']),
  ],
  flame: [
    set('glass-ridge', 'Glass Ridge', ['obsidian-basalt', 'pointed', 'plated', 'eight', 'spire', 'crimson', 'bowl', 'ember', 'three-embers', 'scarlet', 'gold', 'swallow', 'signature']),
    set('iron-forge', 'Iron Forge', ['forged-iron-ribs', 'square', 'lattice', 'square', 'open', 'soot', 'cage', 'white', 'anvil', 'soot', 'copper', 'straight', 'black-iron']),
    set('kiln-row', 'Kiln Row', ['kiln-brick', 'forked', 'banded', 'round', 'tiered', 'copper', 'pillar', 'violet', 'furnace', 'ochre', 'bone', 'point', 'mortar']),
  ],
  gale: [
    set('high-meadow', 'High Meadow', ['pale-limestone', 'rounded', 'banded', 'round', 'spire', 'sky', 'bowl', 'dawn', 'kite', 'mist', 'bone', 'swallow', 'signature']),
    set('cedar-rise', 'Cedar Rise', ['cedar-walkways', 'square', 'crested', 'square', 'tiered', 'cedar', 'cage', 'cloud', 'feather', 'chalk', 'copper', 'point', 'bronze']),
    set('chalk-watch', 'Chalk Watch', ['chalk-fieldstone', 'forked', 'lattice', 'eight', 'dome', 'dusk', 'pillar', 'storm', 'three-gusts', 'navy', 'silver', 'straight', 'signature']),
  ],
}

export const defaultWallStyle = (faction: FactionId): WallStyle => ({ faction, ...STYLE_SETS[faction][0].style })

/** Anything at all made into a style of this faction: what it cannot use falls back field by field. */
export function normalizeWallStyle(value: unknown, faction: FactionId): WallStyle {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const base = defaultWallStyle(faction)
  // another faction's masons cannot build this wall
  if (raw.faction !== undefined && raw.faction !== faction) return base
  const choices = choicesFor(faction)
  const out: Record<string, string> = { ...base }
  for (const f of STYLE_FIELDS) if (choices[f].some((c) => c.id === raw[f])) out[f] = raw[f] as string
  return out as unknown as WallStyle
}

export const sameStyle = (a: WallStyle, b: WallStyle): boolean => a.faction === b.faction && STYLE_FIELDS.every((f) => a[f] === b[f])

/** A chance look: every field any of its choices. The same seed gives the same one. */
export function shuffledStyle(faction: FactionId, seed: number): WallStyle {
  const rnd = makeRng(Math.imul(seed, 31) + FACTION_IDS.indexOf(faction))
  const choices = choicesFor(faction)
  const patch = Object.fromEntries(STYLE_FIELDS.map((f) => [f, choices[f][Math.floor(rnd() * choices[f].length)].id]))
  return normalizeWallStyle(patch, faction)
}

const pick = <T extends Choice>(list: readonly T[], id: string): T => list.find((c) => c.id === id) ?? list[0]
export const masonryOf = (s: WallStyle): Masonry => pick(MASONRY[s.faction], s.masonry)
export const roofToneOf = (s: WallStyle): Tone => pick(ROOF_TONES[s.faction], s.roofTone)
export const glowOf = (s: WallStyle): Glow => pick(GLOWS[s.faction], s.glow)
export const crestOf = (s: WallStyle): Crest => pick(CRESTS[s.faction], s.crest)
export const cannonOf = (s: WallStyle): CannonSkin => pick(CANNONS[s.faction], s.cannon)
export const clothOf = (s: WallStyle): Tone => pick<Tone>(CLOTHS, s.cloth)
export const threadOf = (s: WallStyle): Tone => pick<Tone>(THREADS, s.thread)

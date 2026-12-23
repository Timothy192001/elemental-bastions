// Map data (MASTER_PLAN 8.7): everything that makes one battlefield different from another, as plain
// numbers. No code runs here and nothing is imported at run time, so elements.ts and terrain.ts can
// start from the first map without an import loop. To add a map: copy BASTIONS below, change the
// numbers, give it a new id and add it to MAP_DEFS. maps.ts (`useMap`) switches the game to it, and
// `node --experimental-strip-types tools/maps/snapshot.ts <id>` prints its fingerprint.
import type { ForgeArena } from '../maps/types.ts'
import type { ElementId } from './elements.ts'
import type { ModeId } from './modes.ts'
import type { MapLook } from './map-look.ts'
import type { Court, Dressing } from './arena-set.ts'

export interface Ridge {
  ax: number
  az: number
  bx: number
  bz: number
  // Crest height (m) and half width at the base (m).
  height: number
  width: number
}

export interface FlatZone {
  x: number
  z: number
  r: number
}

export type HazardZone = FlatZone & { kind: 'lava' | 'ice' }

/**
 * Look plan Step 86: a crater bowl (Kagami Caldera), heights in m with the shore at 0, distances from the centre.
 * The lake's bed falls to `floor`; the beach rises from the lake's surface at `lake` m to 0 at `shore` m; the inner
 * slope rises to `top` at `rimFrom` (`bow` 1 = steeper near the shore, 0 = straight); the rim rises a further
 * `rimLow`..`rimHigh` (high at the north, +z) by `rimTo`, cut down by `notch` at its compass angle (radians,
 * atan2(x, z)). Takes the place of the square rim (`rimHeight` should be 0). Maths in `caldera.ts`.
 */
export interface Bowl {
  lake: number
  surface: number
  floor: number
  shore: number
  top: number
  bow: number
  rimFrom: number
  rimTo: number
  rimLow: number
  rimHigh: number
  notch?: { angle: number; width: number; depth: number }
}

export interface MapTerrain {
  /** Look plan Step 86: a crater bowl under the hills (Kagami Caldera). */
  bowl?: Bowl
  /** Rolling hills: layers of smooth noise (height in m, wavelength in m). */
  hills: { amp: number; wave: number }[]
  /** Where in the endless noise this map's hills come from (a different seed = different hills). */
  seed: { x: number; z: number }
  /** Each city sits on flat raised ground, with a ramp down to the hills. */
  plateauHeight: number
  plateauRadius: number
  plateauRamp: number
  /** Hills climb into a rim past the edge of the playable field (starts rimInset m inside it). */
  rimHeight: number
  rimInset: number
  rimWidth: number
}

export interface MapDef {
  id: string
  /** Shown in the match setup. */
  name: string
  blurb: string
  /** Half the size of the drawn ground (m); the ground is a square from -worldHalf to worldHalf. */
  worldHalf: number
  /** Fighters stay inside this half size (m). */
  fieldLimit: number
  /** Where each city's core stands. Each city faces the centre of the field. */
  bases: Record<ElementId, { x: number; z: number }>
  terrain: MapTerrain
  /** Rocky ridges in the open ground (they split the flanks; leave the march lines open). */
  ridges: Ridge[]
  /** Lava pools and ice discs, outside the city walls and off the roads. */
  hazards: HazardZone[]
  /** The shallow moat round the Water city (r = outer shore, dry = the dry city floor inside), or none. */
  lagoon: { r: number; dry: number } | null
  /** Name of the Conquest post in the centre. */
  centrePost: string
  /**
   * Look plan Step 86: a lake in the middle (centre 0, 0; Kagami Caldera), apart from the Water city's `lagoon`.
   * `r` its radius, `surface` the water's height, `shallow` how deep fighters may wade (deeper water stops them on
   * foot; flight crosses it), `island` the dry island in the middle (radius), `causeway` the raised paths along each
   * city's line from the shore to the island (half width, top above the surface).
   */
  lake?: {
    r: number
    surface: number
    shallow: number
    island: number
    islandTop: number
    /** `wade`: one city's causeway lies under the water (its top `wadeTop` m over the surface, below 0: stepping stones) */
    causeway: { half: number; top: number; wade?: ElementId; wadeTop?: number }
  }
  /**
   * Look plan Step 91: stepped terraces (rice paddies) cut into a slope: a sector at compass `angle` (radians,
   * atan2(x, z)) `half` wide, from `r0` to `r1` m out from the centre; flat bands `band` m deep, each `rise` m above
   * the last (the steps can be vaulted). Maths in `caldera.ts` `stepsGround`.
   */
  steps?: { angle: number; half: number; r0: number; r1: number; band: number; rise: number }[]
  /** Look plan Step 86: kept off the setup's Map row (a link with `?map=<id>` still opens it). */
  hidden?: boolean
  /** Look plan Step 84: the one line under the map's preview in the setup's Map row. */
  short?: string
  /** Look plan Step 83: the map's look (ground colours per city's land, grass fields, tile break-up, and optionally a
   *  fixed time of day, a colour grade and its landmarks; `map-look.ts` `MapLook`). Without one a map keeps the old look. */
  look?: MapLook
  /** How far out a city's Conquest gate post stands, as a share of its distance from the centre (default 0.52). */
  postShare?: number
  /** Demolished buildings scattered over the open ground (ruins.ts): how many sites, and the layout seed. */
  ruins?: { sites: number; seed: number }
  /** Scenery past the edge of the field: far land, and a great city on it at (x, z) facing the centre (backdrop.ts). */
  backdrop?: { kind: 'earth-capital'; x: number; z: number }
  /**
   * Two sides (8.8): the cities stand in two pairs, one pair at each end of the field. Matches on such a map
   * are your side against the other: always 2 v 2, your ally the city beside yours (`sidePartner`).
   */
  sides?: boolean
  /** Share of the usual trees (1 = as on the first map). */
  plants?: { trees: number }
  /** Ground look: `dry` 0..1 bleaches the grass and dries the mud (a grassland in late summer). `lush` 0..1 keeps
   *  a dry map's short, thinned tufts but turns the ground photo and the tufts a sunlit green instead of straw. */
  ground?: { dry: number; lush?: number }
  /**
   * An arena (Last Stand on the Ruined Plain): no walled cities. One great square of ruined walls, `half` m from
   * the centre to each wall, with an entrance `gate` m wide in the middle of each side; the Heartstone stands at
   * the centre and the horde comes in through the four entrances. The `bases` are only where each city's
   * (hidden) core waits outside the walls; the player's own is moved to the centre for the match (maps.ts).
   */
  arena?: { half: number; gate: number }
  /** The stone (or cracked earth) floor in the middle of the map and the props round it (arena-set.ts). */
  court?: Court
  dressing?: Dressing
  /** The modes this map can be played in (all when left out). */
  modes?: ModeId[]
  /**
   * A fortress (Fortress Siege, MASTER_PLAN 10): no cities. The Hollow Citadel's lines run south (your camp) to
   * north (the keep); the shape is `FORT` in fortress.ts, only the seed is here. The `bases` are hidden core spots.
   */
  fortress?: { seed: number; road?: boolean }
  /**
   * Trial mode's arena (Tim 16 Dec; trial-field.ts): an arena with no walls, ruins or Heartstone, its craters and
   * hollows cut into the ground and Fogline's field kit, the rope ring and samurai touches drawn by trial-visuals.ts.
   */
  trial?: boolean
  /** Trial 2's open meadow: the Trial's field with nothing on it but its pools and a few rocky outcrops (no rope
   *  ring, torii, banners, braziers, fences or ruins), so the big bending shapes have the ground to themselves. */
  meadow?: boolean
  /** An arena in the Map Forge format (src/maps): ground, light, solids and looks come from here, not from the fields above. */
  forge?: ForgeArena
}

/** Distance from the centre to each city in the first map (it doubled in December 2026; it was 52). */
const D = 104

/** The old look (Steps 65-66 before): ground colours and green-to-gold grass drifts. */
export const KEEP_LOOK: MapLook = {
  land: {
    earth: { ground: [92, 112, 58], groundAlt: [124, 108, 74] },
    fire: { ground: [96, 48, 34], groundAlt: [52, 30, 26] },
    air: { ground: [178, 188, 186], groundAlt: [148, 158, 166] },
    water: { ground: [38, 108, 132], groundAlt: [22, 72, 104] },
  },
  bomb: 1,
  triplanar: true,
  // the old meadows: green to gold drifts only
  fields: {
    earth: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.5 }],
    fire: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.5 }],
    air: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.5 }],
    water: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.5 }],
  },
  fieldSize: 46,
  oldMeadow: true,
}

/** The Four Bastions: the first map, four walled cities on the corners of a hilly square. */
export const BASTIONS: MapDef = {
  id: 'bastions',
  // look plan Phase F: Fire red-brown and ash grey, Earth rich brown and moss, Air pale stone and short silver-green
  // grass, Water dark wet loam (the lagoon keeps its own colours)
  look: {
    land: {
      earth: { ground: [80, 100, 50], groundAlt: [108, 84, 54] },
      fire: { ground: [112, 62, 42], groundAlt: [88, 82, 78] },
      air: { ground: [146, 160, 134], groundAlt: [178, 174, 160] },
      water: { ground: [60, 70, 46], groundAlt: [44, 46, 38] },
    },
    bomb: 1,
    triplanar: true,
    fields: {
      earth: [{ kind: 'green', share: 0.5 }, { kind: 'gold', share: 0.3 }, { kind: 'white', share: 0.2 }],
      fire: [{ kind: 'gold', share: 0.6 }, { kind: 'red', share: 0.25 }, { kind: 'green', share: 0.15 }],
      air: [{ kind: 'silver', share: 0.6 }, { kind: 'white', share: 0.25 }, { kind: 'gold', share: 0.15 }],
      water: [{ kind: 'green', share: 0.6 }, { kind: 'gold', share: 0.15 }, { kind: 'white', share: 0.15 }, { kind: 'red', share: 0.1 }],
    },
    fieldSize: 46,
    landmarks: ['Shrine cedar', 'Stoneward gate', 'Ashmark forge', 'Galehorn pagoda', 'Tidecrest falls'],
  },
  name: 'The Four Bastions',
  blurb: 'Four walled cities on the corners of rolling hills, with a shrine at the crossroads.',
  short: 'Four cities, rolling hills',
  worldHalf: 180,
  fieldLimit: 156,
  bases: {
    earth: { x: -D, z: -D },
    fire: { x: D, z: -D },
    air: { x: -D, z: D },
    water: { x: D, z: D },
  },
  terrain: {
    hills: [
      { amp: 6.5, wave: 96 },
      { amp: 1.9, wave: 34 },
      { amp: 0.4, wave: 11 },
    ],
    seed: { x: 17.3, z: -4.1 },
    plateauHeight: 2.6,
    // wide enough for the walled cities (MASTER_PLAN 8.2: wall ring 44 m)
    plateauRadius: 54,
    plateauRamp: 20,
    rimHeight: 9,
    rimInset: 6,
    rimWidth: 26,
  },
  ridges: [
    { ax: -28, az: -66, bx: -8, bz: -40, height: 6, width: 6 },
    { ax: 30, az: 62, bx: 12, bz: 38, height: 6.5, width: 6 },
    { ax: 66, az: -30, bx: 40, bz: -10, height: 5.5, width: 5.5 },
    { ax: -64, az: 26, bx: -40, bz: 8, height: 6, width: 6 },
    { ax: -120, az: 10, bx: -96, bz: -14, height: 7, width: 7 },
    { ax: 118, az: -8, bx: 96, bz: 16, height: 7, width: 7 },
  ],
  hazards: [
    { x: 132, z: -48, r: 4.5, kind: 'lava' },
    { x: 48, z: -132, r: 3.6, kind: 'lava' },
    { x: 93, z: -39, r: 3.4, kind: 'lava' },
    { x: 132, z: 48, r: 4.6, kind: 'ice' },
    { x: 48, z: 132, r: 3.8, kind: 'ice' },
    { x: 39, z: 93, r: 3.5, kind: 'ice' },
  ],
  lagoon: { r: 60, dry: 46.5 },
  centrePost: 'Crossroads Shrine',
  // real paving in the four cities and round the crossroads shrine, in each land's own colour
  court: { stone: 'granite', r: 15, cities: true, fray: 4, gone: 0.1, tint: [1.12, 1.0, 0.8], tile: 4.6, dust: 0.55, moss: 0.35, paint: 0.25 },
}

// the Ruined Plain's arena: the square of walls, and the camps outside its four entrances
const AH = 92
const CAMP = 122

/**
 * The Ruined Plain: a fallen Stoneward fortress, one great square of broken walls with an entrance in
 * each side, ruined houses along the walls and an open ground in the middle round the Heartstone, under the
 * walls of a great earth city on the northern horizon. Last Stand only.
 */
export const RUINED_PLAIN: MapDef = {
  id: 'ruined-plain',
  look: KEEP_LOOK,
  name: 'The Ruined Plain',
  blurb: 'A fallen Stoneward fortress: four broken walls round an open ground, under a great earth city on the horizon. Last Stand.',
  short: 'A broken fort · Last Stand',
  worldHalf: 152,
  fieldLimit: 130,
  // the cities' cores wait outside the four entrances (hidden); the player's moves to the centre
  bases: {
    earth: { x: 0, z: -CAMP },
    fire: { x: CAMP, z: 0 },
    air: { x: -CAMP, z: 0 },
    water: { x: 0, z: CAMP },
  },
  terrain: {
    // the fortress floor: long low swells, little roughness
    hills: [
      { amp: 1.3, wave: 120 },
      { amp: 0.45, wave: 42 },
      { amp: 0.16, wave: 12 },
    ],
    seed: { x: -61.7, z: 23.4 },
    plateauHeight: 0,
    // no city plateaus in an arena
    plateauRadius: 0,
    plateauRamp: 1,
    rimHeight: 13,
    rimInset: 4,
    rimWidth: 22,
  },
  // low rocky spines outside the walls, east and west
  ridges: [
    { ax: -124, az: -40, bx: -118, bz: -70, height: 4.5, width: 5 },
    { ax: 124, az: 40, bx: 118, bz: 70, height: 4.5, width: 5 },
  ],
  hazards: [],
  lagoon: null,
  centrePost: 'Fallen Shrine',
  ruins: { sites: 46, seed: 7 },
  backdrop: { kind: 'earth-capital', x: 0, z: 390 },
  // the fort's old parade court round the Heartstone: broken flagstones under blown dust, a ring of columns
  court: { stone: 'flagstone', r: 27, fray: 5, gone: 0.22, tint: [1.8, 1.66, 1.4], tile: 4.2, dust: 0.75, moss: 0.05, paint: 0 },
  dressing: 'columns',
  plants: { trees: 0.2 },
  ground: { dry: 0.8 },
  arena: { half: AH, gate: 14 },
  modes: ['stand', 'duel'], // combat-depth 35: the Duel's courtyard round the Heartstone
}

/**
 * The Hollow Citadel (MASTER_PLAN 10.1): a long valley, your camp at the south end, the Hollow Legion's great
 * castle filling the north end, and layers of trenches and forts between. Only Fortress Siege is played here (10.6).
 */
export const HOLLOW_CITADEL: MapDef = {
  id: 'hollow-citadel',
  look: KEEP_LOOK,
  name: 'The Hollow Citadel',
  blurb: 'A kilometre of war: a border tower, a ford, two hill forts, a walled village and a Legion camp, then the trenches, the star fort and a giant castle\'s walls. Break the Hollow Throne. Fortress Siege.',
  short: 'The long road · Fortress Siege',
  worldHalf: 800,
  fieldLimit: 786,
  // hidden core spots: the war band's at its camp, the Legion's at the Hollow Throne (fortress.ts), two spares in the far corners
  bases: {
    earth: { x: 0, z: -760 },
    fire: { x: 0, z: 156 },
    air: { x: -200, z: -200 },
    water: { x: 200, z: -200 },
  },
  terrain: {
    // a valley floor: long low swells (the trenches, moat and castle rock are cut in by 10.2)
    hills: [
      { amp: 1.1, wave: 140 },
      { amp: 0.4, wave: 46 },
      { amp: 0.14, wave: 12 },
    ],
    seed: { x: 37.2, z: -88.9 },
    plateauHeight: 0,
    plateauRadius: 0,
    plateauRamp: 1,
    rimHeight: 22,
    rimInset: 4,
    rimWidth: 24,
  },
  ridges: [],
  hazards: [],
  lagoon: null,
  centrePost: 'Redoubt',
  plants: { trees: 0.15 },
  ground: { dry: 0.6 },
  // the Long Road (10.16, outposts.ts): five small bases up a winding valley before the citadel
  fortress: { seed: 11, road: true },
  modes: ['assault'],
}

/** Kagami Caldera's city distance from the centre (look plan Phase H; the design is docs/maps/kagami-caldera.md). */
const KC = 132

/**
 * Kagami Caldera (look plan Phase H): a crater lake high in the mountains at sunrise, the Mirror Shrine on its island,
 * the four cities on terraces cut into the inner slopes (east = -x, toward the dawn sun: Fire; north = +z: Air).
 * Siege and Conquest. On the Map row since Step 96.
 */
export const KAGAMI_CALDERA: MapDef = {
  id: 'kagami-caldera',
  name: 'Kagami Caldera',
  blurb: 'A crater lake above the clouds at sunrise: four cities on terraces round the water, the Mirror Shrine on its island.',
  short: 'A crater lake · four terraces',
  // Step 88 starts the caldera's own look (Step 94 finishes it): sunrise, the four sides' ground and colour fields,
  // the Mirror Shrine's giant cedar on the island
  look: {
    land: {
      earth: { ground: [96, 96, 50], groundAlt: [128, 104, 62] },
      fire: { ground: [104, 58, 42], groundAlt: [58, 50, 48] },
      air: { ground: [150, 160, 142], groundAlt: [182, 180, 170] },
      water: { ground: [50, 72, 44], groundAlt: [36, 50, 36] },
    },
    bomb: 1,
    triplanar: true,
    fields: {
      earth: [{ kind: 'gold', share: 0.6 }, { kind: 'green', share: 0.3 }, { kind: 'white', share: 0.1 }],
      fire: [{ kind: 'red', share: 0.45 }, { kind: 'gold', share: 0.4 }, { kind: 'green', share: 0.15 }],
      air: [{ kind: 'silver', share: 0.7 }, { kind: 'white', share: 0.2 }, { kind: 'green', share: 0.1 }],
      water: [{ kind: 'green', share: 0.8 }, { kind: 'white', share: 0.1 }, { kind: 'gold', share: 0.1 }],
    },
    fieldSize: 40,
    time: 'dawn',
    // Step 94: pink-gold light, blue-violet shade
    grade: { saturation: 1.08, shadow: [0.95, 0.95, 1.1], high: [1.08, 0.99, 0.95], vignette: 0.28 },
    landmarks: ['Mirror Shrine cedar', 'Sky Arch', 'Ember Vent', 'Thousand Steps', 'Spillway Falls'],
    shrineTree: { x: 5.5, z: 4.5, scale: 2.4 },
    // across the lake to the far terraces is 260 m: the dawn fog (75-400 m) would wash it out
    fogScale: 1.9,
    // Steps 90 / 94: each side's trees (east = -x): Ashmark's red and scorched maples (thinned crowns, some
    // bare), Stoneward's gold, Galehorn's silver-blue pines, Tidecrest's moss-green summer maples
    // Step 94.3: slow cloud shadows over the crater on Medium / High
    cloudShadow: 0.22,
    treeSides: {
      from: 70,
      sides: [
        { dir: [-1, 0], trees: { maple: [0xa82a1c, 0xb8321f, 0x5a2a1c, 0x47302a], pine: [0x2c3328, 0x33372c], keep: 0.6, bare: 0.2 } },
        { dir: [0, -1], trees: { maple: [0xd9a13a, 0xe0b84a, 0xc98a2b, 0xb8862e] } },
        { dir: [0, 1], trees: { pine: [0x3e5552, 0x48605c, 0x36504c], maple: [0xb9b49a, 0xa8a48a] } },
        { dir: [1, 0], trees: { maple: [0x3f6a2e, 0x4c7a34, 0x365e2a], pine: [0x2a4a2c, 0x2f5530] } },
      ],
    },
  },
  worldHalf: 280,
  fieldLimit: 184,
  bases: {
    earth: { x: 0, z: -KC },
    fire: { x: -KC, z: 0 },
    air: { x: 0, z: KC },
    water: { x: KC, z: 0 },
  },
  terrain: {
    // a little roughness on the bowl (the bowl itself is the big shape)
    hills: [
      { amp: 1.1, wave: 46 },
      { amp: 0.35, wave: 13 },
    ],
    seed: { x: -61.7, z: 23.9 },
    plateauHeight: 8,
    plateauRadius: 52,
    plateauRamp: 25,
    rimHeight: 0,
    rimInset: 0,
    rimWidth: 1,
    bowl: {
      lake: 42,
      surface: -1.5,
      floor: -4.5,
      shore: 54,
      top: 12,
      bow: 1,
      rimFrom: 196,
      rimTo: 270,
      rimLow: 35,
      rimHigh: 55,
      // the Spillway notch in the west (+x)
      notch: { angle: Math.PI / 2, width: 26, depth: 24 },
    },
  },
  ridges: [],
  // Step 90: Ashmark's side still steams: small hot pools on the east slopes, off the paths
  hazards: [
    { x: -78, z: 30, r: 2.6, kind: 'lava' },
    { x: -74, z: -30, r: 2.2, kind: 'lava' },
    { x: -160, z: 62, r: 2.4, kind: 'lava' },
    { x: -150, z: -70, r: 2.0, kind: 'lava' },
  ],
  lagoon: null,
  // Step 91: the Thousand Steps, paddies either side behind Stoneward (south)
  steps: [
    { angle: 2.52, half: 0.16, r0: 148, r1: 190, band: 6, rise: 1.2 },
    { angle: -2.52, half: 0.16, r0: 148, r1: 190, band: 6, rise: 1.2 },
  ],
  lake: { r: 42, surface: -1.5, shallow: 0.6, island: 12, islandTop: 0.6, causeway: { half: 3.2, top: 0.5, wade: 'water', wadeTop: -0.3 } },
  centrePost: 'Mirror Shrine',
  court: { stone: 'granite', r: 0, cities: true, fray: 4, gone: 0.1, tint: [1.12, 1.0, 0.82], tile: 4.6, dust: 0.5, moss: 0.25, paint: 0.2 },
  postShare: 0.52,
  modes: ['siege', 'conquest'],
}

/** Every map, in the order the match setup lists them. */
/**
 * The Drowned Field (Trial mode, Tim 16 Dec: "the new map design ... a really cool arena"): a rolling field of
 * flooded shell craters round a samurai duelling ring, with Fogline's field kit. Since 17 Dec it plays under a
 * clear midday sun on sunlit grass (Tim: the misty look read grey and dim on his phone). Only Trial is played
 * here. The cores wait hidden at its corners.
 */
export const DROWNED_FIELD: MapDef = {
  id: 'drowned-field',
  look: {
    ...KEEP_LOOK,
    land: {
      earth: { ground: [104, 126, 54], groundAlt: [126, 132, 60] },
      fire: { ground: [104, 126, 54], groundAlt: [126, 132, 60] },
      air: { ground: [104, 126, 54], groundAlt: [126, 132, 60] },
      water: { ground: [104, 126, 54], groundAlt: [126, 132, 60] },
    },
    // a summer meadow: green grass with drifts of white flowers and a little gold
    oldMeadow: false,
    fields: {
      earth: [{ kind: 'green', share: 0.8 }, { kind: 'white', share: 0.1 }, { kind: 'gold', share: 0.1 }],
      fire: [{ kind: 'green', share: 0.8 }, { kind: 'white', share: 0.1 }, { kind: 'gold', share: 0.1 }],
      air: [{ kind: 'green', share: 0.8 }, { kind: 'white', share: 0.1 }, { kind: 'gold', share: 0.1 }],
      water: [{ kind: 'green', share: 0.8 }, { kind: 'white', share: 0.1 }, { kind: 'gold', share: 0.1 }],
    },
    time: 'noon',
    // midday's fog starts at 90 m here: the whole field stays clear and the far forested ridges take a light
    // blue haze instead of standing black against the sky
    fogScale: 0.5,
    cloudShadow: 0.18,
    landmarks: ['the rope ring', 'the two torii', 'the broken colonnade'],
  },
  name: 'The Drowned Field',
  blurb: 'The paved court of a drowned shrine: broken columns, a crumbling temple wall and still pools, round a roped duelling ring. Trial.',
  short: 'Drowned shrine · Trial',
  worldHalf: 104,
  fieldLimit: 86,
  bases: {
    earth: { x: 0, z: -66 },
    fire: { x: 66, z: 0 },
    air: { x: -66, z: 0 },
    water: { x: 0, z: 66 },
  },
  terrain: {
    // a low rolling field, a little rough; the craters and hollows are cut in (trial-field.ts)
    hills: [
      { amp: 1.1, wave: 70 },
      { amp: 0.35, wave: 22 },
      { amp: 0.12, wave: 7 },
    ],
    seed: { x: 14.2, z: -37.9 },
    plateauHeight: 0,
    plateauRadius: 0,
    plateauRamp: 1,
    rimHeight: 9,
    rimInset: 6,
    rimWidth: 18,
  },
  ridges: [],
  hazards: [],
  lagoon: null,
  centrePost: 'The Rope Ring',
  plants: { trees: 0 },
  // the drowned shrine's court: worn granite slabs, moss in the joints, its low corners under water
  court: { stone: 'granite', r: 26, fray: 5, way: { half: 3.2, to: 40 }, gone: 0.18, tint: [0.9, 0.84, 0.74], tile: 4.6, dust: 0.7, moss: 0.8, paint: 0 },
  dressing: 'shrine',
  // dry keeps the tufts short and thinned so the fighters stand clear of them; lush keeps everything green
  ground: { dry: 1, lush: 1 },
  arena: { half: 40, gate: 14 },
  trial: true,
  modes: ['trial'],
}

/** Trial 2's arena (Stone and Tide): the Drowned Field's ground and light, cleared to an open meadow. */
export const TIDE_MEADOW: MapDef = {
  ...DROWNED_FIELD,
  id: 'tide-meadow',
  look: {
    ...(DROWNED_FIELD.look as MapLook),
    // grass at the end of summer: green in the hollows, straw on the rises
    land: {
      earth: { ground: [122, 124, 60], groundAlt: [150, 134, 80] },
      fire: { ground: [122, 124, 60], groundAlt: [150, 134, 80] },
      air: { ground: [122, 124, 60], groundAlt: [150, 134, 80] },
      water: { ground: [122, 124, 60], groundAlt: [150, 134, 80] },
    },
    time: 'canyon',
    fogScale: 0.6,
    canyon: true,
    landmarks: ['the last pools', 'the sandstone stacks', 'the canyon walls'],
  },
  name: 'The Tide Meadow',
  blurb: 'A cracked river bed on the floor of a canyon, sandstone stacks, the last pools, and nothing in the way of a wall of stone or a wave. Trial 2.',
  short: 'Canyon river bed · Trial 2',
  centrePost: 'The Meadow',
  meadow: true,
  // the bed of a river that has nearly dried out: cracked earth round the last pools, grass where it is still soft
  court: { stone: 'cracked', r: 33, fray: 13, gone: 0.26, tint: [0.84, 0.75, 0.58], tile: 4.4, dust: 0.35, moss: 0.12, paint: 0 },
  dressing: 'canyon',
  modes: ['trial2'],
}

export const MAP_DEFS: MapDef[] = [BASTIONS, RUINED_PLAIN, HOLLOW_CITADEL, KAGAMI_CALDERA, DROWNED_FIELD, TIDE_MEADOW]

/** A saved map id that still exists, or the first map's id. */
export function normalizeMap(id: unknown): string {
  return (MAP_DEFS.find((m) => m.id === id) ?? BASTIONS).id
}

/**
 * Look plan Step 84: the map a page link asks for (`?map=<id>`), or null when it names no built-in map.
 * Starts the match setup on that map, for testing and for sharing a link.
 */
export function mapFromQuery(search: string): string | null {
  const m = /[?&]map=([^&#]*)/.exec(search)
  if (!m) return null
  const id = decodeURIComponent(m[1])
  return MAP_DEFS.some((d) => d.id === id) ? id : null
}

/** A built-in map by id (the first map for an unknown id). Maps added at run time (`registerMap`) are not here. */
export function mapDefById(id: unknown): MapDef {
  return MAP_DEFS.find((m) => m.id === id) ?? BASTIONS
}

const IDS: readonly ElementId[] = ['earth', 'fire', 'air', 'water']

/** The city nearest `id` on a map: its partner on a two-sided map (first in map order on a tie). */
export function sidePartner(id: ElementId, def: MapDef): ElementId {
  const at = def.bases[id]
  let best: ElementId = IDS.find((o) => o !== id) as ElementId
  let bestD = Infinity
  for (const o of IDS) {
    if (o === id) continue
    const d = Math.hypot(def.bases[o].x - at.x, def.bases[o].z - at.z)
    if (d < bestD - 1e-6) {
      bestD = d
      best = o
    }
  }
  return best
}

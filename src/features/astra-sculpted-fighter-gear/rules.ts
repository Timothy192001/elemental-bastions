// Sculpted fighter gear, the pure part: colours per element, what a body takes, and how much of it is drawn. No three.js
// here, so the tests run it in plain node. Names of the four styles: Stone (earth), Tide (water), Flame (fire), Gale (air).

export type GearElement = 'earth' | 'water' | 'fire' | 'air' | 'black'

/** One palette per element: sRGB hex. */
export interface Palette {
  /** belt, bracer shells, pauldron backing */
  leather: number
  /** straps a shade lighter than the leather */
  strap: number
  /** plates, buckles, rivets */
  metal: number
  /** rims, crests, the guard of the blade */
  trim: number
  /** lacquered lames and the scabbard */
  lacquer: number
  /** stitching, grip wrap, lacing */
  cord: number
  /** what the pauldron lames are made of: lacquered plate or hardened leather */
  lames: 'lacquer' | 'metal' | 'leather'
}

export const PALETTE: Readonly<Record<GearElement, Palette>> = {
  // Stone: moss-green lacquer over bronze, dark brown hide, old gold
  earth: { leather: 0x4a3322, strap: 0x5e4330, metal: 0x8c7a56, trim: 0xb8893a, lacquer: 0x3d4b2d, cord: 0xc79a3c, lames: 'lacquer' },
  // Tide: bright steel, deep navy hide, pearl trim and cord
  water: { leather: 0x27313d, strap: 0x34404e, metal: 0xaab6c2, trim: 0xd6e2ec, lacquer: 0x1e3c64, cord: 0xdbe8f2, lames: 'metal' },
  // Flame: blackened steel edged in red lacquer, oxblood hide, copper-gold
  fire: { leather: 0x3d1f18, strap: 0x4e2a20, metal: 0x4c4744, trim: 0xc8913a, lacquer: 0x76180f, cord: 0xe0a53c, lames: 'lacquer' },
  // Gale: hardened tan leather, pale brass, ivory lacquer, orange cord
  air: { leather: 0x7a5636, strap: 0x8d6842, metal: 0xc2bba8, trim: 0xc99a45, lacquer: 0xcfc4a8, cord: 0xd9772a, lames: 'leather' },
  // the Harmonist: black lacquer, gold
  black: { leather: 0x1f1a17, strap: 0x2a2420, metal: 0x5f5e62, trim: 0xb8893a, lacquer: 0x19191c, cord: 0x8a6a2c, lames: 'lacquer' },
}

/** Surfaces, one texel each in a 4 x 1 roughness / metalness picture: the vertex's uv.x picks one. */
export const SLOT = { leather: 0, metal: 1, lacquer: 2, cord: 3 } as const
export type Slot = (typeof SLOT)[keyof typeof SLOT]
export const SLOTS = 4
/** [roughness, metalness] per slot */
export const SURFACE: readonly (readonly [number, number])[] = [
  [0.7, 0],
  [0.3, 0.88],
  [0.34, 0.1],
  [0.88, 0],
]
/** The uv.x that reads a slot's texel. */
export const slotU = (slot: number): number => (slot + 0.5) / SLOTS

/** Which pieces a body takes. */
export interface Plan {
  /** layered lames over each shoulder (a body with shoulder guards of its own has none) */
  pauldrons: boolean
  /** 'strap': a war belt of its own; 'over': studs and a crest plate on the body's own belt; null: none */
  belt: 'strap' | 'over' | null
  /** 'shell': leather bracers with a splint; 'splint': only the splint and a strap, over the body's own bracers */
  bracers: 'shell' | 'splint' | null
  /** rolled cuffs at the tops of the boots */
  cuffs: boolean
  /** a stand-up collar with a metal edge where the robe opens at the neck (not under a hood: it would come through) */
  collar: boolean
  /** a short sheathed blade across the small of the back */
  blade: boolean
}

export const NO_PLAN: Plan = { pauldrons: false, belt: null, bracers: null, cuffs: false, collar: false, blade: false }

/** What the character designer has put on (`gear.ts` key: outfit | arms | extras | element | plates ...), or null. */
export interface Designed {
  outfit: string
  arms: string
  extras: readonly string[]
  plates: boolean
}

export function readDesign(key: string | null | undefined): Designed | null {
  if (!key) return null
  const p = key.split('|')
  return { outfit: p[0] ?? 'robes', arms: p[1] ?? 'own', extras: p[2] ? p[2].split('+') : [], plates: p[4] === 'true' }
}

/**
 * What to sculpt onto a body. `parts`: the names of its parts that are shown; `design`: what the designer put on it. Gear
 * never goes where something already is (the designer's plates, a cuirass, greaves, a cloak), so nothing is worn twice.
 */
export function planFor(parts: ReadonlySet<string>, design: Designed | null): Plan {
  const built = design && design.plates ? design.outfit : 'robes'
  const extras = design ? design.extras : []
  const cloak = extras.includes('cloak')
  const plated = built === 'samurai' || parts.has('Cuirass')
  // metal arm guards of its own (battlegear's plates, a samurai's kote): a splint over them would only double them
  const guarded = plated || parts.has('Plates') || parts.has('Kote')
  return {
    pauldrons: !parts.has('ShoulderGuard') && !extras.includes('pauldrons') && built !== 'samurai',
    belt: plated ? null : parts.has('Belt') ? 'over' : 'strap',
    bracers: design && design.arms !== 'own' ? null : parts.has('Bracers') ? (guarded ? null : 'splint') : 'shell',
    cuffs: parts.has('Boots') && !parts.has('Greaves') && built === 'robes',
    collar: !plated && !cloak && !parts.has('Hood'),
    blade: !cloak,
  }
}

export const planKey = (p: Plan): string =>
  `${p.pauldrons ? 'P' : ''}${p.belt ? p.belt[0] : ''}${p.bracers ? p.bracers[1] : ''}${p.cuffs ? 'C' : ''}${p.collar ? 'K' : ''}${p.blade ? 'B' : ''}`

export const anyPiece = (p: Plan): boolean => p.pauldrons || !!p.belt || !!p.bracers || p.cuffs || p.collar || p.blade

/** The captain's crowd level (captain.ts `CROWD_LEVEL`): the body is one merged mesh, and gear is not drawn. */
export const CROWD_LEVEL = 4

export type Detail = 'full' | 'lite' | 'none'

/**
 * How much is drawn: everything close by, the silhouette (lames, belt, shells, cuffs, blade) from detail level 2 or on Low,
 * nothing at the crowd level. Rivets, studs, stitching, lacing and crests are the 'full' part.
 */
export function detailFor(quality: string, level: number): Detail {
  if (level >= CROWD_LEVEL || level < 0) return 'none'
  if (quality === 'low' || level >= 2) return 'lite'
  return 'full'
}

/** Sun shadows from the gear: not on Low (one more shadow draw a fighter). */
export const castsShadow = (quality: string): boolean => quality !== 'low'

/** Every number of the build, metres, in the body's bind pose (arms straight out, left +x, up +y, forward +z). */
export const GEAR = {
  /** most triangles one fighter's gear may have, all of it / the silhouette */
  most: { full: 16000, lite: 7000 },
  /** gaps over what lies under a piece, so the skin never comes through */
  lift: { belt: 0.011, pauldron: 0.016, bracer: 0.006, cuff: 0.006, collar: 0.008 },
  belt: { width: 0.052, thick: 0.006, studEvery: 26, studClear: 34 },
  pauldron: { lames: 4, first: 0.142, step: 0.041, len: 0.058, span: 84, narrow: 6 },
  bracer: { from: 0.495, to: 0.68 },
  cuff: { tall: 0.045, roll: 0.006 },
  /** round the neck's foot: from `below` under the neck bone's joint to `above` over it */
  collar: { below: 0.03, above: 0.035 },
  blade: { tilt: 30, sheath: 0.3, grip: 0.1, back: 0.03 },
  /** clamps for what a hull says (a wide sleeve or a cowl would make a piece float) */
  armR: { min: 0.055, max: 0.14 },
  foreR: { min: 0.034, max: 0.07 },
  legR: { min: 0.045, max: 0.085 },
} as const

/** A body's faction (Base) as the element its colours are read by. */
export const FACTION_ELEMENT: Readonly<Record<string, GearElement>> = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }

/** Seconds between two looks at whether a fighter's design changed. */
export const RECHECK = 0.5
/** Seconds out of every scene before a fighter's gear is let go of. */
export const FORGET = 30
/** Seconds between two looks for the animator of a body met only by its level of detail, and how long it is looked for. */
export const WAIT_RETRY = 1
export const WAIT_MOST = 90

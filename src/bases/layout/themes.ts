// How each faction dresses its starter base: hints for whoever draws it. No rules read these.

/** The same four ids as Elemental Bases' shared `FactionId`, so either type can be passed. */
export type LayoutFaction = 'stone' | 'tide' | 'flame' | 'gale'

export const LAYOUT_FACTIONS: readonly LayoutFaction[] = ['stone', 'flame', 'gale', 'tide']

export interface BaseTheme {
  /** The base's own name, and those of its two landmarks. */
  baseName: string
  citadelName: string
  arenaName: string
  ground: string
  walls: string
  paths: string
  /** What sets the base apart at a glance. */
  feature: string
  props: readonly string[]
  /** 0xrrggbb. */
  palette: { ground: number; wall: number; trim: number; glow: number }
}

export const BASE_THEMES: Readonly<Record<LayoutFaction, Readonly<BaseTheme>>> = {
  stone: {
    baseName: 'Slatehold Yard',
    citadelName: 'The Plumbstone',
    arenaName: 'Gritring',
    ground: 'packed earth between slate flags',
    walls: 'squared stone blocks with slate caps',
    paths: 'broad slate slabs, moss in the joints',
    feature: 'stepped slate buttresses along the walls',
    props: ['slate cairn', 'stone lantern', 'quarry sledge', 'moss boulder'],
    palette: { ground: 0x6f6a5c, wall: 0x7c8078, trim: 0x3f4a48, glow: 0x8dff78 },
  },
  tide: {
    baseName: 'Rillmarch Landing',
    citadelName: 'The Stillglass',
    arenaName: 'Floering',
    ground: 'pale flagstone, damp near the water',
    walls: 'white stone under a rim of clear ice',
    paths: 'smooth paving edged by narrow canals',
    feature: 'shallow canals beside the paths, bridged where they cross',
    props: ['ice pillar', 'canal footbridge', 'shell lamp', 'moored skiff'],
    palette: { ground: 0xa9bcc4, wall: 0xd5e4ea, trim: 0x1d78c4, glow: 0x8ee7ff },
  },
  flame: {
    baseName: 'Cinderlock Post',
    citadelName: 'The Banked Coal',
    arenaName: 'Scorchring',
    ground: 'dark ash over basalt',
    walls: 'upright basalt columns bound in iron',
    paths: 'cut basalt with ember-lit seams',
    feature: 'tall braziers at every corner and doorway',
    props: ['iron brazier', 'basalt column', 'coal cart', 'ember grate'],
    palette: { ground: 0x3a3432, wall: 0x2b292c, trim: 0xd0272c, glow: 0xff7a3c },
  },
  gale: {
    baseName: 'Kitemoor Rise',
    citadelName: 'The High Reed',
    arenaName: 'Loftring',
    ground: 'short grass on low terraces',
    walls: 'light rendered stone with open wind slots',
    paths: 'pale steps and boardwalk',
    feature: 'shallow terraces lined with tall wind banners',
    props: ['wind banner', 'reed chime', 'kite mast', 'terrace planter'],
    palette: { ground: 0x8c9a72, wall: 0xdad6c8, trim: 0xb7c3cc, glow: 0xf3f7fb },
  },
}

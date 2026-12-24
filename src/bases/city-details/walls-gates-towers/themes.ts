// How each faction builds its walls: plain data, read by the texture painter and the builders. A new map or
// district passes a `ThemeConfig` with only what it changes.
import type { FactionId } from '../../core/index.ts'

export interface FortressTheme {
  /** Masonry: squared blocks, upright basalt columns, fine polished courses, or lime render over stone. */
  masonry: 'ashlar' | 'columns' | 'fine' | 'render'
  /** 0xrrggbb: wall stone, what gathers in its joints, cut stone, copings, timber, roof, cloth. */
  wall: number
  joint: number
  dressed: number
  cap: number
  timber: number
  iron: number
  roof: number
  cloth: number
  clothTrim: number
  /** Lamps and inlays, then the signal fire from its heart to its tips. */
  glow: number
  fire: readonly [number, number, number]
  wallRoughness: number
  capRoughness: number
  merlon: 'stepped' | 'horned' | 'peaked' | 'rounded'
  buttress: 'stepped' | 'columns' | 'rounded' | 'fin'
  towerShape: 'round' | 'octagonal'
  roofShape: 'tiered' | 'swept' | 'spire' | 'cone'
}

export type ThemeConfig = Partial<FortressTheme>

export const FORTRESS_THEMES: Readonly<Record<FactionId, Readonly<FortressTheme>>> = {
  stone: {
    masonry: 'ashlar',
    wall: 0x8f8d80,
    joint: 0x4c5438,
    dressed: 0xa39f8f,
    cap: 0x4d5856,
    timber: 0x6d4f33,
    iron: 0x4a4c4e,
    roof: 0x4a5a50,
    cloth: 0x2f6e2b,
    clothTrim: 0xc9b26a,
    glow: 0xffc46a,
    fire: [0xfff0b0, 0xffa63c, 0xb84a14],
    wallRoughness: 0.88,
    capRoughness: 0.7,
    merlon: 'stepped',
    buttress: 'stepped',
    towerShape: 'octagonal',
    roofShape: 'tiered',
  },
  flame: {
    masonry: 'columns',
    wall: 0x57514f,
    joint: 0x231c1b,
    dressed: 0x6b605b,
    cap: 0x3b3536,
    timber: 0x4f2f22,
    iron: 0x3d3a3b,
    roof: 0x7d2a22,
    cloth: 0xa81f22,
    clothTrim: 0xe0a24a,
    glow: 0xff7a34,
    fire: [0xfff2c0, 0xff7a24, 0xc01c10],
    wallRoughness: 0.74,
    capRoughness: 0.55,
    merlon: 'horned',
    buttress: 'columns',
    towerShape: 'octagonal',
    roofShape: 'swept',
  },
  gale: {
    masonry: 'render',
    wall: 0xd3cbb7,
    joint: 0x8d8471,
    dressed: 0xbdb5a2,
    cap: 0xa8765a,
    timber: 0x8a6a48,
    iron: 0x5c6166,
    roof: 0xa9684a,
    cloth: 0xe6dcc4,
    clothTrim: 0xd08a3c,
    glow: 0xffe0a4,
    fire: [0xffffe6, 0xffcf70, 0xd98a3a],
    wallRoughness: 0.93,
    capRoughness: 0.82,
    merlon: 'rounded',
    buttress: 'fin',
    towerShape: 'round',
    roofShape: 'cone',
  },
  tide: {
    masonry: 'fine',
    wall: 0xc3d0d4,
    joint: 0x6f8c98,
    dressed: 0xd6dfe0,
    cap: 0x9fcfe2,
    timber: 0x5d5a55,
    iron: 0x4d5a64,
    roof: 0x27648f,
    cloth: 0x1b5f9c,
    clothTrim: 0xdfeef2,
    glow: 0x9fe8ff,
    fire: [0xf2ffff, 0x6fd6ff, 0x1f6fc4],
    wallRoughness: 0.55,
    capRoughness: 0.18,
    merlon: 'peaked',
    buttress: 'rounded',
    towerShape: 'round',
    roofShape: 'spire',
  },
}

export function fortressTheme(faction: FactionId, change?: ThemeConfig): FortressTheme {
  return { ...FORTRESS_THEMES[faction], ...change }
}

// ---------- each faction's carved sign (our own designs), as outlines within -1..1 ----------

export type Outline = [number, number][]

/** A blade swept along an arc, thick in the middle and pointed at both ends. */
function sickle(cx: number, cy: number, r: number, from: number, to: number, thick: number, steps = 10): Outline {
  const outer: Outline = []
  const inner: Outline = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const a = from + (to - from) * t
    const w = Math.sin(Math.PI * t) * thick * 0.5 + 0.012
    outer.push([cx + Math.cos(a) * (r + w), cy + Math.sin(a) * (r + w)])
    inner.push([cx + Math.cos(a) * (r - w), cy + Math.sin(a) * (r - w)])
  }
  return [...outer, ...inner.reverse()]
}

/** A tongue of flame leaning to one side. */
function tongue(cx: number, cy: number, w: number, h: number, lean: number): Outline {
  const left: Outline = []
  const right: Outline = []
  for (let i = 0; i <= 8; i++) {
    const t = i / 8
    const half = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)), 0.8) * (1 - t * 0.45) + 0.01
    const mid = cx + lean * Math.sin(t * Math.PI * 1.2) * t
    right.push([mid + half, cy + h * t])
    left.push([mid - half, cy + h * t])
  }
  return [...right, ...left.reverse()]
}

export const EMBLEMS: Readonly<Record<FactionId, readonly Outline[]>> = {
  // four slabs, stacked slightly out of true
  stone: [
    [[-0.95, -0.9], [0.9, -0.9], [0.8, -0.5], [-0.85, -0.5]],
    [[-0.6, -0.4], [0.75, -0.4], [0.62, -0.02], [-0.55, -0.02]],
    [[-0.6, 0.08], [0.42, 0.08], [0.32, 0.44], [-0.48, 0.44]],
    [[-0.22, 0.54], [0.3, 0.54], [0.1, 0.95], [-0.08, 0.95]],
  ],
  flame: [tongue(0, -0.9, 0.42, 1.85, 0.3), tongue(-0.62, -0.72, 0.18, 1, -0.2), tongue(0.64, -0.72, 0.18, 0.8, 0.16)],
  // three swells, each lower than the last
  tide: [
    sickle(-0.1, -0.35, 0.95, 0.35, 2.7, 0.34),
    sickle(-0.05, -0.75, 0.85, 0.4, 2.7, 0.28),
    sickle(0, -1.1, 0.75, 0.45, 2.65, 0.22),
  ],
  // three blades of wind round an open middle
  gale: [0, 1, 2].map((i) => {
    const a = (i * Math.PI * 2) / 3 + 0.5
    return sickle(Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0.56, a - 1.35, a + 1.75, 0.3)
  }),
}

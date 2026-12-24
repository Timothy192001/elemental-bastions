// Where the three stations of a city stand, as plain numbers, and how much of them is alive at a distance (pure).
import type { BaseLayout, InteractionPoint, NpcSpawn, Solid } from '../../layout/index.ts'

/** A spot on the ground; `yaw` is the way its front looks (0 = +z, `atan2(x, z)`, as in the game). */
export interface Place { x: number; z: number; yaw: number }
/** Something round that is in the way; `moves`: a buyer on their round, here now and gone the next moment. */
export interface Circle { x: number; z: number; r: number; moves?: true }

export interface ForgePlace {
  /** The anvil; its front looks at whoever walks up, the smith works behind it. */
  anvil: Place
  /** The hearth's middle; its mouth looks along `yaw`. */
  hearth: Place
}
export interface MarketPlace {
  /** Counters with their fronts to the buyers, side by side, in order. */
  stalls: readonly Place[]
  /** Where two townspeople stand and talk. */
  chat?: Place
}
export interface YardPlace {
  /** The middle of the squad; its front is where the master stands. */
  squad: Place
  /** The middle between the two who spar; `yaw` is the line they stand on. */
  spar: Place
}

/** What a city has. Leave out a station it does not. */
export interface StationSites {
  blacksmith?: ForgePlace
  marketplace?: MarketPlace
  training?: YardPlace
}

/** A point `side` m to the left and `ahead` m in front of a place. */
export function from(p: Place, side: number, ahead: number): { x: number; z: number } {
  const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)]
  return { x: p.x + c * side + s * ahead, z: p.z - s * side + c * ahead }
}

const middle = (s: Solid): { x: number; z: number } => ({
  x: s.area.reduce((a, p) => a + p.x, 0) / s.area.length,
  z: s.area.reduce((a, p) => a + p.z, 0) / s.area.length,
})

/** The stations of a starter base: on its own counters and anvil, clear of its paths and of where the player stands. */
export function stationsOf(layout: BaseLayout): StationSites {
  const solid = (id: string): Solid => {
    const s = layout.solids.find((v) => v.id === id)
    if (!s) throw new Error(`The base has no ${id}`)
    return s
  }
  const npc = (id: string): NpcSpawn => layout.npcs.find((n) => n.id === id) as NpcSpawn
  const use = (id: string): InteractionPoint => layout.interactions.find((n) => n.id === id) as InteractionPoint

  const smith = npc('smith')
  const forge = middle(solid('smithy'))
  const side = Math.sign(forge.x)
  const door = use('smithy-door')

  const stalls = layout.solids.filter((s) => s.zone === 'marketplace').map((s) => ({ ...middle(s), yaw: npc('merchant-1').yaw }))
  const market = Math.sign(stalls[0].x)
  const midZ = stalls.reduce((a, s) => a + s.z, 0) / stalls.length

  const dummy = middle(solid('dummy-2'))
  const yard = Math.sign(dummy.x)
  return {
    blacksmith: {
      anvil: { ...middle(solid('anvil')), yaw: smith.yaw },
      // built onto the smithy's front, between its door and the anvil
      hearth: { x: forge.x - side * 4.5, z: door.z + 3.3, yaw: smith.yaw },
    },
    marketplace: { stalls, chat: { x: market * 19, z: midZ - 5.4, yaw: 0.6 } },
    training: {
      squad: { x: yard * 21.6, z: dummy.z - 6, yaw: 0 },
      spar: { x: yard * 25.6, z: dummy.z + 5.2, yaw: Math.PI / 2 },
    },
  }
}

// ---------- what is alive ----------

export type Quality = 'low' | 'medium' | 'high'

/** Metres from the player (or the camera). */
export const RANGE: Readonly<Record<Quality, { full: number; awake: number; seen: number; smoke: number }>> = {
  low: { full: 9, awake: 26, seen: 60, smoke: 70 },
  medium: { full: 14, awake: 36, seen: 90, smoke: 110 },
  high: { full: 20, awake: 48, seen: 140, smoke: 160 },
}
/** Once awake, a station stays so for this many metres more: walking along the edge does not make it stutter. */
export const LINGER = 4
/** Beyond `full`, bodies are posed this many times a second. */
export const HALF_RATE = 24

export type Life = 'full' | 'half' | 'asleep' | 'gone'

/** How alive a station is `distance` m away. */
export function lifeAt(distance: number, was: Life, quality: Quality): Life {
  const r = RANGE[quality]
  const slack = (alive: boolean): number => (alive ? LINGER : 0)
  if (distance <= r.full + slack(was === 'full')) return 'full'
  if (distance <= r.awake + slack(was === 'full' || was === 'half')) return 'half'
  if (distance <= r.seen + slack(was !== 'gone')) return 'asleep'
  return 'gone'
}

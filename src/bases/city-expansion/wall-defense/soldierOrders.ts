// The five live orders (pure): their words, and who goes where when one is given. `planOrder` gives every soldier a post;
// this module's own garrison (`garrison.ts`) walks to them, and any other army can read the same posts.
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'
import type { VoiceLine } from '../../../game/voice-lines.ts'
import type { RampartPlan, Spot3 } from './rampartWalkway.ts'
import type { WallFoe } from './siegeShots.ts'
import { type WallCannon, gunnerSpot } from './wallCannons.ts'

export type SoldierOrder = 'hold-ramparts' | 'forward-sally' | 'lockdown-gate' | 'man-cannons' | 'focus-breachers'
/** In the order of the bar and of keys 1 to 5. */
export const SOLDIER_ORDERS: readonly SoldierOrder[] = ['hold-ramparts', 'forward-sally', 'lockdown-gate', 'man-cannons', 'focus-breachers']
export type ArmySide = 'defend' | 'attack'

export interface OrderInfo {
  name: string
  /** on a small button */
  short: string
  does: string
  banner: string
  /** the nearest of the game's own recorded shouts, for `audio.bark` */
  shout: VoiceLine
}

export const ORDER_INFO: Readonly<Record<ArmySide, Readonly<Record<SoldierOrder, OrderInfo>>>> = {
  defend: {
    'hold-ramparts': { name: 'Hold Ramparts', short: 'Ramparts', does: 'Archers and casters line the upper wall', banner: 'Hold the ramparts', shout: 'holdLine' },
    'forward-sally': { name: 'Forward Sally', short: 'Sally', does: 'Out of the front gate, meet them in the field', banner: 'Forward sally', shout: 'charge' },
    'lockdown-gate': { name: 'Lockdown Gate', short: 'Lockdown', does: 'Shield wall, tight behind the main gate', banner: 'Lock down the gate', shout: 'standFast' },
    'man-cannons': { name: 'Man Cannons', short: 'Cannons', does: 'Crews to every cannon that stands idle', banner: 'Man the cannons', shout: 'loose' },
    'focus-breachers': { name: 'Focus Breachers / Flank', short: 'Breachers', does: 'Shoot the rams, strike their back line', banner: 'Break the breachers', shout: 'takeThem' },
  },
  attack: {
    'hold-ramparts': { name: 'Hold the Line', short: 'Hold', does: 'A firing line out in the field', banner: 'Hold the line', shout: 'holdLine' },
    'forward-sally': { name: 'Storm the Gate', short: 'Storm', does: 'A wedge straight at the front gate', banner: 'Storm the gate', shout: 'charge' },
    'lockdown-gate': { name: 'Shield Wall', short: 'Shields', does: 'Close up behind shields, archers behind', banner: 'Shields up', shout: 'standFast' },
    'man-cannons': { name: 'Silence Cannons', short: 'Cannons', does: 'Split up under their cannons', banner: 'Silence the cannons', shout: 'forward' },
    'focus-breachers': { name: 'Guard Rams / Flank', short: 'Flank', does: 'Cover the rams, reach round both sides', banner: 'Round the flanks', shout: 'withMe' },
  },
}

const CALLS: Readonly<Record<FactionId, Readonly<Record<SoldierOrder, string>>>> = {
  flame: {
    'hold-ramparts': 'Up the stairs! Let it rain cinders!',
    'forward-sally': 'Gate open! Burn a road through them!',
    'lockdown-gate': 'Shields shut like a furnace door!',
    'man-cannons': 'Stoke the Slagmaws! Crews, move!',
    'focus-breachers': 'Kindle those rams! Second file, round the side!',
  },
  tide: {
    'hold-ramparts': 'Line the wall. Steady as deep water.',
    'forward-sally': 'With the flood! Out and through them!',
    'lockdown-gate': 'Freeze the line. Nothing passes the gate.',
    'man-cannons': 'Crews to the Rimecallers! Load cold!',
    'focus-breachers': 'Drown the rams. Second file, slip round them.',
  },
  stone: {
    'hold-ramparts': 'To the battlements! Plant your feet!',
    'forward-sally': 'Out like a rockslide! Go!',
    'lockdown-gate': 'Shoulder to shoulder. We are the gate.',
    'man-cannons': 'Load the Gravelords! Put your backs in it!',
    'focus-breachers': 'Crack those rams! Second file, hit their backs!',
  },
  gale: {
    'hold-ramparts': 'High ground, everyone! Bows to the wind!',
    'forward-sally': 'Out on the gust! Do not let them settle!',
    'lockdown-gate': 'Close in, close in! Not a draught gets by!',
    'man-cannons': 'Skybreakers, wake up! Crews to your guns!',
    'focus-breachers': 'Rams first! Second file, sweep behind them!',
  },
}

export interface OrderCall {
  order: SoldierOrder
  side: ArmySide
  speaker: string
  text: string
  shout: VoiceLine
}

export function orderCall(faction: FactionId, order: SoldierOrder, side: ArmySide): OrderCall {
  const info = ORDER_INFO[side][order]
  const text = side === 'defend' ? CALLS[faction][order] : `${info.does}. Move!`
  return { order, side, speaker: `${FACTION_NAMES[faction]} captain`, text, shout: info.shout }
}

export type SoldierRole = 'archer' | 'caster' | 'guard'

export interface RosterEntry {
  id: number
  role: SoldierRole
  x: number
  y: number
  z: number
}

export interface Post {
  soldier: number
  x: number
  z: number
  /** on the upper wall, or on the ground */
  up: boolean
  yaw: number
  stance: 'shoot' | 'shield' | 'charge' | 'gunner'
  cannon?: string
}

export interface OrderPlan {
  order: SoldierOrder
  posts: Post[]
  /** what the War Gate should do */
  gate: 'open' | 'shut'
  breachersFirst: boolean
}

/** Rank and file round a point: `n` places, `across` in a rank. Local x is to the side, z ahead. */
function ranks(n: number, across: number, gap: number, deep: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const rank = Math.floor(i / across)
    const inRank = Math.min(across, n - rank * across)
    return [((i % across) - (inRank - 1) / 2) * gap, -rank * deep]
  })
}

const wedge = (n: number, gap: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const k = Math.ceil(i / 2)
    return [(i % 2 ? 1 : -1) * k * gap, -k * gap * 0.8]
  })

/** Everybody to the place nearest to them, one each. */
function nearest<T extends { x: number; z: number }>(men: readonly RosterEntry[], places: readonly T[]): [RosterEntry, T][] {
  const free = [...men]
  const out: [RosterEntry, T][] = []
  for (const p of places) {
    if (!free.length) break
    let best = 0
    for (let i = 1; i < free.length; i++) if (Math.hypot(free[i].x - p.x, free[i].z - p.z) < Math.hypot(free[best].x - p.x, free[best].z - p.z)) best = i
    out.push([free.splice(best, 1)[0], p])
  }
  return out
}

export function planOrder(order: SoldierOrder, roster: readonly RosterEntry[], plan: RampartPlan, cannons: readonly WallCannon[], foes: readonly WallFoe[] = [], side: ArmySide = 'defend'): OrderPlan {
  const posts: Post[] = []
  const shooters = roster.filter((s) => s.role !== 'guard')
  const guards = roster.filter((s) => s.role === 'guard')
  const gz = plan.gate.maxZ
  const inner = plan.gate.minZ
  const put = (men: readonly RosterEntry[], cx: number, cz: number, yaw: number, spots: [number, number][], stance: Post['stance']): void => {
    const places = spots.map(([a, b]) => ({ x: cx + a * Math.cos(yaw) + b * Math.sin(yaw), z: cz - a * Math.sin(yaw) + b * Math.cos(yaw) }))
    for (const [s, p] of nearest(men, places)) posts.push({ soldier: s.id, ...p, up: false, yaw, stance })
  }
  /** archers at the gaps of the battlements: from the gate outwards, every other one while there is room */
  const line = (men: readonly RosterEntry[]): void => {
    const front = plan.embrasures.filter((e) => e.side === 'front').sort((a, b) => Math.abs(a.x) - Math.abs(b.x))
    const some = front.filter((_, i) => i % 4 < 2)
    const places: Spot3[] = [...some, ...front.filter((_, i) => i % 4 >= 2), ...plan.embrasures.filter((e) => e.side !== 'front')]
    for (const [s, p] of nearest(men, places.slice(0, men.length))) posts.push({ soldier: s.id, x: p.x, z: p.z, up: true, yaw: p.yaw, stance: 'shoot' })
  }
  const centre = foes.length
    ? { x: foes.reduce((a, f) => a + f.x, 0) / foes.length, z: foes.reduce((a, f) => a + f.z, 0) / foes.length }
    : { x: 0, z: gz + 28 }

  if (side === 'attack') {
    const back = Math.PI
    if (order === 'hold-ramparts') {
      put(guards, 0, gz + 26, back, ranks(guards.length, 10, 1.6, 1.6), 'shield')
      put(shooters, 0, gz + 32, back, ranks(shooters.length, 12, 1.8, 1.8), 'shoot')
    } else if (order === 'forward-sally') {
      put(guards, 0, gz + 5, back, wedge(guards.length, 1.3), 'charge')
      put(shooters, 0, gz + 18, back, ranks(shooters.length, 8, 1.6, 1.6), 'shoot')
    } else if (order === 'lockdown-gate') {
      put(guards, 0, gz + 20, back, ranks(guards.length, 8, 0.9, 1), 'shield')
      put(shooters, 0, gz + 20 + 1.6 + Math.ceil(guards.length / 8), back, ranks(shooters.length, 8, 1, 1.1), 'shoot')
    } else {
      const spots = order === 'man-cannons' ? cannons.filter((c) => Math.abs(c.out) < 0.1).map((c) => ({ x: c.x, z: c.z + 9 })) : [{ x: -44, z: gz - 8 }, { x: 44, z: gz - 8 }]
      if (!spots.length) spots.push({ x: 0, z: gz + 12 })
      roster.forEach((s, i) => {
        const at = spots[i % spots.length]
        const k = Math.floor(i / spots.length)
        posts.push({ soldier: s.id, x: at.x + ((k % 3) - 1) * 1.6, z: at.z + Math.floor(k / 3) * 1.6, up: false, yaw: order === 'man-cannons' ? back : (-Math.sign(at.x) * Math.PI) / 2, stance: s.role === 'guard' ? 'charge' : 'shoot' })
      })
    }
    return { order, posts, gate: 'shut', breachersFirst: false }
  }

  if (order === 'forward-sally') {
    put(guards, 0, gz + 13, 0, wedge(guards.length, 1.5), 'charge')
    put(shooters, 0, gz + 4, 0, ranks(shooters.length, 7, 1.7, 1.5), 'shoot')
    return { order, posts, gate: 'open', breachersFirst: false }
  }
  if (order === 'lockdown-gate') {
    // just clear of the gate's leaves, which swing inwards
    put(guards, 0, inner - 4.8, 0, ranks(guards.length, 8, 0.95, 0.95), 'shield')
    put(shooters, 0, inner - 6.4 - Math.ceil(guards.length / 8), 0, ranks(shooters.length, 8, 1.05, 1.1), 'shoot')
    return { order, posts, gate: 'shut', breachersFirst: false }
  }
  if (order === 'man-cannons') {
    // the idle ones, those that look at the enemy first; a player's stays the player's
    const idle = cannons
      .filter((c) => c.gunner !== 'player')
      .map((c) => ({ ...gunnerSpot(c), id: c.id, off: Math.abs(Math.atan2(Math.sin(Math.atan2(centre.x - c.x, centre.z - c.z) - c.out), Math.cos(Math.atan2(centre.x - c.x, centre.z - c.z) - c.out))) }))
      .sort((a, b) => a.off - b.off)
    // guards crew them, so the bows stay on the wall; more hands only where there are not guards enough
    const crews = nearest([...guards], idle)
    const rest = idle.slice(crews.length)
    crews.push(...nearest(shooters, rest))
    const busy = new Set<number>()
    for (const [s, p] of crews) {
      busy.add(s.id)
      posts.push({ soldier: s.id, x: p.x, z: p.z, up: true, yaw: p.yaw, stance: 'gunner', cannon: p.id })
    }
    line(shooters.filter((s) => !busy.has(s.id)))
    put(guards.filter((s) => !busy.has(s.id)), 0, inner - 4.8, 0, ranks(guards.length, 6, 1.3, 1.3), 'shield')
    return { order, posts, gate: 'shut', breachersFirst: false }
  }
  line(shooters)
  if (order === 'hold-ramparts') {
    put(guards, 0, inner - 4.8, 0, ranks(guards.length, 6, 1.3, 1.3), 'shield')
    return { order, posts, gate: 'shut', breachersFirst: false }
  }
  // round the enemy on both sides, to fall on their back line
  const halves = [guards.filter((_, i) => i % 2 === 0), guards.filter((_, i) => i % 2 === 1)]
  halves.forEach((men, i) => {
    const way = i ? 1 : -1
    put(men, centre.x + way * 13, Math.max(gz + 12, centre.z + 8), Math.atan2(-way * 13, -8), wedge(men.length, 1.5), 'charge')
  })
  return { order, posts, gate: guards.length ? 'open' : 'shut', breachersFirst: true }
}

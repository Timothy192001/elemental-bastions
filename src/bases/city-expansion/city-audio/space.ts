// How far away, on which side and how dull a district sounds, and what each zone does to the mix. Pure.
import { clamp } from '../../core/index.ts'
import { starterBaseLayout, zoneOf, type ZoneId } from '../../layout/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { CityAudioZone, CityEar, CueId, CuePlace } from './types.ts'

export const SPACE = {
  /** m: full loudness within `near`, silent from `far` on */
  near: 4,
  far: 46,
  /** Hz: highs lost on the way */
  bright: 15000,
  dull: 1100,
  /** how far to the side a sound may go (0..1) */
  pan: 0.8,
} as const

export interface Heard {
  gain: number
  lowpass: number
  pan: number
}

export const SILENT: Readonly<Heard> = { gain: 0, lowpass: SPACE.dull, pan: 0 }

export function heardFrom(ear: CityEar, x: number, z: number): Heard {
  const dx = x - ear.x
  const dz = z - ear.z
  const d = Math.hypot(dx, dz)
  const t = clamp((d - SPACE.near) / (SPACE.far - SPACE.near), 0, 1)
  const side = d > 0.01 ? (-Math.cos(ear.yaw) * dx + Math.sin(ear.yaw) * dz) / d : 0
  return {
    gain: ((1 - t) * (1 - t)) / (1 + 2 * t),
    lowpass: SPACE.bright * Math.pow(SPACE.dull / SPACE.bright, Math.sqrt(t)),
    // right beside it a sound is all round you, not on one side
    pan: side * SPACE.pan * clamp(d / 6, 0, 1),
  }
}

export function nearestPlace(places: readonly CuePlace[], cue: CueId, ear: CityEar): CuePlace | null {
  let best: CuePlace | null = null
  let least = Infinity
  for (const p of places) {
    if (p.cue !== cue) continue
    const d = Math.hypot(p.x - ear.x, p.z - ear.z)
    if (d < least) {
      least = d
      best = p
    }
  }
  return best
}

/** The three districts of a starter base: the market's middle, the anvil, the training ground's middle. */
export function starterPlaces(faction: FactionId, seed: number): CuePlace[] {
  const layout = starterBaseLayout(faction, seed)
  const market = zoneOf(layout, 'marketplace').centre
  const drill = zoneOf(layout, 'training-ground').centre
  const smith = layout.npcs.find((n) => n.role === 'smith') ?? zoneOf(layout, 'workshop').centre
  return [
    { cue: 'market', x: market.x, z: market.z },
    { cue: 'forge', x: smith.x, z: smith.z },
    { cue: 'drill', x: drill.x, z: drill.z },
  ]
}

const CUE_OF: Partial<Record<ZoneId, CueId>> = { marketplace: 'market', workshop: 'forge', 'training-ground': 'drill' }

export function zoneId(zone: CityAudioZone): ZoneId | null {
  return zone === 'blacksmith' ? 'workshop' : zone
}

/** Where to listen from in a zone when nobody says where the player stands. */
export function zoneEar(zone: CityAudioZone, places: readonly CuePlace[], faction: FactionId, seed: number): CityEar {
  const id = zoneId(zone) ?? 'spawn-plaza'
  const cue = CUE_OF[id]
  const own = cue && places.find((p) => p.cue === cue)
  const at = own ?? zoneOf(starterBaseLayout(faction, seed), id).centre
  return { x: at.x, z: at.z, yaw: 0 }
}

export interface ZoneMix extends Record<CueId, number> {
  /** the faction's own air: its level and its brightness (Hz) */
  air: number
  tone: number
}

const OPEN: ZoneMix = { air: 1, tone: 18000, market: 1, forge: 1, drill: 1 }

/** In a district its own sound comes forward and the others step back; in the Citadel thick walls dull everything. */
const ZONE_MIX: Record<ZoneId, ZoneMix> = {
  'spawn-plaza': OPEN,
  marketplace: { ...OPEN, air: 0.75, forge: 0.7, drill: 0.6 },
  workshop: { ...OPEN, air: 0.7, tone: 9000, market: 0.6, drill: 0.6 },
  'training-ground': { ...OPEN, air: 0.85, market: 0.6, forge: 0.7 },
  arena: { ...OPEN, air: 0.85, market: 0.6, forge: 0.6, drill: 0.7 },
  'war-gate': { ...OPEN, air: 1.15, market: 0.7, forge: 0.7, drill: 0.7 },
  citadel: { air: 0.55, tone: 1600, market: 0.3, forge: 0.35, drill: 0.4 },
}

export function zoneMix(zone: CityAudioZone): Readonly<ZoneMix> {
  const id = zoneId(zone)
  return id ? ZONE_MIX[id] : OPEN
}

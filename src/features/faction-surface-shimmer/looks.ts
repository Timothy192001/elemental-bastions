// Every number of the plugin, and which surface is which (pure but for three.js's types).
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'

/**
 * 'pool': a fountain's basin in the walkable city · 'rill': the plaza's inlaid rings of Tide · 'channel': those of Flame
 * 'lagoon' / 'crater' / 'canal' / 'ice' / 'lava' / 'gutter': the match field's own liquids · 'court': an arena's paving
 * 'floor-*': the walkable city's floors
 */
export type SurfaceKind =
  | 'pool' | 'rill' | 'channel' | 'lagoon' | 'crater' | 'canal' | 'ice' | 'lava' | 'gutter' | 'court' | `floor-${FactionId}`

export type ShimmerQuality = 'low' | 'medium' | 'high'

/** Cards in the air at once. `low` is for phones. All of them together are one draw call. */
export const BUDGET: Readonly<Record<ShimmerQuality, number>> = { low: 44, medium: 84, high: 140 }

/** With Reduce motion: how fast the clock runs, how much the light swells, the share of cards. */
export const CALM = { pace: 0.35, swell: 0.3, share: 0.4 } as const

/** What drifts over the surfaces. The numbers are the shader's (`air.ts`). */
export const CARD = { ember: 0, haze: 1, spray: 2, dust: 3, mist: 4, stream: 5 } as const
export type Card = keyof typeof CARD

export interface CardLook {
  /** linear colour; `glow` 0: lit by the sun and sky .. 1: shines by itself */
  color: readonly [number, number, number]
  glow: number
  alpha: number
  /** seconds one lasts, metres it is carried along by the wind and up in that time */
  lasts: number
  run: number
  rise: number
}
export const CARDS: Readonly<Record<Card, CardLook>> = {
  ember: { color: [2.4, 0.62, 0.09], glow: 1, alpha: 0.9, lasts: 3.4, run: 0.5, rise: 2.3 },
  haze: { color: [1, 0.42, 0.16], glow: 1, alpha: 0.055, lasts: 5, run: 0.1, rise: 0.5 },
  spray: { color: [0.8, 0.92, 1], glow: 0, alpha: 0.16, lasts: 6, run: 0.7, rise: 0.35 },
  dust: { color: [0.92, 0.68, 0.42], glow: 0, alpha: 0.44, lasts: 5.5, run: 7, rise: 0.25 },
  mist: { color: [0.9, 0.95, 1], glow: 0.15, alpha: 0.85, lasts: 16, run: 5, rise: 0.6 },
  stream: { color: [1, 0.95, 0.8], glow: 0.12, alpha: 0.24, lasts: 7, run: 11, rise: 0.3 },
}
export const CARD_NAMES = Object.keys(CARD) as Card[]

/** The city's floors by the names their makers gave them; the yard is known by its `aPaved` attribute. */
const FLOORS: ReadonlySet<string> = new Set(['city-paving', 'city-road', 'city-ground', 'city-field', 'cd-cobble', 'cd-field'])

const single = (mesh: THREE.Mesh): THREE.Material | null => (Array.isArray(mesh.material) ? null : mesh.material)

/** Which of the walkable city's surfaces this is, or null for one that is left alone. */
export function cityKind(mesh: THREE.Mesh, faction: FactionId): SurfaceKind | null {
  const m = single(mesh)
  if (!(m instanceof THREE.MeshStandardMaterial)) return null
  if (m.customProgramCacheKey().startsWith('eb-landmark-water-pool')) return 'pool'
  if (mesh.geometry.hasAttribute('aPaved') || FLOORS.has(m.name) || m.name === `${faction}-paver`) return `floor-${faction}`
  if (m.name === `${faction}-basalt` && m.polygonOffset && mesh.geometry instanceof THREE.RingGeometry) {
    if (faction === 'flame') return 'channel'
    if (faction === 'tide') return 'rill'
  }
  return null
}

const FIELD: Readonly<Record<string, SurfaceKind>> = {
  'eb-water': 'lagoon', 'eb-trial-water': 'crater', 'eb-ice': 'ice', 'eb-lava': 'lava', 'eb-ground-court': 'court',
}
const CANAL = 0x2f86b8

/** The same for the match field. */
export function fieldKind(mesh: THREE.Mesh): SurfaceKind | null {
  const m = single(mesh)
  if (m instanceof THREE.MeshStandardMaterial) {
    const known = FIELD[m.customProgramCacheKey()]
    if (known) return known
    // (the cities' canals and lava gutters have no name: they are known by their colour)
    return m.vertexColors && !m.map && m.color.getHex() === CANAL ? 'canal' : null
  }
  if (!(m instanceof THREE.MeshBasicMaterial) || !m.vertexColors || m.map || m.transparent) return null
  if (Object.hasOwn(m, 'onBeforeCompile')) return null
  const { r, g, b } = m.color
  return r > 0.99 && g > 0.1 && g < 0.55 && b < 0.12 ? 'gutter' : null
}

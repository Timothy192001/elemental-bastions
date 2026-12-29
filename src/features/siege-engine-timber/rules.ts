// What the siege's rams and trebuchets are made of, and where their loose parts are. Pure; every number of the feature is here.
import type { FactionId } from '../../bases/core/index.ts'
import type { Engine } from '../siege-ram-catapult/rules.ts'

export interface Stuff { oak: number; dark: number; iron: number; worn: number; rust: number; hemp: number; hide: number }
/** Weathered by where they were built: grey-brown oak, wood bleached by salt, wood black with soot, honey-coloured wood. */
export const STUFF: Readonly<Record<FactionId, Stuff>> = {
  stone: { oak: 0x8a735a, dark: 0x67543f, iron: 0x7d8084, worn: 0xc2c4c2, rust: 0x7e5a44, hemp: 0xb39a6e, hide: 0x6b563f },
  tide: { oak: 0x948069, dark: 0x6f6253, iron: 0x828b93, worn: 0xc6cfd4, rust: 0x7c6353, hemp: 0xb5a888, hide: 0x5d6a70 },
  flame: { oak: 0x6b554b, dark: 0x4c3c36, iron: 0x74706f, worn: 0xb9aea6, rust: 0x874f38, hemp: 0xa1845f, hide: 0x503a33 },
  gale: { oak: 0xa88b69, dark: 0x80684c, iron: 0x8a8a86, worn: 0xcfccc0, rust: 0x86654a, hemp: 0xc4ad80, hide: 0xa08a68 },
}

/** The wheel as it is made; each engine's are scaled to their size. */
export const WHEEL = { r: 0.5, thick: 0.18, most: 6 } as const
export interface Spot { x: number; y: number; z: number }
const both = (x: number, y: number, zs: readonly number[]): readonly Spot[] => zs.flatMap((z) => [{ x: -x, y, z }, { x, y, z }])
/** Where the wheels turn, from the middle of the engine (its own frame: +z is the way it looks). */
export const WHEELS = {
  ram: { r: 0.5, at: both(1.28, 0.5, [-1.55, 0, 1.55]) },
  trebuchet: { r: 0.46, at: both(1.42, 0.46, [-1.9, 1.9]) },
} as const

/** The ropes the trunk hangs by: the beams they are slung from (m along the carriage), and how high. */
export const SLINGS = { at: [-1.5, 1.5], y: 2.75 } as const

/** Radians an engine's wheels have turned; `r` their size, `back` how far a blow has shoved it. */
export const turned = (e: Pick<Engine, 'rolled'>, r: number, back = 0): number => (e.rolled - back) / r

/** The wheel that comes off as an engine breaks down, and how far aside it falls (m). */
export const LOST = { aside: 0.95 } as const
export const lostWheel = (e: Pick<Engine, 'index' | 'kind'>): number => (e.index * 3 + 1) % WHEELS[e.kind].at.length

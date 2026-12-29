// What the siege's gate is made of, and where it stands. Pure; every number of the feature is here.
import type { FactionId } from '../../bases/core/index.ts'

/** The portcullis's own measures (`ov83-gatehouse-portcullis/looks.ts` keeps them to itself; the test compares the shapes):
 *  its two leaves (m in from the wall's outer face, half their widths) and the height of the gantry's beam. */
export const LEAVES = [{ z: 0.42, half: 4.95 }, { z: 3.35, half: 4.4 }] as const
export const BEAM = 10.35
/** Where the drum of the winch turns, above the ground it stands on. */
export const AXLE = 1.2

export interface Stuff { oak: number; dark: number; iron: number; worn: number; rust: number; hemp: number }
/** Weathered by where they stand: grey-brown oak, wood bleached by salt, wood black with soot, honey-coloured wood. */
export const STUFF: Readonly<Record<FactionId, Stuff>> = {
  stone: { oak: 0x8a735a, dark: 0x67543f, iron: 0x7d8084, worn: 0xc2c4c2, rust: 0x7e5a44, hemp: 0xb39a6e },
  tide: { oak: 0x948069, dark: 0x6f6253, iron: 0x828b93, worn: 0xc6cfd4, rust: 0x7c6353, hemp: 0xb5a888 },
  flame: { oak: 0x6b554b, dark: 0x4c3c36, iron: 0x74706f, worn: 0xb9aea6, rust: 0x874f38, hemp: 0xa1845f },
  gale: { oak: 0xa88b69, dark: 0x80684c, iron: 0x8a8a86, worn: 0xcfccc0, rust: 0x86654a, hemp: 0xc4ad80 },
}

/** The doors: how wide a plank is about, and the three bands of iron (their middles, m up; half their height). */
export const DOORS = { plank: 0.5, bands: [1.2, 3, 4.8], half: 0.17, deep: 0.5, proud: 0.68 } as const

/** A chain's link: how far one is from the next, and the most there are: both leaves on two chains, wound all the way down. */
export const LINK = { pitch: 0.2, most: 128 } as const

/** Links that show on a chain `long` metres long: whole ones, the last at the sheave. */
export function linksOn(long: number): number {
  return Math.max(1, Math.ceil(long / LINK.pitch - 1e-6))
}

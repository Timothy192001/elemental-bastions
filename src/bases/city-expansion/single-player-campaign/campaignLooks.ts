// The base looks the campaign gives: colours for the city's banners, monuments and lights, one with each mission's third
// star. Looks only, never strength (`NoPower`), and never for sale. Pure.
//
// They are written in the city's own palette (`banners-emblems-water`), so `cityPalette` can be handed to
// `createCityLandmarksSystem` as it is.
import type { LandmarkPalette } from '../../city-details/banners-emblems-water/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { NoPower } from '../../progression/cosmetics/index.ts'

/** Outposts give banners, keeps give stonework, citadels give lights. One of each can be up at a time. */
export type LookSlot = 'banners' | 'stonework' | 'lights'
export const LOOK_SLOTS: readonly LookSlot[] = ['banners', 'stonework', 'lights']
export const SLOT_NAMES: Readonly<Record<LookSlot, string>> = { banners: 'Banners', stonework: 'Monuments', lights: 'Fires and inlays' }

/** The mission that gives it has the same id. */
export type LookId = `${FactionId}-${'outpost' | 'keep' | 'citadel'}`

export interface BaseLook extends NoPower {
  readonly id: LookId
  readonly slot: LookSlot
  readonly name: string
  readonly palette: Readonly<Partial<LandmarkPalette>>
}

const banner = (faction: FactionId, name: string, field: number, band: number, thread: number): BaseLook =>
  ({ id: `${faction}-outpost`, slot: 'banners', name, palette: { field, band, thread } })
const stonework = (faction: FactionId, name: string, stone: number, stoneDark: number, growth: number): BaseLook =>
  ({ id: `${faction}-keep`, slot: 'stonework', name, palette: { stone, stoneDark, growth } })
const lights = (faction: FactionId, name: string, glow: number, metal: number, metalDark: number): BaseLook =>
  ({ id: `${faction}-citadel`, slot: 'lights', name, palette: { glow, metal, metalDark } })

export const BASE_LOOKS: readonly BaseLook[] = [
  banner('gale', 'Kitetail Banners', 0xf0ead8, 0xc8743a, 0x2c5f78),
  banner('tide', 'Ferryman Banners', 0x14626a, 0x0b2a33, 0xf2d9a0),
  banner('flame', 'Charcoal Banners', 0x2b2523, 0xb5381e, 0xffc46a),
  banner('stone', 'Quarry Banners', 0x6b5a3c, 0x2c3a22, 0xe6ddbd),
  stonework('gale', 'Chalk Monuments', 0xe6e1d2, 0xa8a598, 0xb9ad74),
  stonework('tide', 'Seaglass Monuments', 0x8fb8b4, 0x4a7078, 0x2f6a5c),
  stonework('flame', 'Basalt Monuments', 0x4a4546, 0x272426, 0x7a2c18),
  stonework('stone', 'Mossgranite Monuments', 0x7f8578, 0x4c5348, 0x4f7a2c),
  lights('gale', 'Dawnlight', 0xffe2b0, 0xd8dde0, 0x7a8790),
  lights('tide', 'Deepwater Light', 0x46e0d0, 0x6fa8a4, 0x23484f),
  lights('flame', 'Whitefire', 0xfff0c8, 0xd9a44e, 0x453a34),
  lights('stone', 'Jade Light', 0x7dffb0, 0xb48a4e, 0x4c412f),
]

const BY_ID: ReadonlyMap<unknown, BaseLook> = new Map(BASE_LOOKS.map((l) => [l.id, l]))
export const baseLookOf = (id: unknown): BaseLook | null => BY_ID.get(id) ?? null

/** Which look is up in each slot; an empty slot keeps the faction's own colours. */
export type WornLooks = Readonly<Partial<Record<LookSlot, LookId>>>

/** What to change in the city's colours; empty when nothing is up. */
export function cityPalette(worn: WornLooks): Partial<LandmarkPalette> {
  return Object.assign({}, ...LOOK_SLOTS.map((slot) => baseLookOf(worn[slot])?.palette))
}

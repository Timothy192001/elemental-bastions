// How each faction builds its War Room. Pure numbers: 0xrrggbb as seen.
import type { FactionId } from '../../core/index.ts'

export interface WarRoomTheme {
  /** What the hall is called over its door and on the screen. */
  name: string
  wall: number
  trim: number
  column: number
  /** Square stepped piers, six-sided basalt, slender round, fluted round. */
  order: 'pier' | 'basalt' | 'slender' | 'fluted'
  roof: number
  wood: number
  metal: number
  /** Banner field and its border. */
  cloth: number
  border: number
  /** The crest's thread. */
  thread: number
  /** Lamplight and coals. */
  fire: number
  glow: number
  /** The land modelled on the War Table. */
  land: number
  hill: number
  road: number
}

export const WAR_ROOM_THEMES: Readonly<Record<FactionId, Readonly<WarRoomTheme>>> = {
  stone: {
    name: 'Hall of Plumb Lines', wall: 0x8d8c80, trim: 0x5d655c, column: 0x989687, order: 'pier', roof: 0x4c5a50, wood: 0x66503a, metal: 0xa8834c,
    cloth: 0x2f5a30, border: 0x17331a, thread: 0xe2d3a0, fire: 0xffa552, glow: 0x8dff78, land: 0x7d8058, hill: 0x67684f, road: 0xb5a987,
  },
  flame: {
    name: 'Hall of Banked Coals', wall: 0x57504e, trim: 0x36312f, column: 0x4a4442, order: 'basalt', roof: 0x6e2a22, wood: 0x4a2d1f, metal: 0x96683c,
    cloth: 0x8e2320, border: 0x3a0f10, thread: 0xf0b868, fire: 0xff8438, glow: 0xff7a3c, land: 0x5e534c, hill: 0x453c39, road: 0x8f7b6a,
  },
  gale: {
    name: 'Hall of Open Shutters', wall: 0xcfc6b0, trim: 0x9f9784, column: 0xddd6c5, order: 'slender', roof: 0x5f7d8c, wood: 0x94704a, metal: 0xb8924e,
    cloth: 0x8fa9b8, border: 0x3f5563, thread: 0xfbf4df, fire: 0xffc27a, glow: 0xdff2ff, land: 0x8f9a6b, hill: 0x7d8a66, road: 0xd6c9a4,
  },
  tide: {
    name: 'Hall of Still Water', wall: 0xb9c6c9, trim: 0x71878f, column: 0xcdd9da, order: 'fluted', roof: 0x2b5673, wood: 0x5f5040, metal: 0xa7a08a,
    cloth: 0x1f5685, border: 0x0b2c4d, thread: 0xe4f3f7, fire: 0xffb56b, glow: 0x8ee7ff, land: 0x74876f, hill: 0x5d7470, road: 0xc4c6b4,
  },
}

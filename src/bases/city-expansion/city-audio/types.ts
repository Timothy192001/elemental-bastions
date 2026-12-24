// What the city's sound is described with. Pure.
import type { FactionId } from '../../core/index.ts'
import type { ZoneId } from '../../layout/index.ts'

/** The districts that can be heard from a distance. */
export type CueId = 'market' | 'forge' | 'drill'
export const CUE_IDS: readonly CueId[] = ['market', 'forge', 'drill']

/** Where the player is: a zone of the base's plan, 'blacksmith' (its workshop), or null for no zone at all. */
export type CityAudioZone = ZoneId | 'blacksmith' | null

export interface CuePlace {
  cue: CueId
  x: number
  z: number
}

/** The listener. `yaw` is the game's: 0 looks along +z, right is (-cos yaw, sin yaw). */
export interface CityEar {
  x: number
  z: number
  yaw: number
}

export interface CityAudioOptions {
  faction: FactionId
  /** The same whole number as the base's layout. Default 1. */
  seed?: number
  /** Where the city plugs in, asked for until it is there: the game's `() => audio.output('ambience')`.
   *  Left out, the city opens an AudioContext of its own at the first tap or key. */
  output?: () => AudioNode | null
  /** Where the districts are. Default: the starter base's plan for this faction and seed. A cue may have many
   *  places (duplicated districts): the nearest one sounds. A cue without a place is silent. */
  places?: readonly CuePlace[]
  /** 0..1, default 1. */
  volume?: number
  muted?: boolean
  /** Most short sounds at once. Default 12; 8 on a touch device. */
  maxVoices?: number
  /** Cues something else keeps time for (a drawn smith): their murmur stays, their beats wait for `play`. */
  timedOutside?: readonly CueId[]
}

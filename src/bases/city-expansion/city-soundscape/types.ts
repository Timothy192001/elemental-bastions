// Shared types and small pure helpers of the city soundscape.

/** Who hears it: a place on the ground and the camera's yaw (0 faces +z, right is (-cos, sin), as everywhere). */
export interface Listener {
  x: number
  z: number
  yaw: number
}

export type StationKind = 'blacksmith' | 'marketplace' | 'training'

export const STATION_KINDS: readonly StationKind[] = ['blacksmith', 'marketplace', 'training']

export interface Station {
  kind: StationKind
  x: number
  z: number
}

/** 0..1 each; `master` goes over both of the others. */
export interface SoundscapeVolumes {
  master: number
  ambience: number
  /** stations, horn and drums */
  sfx: number
}

export type SoundscapeBus = 'ambience' | 'sfx'

/** 0..1, and 0 for anything that is no number. */
export const unit = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

export const pickBetween = (rnd: () => number, range: readonly [number, number]): number => range[0] + rnd() * (range[1] - range[0])

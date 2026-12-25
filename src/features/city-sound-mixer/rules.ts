// The mixer's rules (pure): which saved setting each channel is, what is kept here, and where the button may stand.
import type { MixVolumes } from '../../game/mix.ts'

export type ChannelId = 'master' | 'drums' | 'city' | 'combat' | 'voice'
/** The game's own sliders (`eb_settings`) that four of the five are. */
export type Knob = 'masterVolume' | 'ambienceVolume' | 'sfxVolume' | 'voiceVolume'

export const CHANNELS: readonly { readonly id: ChannelId; readonly label: string; readonly knob: Knob | null }[] = [
  { id: 'master', label: 'Master', knob: 'masterVolume' },
  { id: 'drums', label: 'War drums', knob: null },
  { id: 'city', label: 'City', knob: 'ambienceVolume' },
  { id: 'combat', label: 'Combat', knob: 'sfxVolume' },
  { id: 'voice', label: 'Voices', knob: 'voiceVolume' },
]

/** What Reset puts back: the defaults of settings.ts, which keeps them to itself (the test compares them). */
export const DEFAULTS: Readonly<Record<Knob, number>> = { masterVolume: 1, ambienceVolume: 0.8, sfxVolume: 1, voiceVolume: 1 }

const share = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** What is heard of a channel, 0..1. `drums`: their own level; null as long as they go with the Music slider. */
export function levelOf(id: ChannelId, s: MixVolumes, drums: number | null): number {
  switch (id) {
    case 'master': return s.masterOn === false ? 0 : share(s.masterVolume)
    case 'drums': return drums ?? (s.musicOn === false ? 0 : share(s.musicVolume))
    case 'city': return share(s.ambienceVolume)
    case 'combat': return s.sfxOn === false ? 0 : share(s.sfxVolume)
    case 'voice': return share(s.voiceVolume)
  }
}

/** The volumes the drums play by: with a level of their own the Music slider and its switch no longer count, Master does. */
export function drumVolumes<T extends MixVolumes>(v: T, drums: number | null, out: T): T {
  if (drums === null) return v
  Object.assign(out, v)
  out.musicVolume = drums
  out.musicOn = true
  return out
}

export const STORE_KEY = 'elemental-bases-sound-mixer-v1'

/** Whatever storage holds, as the drums' own level. */
export function readDrums(text: string | null): number | null {
  if (!text) return null
  try {
    const v = (JSON.parse(text) as { drums?: unknown } | null)?.drums
    return typeof v === 'number' && Number.isFinite(v) ? share(v) : null
  } catch {
    return null
  }
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const meets = (a: Box, b: Box, gap = 0): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap

const SPOT = { gap: 8, step: 4 } as const

/** Where the button stands: at `home`, else up along that edge of the page, else up along the other one. Null: no room. */
export function freeSpot(home: Box, taken: readonly Box[], width: number): Box | null {
  for (const x of [home.x, width - home.x - home.w])
    for (let y = home.y; y >= SPOT.gap; y -= SPOT.step) {
      const at = { ...home, x, y }
      if (!taken.some((t) => meets(at, t, SPOT.gap))) return at
    }
  return null
}

// Where the sun stands in a city's day and what its light becomes while an hour lasts (pure: numbers only, runs in node).
// The hours, their colours and how one turns into the next are the city's own (`lighting-atmosphere`); this lays one path
// for the sun through them and lets each hour lean toward the next instead of standing still.
import { atmosphereLook, type AtmosphereLook, type Rgb, type TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import type { FactionId } from '../../bases/core/types.ts'

/** The sun's path in degrees: `turn` is measured from each faction's own golden hour, which stays exactly where its sky has
 *  it. Always the same way round, so the light never jumps to the other side of the city. */
export const ARC = {
  dawn: { turn: -115, up: 10 },
  midday: { turn: -55, up: 60 },
  goldenHour: null,
  twilight: { turn: 30, up: 7 },
  /** the moon's place is the city's */
  night: null,
} as const satisfies Readonly<Record<TimeOfDay, { turn: number; up: number } | null>>

/** Set on the city's `city-atmosphere` group while this feature drives its light: `faction-atmosphere` reads it and
 *  lays none of its own over it. */
export const SUN_OWNED = 'sunOwned'

/** Seconds an hour takes to lean as far as it will toward what follows. */
export const LEAN_TIME: Readonly<Record<TimeOfDay, number>> = { dawn: 45, midday: 75, goldenHour: 75, twilight: 35, night: 1 }
/** How far that is, as a share of the way to the next hour. Dusk leans into its torches instead (`DUSK`). */
export const LEAN = { dawn: 0.35, midday: 0.3, goldenHour: 0.3 } as const

/** Late dusk against the city's twilight. */
export const DUSK = {
  turn: 6,
  up: 3.5,
  sun: 0.8,
  fire: 1.2,
  lamps: 1.05,
} as const

/** The least light from all round while the sun is up (`ambient`): what lies in shadow stays readable. The city's own
 *  twilight has 0.165. On the ramparts no brazier stands near, and dark robes are fought in before dark stone: more. */
export const READABLE = { city: 0.24, walls: 0.42 } as const

/** While the walls are defended the day runs on to dusk and stays there: which hour comes next, and over how many seconds. */
export const RAID: Readonly<Partial<Record<TimeOfDay, { to: TimeOfDay; seconds: number }>>> = {
  dawn: { to: 'goldenHour', seconds: 70 },
  midday: { to: 'goldenHour', seconds: 60 },
  goldenHour: { to: 'twilight', seconds: 110 },
}
/** Seconds before the first of these, and after an hour that the player picked meanwhile. */
export const RAID_WAIT = { first: 5, picked: 60 } as const

const luma = (c: Readonly<Rgb>): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722

/** How bright the light from all round is, exposure and all. */
export const ambient = (l: Readonly<AtmosphereLook>): number => (l.exposure * l.hemiIntensity * (luma(l.hemiSky) + luma(l.hemiGround))) / 2

function readable(l: AtmosphereLook, least: number): AtmosphereLook {
  const now = ambient(l)
  if (now < least) l.hemiIntensity *= least / now
  return l
}

/** The city's look at an hour, with the sun on its path. `least`: of `READABLE`. */
export function hourLook(faction: FactionId, time: TimeOfDay, least: number = READABLE.city): AtmosphereLook {
  const look = atmosphereLook(faction, time)
  const at = ARC[time]
  if (at) {
    look.sunAzimuth = (atmosphereLook(faction, 'goldenHour').sunAzimuth + at.turn + 360) % 360
    look.sunElevation = at.up
  }
  return look.moon ? look : readable(look, least)
}

/** What an hour has become at its end. */
export function lateLook(faction: FactionId, time: TimeOfDay, least: number = READABLE.city): AtmosphereLook {
  const look = hourLook(faction, time, least)
  if (time === 'night') return look
  if (time === 'twilight') {
    look.sunAzimuth = (look.sunAzimuth + DUSK.turn) % 360
    look.sunElevation = DUSK.up
    look.sunIntensity *= DUSK.sun
    look.fire = DUSK.fire
    look.lamps = DUSK.lamps
    return readable(look, least)
  }
  const next = hourLook(faction, time === 'dawn' ? 'midday' : time === 'midday' ? 'goldenHour' : 'twilight', least)
  layLight(look, hourLook(faction, time, least), next, LEAN[time])
  return readable(look, least)
}

/** The numbers of a look that are light. The rest (fog density, smoke, motes, wind, whose sky it is) stays the city's:
 *  `faction-atmosphere` reads off the fog's density how far a change of hour has come. */
const NUMBERS = ['sunElevation', 'sunIntensity', 'rimIntensity', 'hemiIntensity', 'exposure', 'envIntensity', 'fire', 'lamps', 'shafts'] as const
const COLOURS = ['sunColor', 'rimColor', 'hemiSky', 'hemiGround', 'fogColor'] as const

const mix = (a: number, b: number, k: number): number => a + (b - a) * k
/** Degrees from one bearing to another, the short way. */
export const turnBetween = (a: number, b: number): number => ((((b - a) % 360) + 540) % 360) - 180

/** Puts the light `k` (0..1) of the way from `a` to `b` into `out`. Allocates nothing. */
export function layLight(out: AtmosphereLook, a: Readonly<AtmosphereLook>, b: Readonly<AtmosphereLook>, k: number): void {
  for (const n of NUMBERS) out[n] = mix(a[n], b[n], k)
  for (const c of COLOURS) for (let i = 0; i < 3; i++) out[c][i] = mix(a[c][i], b[c][i], k)
  out.sunAzimuth = (a.sunAzimuth + turnBetween(a.sunAzimuth, b.sunAzimuth) * k + 360) % 360
}

/** The sun as low as it is drawn when it gives way to the moon, or comes after it (degrees). */
export const HORIZON = 1

/** The light of a change of hour, `k` (0..1, eased) of the way. `out` is the city's own look there. Between two hours of
 *  the sun it goes along its path at full strength, where the city's would go out and come on again elsewhere; the moon it
 *  still meets in the dark (the city's own dip), but sets and rises for it. */
export function layChange(out: AtmosphereLook, from: Readonly<AtmosphereLook>, to: Readonly<AtmosphereLook>, k: number): void {
  if (from.moon === to.moon) return layLight(out, from, to, k)
  const first = k < 0.5
  const side = first ? from : to
  if (side.moon) return
  out.sunAzimuth = side.sunAzimuth
  out.sunElevation = mix(HORIZON, side.sunElevation, Math.abs(1 - 2 * k))
}

/** A deep copy: a look's colours are lists. */
export const copyLook = (l: Readonly<AtmosphereLook>): AtmosphereLook => ({
  ...l, sunColor: [...l.sunColor], rimColor: [...l.rimColor], hemiSky: [...l.hemiSky], hemiGround: [...l.hemiGround], fogColor: [...l.fogColor],
  fireColor: [...l.fireColor], lampColor: [...l.lampColor], smokeColor: [...l.smokeColor], moteColor: [...l.moteColor],
})

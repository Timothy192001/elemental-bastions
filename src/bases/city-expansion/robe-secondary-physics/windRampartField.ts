// The air about a walled city, for whatever hangs loose on a body in it. Pure numbers: no DOM, no three.js.
//
// The yard lies in the lee of its walls. Climbing, the wind comes on over the last metres below the wall walk and blows
// free on the ramparts; towers get a little more. Each faction's weather has its own strength, gusts and eddies. The
// gust bands are the grass's own (`game/wind.ts`): with `time` on the grass's clock a gust reaches both as it passes.

import { WIND, gustAt } from '../../../game/wind.ts'
import type { FactionId } from '../../core/index.ts'
import { LAYOUT } from '../../layout/index.ts'

export type CityWeather = FactionId | 'clear'

export interface WindPreset {
  /** m/s over the open ramparts: in peace, and at the height of a storm or siege */
  wind: readonly [number, number]
  /** how much of that comes in gusts */
  gusts: readonly [number, number]
  /** eddies: m/s for each m/s of wind, and how many a second */
  swirl: number
  rate: number
  /** rising air (m/s): Flame's heat, the updraft of Gale's cliffs */
  rise: number
}

/** `wind` and `gusts` are those of the siege weather (EB OV-45), so cloth and driven snow agree. */
export const CITY_WINDS: Readonly<Record<CityWeather, WindPreset>> = {
  clear: { wind: [1.2, 4], gusts: [0.3, 0.6], swirl: 0.2, rate: 0.5, rise: 0 },
  tide: { wind: [2.2, 9], gusts: [0.35, 0.9], swirl: 0.3, rate: 0.7, rise: 0 },
  stone: { wind: [1.1, 7.5], gusts: [0.25, 0.85], swirl: 0.18, rate: 0.45, rise: 0 },
  flame: { wind: [1.3, 5.5], gusts: [0.3, 0.75], swirl: 0.32, rate: 1.1, rise: 0.7 },
  gale: { wind: [4.5, 12], gusts: [0.5, 0.95], swirl: 0.38, rate: 0.9, rise: 0.5 },
}

export const RAMPART_WIND = {
  /** the share of the free wind that gets down into the yard */
  yard: 0.35,
  /** it comes on from this share of the wall's height, and blows free this far below the wall walk (m) */
  from: 0.35,
  near: 0.8,
  /** more of it the higher above the walk, per metre, and at most */
  climb: 0.025,
  climbMost: 0.3,
  /** pushed up by the wall it blows over: this share of it rises on the walk */
  lift: 0.16,
  /** it veers to and fro (radians, and how often a second) */
  veer: 0.35,
  veerRate: 0.043,
  /** a calmer cloth for people who asked their device for less motion */
  reduced: 0.4,
} as const

const TAU = Math.PI * 2
const lerp = (r: readonly [number, number], k: number): number => r[0] + (r[1] - r[0]) * k
const unit = (v: number): number => (v > 0 ? Math.min(1, v) : 0)

/** How open to the wind a place `up` metres over the city's ground is (1 = on the wall walk). */
export function rampartExposure(up: number, wallHeight: number): number {
  const R = RAMPART_WIND
  const from = wallHeight * R.from
  const u = unit((up - from) / Math.max(0.1, wallHeight - R.near - from))
  const over = Math.min(R.climbMost, Math.max(0, up - wallHeight) * R.climb)
  return R.yard + (1 - R.yard) * u * u * (3 - 2 * u) + over
}

export interface WindFieldOptions {
  /** Default 'clear'. */
  weather?: CityWeather
  /** 0 = peace, 1 = the height of a storm or siege. Default 0. */
  strength?: number
  /** World height of the city's ground. Default 0. */
  groundY?: number
  /** Default: a starter base's walls. */
  wallHeight?: number
  reduceMotion?: boolean
}

export class WindRampartField {
  groundY: number
  wallHeight: number
  reduceMotion: boolean
  /** its own time (s); set it to share a clock with the grass */
  time = 0
  private weather: CityWeather
  private strength: number
  private readonly mix = { wind: 0, gusts: 0, swirl: 0, rate: 0, rise: 0 }
  private turn = 0

  constructor(o: WindFieldOptions = {}) {
    this.weather = o.weather ?? 'clear'
    this.strength = unit(o.strength ?? 0)
    this.groundY = o.groundY ?? 0
    this.wallHeight = o.wallHeight ?? LAYOUT.wallHeight
    this.reduceMotion = o.reduceMotion ?? false
    this.ease(1)
  }

  /** Another weather or strength; the wind eases there over a few seconds. */
  setWeather(weather: CityWeather, strength = this.strength): void {
    this.weather = weather
    this.strength = unit(strength)
  }

  private ease(k: number): void {
    const p = CITY_WINDS[this.weather]
    const m = this.mix
    m.wind += (lerp(p.wind, this.strength) - m.wind) * k
    m.gusts += (lerp(p.gusts, this.strength) - m.gusts) * k
    m.swirl += (p.swirl - m.swirl) * k
    m.rate += (p.rate - m.rate) * k
    m.rise += (p.rise - m.rise) * k
  }

  /** Once a frame. */
  update(dt: number): void {
    if (!(dt > 0)) return
    const t = Math.min(dt, 0.25)
    this.time += t
    this.ease(1 - Math.exp(-t / 1.2))
    this.turn += t * this.mix.rate * TAU
  }

  /** The air at a place in the world, into `out` at `at` (m/s, xyz). `y`: the feet's height; `place`: radians round the body. */
  sample(x: number, y: number, z: number, place: number, out: { [n: number]: number }, at = 0): void {
    const m = this.mix
    const R = RAMPART_WIND
    const open = rampartExposure(y - this.groundY, this.wallHeight)
    const calm = this.reduceMotion
    const gust = calm ? 0.35 : gustAt(x, z, this.time)
    const speed = m.wind * open * (1 - m.gusts + m.gusts * 1.6 * gust) * (calm ? R.reduced : 1)
    const veer = R.veer * Math.sin(this.time * R.veerRate * TAU + 0.7)
    const cos = Math.cos(veer)
    const sin = Math.sin(veer)
    const eddy = speed * m.swirl
    const w = this.turn + place + x * 0.35 + z * 0.27
    // on the walk the wall throws it up; in the yard there is only what the weather itself lifts
    const lift = speed * R.lift * unit((open - R.yard) / (1 - R.yard)) + m.rise * open * (calm ? R.reduced : 1)
    out[at] = (WIND.dirX * cos - WIND.dirZ * sin) * speed + Math.cos(w) * eddy
    out[at + 1] = lift + Math.sin(w * 1.6 + 1) * eddy * 0.35
    out[at + 2] = (WIND.dirX * sin + WIND.dirZ * cos) * speed + Math.sin(w) * eddy
  }
}

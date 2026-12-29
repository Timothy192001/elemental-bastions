// Golden-hour light, pure: when a scene's sun is low and warm enough to count as the golden hour, how much of the cinematic
// layer it gets, how far the sun is laid lower for longer shadows, and the colours the light is leaned toward. No three.js
// here, so node can test every number. Colours are linear RGB (as three's lights hold them) unless they say otherwise.

/** Every number of the layer. */
export const GOLDEN = {
  /** Sun height (degrees): nothing at or under `dusk` (dusk and night belong to their own features), all of it from `low`
   *  to `full`, nothing again from `high` (a midday sun is the clear daylight the arenas are tuned for). */
  dusk: 5,
  low: 10,
  full: 24,
  high: 34,
  /** How warm the sun has to be: red over blue, nothing at `cool`, all of it from `warm`. A blue moon or a glacial
   *  sky's cold sun gets nothing. */
  cool: 1.15,
  warm: 1.8,
  /** How bright: rain, mist and a storm dim the sun, and the light is theirs then. Nothing under `dim`, all from `bright`. */
  dim: 1.4,
  bright: 2.4,
  /** The sky's cloud cover (0..1): an overcast sky has no golden hour. Whole under `clear`, gone by `overcast`. */
  clear: 0.72,
  overcast: 0.86,
  /** Seconds in which the layer follows a change of light. */
  ease: 0.9,

  /** The sun laid lower for the draw: a share of its height, at most `maxDrop` degrees, never under `floor`. The longer
   *  shadow stretches the shadow map along the sun, so a phone takes less and Low (or no shadow map) none. */
  drop: 0.22,
  maxDrop: 3.5,
  floor: 11,
  phoneDrop: 0.6,
  /** Of the sunlit ground's lost light (a lower sun lights flat ground less) this much is given back to the sun. Not all of
   *  it: a golden-hour field is a little darker under longer shadows, while upright fighters, which a lower sun meets more
   *  squarely, keep all of theirs and stand out against it. (The daylight features read the sun's strength as how much day
   *  there is, so a large gain would also have them cool the key.) */
  keepGround: 0.55,

  /** The key: a deeper amber (about 3,000 K) at the same brightness, and a little more of it. A sun already as deep (the
   *  fire country's) is left its own colour: it is only ever warmed, never cooled. `keyRoom`: how much bluer than the
   *  target (blue over red) a sun has to be for the whole lean. */
  key: [1, 0.46, 0.15] as const,
  keyLean: 0.55,
  keyRoom: 0.15,
  keyGain: 0,
  /** The sky's fill from above: cooler, so what the sun does not reach reads blue against the warm key. */
  fill: [0.46, 0.64, 1] as const,
  fillLean: 0.1,
  fillGain: 0,
  /** The light thrown back up off the sunlit ground: warm, and a little stronger. */
  bounce: [1, 0.55, 0.25] as const,
  bounceLean: 0.45,
  bounceGain: 0.32,
  /** Distance fog and the clear colour behind it: a warmer haze. */
  haze: [1, 0.6, 0.28] as const,
  hazeLean: 0.42,

  /** The sky dome (display colours, 0..1): a warm amber horizon under a deeper blue top, a wider glow round the sun,
   *  clouds gold on their lit side and cool in their shade, and a little more haze low down. */
  horizon: [1, 0.66, 0.38] as const,
  horizonMix: 0.4,
  zenith: [0.16, 0.35, 0.74] as const,
  zenithMix: 0.1,
  glow: [1, 0.58, 0.24] as const,
  glowMix: 0.4,
  glowGain: 0.3,
  cloudLit: [1, 0.78, 0.52] as const,
  cloudLitMix: 0.4,
  cloudShade: [0.5, 0.54, 0.7] as const,
  cloudShadeMix: 0.08,
  hazeGain: 0.2,
  /** A sky that is already this warm (the ash of the fire country) takes only this share of the sky part. */
  ashSky: 0.5,
} as const

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** How golden the light is (0..1). `elevation` in degrees; `r`, `b`: the sun's colour; `cover`: the sky's clouds (0 when
 *  there is no sky to ask). */
export function goldenShare(elevation: number, r: number, b: number, intensity: number, cover: number): number {
  const g = GOLDEN
  const height = smooth(g.dusk, g.low, elevation) * (1 - smooth(g.full, g.high, elevation))
  if (height <= 0) return 0
  const warmth = smooth(g.cool, g.warm, r / Math.max(1e-4, b))
  const light = smooth(g.dim, g.bright, intensity)
  const sky = 1 - smooth(g.clear, g.overcast, cover)
  return height * warmth * light * sky
}

/** The sun's new height (degrees) for a share `k` of the layer; `reach` 1 on a computer, `GOLDEN.phoneDrop` on a phone, 0
 *  where no shadow map is drawn. */
export function lowerSun(elevation: number, k: number, reach: number): number {
  const g = GOLDEN
  if (elevation <= g.floor || k <= 0 || reach <= 0) return elevation
  const drop = Math.min(g.maxDrop, elevation * g.drop) * k * reach
  return Math.max(g.floor, elevation - drop)
}

/** By how much the sun's strength is raised when it is laid from `from` to `to` degrees, so that the sunlit ground keeps
 *  most of its light (`GOLDEN.keepGround`). 1 when nothing moved. */
export function groundKeep(from: number, to: number): number {
  if (to >= from) return 1
  const a = Math.sin((from * Math.PI) / 180)
  const b = Math.sin((to * Math.PI) / 180)
  return 1 + GOLDEN.keepGround * (a / Math.max(1e-3, b) - 1)
}

/** One step of easing toward `to` over `dt` seconds; `snap` goes at once. */
export function easeShare(now: number, to: number, dt: number, snap: boolean): number {
  if (snap || dt <= 0) return snap ? to : now
  return now + (to - now) * (1 - Math.exp(-dt / GOLDEN.ease))
}

/** How much room a light of colour `r`, `b` has to be warmed toward `to` (0..1): none for one already as warm. Light is
 *  only ever warmed here, never cooled. */
export function warmRoom(r: number, b: number, to: readonly [number, number, number]): number {
  return clamp01((b / Math.max(1e-4, r) - to[2] / to[0]) / GOLDEN.keyRoom)
}

/** How far the key is leaned toward `GOLDEN.key` for a sun of colour `r`, `b` (before the share). */
export function keyLean(r: number, b: number): number {
  return GOLDEN.keyLean * warmRoom(r, b, GOLDEN.key)
}

/** Something with red, green and blue to change in place (a THREE.Color, or a vector read as one). */
export interface Rgb {
  r: number
  g: number
  b: number
}

/** Leans a light's hue toward `to` by `k` and keeps how bright it is (linear Rec. 709 luminance). */
export function leanHue(c: Rgb, to: readonly [number, number, number], k: number): void {
  if (k <= 0) return
  const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
  const ty = 0.2126 * to[0] + 0.7152 * to[1] + 0.0722 * to[2]
  const s = ty > 0 ? y / ty : 0
  c.r += (to[0] * s - c.r) * k
  c.g += (to[1] * s - c.g) * k
  c.b += (to[2] * s - c.b) * k
}

/** Height of a light over the horizon (degrees), from where it stands and where it looks. */
export function elevationOf(dx: number, dy: number, dz: number): number {
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (len < 1e-6) return 90
  return (Math.asin(Math.max(-1, Math.min(1, dy / len))) * 180) / Math.PI
}

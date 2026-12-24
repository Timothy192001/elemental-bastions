// What a picture of a city looks like, in numbers. Pure: works on plain RGBA bytes.
export interface PictureStats {
  /** Share of the picture that is city: pixels that differ from the same picture without it. */
  coverage: number
  /** Mean step in brightness between neighbouring city pixels, 0-255. */
  detail: number
  /** Share of the city's 8 x 8 blocks with no grain in them. */
  flat: number
  white: number
  black: number
  /** Average colour of the city, 0-255. */
  color: readonly [number, number, number]
}

const BLOCK = 8
/** A pixel is city when its channels differ by more than this, added up. */
const DIFFERS = 6
/** Spread of brightness under which a block counts as plain. */
const PLAIN = 0.7

const luma = (d: ArrayLike<number>, i: number): number => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]

export function readPicture(withCity: ArrayLike<number>, without: ArrayLike<number>, width: number, height: number): PictureStats {
  const total = width * height
  const mask = new Uint8Array(total)
  const light = new Float32Array(total)
  let n = 0
  let white = 0
  let black = 0
  const sum = [0, 0, 0]
  for (let p = 0, i = 0; p < total; p++, i += 4) {
    light[p] = luma(withCity, i)
    const off = Math.abs(withCity[i] - without[i]) + Math.abs(withCity[i + 1] - without[i + 1]) + Math.abs(withCity[i + 2] - without[i + 2])
    if (off <= DIFFERS) continue
    mask[p] = 1
    n++
    for (let c = 0; c < 3; c++) sum[c] += withCity[i + c]
    if (Math.min(withCity[i], withCity[i + 1], withCity[i + 2]) >= 250) white++
    if (Math.max(withCity[i], withCity[i + 1], withCity[i + 2]) <= 5) black++
  }
  if (n === 0) return { coverage: 0, detail: 0, flat: 1, white: 0, black: 0, color: [0, 0, 0] }

  let steps = 0
  let pairs = 0
  for (let y = 0; y < height; y++) {
    for (let x = 1; x < width; x++) {
      const p = y * width + x
      if (!mask[p] || !mask[p - 1]) continue
      steps += Math.abs(light[p] - light[p - 1])
      pairs++
    }
  }
  let blocks = 0
  let plain = 0
  for (let by = 0; by + BLOCK <= height; by += BLOCK) {
    for (let bx = 0; bx + BLOCK <= width; bx += BLOCK) {
      let inside = 0
      let a = 0
      let b = 0
      for (let y = by; y < by + BLOCK; y++) {
        for (let x = bx; x < bx + BLOCK; x++) {
          const p = y * width + x
          inside += mask[p]
          a += light[p]
          b += light[p] * light[p]
        }
      }
      // Only blocks wholly on the city: an outline is not grain.
      if (inside < BLOCK * BLOCK) continue
      blocks++
      const mean = a / inside
      if (Math.sqrt(Math.max(0, b / inside - mean * mean)) < PLAIN) plain++
    }
  }
  return {
    coverage: n / total,
    detail: pairs ? steps / pairs : 0,
    flat: blocks ? plain / blocks : 1,
    white: white / n,
    black: black / n,
    color: [sum[0] / n, sum[1] / n, sum[2] / n],
  }
}

/** How far apart two colours are, 0-441. */
export function colorGap(a: readonly number[], b: readonly number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

/** The value that `share` of the numbers stay at or under. */
export function percentile(values: readonly number[], share: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1))]
}

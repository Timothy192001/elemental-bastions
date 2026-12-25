// The two detail pictures, one repeat each of `DETAIL.tile` metres (pure bytes, seeded, seamless).
//   mask:   R crack in stone · G brightness of the earth · B dry gap in the earth · A tone
//   relief: RG slope of the cracked stone · BA slope of the earth (0.5 is flat; x along u, y along v)
import { Noise, smooth, type CellHit } from '../../bases/city-details/theme-kits/noise.ts'
import { DETAIL, type GroundLook } from './looks.ts'

export interface Detail {
  size: number
  mask: Uint8Array<ArrayBuffer>
  relief: Uint8Array<ArrayBuffer>
}

/** squares across the picture that may each hold one pebble */
const PEBBLES = 52

const byte = (k: number): number => Math.round(255 * Math.min(1, Math.max(0, k)))

/** `rest` is awaited every few milliseconds, so the loading screen goes on moving. */
export async function paintDetail(look: GroundLook, seed: number, size: number, rest: () => Promise<void>): Promise<Detail> {
  const n = size
  const metres = DETAIL.tile
  const noise = new Noise(seed)
  const mask = new Uint8Array(n * n * 4)
  const relief = new Uint8Array(n * n * 4)
  const stone = new Float32Array(n * n)
  const earth = new Float32Array(n * n)
  const hit: CellHit = { i: 0, j: 0, edge: 0, dx: 0, dy: 0 }
  // (never thinner than a texel and a half, or it breaks up into dots)
  const thin = Math.max(look.width, (1.5 * metres) / n) / 2
  let since = performance.now()
  for (let y = 0; y < n; y++) {
    if (performance.now() - since > 5) {
      await rest()
      since = performance.now()
    }
    for (let x = 0; x < n; x++) {
      const u = x / n
      const v = y / n
      const at = y * n + x
      const wx = noise.fbm(u, v, 5, 5, 4, 3) - 0.5
      const wy = noise.fbm(u, v, 5, 5, 4, 19) - 0.5
      const grain = noise.at(u, v, 128, 128, 40) - 0.5
      const grit = noise.cell(x, y, 71) - 0.5

      // Long cracks wander over many slabs; short ones branch off where the stone is weakest.
      const weak = noise.fbm(u, v, 4, 4, 3, 50)
      // (looking for the nearest stone is what costs: only where something will be drawn)
      const far = smooth(0.36, 0.5, weak)
      const near = smooth(0.53, 0.62, weak)
      let long = 0
      let short = 0
      if (far > 0) {
        noise.stones(u + wx * 0.1, v + wy * 0.1, 3, 3, metres, 1, false, hit)
        long = (1 - smooth(thin * 0.5, thin * 1.6, hit.edge)) * far
      }
      if (near > 0) {
        noise.stones(u + wy * 0.07, v + wx * 0.07, 9, 9, metres, 1, false, hit)
        short = (1 - smooth(thin * 0.3, thin * 1.2, hit.edge)) * near
      }
      const crack = Math.max(long, short * 0.8)
      // the edges have crumbled a little
      const chip = smooth(0.62, 0.8, noise.fbm(u, v, 30, 30, 2, 60)) * smooth(0.5, 0.64, weak)

      // Packed earth: clods, stones pressed in, and plates where it has dried.
      const clod = noise.fbm(u, v, 14, 14, 4, 80) - 0.5
      const i = Math.floor(u * PEBBLES)
      const j = Math.floor(v * PEBBLES)
      const kind = noise.cell(i, j, 90) / Math.max(0.01, look.gravel * 0.4)
      let pebble = 0
      if (kind < 1) {
        const r = 0.016 + noise.cell(i, j, 97) * 0.024
        // (each stays inside its own square)
        const room = metres / PEBBLES - r * 2
        const dx = (u - i / PEBBLES) * metres - r - noise.cell(i, j, 101) * room
        const dy = (v - j / PEBBLES) * metres - r - noise.cell(i, j, 103) * room
        pebble = 1 - smooth(r * 0.5, r, Math.hypot(dx, dy * (0.8 + noise.cell(i, j, 107) * 0.5)))
      }
      const plates = smooth(0.62 - look.dried * 0.24, 0.72 - look.dried * 0.2, noise.fbm(u, v, 3, 3, 3, 110))
      let gap = 0
      if (plates > 0) {
        noise.stones(u + wx * 0.05, v + wy * 0.05, 16, 16, metres, 0.95, false, hit)
        gap = (1 - smooth(0.003, 0.014 + metres / n, hit.edge)) * plates * (1 - pebble)
      }

      const tone = 0.5 + (noise.fbm(u, v, 3, 3, 5, 130) - 0.5) * 2.3
      const k = at * 4
      mask[k] = byte(Math.max(crack, chip * 0.35))
      mask[k + 1] = byte(0.5 + clod * 0.75 + grain * 0.22 + grit * 0.16 + pebble * (0.1 + Math.min(1, kind) * 0.24))
      mask[k + 2] = byte(gap)
      mask[k + 3] = byte(tone)
      stone[at] = -0.02 * crack - 0.006 * chip + 0.0022 * grain + 0.0012 * grit
      earth[at] = 0.03 * clod + 0.0035 * grain + 0.003 * grit + 0.016 * pebble - 0.014 * gap
    }
  }
  const step = (2 * metres) / n
  const slope = (h: Float32Array, x: number, y: number, k: number): void => {
    const l = h[y * n + ((x + n - 1) % n)]
    const r = h[y * n + ((x + 1) % n)]
    const a = h[((y + n - 1) % n) * n + x]
    const b = h[((y + 1) % n) * n + x]
    relief[k] = byte(0.5 + ((l - r) / step) * 0.5)
    relief[k + 1] = byte(0.5 + ((a - b) / step) * 0.5)
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    slope(stone, x, y, (y * n + x) * 4)
    slope(earth, x, y, (y * n + x) * 4 + 2)
  }
  return { size, mask, relief }
}

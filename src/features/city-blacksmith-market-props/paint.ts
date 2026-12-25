// The one picture all goods share (pure): 128 x 128 texels, seamless, a grain in each channel. Red: wood, along v. Green:
// pitted iron and stone. Blue: a weave. Alpha: clay and leather, cloudy with specks.
import { makeRng } from '../../bases/core/index.ts'

export const SIZE = 128

/** Smooth noise of `cu` x `cv` cells that closes on itself. */
function field(cu: number, cv: number, seed: number): (u: number, v: number) => number {
  const rnd = makeRng(seed)
  const at = Float32Array.from({ length: cu * cv }, () => rnd())
  const ease = (t: number): number => t * t * (3 - 2 * t)
  return (u, v) => {
    const [x, y] = [u * cu, v * cv]
    const [i, j] = [Math.floor(x), Math.floor(y)]
    const [a, b] = [ease(x - i), ease(y - j)]
    const g = (p: number, q: number): number => at[(q % cv) * cu + (p % cu)]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b
  }
}

export function paintGrain(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(SIZE * SIZE * 4)
  const [curl, rings, fibre] = [field(3, 2, 11), field(14, 2, 12), field(48, 5, 13)]
  const [broad, pits] = [field(6, 6, 21), field(40, 40, 22)]
  const slub = field(32, 32, 31)
  const [cloud, speck] = [field(5, 5, 41), field(52, 52, 42)]
  const TAU = Math.PI * 2
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const [u, v] = [x / SIZE, y / SIZE]
    const wood = 0.3 + 0.25 * rings(u, v) + 0.33 * fibre(u, v) + 0.12 * Math.sin(TAU * (u * 9 + curl(u, v) * 1.4))
    const pit = pits(u, v)
    const iron = 0.36 + 0.4 * broad(u, v) + 0.2 * pit - (pit > 0.84 ? 0.35 : 0)
    // over and under, thread by thread
    const over = (Math.floor(u * 32) + Math.floor(v * 32)) % 2
    const thread = Math.abs(Math.sin(Math.PI * 32 * (over ? u : v)))
    const weave = 0.32 + 0.4 * thread + 0.24 * slub(u, v)
    const clay = 0.4 + 0.34 * cloud(u, v) + (speck(u, v) > 0.86 ? -0.3 : 0.12)
    out.set([wood, iron, weave, clay].map((k) => Math.round(255 * Math.max(0, Math.min(1, k)))), (y * SIZE + x) * 4)
  }
  return out
}

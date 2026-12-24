/** Steady noise in space, 0..1. */
export function spaceNoise(x: number, y: number, z: number): number {
  const [x0, y0, z0] = [Math.floor(x), Math.floor(y), Math.floor(z)]
  const soft = (t: number): number => t * t * (3 - 2 * t)
  const [fx, fy, fz] = [soft(x - x0), soft(y - y0), soft(z - z0)]
  let sum = 0
  for (let i = 0; i < 8; i++) {
    const [a, b, c] = [i & 1, (i >> 1) & 1, i >> 2]
    sum += hash(x0 + a, y0 + b, z0 + c) * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz)
  }
  return sum
}

function hash(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483629)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

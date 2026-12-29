// Which way round a triangle is drawn, put right. Pure.
//
// `lod.ts` makes the lighter shapes of a body by moving corners together. Where cloth is folded or two layers lie close, a
// triangle can be turned over by that while its corners still face outward. Two-sided cloth is lit by the side the card
// thinks it sees, so such a triangle is lit as if it looked away: its edge light goes to full and the rest of it black.
// One-sided skin shows a hole there.

/** What is read of a `BufferAttribute`. */
export interface Corners {
  getX(i: number): number
  getY(i: number): number
  getZ(i: number): number
}

/** Turns over, in place, every triangle that faces away from its own corners' normals. Returns how many. */
export function rewind(index: { [i: number]: number; readonly length: number }, at: Corners, facing: Corners): number {
  let turned = 0
  for (let i = 0; i + 2 < index.length; i += 3) {
    const a = index[i]
    const b = index[i + 1]
    const c = index[i + 2]
    const x = at.getX(a)
    const y = at.getY(a)
    const z = at.getZ(a)
    const ux = at.getX(b) - x
    const uy = at.getY(b) - y
    const uz = at.getZ(b) - z
    const vx = at.getX(c) - x
    const vy = at.getY(c) - y
    const vz = at.getZ(c) - z
    const nx = facing.getX(a) + facing.getX(b) + facing.getX(c)
    const ny = facing.getY(a) + facing.getY(b) + facing.getY(c)
    const nz = facing.getZ(a) + facing.getZ(b) + facing.getZ(c)
    // (a triangle without area, or whose corners face every way, has no wrong side: it stays)
    if ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz >= 0) continue
    index[i + 1] = c
    index[i + 2] = b
    turned++
  }
  return turned
}

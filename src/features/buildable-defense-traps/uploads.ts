// Instance data that goes to the graphics card only when it is another than last frame (used by all three trap features):
// a trap that lies armed on the road costs no upload. Pure but for three.js's types; nothing is made in a call.
import type { InstancedBufferAttribute } from 'three'

/** Item `i` of `to` becomes `from`; marked for the card only if that is news. True: it was. */
export function store(to: InstancedBufferAttribute, i: number, from: ArrayLike<number>): boolean {
  const { array, itemSize } = to
  let news = false
  for (let k = 0, at = i * itemSize; k < itemSize; k++, at++) {
    // (kept as 32 bits: a 64-bit number is never equal to what came of it)
    const v = Math.fround(from[k])
    if (array[at] === v) continue
    array[at] = v
    news = true
  }
  if (news) to.needsUpdate = true
  return news
}

const four = new Float32Array(4)
/** The same for up to four plain numbers. */
export function store4(to: InstancedBufferAttribute, i: number, x: number, y: number, z = 0, w = 0): boolean {
  four[0] = x
  four[1] = y
  four[2] = z
  four[3] = w
  return store(to, i, four)
}

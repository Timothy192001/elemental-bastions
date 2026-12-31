// The far shape of a soldier with the legs of the near one. Pure.
//
// `lod.ts` makes a lighter shape by moving corners together inside cubes, 45 cm wide for a far soldier. A shin is 12 cm
// wide: both ends of most of its triangles land on the same corner, and such triangles are left out. What was left of a
// Flame soldier's boot was the foot, and the robe hung in the air above it.

/** Up to this height (metres, standing) a leg is drawn in its near shape: from there on up the robe covers it. */
export const KNEE = 0.4

/** Both lists number the same corners. `height(i)`: metres above the ground of corner i, in the stance. */
export function wholeLegs(near: ArrayLike<number>, far: ArrayLike<number>, height: (corner: number) => number, knee = KNEE): Uint32Array {
  const out: number[] = []
  const take = (from: ArrayLike<number>, low: boolean): void => {
    for (let i = 0; i + 2 < from.length; i += 3) {
      if (height(from[i]) + height(from[i + 1]) + height(from[i + 2]) < knee * 3 === low) out.push(from[i], from[i + 1], from[i + 2])
    }
  }
  take(far, false)
  take(near, true)
  return Uint32Array.from(out)
}

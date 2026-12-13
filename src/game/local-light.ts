// Local light colour (look plan Step 9.2). Pure, no Three.js.
//
// The fill light picks up the place the camera is in: warmer inside and round the Fire city (braziers,
// lava gutters), cooler round the Water city (its lagoon and ice), plain elsewhere. It only multiplies the
// hemisphere light's two colours each frame, so it costs nothing and never rebuilds a shader (phones;
// CLAUDE.md "Phone speed"). Picked over blending two prefiltered sky maps: same idea, no second map, no
// per-material shader change.

export type RGB = [number, number, number]

export const LOCAL_LIGHT = {
  /** colour multiplier on the sky fill / ground bounce at the heart of each city */
  fire: { sky: [1.06, 0.97, 0.9] as RGB, ground: [1.25, 0.95, 0.75] as RGB },
  water: { sky: [0.95, 1.0, 1.08] as RGB, ground: [0.9, 1.0, 1.15] as RGB },
  /** full strength within `inner` m of a city's centre, none past `outer` */
  inner: 40,
  outer: 85,
}

export interface CitySpot {
  el: string
  x: number
  z: number
}

/** How much a city's own light reaches a point (0..1, smooth). */
export function cityWeight(x: number, z: number, c: CitySpot): number {
  const d = Math.hypot(x - c.x, z - c.z)
  const t = Math.min(1, Math.max(0, (LOCAL_LIGHT.outer - d) / (LOCAL_LIGHT.outer - LOCAL_LIGHT.inner)))
  return t * t * (3 - 2 * t)
}

/** Sky fill and ground bounce multipliers at (x, z). `out` is reused: { sky, ground }. */
export function localTint(x: number, z: number, cities: readonly CitySpot[], out = { sky: [1, 1, 1] as RGB, ground: [1, 1, 1] as RGB }) {
  out.sky[0] = out.sky[1] = out.sky[2] = 1
  out.ground[0] = out.ground[1] = out.ground[2] = 1
  for (const c of cities) {
    const look = c.el === 'fire' ? LOCAL_LIGHT.fire : c.el === 'water' ? LOCAL_LIGHT.water : null
    if (!look) continue
    const w = cityWeight(x, z, c)
    if (w <= 0) continue
    for (let i = 0; i < 3; i++) {
      out.sky[i] *= 1 + (look.sky[i] - 1) * w
      out.ground[i] *= 1 + (look.ground[i] - 1) * w
    }
  }
  return out
}

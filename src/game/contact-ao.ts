// Contact shading on the ground (Tim, 13 Dec: "work out the finer details"), pure. Where a wall, a tree trunk, a rock
// or a house meets the ground, real ground darkens in a soft band (less sky reaches it). The ground shader used to
// show a hard line there. Here every collider circle splats a soft dark ring into one small single-channel map over
// the whole field (the strongest wins, never added up, so a wall's overlapping circles stay even); `nature.ts`'s
// ground shader darkens by it. Built once a world, after its colliders are known (`world.ts`).

export const CONTACT_AO = {
  /** metres a texel: the map is at most `maxSize` texels across, so a big map is coarser */
  metres: 0.5,
  maxSize: { touch: 1024, desktop: 2048 },
  /** the band past a circle's edge (m): `band` plus `grow` of its radius */
  band: 0.9,
  grow: 0.22,
  /** how dark right at the edge (0..1) and inside */
  edge: 0.62,
  /** circles bigger than this are field edges and cliffs, not things standing on the ground */
  maxR: 9,
  /** circles smaller than this are posts and stakes: a lighter ring */
  small: 0.5,
  smallK: 0.6,
}

export interface AoCircle {
  x: number
  z: number
  r: number
}

/** Texels across for a field of half-size `half` (m). */
export function aoSize(half: number, touch: boolean): number {
  const cap = touch ? CONTACT_AO.maxSize.touch : CONTACT_AO.maxSize.desktop
  const want = Math.ceil((half * 2) / CONTACT_AO.metres)
  let s = 64
  while (s < want && s < cap) s *= 2
  return s
}

/** How dark one circle makes a point `d` metres from its middle (0..1). */
export function aoAt(d: number, r: number): number {
  if (r > CONTACT_AO.maxR) return 0
  const band = CONTACT_AO.band + r * CONTACT_AO.grow
  const k = r < CONTACT_AO.small ? CONTACT_AO.smallK : 1
  if (d <= r) return CONTACT_AO.edge * k
  const t = (d - r) / band
  if (t >= 1) return 0
  // a soft falloff: darkest at the foot, easing out
  const f = 1 - t
  return CONTACT_AO.edge * k * f * f * (3 - 2 * f)
}

/** The map: `size` x `size` bytes (0 = open ground, 255 = fully shaded), row by row from -half to +half on z, x across. */
export function contactMap(circles: readonly AoCircle[], half: number, size: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size * size)
  const px = size / (half * 2)
  for (const c of circles) {
    if (!(c.r > 0) || c.r > CONTACT_AO.maxR) continue
    const reach = c.r + CONTACT_AO.band + c.r * CONTACT_AO.grow
    const x0 = Math.max(0, Math.floor((c.x - reach + half) * px))
    const x1 = Math.min(size - 1, Math.ceil((c.x + reach + half) * px))
    const z0 = Math.max(0, Math.floor((c.z - reach + half) * px))
    const z1 = Math.min(size - 1, Math.ceil((c.z + reach + half) * px))
    for (let iz = z0; iz <= z1; iz++) {
      const wz = (iz + 0.5) / px - half
      for (let ix = x0; ix <= x1; ix++) {
        const wx = (ix + 0.5) / px - half
        const v = Math.round(aoAt(Math.hypot(wx - c.x, wz - c.z), c.r) * 255)
        const i = iz * size + ix
        if (v > out[i]) out[i] = v
      }
    }
  }
  return out
}

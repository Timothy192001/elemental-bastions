import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { zoneOf, type BaseLayout } from '../../bases/layout/index.ts'

export const styles = {
  flame: { cloth: 0xbb4127, roof: 0x532b32, wall: 0xb6724c, tiers: 4, pitch: 2.3, crown: 'lantern' },
  tide: { cloth: 0x318eaf, roof: 0x225379, wall: 0xb2ced3, tiers: 3, pitch: 3.2, crown: 'gable' },
  stone: { cloth: 0x557148, roof: 0x424a39, wall: 0xb4966b, tiers: 3, pitch: 0.8, crown: 'standard' },
  gale: { cloth: 0xe29838, roof: 0x467874, wall: 0xe3cfaa, tiers: 5, pitch: 1.7, crown: 'spire' },
} as const

export function skyline(faction: FactionId, seed: number) {
  const rng = makeRng(seed ^ 0x7352)
  const style = styles[faction]
  const towers = []
  // Beyond the outer wards, with an uninterrupted gap behind each gate.
  for (const sign of [-1, 1]) {
    for (const along of [-59, -26, 28, 65]) {
      const side = Math.abs(along) > 40
      const x = side ? sign * (102 + rng() * 8) : along + rng() * 5
      const z = side ? along + rng() * 7 : sign * (118 + rng() * 6)
      const width = (faction === 'stone' ? 13 : faction === 'gale' ? 7 : 10) + rng() * 2
      towers.push({ x, z, width, height: 20 + rng() * 13, style })
    }
  }
  return towers
}

export function corners(layout: BaseLayout) {
  const market = zoneOf(layout, 'marketplace').centre
  const training = zoneOf(layout, 'training-ground')
  const yard = training.centre
  const m = Math.sign(market.x), t = Math.sign(yard.x)
  const stalls = layout.solids.filter(s => s.id.startsWith('stall-')).map(s => ({
    x: (s.area[0].x + s.area[2].x) / 2, z: (s.area[0].z + s.area[2].z) / 2,
  }))
  return { m, t, stalls, marketZ: market.z, yardZ: yard.z, rackZ: training.bounds.maxZ - 1.1 }
}

export type Corners = ReturnType<typeof corners>
export function pose() {
  return { x: 0, z: 0, yaw: 0, speed: 0, look: 0, step: -1, elapsed: 0 }
}

export const duration = 0.62
export const phase = (i: number) => i === 3 ? 1.13 : 0

/** One visitor walking the stall fronts, one sentry and two recruits at the outer targets. */
export function schedule(c: Corners, i: number, time: number, p: ReturnType<typeof pose>) {
  p.speed = p.elapsed = 0
  p.step = -1
  p.look = 0
  if (i === 0) {
    const a = time * Math.PI / 10
    p.x = c.m * (22 + 2.35 * Math.cos(a))
    p.z = c.marketZ + 5 * Math.sin(a)
    const dx = -c.m * 2.35 * Math.sin(a), dz = 5 * Math.cos(a)
    p.yaw = Math.atan2(dx, dz)
    p.speed = Math.sqrt(dx * dx + dz * dz) * Math.PI / 10
  } else if (i === 1) {
    p.x = c.m * 26.3
    p.z = c.marketZ + 7
    p.yaw = -c.m * 1.95
    p.look = 0.48 * Math.sin(time * Math.PI / 4)
  } else {
    const beat = (time + phase(i)) % 3.6
    p.elapsed = beat % 0.9
    if (beat < 1.8 && p.elapsed < duration) p.step = Math.floor(beat / 0.9)
    p.x = c.t * 28.95
    p.z = c.yardZ + (i === 2 ? -5 : 5)
    p.yaw = c.t * Math.PI / 2
  }
}

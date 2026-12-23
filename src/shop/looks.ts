// How the shop's items look on a fighter: colours on the materials the body has, and trails out of the game's own
// particle pools. No new material, no new shader and no new draw call, so nothing is compiled in the middle of a match.

import type * as THREE from 'three'
import type { Captain } from '../game/captain.ts'
import type { FxBus } from '../game/fx.ts'
import type { Dye, TrailKind } from './catalog.ts'

type Rgb = [number, number, number]

const PARTS: readonly [RegExp, keyof Dye][] = [[/^coat/, 'coat'], [/^under/, 'under'], [/^wrap/, 'wrap'], [/^metal/, 'metal'], [/^(armour|guard)/, 'plate']]

/** Dye a body (the later dye wins where two colour the same part); null or nothing: its own colours again. */
export function dyeBody(cap: Captain, dyes: readonly (Dye | undefined)[]): void {
  const dye = Object.assign({}, ...dyes) as Dye
  const seen = new Set<THREE.Material>()
  for (const { mesh } of cap.lod.parts()) {
    const m = mesh.material as THREE.MeshStandardMaterial
    if (seen.has(m) || !m.color) continue
    seen.add(m)
    const part = PARTS.find(([name]) => name.test(m.name))?.[1]
    if (!part) continue
    // (armour over it and water in it darken the cloth by a factor: gear.ts, game.ts soakLook)
    const k = ((m.userData.gearK as number | undefined) ?? 1) * ((m.userData.soakK as number | undefined) ?? 1)
    const base = (m.userData.shopBase ??= [m.color.r / k, m.color.g / k, m.color.b / k]) as Rgb
    const hex = dye[part]
    if (hex === undefined) m.color.setRGB(base[0] * k, base[1] * k, base[2] * k)
    else m.color.setHex(hex).multiplyScalar(k)
  }
}

export interface TrailAt {
  x: number
  /** the height of the feet */
  y: number
  z: number
  ground: number
  /** m/s over the ground */
  vx: number
  vz: number
}

/** particles a second at a full run */
export const TRAIL_RATE: Record<TrailKind, number> = { embers: 20, flames: 26, drops: 22, frost: 24, gravel: 16, dust: 12, leaves: 9, streamers: 18 }

/** One particle of a trail behind somebody running. `glow`: the pool that adds light; `solid`: the one that covers. */
export function trailBit(kind: TrailKind, glow: FxBus, solid: FxBus, at: TrailAt): void {
  const r = (n: number): number => (Math.random() - 0.5) * n
  const { ground } = at
  const x = at.x + r(0.4), z = at.z + r(0.4), y = at.y + 0.08 + Math.random() * 0.2
  // (it is left behind, with a little of the runner's way in it)
  const vx = at.vx * 0.12 + r(0.6), vz = at.vz * 0.12 + r(0.6)
  if (kind === 'embers') glow.swirl('ember', x, y, z, x + r(0.5), z + r(0.5), r(5), 0.1, 0.7 + Math.random() * 0.6, 1.1 + Math.random() * 0.6, 5 + Math.random() * 4)
  else if (kind === 'flames') glow.flame(x, y, z, vx, 0.6 + Math.random() * 0.5, vz, 0.4 + Math.random() * 0.25, 11 + Math.random() * 7)
  else if (kind === 'drops') glow.droplet(x, y, z, vx + r(1.2), 1.4 + Math.random() * 1.4, vz + r(1.2), ground, 4 + Math.random() * 4, 1.4)
  else if (kind === 'frost') glow.glint(x, y + Math.random() * 0.5, z, vx * 0.3, 0.15, vz * 0.3, 0.8 + Math.random() * 0.8, 8 + Math.random() * 7)
  else if (kind === 'gravel') solid.grit(x, y, z, vx + r(1.4), 1.3 + Math.random() * 1.4, vz + r(1.4), ground)
  else if (kind === 'dust') solid.dust(x, y, z, vx, 0.25, vz, 1 + Math.random() * 0.6, 20 + Math.random() * 12, 0xd8a850, ground)
  else if (kind === 'leaves') solid.leafFall(x, y + 0.4 + Math.random() * 0.7, z, vx + r(1.5), 0.6, vz + r(1.5), ground, [0xb8481c, 0xd88a2a, 0xc9a24e][Math.floor(Math.random() * 3)])
  else glow.trail('air', x, y + 0.2 + Math.random() * 1.1, z, at.vx * 0.35, 0.1, at.vz * 0.35)
}

/** Drops a trail at an even pace whatever the frame rate. */
export class Trail {
  private owed = 0
  /** `share` 0..1: how fast its wearer goes against a full run */
  step(dt: number, kind: TrailKind, share: number, glow: FxBus, solid: FxBus, at: TrailAt): void {
    this.owed = Math.min(4, this.owed + dt * TRAIL_RATE[kind] * Math.min(1, share))
    for (; this.owed >= 1; this.owed--) trailBit(kind, glow, solid, at)
  }
}

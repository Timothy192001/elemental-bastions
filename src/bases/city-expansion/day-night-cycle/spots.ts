// Where a city's lights stand. Pure: from a base layout (`bases/layout`), the same faction and seed always the same.
import { clamp, makeRng, type FactionId } from '../../core/index.ts'
import { distanceToPolygon, distanceToSegment, type BaseLayout } from '../../layout/index.ts'
import type { LampKind } from './ignite.ts'

export interface LampSpot {
  kind: LampKind
  /** Metres. y is the foot of a brazier or lantern post, the wall plate of a torch, the middle of a window. */
  x: number
  y: number
  z: number
  /** Which way it faces: 0 is +z, a quarter turn +x. For torches and windows, straight out of the wall. */
  yaw: number
  /** Its place on the lamplighters' round, 0 (first) .. 1. Default 0.5. */
  order?: number
  scale?: number
}

export const SPOTS = {
  /** Room kept between a standing light and paths, people, doors and solids. */
  clear: 0.55,
  person: 1.3,
  lanternStep: 7.5,
  torchStep: 9.5,
  torchHeight: 2.7,
  windowStep: 2.7,
  /** Solids lower than this have no windows. */
  building: 4.5,
} as const

/** How wide a standing light is at its foot, for walking rules. */
export const LAMP_RADIUS: Readonly<Record<LampKind, number>> = { brazier: 0.45, lantern: 0.25, torch: 0, window: 0 }

export interface SpotOptions {
  /** false where the city's own buildings bring their windows (see `adoptGlow`). */
  windows?: boolean
}

/** A yard's lights: braziers at the gate, plaza and Citadel, posts along the streets, torches on the walls, windows. */
export function cityLampSpots(layout: BaseLayout, options: SpotOptions = {}): LampSpot[] {
  const rnd = makeRng(Math.imul(layout.seed, 131) + 5)
  const { inner, gateOpening, height } = layout.walls
  const out: LampSpot[] = []
  const add = (kind: LampKind, x: number, y: number, z: number, yaw: number): void => {
    // the round starts at the gate and ends at the Citadel
    const order = clamp((inner.maxZ - z) / (inner.maxZ - inner.minZ), 0, 1)
    out.push({ kind, x, y, z, yaw, order, scale: 0.96 + rnd() * 0.08 })
  }
  const free = (x: number, z: number, r: number): boolean =>
    x > inner.minX + 1 && x < inner.maxX - 1 && z > inner.minZ + 1 && z < inner.maxZ - 1 &&
    layout.paths.every((p) => distanceToSegment(p.start, p.end, x, z) > p.width / 2 + r) &&
    layout.solids.every((s) => distanceToPolygon(s.area, x, z) > r + SPOTS.clear) &&
    [...layout.npcs, ...layout.interactions, layout.spawn].every((p) => Math.hypot(p.x - x, p.z - z) > r + SPOTS.person) &&
    out.every((s) => LAMP_RADIUS[s.kind] === 0 || Math.hypot(s.x - x, s.z - z) > 2.4)
  const stand = (kind: LampKind, x: number, z: number, yaw: number): void => {
    if (free(x, z, LAMP_RADIUS[kind])) add(kind, x, 0, z, yaw)
  }

  for (const side of [-1, 1]) {
    stand('brazier', side * 6.6, 31, Math.PI)
    stand('brazier', side * 5.6, -24.6, 0)
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8 + 1 / 16) * Math.PI * 2
    if (i % 2 === 0) stand('brazier', Math.sin(a) * 7.4, 2 + Math.cos(a) * 7.4, a + Math.PI)
  }
  for (const p of layout.paths) {
    const len = Math.hypot(p.end.x - p.start.x, p.end.z - p.start.z)
    const [ux, uz] = [(p.end.x - p.start.x) / len, (p.end.z - p.start.z) / len]
    let side = rnd() < 0.5 ? -1 : 1
    for (let d = 5; d < len - 1; d += SPOTS.lanternStep, side = -side) {
      const at = d + (rnd() - 0.5) * 0.8
      const off = (p.width / 2 + 0.7) * side
      // the arm reaches over the path
      stand('lantern', p.start.x + ux * at + uz * off, p.start.z + uz * at - ux * off, Math.atan2(-uz * side, ux * side))
    }
  }

  const w = inner.maxX - inner.minX
  const d = inner.maxZ - inner.minZ
  const runs: [number, number, number, number, number][] = [
    [inner.minX, inner.minZ, 1, 0, w],
    [inner.maxX, inner.minZ, 0, 1, d],
    [inner.maxX, inner.maxZ, -1, 0, w],
    [inner.minX, inner.maxZ, 0, -1, d],
  ]
  const torchY = Math.min(SPOTS.torchHeight, height * 0.5)
  for (const [x0, z0, ux, uz, len] of runs) {
    const n = Math.floor(len / SPOTS.torchStep)
    for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) / n) * len + (rnd() - 0.5) * 1.2
      const [x, z] = [x0 + ux * at, z0 + uz * at]
      if (z > gateOpening.minZ - 0.1 && x > gateOpening.minX - 1.2 && x < gateOpening.maxX + 1.2) continue
      add('torch', x, torchY, z, Math.atan2(-uz, ux))
    }
  }

  for (const s of layout.solids) {
    if (s.height < SPOTS.building) continue
    const door = layout.interactions.find((p) => p.kind === 'door' && p.zone === s.zone)
    s.area.forEach((a, i) => {
      const b = s.area[(i + 1) % s.area.length]
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const [ux, uz] = [(b.x - a.x) / len, (b.z - a.z) / len]
      const [nx, nz] = [uz, -ux]
      const yaw = Math.atan2(nx, nz)
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      const front = !!door && (door.x - mid.x) * nx + (door.z - mid.z) * nz > 0
      if (front) for (const k of [-1.7, 1.7]) add('torch', mid.x + ux * k, 2.3, mid.z + uz * k, yaw)
      if (options.windows === false) return
      const n = Math.floor((len - 0.6) / SPOTS.windowStep)
      for (let y = s.height > 6 ? 5 : 3.4; y < s.height - 1.1; y += 3.4)
        for (let k = 0; k < n; k++) {
          const at = ((k + 0.5) / n - 0.5) * (len - 0.6)
          add('window', mid.x + ux * at, y, mid.z + uz * at, yaw)
        }
    })
  }
  return out
}

/** The seed of lamp `i`: its waver, its place in line and a window's bedtime come from this alone. */
export const lampSeed = (faction: FactionId, seed: number, i: number): number => Math.imul(seed + 1, 73856093) ^ Math.imul(i + 1, 19349663) ^ faction.charCodeAt(0)

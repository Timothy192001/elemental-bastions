// The parts that can fall: each wall part, gate and tower as it stands, and what is left of it.
import * as THREE from 'three'
import { createFrontWarGate, type WarGateModule } from '../../../city-details/walls-gates-towers/index.ts'
import { FORT, flankRadius } from '../assemble.ts'
import type { Destructible, EnemyFortress } from '../types.ts'
import { Site, seedOf, type Model } from './site.ts'

/** The name of what is left of a part. */
export const ruin = (id: string): string => `${id}!`
export const chunkOf = (p: Destructible): string => (p.ring === 'inner' ? 'inner' : p.outZ > 0 ? 'front' : 'back')

/** Where a wall part really begins and ends: beside a gate it starts behind the gatehouse's round tower. */
function seen(fort: EnemyFortress, p: Destructible): { from: number; to: number; along: 'x' | 'z' } {
  if (!p.outZ) return { from: p.box.minZ, to: p.box.maxZ, along: 'z' }
  let { minX: from, maxX: to } = p.box
  if (p.outZ > 0) {
    const gate = fort.gates.find((g) => g.ring === p.ring)!
    const edge = gate.box.maxX + flankRadius(gate.box.maxZ - gate.box.minZ) * 2 - 0.3
    if (Math.abs(from - gate.box.maxX) < 0.01) from = edge
    if (Math.abs(to - gate.box.minX) < 0.01) to = -edge
  }
  return { from, to, along: 'x' }
}

export function buildWall(model: Model, p: Destructible): void {
  const { fort } = model
  const seed = seedOf(fort.id + p.id)
  const yaw = Math.atan2(p.outX, p.outZ)
  const thick = p.outZ ? p.box.maxZ - p.box.minZ : p.box.maxX - p.box.minX
  const { from, to, along } = seen(fort, p)
  const place = (at: number): [number, number] => (along === 'x' ? [at, p.z] : [p.x, at])

  const whole = new Site(model, p.id, chunkOf(p), p.id)
  const [x, z] = place((from + to) / 2)
  whole.wall(x, p.y, z, yaw, to - from, p.height, thick, seed)
  whole.done()

  // Two stubs and a low heap a squad can climb over.
  const left = new Site(model, ruin(p.id), chunkOf(p), ruin(p.id))
  const gap = p.gap!
  const [g0, g1] = along === 'x' ? [gap.minX, gap.maxX] : [gap.minZ, gap.maxZ]
  const low = Math.max(4, p.height * 0.62)
  for (const [a, b, end] of [[from, Math.max(from, g0), from], [Math.min(to, g1), to, to]] as const) {
    if (b - a < 0.6) continue
    const long = Math.max(2, b - a)
    const mid = end === from ? b - long / 2 : a + long / 2
    const [sx, sz] = place(mid)
    left.wall(sx, p.y, sz, yaw, long, Math.max(4, low * (0.86 + left.rnd() * 0.14)), thick, seed + 1, 'scuffed', false)
  }
  const mid = (Math.max(g0, from) + Math.min(g1, to)) / 2
  const [rx, rz] = place(mid)
  const wide = Math.min(g1, to) - Math.max(g0, from)
  const [w, d] = along === 'x' ? [wide, thick + 3.4] : [thick + 3.4, wide]
  left.on('masonry').rubble(rx, p.y, rz, w * 0.96, d, 46, 0.5, left.rnd)
  left.heap(rx + p.outX * 2.6, p.y, rz + p.outZ * 2.6, w * 1.2, d * 0.7, 16, 0.95)
  left.done()
}

export interface MovingGate {
  module: WarGateModule
  /** The leaves and the grille, out of the merged picture because they move. */
  leaves: THREE.Object3D[]
  root: THREE.Group
}

export function buildGate(model: Model, p: Destructible, group: THREE.Group): MovingGate {
  const thick = p.box.maxZ - p.box.minZ
  const site = new Site(model, p.id, chunkOf(p))
  const module = createFrontWarGate({
    ...site.common(seedOf(model.fort.id + p.id)), gateWidth: p.box.maxX - p.box.minX, height: p.height, thickness: thick,
  })
  const leaves = module.group.children.filter((c) => (c as THREE.Group).isGroup)
  site.module(module, p.x, p.y, p.z, 0, { skip: leaves })
  const root = new THREE.Group()
  root.name = p.id
  root.position.set(p.x, p.y, p.z)
  root.add(...leaves)
  group.add(root)

  // Down: splintered leaves on the ground, clear of the middle of the way.
  const left = new Site(model, ruin(p.id), chunkOf(p), ruin(p.id))
  const half = (p.box.maxX - p.box.minX) / 2
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1
    const px = side * half * (0.45 + left.rnd() * 0.5)
    const pz = p.z + (left.rnd() - 0.62) * 6
    left.on(i % 5 ? 'timber' : 'iron').box(px, p.y + left.rnd() * 0.14, pz, 0.24 + left.rnd() * 0.2, 0.12, 1.2 + left.rnd() * 2, { yaw: left.rnd() * 3 })
  }
  left.heap(0, p.y, p.z + 1, half * 1.9, 4, 14, 0.4)
  left.done()
  return { module, leaves, root }
}

export function buildTower(model: Model, p: Destructible): void {
  const { fort } = model
  const s = [...fort.spec.outer.towers, ...fort.spec.inner.towers].find((t) => t.id === p.id)!
  const seed = seedOf(fort.id + p.id)
  // doors and banners look at the wall's own axes, never at an angle
  const yaw = p.outZ < 0 ? Math.PI : p.outZ > 0 ? 0 : Math.atan2(p.outX, 0)
  const whole = new Site(model, p.id, chunkOf(p), p.id)
  whole.tower(p.x, p.y, p.z, yaw, { radius: s.radius, height: s.height, crown: s.crown, seed })
  whole.done()
  const left = new Site(model, ruin(p.id), chunkOf(p), ruin(p.id))
  // a torn ring of wall, highest at the back, with the rest of the tower lying in it
  const n = 14
  const r = s.radius - 0.35
  const back = Math.atan2(-p.outX, -p.outZ)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const h = FORT.stump * (0.42 + 0.34 * (0.5 + 0.5 * Math.cos(a - back)) + 0.24 * left.rnd())
    const [x, z] = [p.x + Math.sin(a) * r, p.z + Math.cos(a) * r]
    const wide = 2 * (r + 0.55) * Math.tan(Math.PI / n)
    left.on('masonry').box(x, p.y, z, wide, h, 1.1, { yaw: a, foot: 0.65 })
    left.on('masonry').box(x, p.y + h - 0.02, z, wide * (0.35 + left.rnd() * 0.4), 0.3 + left.rnd() * 0.5, 0.8, { yaw: a + (left.rnd() - 0.5) * 0.2, foot: 0.9 })
    left.on('dressed').box(p.x + Math.sin(a) * (r + 0.08), p.y, p.z + Math.cos(a) * (r + 0.08), wide * 1.02, 0.9, 1.25, { yaw: a, foot: 0.7 })
  }
  left.on('masonry').post(p.x, p.y, p.z, 9, [[r, 0], [r * 0.9, 1.3], [r * 0.3, 2]], { foot: 0.45 })
  left.on('masonry').rubble(p.x, p.y + 1.5, p.z, r * 1.3, r * 1.3, 18, 0.8, left.rnd)
  for (let i = 0; i < 5; i++) left.on('timber').box(p.x + (left.rnd() - 0.5) * r, p.y + 1.4, p.z + (left.rnd() - 0.5) * r, 0.24, 0.24, 1.6 + left.rnd() * 1.6, { yaw: left.rnd() * 6 })
  left.on('masonry').rubble(p.x + p.outX * s.radius, p.y, p.z + p.outZ * s.radius, s.radius * 3, s.radius * 2.4, 22, 0.7, left.rnd)
  left.done()
}

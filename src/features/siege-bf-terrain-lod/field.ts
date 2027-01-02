import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import type { SiegeMatch, Stage3Host } from '../../bases/integration/stage3/index.ts'
import type { Tier } from '../../bases/integration/stage3/siege-world.ts'
import { axis, neighbours, plan, type Plan, type Row } from './plan.ts'
import { finish, paint } from './soil.ts'
import { rings, TREES } from './rings.ts'

export type { Row }
type Host = Pick<Stage3Host, 'scene' | 'surfaceAt'>
type Match = Pick<SiegeMatch, 'ground' | 'o'>

// Stones, splintered timber and flattened clumps of straw, one static batch.
// Draw the larger fragments first so a tier drop can trim the fine litter.
function litter(p: Plan, ground: Host['surfaceAt'], tier: Tier) {
  const rng = makeRng(p.seed + 45)
  const pos: number[] = [], col: number[] = [], idx: number[] = []
  const tint = new THREE.Color()
  function vert(x: number, y: number, z: number, shade: number) {
    pos.push(x, y, z)
    col.push(tint.r * shade, tint.g * shade, tint.b * shade)
  }
  const stone = [0, 1, 2].map(i => neighbours.boulder?.(p.seed + i, 0) ?? new THREE.IcosahedronGeometry(1))
  const wood = new THREE.CylinderGeometry(0.032, 0.063, 1, 5).rotateX(Math.PI / 2)
  const tips = wood.getAttribute('position')
  for (let i = 0; i < tips.count; i++) if (tips.getZ(i) > 0) {
    tips.setZ(i, 0.45 + tips.getX(i) * 4.5 + tips.getY(i) * 2)
  }
  for (const c of p.chips) {
    const shape = c.wood ? wood : stone[Math.floor(rng() * stone.length)]
    const v = shape.getAttribute('position'), base = pos.length / 3
    const sin = Math.sin(c.angle), cos = Math.cos(c.angle)
    const height = c.size * (0.29 + rng() * 0.41)
    const colour = c.wood ? 0x835033 : rng() < 0.57 ? 0x655d51 : 0x948879
    for (let i = 0; i < v.count; i++) {
      const a = v.getX(i) * (c.wood ? 1 : c.size), b = v.getZ(i) * c.size
      const x = c.x + cos * a + sin * b, z = c.z + cos * b - sin * a
      const y = c.wood ? v.getY(i) + 0.052 : v.getY(i) * height
      tint.setHex(c.wood && b > 0.32 * c.size ? 0xce9c60 : colour)
      vert(x, ground(x, z) + y, z, 0.48 + Math.min(0.68, Math.max(0, y * 7)) + rng() * 0.12)
    }
    if (shape.index) for (const i of shape.index.array) idx.push(base + i)
    else for (let i = 0; i < v.count; i++) idx.push(base + i)
  }
  for (const shape of [...stone, wood]) shape.dispose()
  const fragments = idx.length
  const tufts = { low: 420, medium: 930, high: 1450 }
  const lanes = Object.values(p.field.lanes)
  for (let i = 0; i < tufts[tier]; i++) {
    const lane = lanes[i % 3]
    const z = p.field.camp.maxZ + rng() * (p.field.wall.faceZ - p.field.camp.maxZ)
    const x = axis(p.field, lane, z) + (rng() < 0.5 ? 1 : -1) * (2.3 + rng() * 3.6)
    tint.setHex(rng() < 0.5 ? 0xb49a56 : 0x86873b)
    for (let j = 0; j < 7; j++) {
      const a = x + rng() * 0.56 - 0.28, b = z + rng() * 0.46 - 0.23
      const y = ground(a, b) - 0.014
      const k = pos.length / 3
      const angle = rng() * 6.28
      const dx = Math.cos(angle) * 0.045, dz = Math.sin(angle) * 0.045
      vert(a - dx, y, b - dz, 0.34)
      vert(a + dx, y, b + dz, 0.45)
      vert(a + 3 * dz, y + 0.06 + rng() * 0.19, b - 3 * dx + 0.12, 1.42)
      idx.push(k, k + 1, k + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.94, vertexColors: true, side: THREE.DoubleSide }))
  mesh.name = 'Road debris'
  mesh.receiveShadow = true
  return { mesh, fragments, tufts }
}

export class Landscape {
  readonly group = new THREE.Group()
  readonly horizon: ReturnType<typeof rings>
  readonly detail: ReturnType<typeof litter>
  private readonly mask?: THREE.DataTexture
  private readonly restore?: () => void

  constructor(root: THREE.Group, h: Host, m: Match, rows: Row[], tier: Tier) {
    const p = plan(m.ground.field, m.o.seed, rows)
    this.horizon = rings(p.seed, h.surfaceAt, tier)
    this.detail = litter(p, h.surfaceAt, tier)
    this.group.name = 'Siege landscape'
    this.group.add(this.horizon.hills, this.horizon.trees, this.detail.mesh)
    const ground = h.scene.getObjectByName('ground')?.children[0]
    const road = root.children.find(o => o instanceof THREE.Mesh && o.renderOrder === 1
      && o.material instanceof THREE.MeshStandardMaterial && o.material.transparent
      && o.material.polygonOffset && o.geometry.getAttribute('color')?.itemSize === 4)
    if (ground instanceof THREE.Mesh && ground.material instanceof THREE.MeshStandardMaterial
        && ground.material.customProgramCacheKey().startsWith('eb-ground') && road instanceof THREE.Mesh) {
      const n = tier === 'low' ? 768 : 1024
      this.mask = new THREE.DataTexture(paint(p, n), n, n)
      this.mask.generateMipmaps = true
      this.mask.magFilter = THREE.LinearFilter
      this.mask.minFilter = THREE.LinearMipmapLinearFilter
      this.mask.anisotropy = tier === 'low' ? 2 : 4
      this.mask.needsUpdate = true
      this.restore = finish(ground.material, this.mask, road)
    }
    root.add(this.group)
  }

  setTier(tier: Tier): void {
    const trees = this.horizon.trees
    trees.count = Math.min(trees.instanceMatrix.count, TREES[tier])
    const d = this.detail
    d.mesh.geometry.setDrawRange(0, d.fragments + d.tufts[tier] * 21)
  }

  dispose(): void {
    this.group.removeFromParent()
    this.restore?.()
    this.mask?.dispose()
    this.horizon.trees.dispose()
    for (const mesh of [this.horizon.hills, this.horizon.trees, this.detail.mesh]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}

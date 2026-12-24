// The Tide city kit: node --experimental-strip-types src/bases/city-factions/tide/tide.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { isWalkable, starterBaseLayout } from '../../layout/index.ts'
import { HOLDER_PALETTES, TIDE_MODULES, TIDE_TIERS, buildTideCitySkin, type TideCitySkin, type TideTier } from './index.ts'
import { resolveTheme } from './config.ts'
import { block, crystal, hexa, icicle, metricUvs, slab, type P3 } from './geo.ts'
import { slotForName } from './materials.ts'
import { CANAL, planTideCity } from './plan.ts'
import { mapUsers, paintSurface, type SurfaceId } from './textures.ts'

const TIERS: TideTier[] = [1, 2, 3, 4, 5]

// ---- Settings ----
{
  const t = resolveTheme({ seed: 3.7, tier: 9 as TideTier, variations: { frost: 7, mist: NaN, flow: -2, modules: { mist: false } as never } })
  assert.equal(t.seed, 3)
  assert.equal(t.tier, 5)
  assert.equal(t.frost, 1)
  assert.ok(t.mist > 0, 'nonsense falls back')
  assert.equal(t.flow, 0)
  assert.equal(t.faction, 'tide')
  assert.equal(resolveTheme({ seed: 1, tier: 2, variations: { modules: { houses: false } } }).modules.houses, false)
  const flame = resolveTheme({ seed: 1, tier: 1, faction: 'flame', variations: { palette: { cloth: 0x123456 } } })
  assert.equal(flame.palette.flameEdge, HOLDER_PALETTES.flame.flameEdge, "the holder's flames")
  assert.equal(flame.palette.cloth, 0x123456, 'a variation wins over the holder')
}

// ---- The plan: on the base's own ground, never in anybody's way ----
for (const tier of TIERS) {
  for (let seed = 0; seed < 12; seed++) {
    const theme = resolveTheme({ seed, tier, quality: 'phone' })
    const plan = planTideCity(theme)
    const at = `tier ${tier} seed ${seed}`
    assert.deepEqual(plan, planTideCity(theme), `${at}: repeatable`)
    assert.deepEqual(plan.layout, starterBaseLayout('tide', seed), `${at}: the base's own plan`)
    assert.equal(plan.houses.length, TIDE_TIERS[tier].houses, at)
    const { inner } = plan.layout.walls
    const rects = [
      ...plan.houses.map((h) => ({ id: 'house', x: h.x, z: h.z, w: h.width / 2 + 0.3, d: h.depth / 2 + 0.3 })),
      ...plan.canals.map(({ id, rect: r }) => ({
        id,
        x: (r.minX + r.maxX) / 2,
        z: (r.minZ + r.maxZ) / 2,
        w: (r.maxX - r.minX) / 2 + (id.startsWith('avenue') ? CANAL.bank : 0),
        d: (r.maxZ - r.minZ) / 2 + CANAL.bank,
      })),
    ]
    for (const r of rects) {
      assert.ok(r.x - r.w > inner.minX - 1 && r.x + r.w < inner.maxX + 1 && r.z - r.d > inner.minZ && r.z + r.d < inner.maxZ, `${at}: ${r.id} inside the walls`)
      for (let u = -1; u <= 1.001; u += 0.1) {
        for (let v = -1; v <= 1.001; v += 0.1) {
          assert.ok(!isWalkable(plan.layout, r.x + u * r.w, r.z + v * r.d, 0), `${at}: ${r.id} on walkable ground at ${r.x + u * r.w}, ${r.z + v * r.d}`)
        }
      }
    }
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const [a, b] = [rects[i], rects[j]]
        if (a.id !== 'house' && b.id !== 'house') continue // canals join each other
        assert.ok(Math.abs(a.x - b.x) > a.w + b.w || Math.abs(a.z - b.z) > a.d + b.d, `${at}: ${a.id} and ${b.id} overlap`)
      }
    }
    for (const s of [...plan.clusters, ...plan.braziers]) assert.ok(!isWalkable(plan.layout, s.x, s.z, 0), `${at}: nothing stands in the way`)
    assert.ok(plan.braziers.length >= 6, `${at}: ${plan.braziers.length} braziers`)
    assert.ok(plan.clusters.length >= TIDE_TIERS[tier].clusters * 0.7, `${at}: ${plan.clusters.length} clusters`)
  }
}
assert.notEqual(JSON.stringify(planTideCity(resolveTheme({ seed: 1, tier: 3 })).houses), JSON.stringify(planTideCity(resolveTheme({ seed: 2, tier: 3 })).houses), 'seeds differ')

// ---- Shapes: closed, facing outward, textured at true size ----
const signedVolume = (g: THREE.BufferGeometry): number => {
  const p = g.getAttribute('position')
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let v = 0
  for (let i = 0; i < p.count; i += 3) {
    v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6
  }
  return v
}
const close = (a: number, b: number, e: number, what: string): void => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} against ${b}`)
close(signedVolume(slab(2, 3, 4)), 24, 1e-4, 'slab')
const b = signedVolume(block(2, 3, 4, 0.1))
assert.ok(b > 23 && b < 24, `a worn block loses only its edges: ${b}`)
assert.ok(signedVolume(crystal(() => 0.4)) > 0.03, 'crystal faces out')
assert.ok(signedVolume(icicle(true)) > 0 && signedVolume(icicle(false)) > 0, 'icicle faces out')
const wedge: P3[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0]]
close(signedVolume(hexa(wedge, wedge.map((p) => [p[0], p[1], 2] as const))), 1, 1e-6, 'wedge')
{
  const g = slab(3, 2, 1)
  metricUvs(g, 2)
  const p = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i += 3) {
    const d = Math.hypot(p.getX(i) - p.getX(i + 1), p.getY(i) - p.getY(i + 1), p.getZ(i) - p.getZ(i + 1))
    const t = Math.hypot(uv.getX(i) - uv.getX(i + 1), uv.getY(i) - uv.getY(i + 1))
    close(t, d / 2, 1e-5, 'texture at true size')
  }
}

// ---- Surfaces: tileable, not flat, physically sensible ----
for (const id of ['stone', 'slate', 'paving', 'timber', 'snow', 'ice', 'water'] as SurfaceId[]) {
  const n = 128
  const s = paintSurface(id, n)
  let lo = 255
  let hi = 0
  let tilt = 0
  let seam = 0
  let inner = 0
  for (let y = 0; y < n; y++) {
    seam += Math.abs(s.colour[(y * n + n - 1) * 4 + 3] - s.colour[y * n * 4 + 3])
    inner += Math.abs(s.colour[(y * n + 64) * 4 + 3] - s.colour[(y * n + 63) * 4 + 3])
    for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4
      lo = Math.min(lo, s.orm[o + 1])
      hi = Math.max(hi, s.orm[o + 1])
      tilt += Math.abs(s.normal[o] - 128)
      assert.ok(s.normal[o + 2] >= 128, `${id}: normals face out`)
    }
  }
  assert.ok(tilt / (n * n) > 0.5, `${id}: has relief`)
  assert.ok(seam < inner * 4 + n * 24, `${id}: no seam (${seam} against ${inner})`)
  if (id !== 'water') assert.ok(hi - lo > 25, `${id}: roughness varies (${lo}-${hi})`)
  if (id === 'ice') assert.ok(lo < 60 && hi > 90, 'ice is clear in places and frosted in others')
}

// ---- The whole city ----
const fingerprint = (c: TideCitySkin): string => {
  const out: string[] = []
  c.group.traverse((o) => {
    const m = o as THREE.InstancedMesh
    if (!m.geometry) return
    const p = m.geometry.getAttribute('position').array
    let sum = 0
    for (let i = 0; i < p.length; i++) sum += p[i] * ((i % 13) + 1)
    if (m.isInstancedMesh) for (const v of m.instanceMatrix.array) sum += v
    out.push(`${o.parent?.name}/${o.name}:${p.length}:${sum.toFixed(3)}`)
  })
  return out.join('|')
}
const one = buildTideCitySkin({ seed: 5, tier: 5, quality: 'phone' })
const two = buildTideCitySkin({ seed: 5, tier: 5, quality: 'phone' })
const other = buildTideCitySkin({ seed: 6, tier: 5, quality: 'phone' })
assert.equal(fingerprint(one), fingerprint(two), 'the same seed builds the same city')
assert.notEqual(fingerprint(one), fingerprint(other), 'another seed does not')
assert.equal(mapUsers(256), 3, 'cities share one set of textures')
assert.equal(one.materials.stone.map, other.materials.stone.map)
for (const id of TIDE_MODULES) assert.ok(one.modules[id]?.children.length, `${id} is there`)
one.group.traverse((o) => {
  const m = o as THREE.Mesh
  if (!m.geometry) return
  for (const name of Object.keys(m.geometry.attributes)) {
    const a = m.geometry.attributes[name].array
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) throw new Error(`${o.parent?.name}/${o.name} ${name} ${i} is not a number`)
  }
})
for (const id of ['stone', 'slate', 'paving', 'timber', 'ice', 'snow'] as const) {
  const m = one.materials[id]
  assert.ok(m.map && m.normalMap && m.roughnessMap && m.aoMap, `${id} is fully mapped`)
}
assert.ok(one.stats.drawCalls <= 64, `draw calls ${one.stats.drawCalls}`)
assert.ok(one.stats.triangles < 200000, `phone triangles ${one.stats.triangles}`)

// Nothing pokes into the ground people walk on: every solid piece stays off it, up to head height.
{
  const { layout } = one.plan
  const p = new THREE.Vector3()
  const m4 = new THREE.Matrix4()
  for (const id of ['walls', 'gate', 'citadel', 'houses', 'canals', 'spires'] as const) {
    one.modules[id]?.traverse((o) => {
      const m = o as THREE.InstancedMesh
      if (!m.geometry || m.name === 'tide-icicles' || m.name === 'tide-floes') return
      const pos = m.geometry.getAttribute('position')
      for (let k = 0; k < (m.isInstancedMesh ? m.count : 1); k++) {
        if (m.isInstancedMesh) m.getMatrixAt(k, m4)
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i)
          if (m.isInstancedMesh) p.applyMatrix4(m4)
          if (p.y > 0.25 && p.y < 2 && isWalkable(layout, p.x, p.z, 0.3)) throw new Error(`${id}/${m.name} stands in the way at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`)
        }
      }
    })
  }
}

// Moving: water runs, floes ride, time does not jump, and a bad step does nothing.
{
  const floes = one.group.getObjectByName('tide-floes') as THREE.InstancedMesh
  const before = [...floes.instanceMatrix.array]
  one.update(NaN)
  one.update(-1)
  one.update(0)
  assert.deepEqual([...floes.instanceMatrix.array], before)
  for (let i = 0; i < 2000; i++) one.update(1 / 30)
  assert.notEqual(JSON.stringify([...floes.instanceMatrix.array]), JSON.stringify(before))
  assert.ok([...floes.instanceMatrix.array].every((v) => Number.isFinite(v)))
  one.setDaylight(0)
  const night = one.materials.glass.emissiveIntensity
  one.setDaylight(1)
  assert.ok(night > one.materials.glass.emissiveIntensity, 'windows light up at night')
}

// Every tier is grander than the one below.
{
  let last = 0
  for (const tier of TIERS) {
    const c = buildTideCitySkin({ seed: 5, tier, quality: 'phone' })
    const top = new THREE.Box3().setFromObject(c.modules.citadel as THREE.Object3D).max.y
    assert.ok(top > last, `tier ${tier} stands higher: ${top}`)
    last = top
    c.dispose()
  }
}

// Any faction may hold it, parts can be left out, and the numbers at nought are really nought.
for (const faction of FACTION_IDS) {
  const c = buildTideCitySkin({ seed: 2, tier: 1, faction, quality: 'phone', variations: { modules: { walls: false, houses: false, citadel: false, gate: false, stalls: false } } })
  assert.equal(c.faction, faction)
  assert.equal(c.modules.walls, undefined)
  if (faction !== 'tide') assert.notEqual(c.materials.cloth.color.getHex(), one.materials.cloth.color.getHex())
  c.dispose()
}
{
  const bare = buildTideCitySkin({ seed: 2, tier: 3, quality: 'phone', variations: { icicles: 0, mist: 0, snow: 0, spires: 0, frost: 0 } })
  assert.equal(bare.group.getObjectByName('tide-icicles'), undefined)
  assert.equal(bare.group.getObjectByName('tide-mist'), undefined)
  assert.equal(bare.plan.clusters.length, 0)
  bare.dispose()
}

// Dressing another kit's meshes, and giving them back.
assert.equal(slotForName('roof-tiles'), 'slate')
assert.equal(slotForName('Masonry'), 'stone')
assert.equal(slotForName('mystery'), null)
{
  const theirs = new THREE.MeshStandardMaterial({ name: 'masonry' })
  const odd = new THREE.MeshStandardMaterial({ name: 'mystery' })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), [theirs, odd])
  const off = one.dress(mesh)
  const [worn, kept] = mesh.material as THREE.MeshStandardMaterial[]
  assert.equal(worn.map, one.materials.stone.map)
  assert.equal(worn.vertexColors, false, 'no vertex colours, so none are read')
  assert.equal(kept, odd)
  off()
  off()
  assert.equal(mesh.material[0], theirs)
}

// Teardown: everything given back, once, and the shared textures with the last city.
{
  const scene = new THREE.Scene()
  scene.add(one.group)
  let disposed = 0
  let count = 0
  one.group.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.geometry) return
    count++
    m.geometry.addEventListener('dispose', () => void disposed++)
  })
  let gone = 0
  const map = one.materials.stone.map as THREE.Texture
  map.addEventListener('dispose', () => void gone++)
  one.dispose()
  one.dispose()
  one.update(0.1)
  assert.equal(disposed, count, 'every geometry')
  assert.equal(scene.children.length, 0)
  assert.equal(gone, 0, 'others still use the textures')
  two.dispose()
  other.dispose()
  assert.equal(gone, 1)
  assert.equal(mapUsers(256), 0)
}

console.log('tide city: ok')

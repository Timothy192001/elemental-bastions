import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { buildCityPerimeter, createFrontWarGate, disposeFortressMaterials, perimeterFromLayout, type WarGateModule } from '../../city-details/walls-gates-towers/index.ts'
import { createCrownMaterials, createGateCrown, CROWN_LOOKS, dressWarGate, measureGate, PANEL, reliefHeight, type GateCrown } from './index.ts'

const near = (a: number, b: number, e = 1e-6): boolean => Math.abs(a - b) <= e
const meshes = (g: THREE.Object3D): THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] => {
  const out: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = []
  g.traverse((o) => { if (o instanceof THREE.Mesh) out.push(o) })
  return out
}
function eachPoint(crown: GateCrown, see: (p: THREE.Vector3) => void): void {
  crown.group.updateMatrixWorld(true)
  const p = new THREE.Vector3()
  for (const m of meshes(crown.group)) {
    const pos = m.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i++) see(p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld))
  }
}

// the gate is measured off its own solids, alone or in a whole perimeter
const gateOf = (faction: FactionId, size = {}): WarGateModule => createFrontWarGate({ faction, detail: 'lite', textureSize: 64, ...size })
const plain = gateOf('stone')
const frame = measureGate(plain.colliders)
assert(near(frame.half, 5) && near(frame.spring, 3.78) && near(frame.crown, 6.72) && near(frame.deck, 10.5), JSON.stringify(frame))
assert(near(frame.outerZ, 2.25) && near(frame.innerZ, -0.95))
const base = buildCityPerimeter(perimeterFromLayout(starterBaseLayout('stone', 1), { detail: 'lite', textureSize: 64 }))
const placed = measureGate(base.colliders)
assert(near(placed.half, 5) && near(placed.x, 0) && placed.outerZ > 41)
base.dispose()
plain.dispose()
assert.throws(() => measureGate([]))

const signatures = new Set<string>()
for (const faction of FACTION_IDS) {
  // the starter base's gate, and a wider, taller one
  for (const size of [{}, { gateWidth: 8, height: 8.5, thickness: 3.6 }]) {
    const gate = gateOf(faction, size)
    const f = measureGate(gate.colliders)
    const leaf = gate.colliders.find((c) => c.id === 'leaf-left')!
    const doors = gate.colliders.find((c) => c.id === 'doors')!
    const crown = dressWarGate(gate.colliders, { faction, seed: 4, detail: 'lite', textureSize: 64 })
    const mid = (f.outerZ + f.innerZ) / 2
    let top = 0
    let blocked = 0
    let struck = 0
    let bad = 0
    eachPoint(crown, (p) => {
      if (!Number.isFinite(p.x + p.y + p.z)) bad++
      top = Math.max(top, p.y)
      // nothing hangs in the opening but the keystone, no lower than the wall's own (0.34 m; its cut stones reach 6 cm in)
      const keystone = Math.abs(p.x) < 1.1 && p.y > f.crown - 0.45
      const y = (p.y - f.spring) / (f.crown - f.spring - 0.1)
      const inside = p.y < f.spring ? Math.abs(p.x) < f.half - 0.1 : Math.hypot(p.x / (f.half - 0.1), y) < 1
      if (p.z > mid && p.y < f.crown && inside && !keystone) blocked++
      // nothing on the yard's side is low enough for a door to strike as it swings
      if (p.z < f.innerZ && p.y < doors.max.y && Math.abs(p.x) < Math.abs(leaf.min.x)) struck++
    })
    assert.equal(bad, 0, `${faction}: points`)
    assert.equal(blocked, 0, `${faction}: opening`)
    assert.equal(struck, 0, `${faction}: doors`)
    assert(top > f.deck + 2, `${faction}: rises over the parapet`)
    // the piers' solids leave the whole opening free
    assert.equal(crown.colliders.length, 2)
    for (const c of crown.colliders) assert(c.solid && Math.min(Math.abs(c.min.x), Math.abs(c.max.x)) >= f.half && c.min.x < c.max.x && c.min.z < c.max.z)
    for (const m of meshes(crown.group)) {
      const n = m.geometry.getAttribute('normal')
      const p = m.geometry.getAttribute('position')
      const index = m.geometry.index!
      const [a, b, c, u, v] = Array.from({ length: 5 }, () => new THREE.Vector3())
      let backward = 0
      for (let i = 0; i < n.count; i++) assert(near(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)), 1, 1e-3), `${faction} ${m.name}: normal`)
      for (let i = 0; i < index.count; i += 3) {
        const [i0, i1, i2] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
        a.fromBufferAttribute(p, i0)
        u.fromBufferAttribute(p, i1).sub(a)
        v.fromBufferAttribute(p, i2).sub(a)
        c.crossVectors(u, v)
        b.fromBufferAttribute(n, i0).add(u.fromBufferAttribute(n, i1)).add(v.fromBufferAttribute(n, i2))
        if (c.length() > 1e-6 && c.normalize().dot(b.normalize()) < -0.2) backward++
      }
      assert(backward < index.count / 3 / 50, `${faction} ${m.name}: ${backward} of ${index.count / 3} triangles face the wrong way`)
    }
    crown.dispose()
    gate.dispose()
  }

  // same seed, same stones; another seed, others; phones get less
  const make = (seed: number, detail: 'full' | 'lite' = 'lite'): GateCrown => createGateCrown({ faction, seed, detail, textureSize: 64 })
  const sum = (c: GateCrown): string => {
    let s = 0
    eachPoint(c, (p) => { s += p.x * 3 + p.y * 5 + p.z * 7 + p.x * p.y })
    return s.toFixed(3)
  }
  const [one, same, other, full] = [make(1), make(1), make(2), make(1, 'full')]
  assert.equal(sum(one), sum(same))
  assert.notEqual(sum(one), sum(other))
  assert(one.stats.triangles < full.stats.triangles * 0.6, `${faction}: lite ${one.stats.triangles} of ${full.stats.triangles}`)
  assert(full.stats.triangles < 85000 && full.stats.drawCalls <= 4, `${faction}: ${JSON.stringify(full.stats)}`)
  signatures.add(sum(one))
  for (const c of [one, same, other, full]) {
    c.update(3)
    c.dispose()
    assert.equal(c.group.children.length, 0)
  }

  // the panels: real relief, within its depth
  let [low, high] = [9, 0]
  for (let y = 0; y <= PANEL.height; y += 0.02) {
    for (let x = 0; x <= PANEL.width; x += 0.02) {
      const h = reliefHeight(faction, x, y)
      low = Math.min(low, h)
      high = Math.max(high, h)
    }
  }
  assert(low >= 0 && high <= PANEL.relief && high - low > 0.09, `${faction}: relief ${low}..${high}`)
}
assert.equal(signatures.size, 4)

// a shared set of materials outlives the crowns that wear it, and only fits its own faction
const set = createCrownMaterials('tide', { textureSize: 64 })
let freed = 0
set.of('accent').addEventListener('dispose', () => { freed++ })
createGateCrown({ faction: 'tide', detail: 'lite', materials: set }).dispose()
assert.equal(freed, 0)
assert.throws(() => createGateCrown({ faction: 'stone', materials: set }))
set.dispose()
assert.equal(freed, 1)
assert(CROWN_LOOKS.flame.glow !== undefined && CROWN_LOOKS.tide.glow === undefined)
assert.throws(() => createGateCrown({ faction: 'stone', frame: { half: 5, spring: 6, crown: 5, deck: 9 } }))
disposeFortressMaterials()
console.log('gate crowns ok')

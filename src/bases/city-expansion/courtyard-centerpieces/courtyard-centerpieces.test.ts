// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/courtyard-centerpieces/courtyard-centerpieces.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CITY } from '../../../game/base-plan.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { LAYOUT, starterBaseLayout, zoneOf } from '../../layout/index.ts'
import { buildShapes, moveCircle, pushOut } from '../../walker/collide.ts'
import { BUDGET, GRADE_SCALE, SPECS, centerpieceSolids, centerpieceSpawn, cleanGrade, createCourtyardCenterpiece, type CenterpieceQuality } from './index.ts'

let checks = 0
const check = (ok: boolean, what: string): void => {
  checks++
  assert.ok(ok, what)
}

// ---- grades ----
for (const [v, want] of [[0, 1], [1, 1], [3.4, 3], [9, 5], [NaN, 1], ['4', 4]] as const) check(cleanGrade(v) === want, `grade ${String(v)}`)

// ---- it fits the plazas it is meant for, and one can walk right round it ----
const body = LAYOUT.bodyRadius
for (const f of FACTION_IDS) {
  for (let seed = 0; seed < 40; seed++) {
    const base = starterBaseLayout(f, seed)
    const plaza = zoneOf(base, 'spawn-plaza')
    const inner = (plaza.bounds.maxX - plaza.bounds.minX) / 2
    const place = { ...plaza.centre, scale: GRADE_SCALE[1] }
    const solids = buildShapes(centerpieceSolids(f, place))
    check(SPECS[f].apron * place.scale < inner, `${f} ${seed}: its paving stays on the plaza`)
    for (const s of [...base.npcs, ...base.interactions]) check(pushOut(solids, s.x, s.z, body).x === s.x, `${f} ${seed}: ${s.id} has room`)
    const spot = centerpieceSpawn(f, place)
    check(pushOut(solids, spot.x, spot.z, body).x === spot.x && Math.hypot(spot.x - place.x, spot.z - place.z) < inner, `${f} ${seed}: the hero starts clear of it`)
  }
  check(SPECS[f].apron * GRADE_SCALE[3] + 1 < CITY.plazaR, `${f}: fits the match city's plaza`)

  // straight at it from all sides: stopped at its foot, never inside
  const solids = buildShapes(centerpieceSolids(f, { x: 10, z: -4, yaw: 0.7 }))
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const end = moveCircle(solids, 10 + Math.sin(a) * 9, -4 + Math.cos(a) * 9, -Math.sin(a) * 7, -Math.cos(a) * 7, body)
    const d = Math.hypot(end.x - 10, end.z + 4)
    check(d >= SPECS[f].solid + body - 0.01, `${f}: stopped at ${d.toFixed(2)} m from side ${i}`)
  }
  // it is met with its front to +z turned by `yaw`
  const s = centerpieceSpawn(f, { x: 3, z: 5, yaw: Math.PI / 2 })
  check(s.x > 3 + SPECS[f].apron && Math.abs(s.z - 5) < 1e-9 && Math.abs(s.yaw + Math.PI / 2) < 1e-9, `${f}: the hero looks at it`)
}

// ---- what is built ----
const points = (o: THREE.Object3D, each: (v: THREE.Vector3, mesh: THREE.Mesh) => void): void => {
  const [v, m] = [new THREE.Vector3(), new THREE.Matrix4()]
  o.updateMatrixWorld(true)
  o.traverse((q) => {
    if (!(q instanceof THREE.Mesh) || q.geometry instanceof THREE.InstancedBufferGeometry) return
    const at = q.geometry.getAttribute('position') as THREE.BufferAttribute
    const n = q instanceof THREE.InstancedMesh ? q.count : 1
    for (let k = 0; k < n; k++) {
      m.copy(q.matrixWorld)
      if (q instanceof THREE.InstancedMesh) { q.getMatrixAt(k, m); m.premultiply(q.matrixWorld) }
      for (let i = 0; i < at.count; i++) each(v.fromBufferAttribute(at, i).applyMatrix4(m), q)
    }
  })
}
const PARTS: Record<string, string[]> = {
  tide: ['ice', 'water', 'falling-water', 'mist-rings', 'motes-mist'], stone: ['runestones', 'rune', 'needle-crown', 'terrace', 'turf'],
  flame: ['bronze', 'glass', 'chains', 'flames', 'shimmer', 'motes-ember'], gale: ['sails-low', 'sails-high', 'cloth', 'cedar', 'lime', 'breezes', 'motes-leaf'],
}
for (const f of FACTION_IDS) {
  const spec = SPECS[f]
  for (const quality of ['low', 'medium', 'high'] as CenterpieceQuality[]) {
    const c = createCourtyardCenterpiece({ faction: f, quality })
    const [cost, most] = [c.info(), BUDGET[quality]]
    check(cost.triangles <= most.triangles && cost.draws <= most.draws && cost.particles <= most.particles, `${f} ${quality}: ${JSON.stringify(cost)}`)
    const names = new Set<string>()
    c.group.traverse((o) => {
      names.add(o.name)
      assert.ok(!(o as THREE.Light).isLight, 'it adds no lamp')
      if (!(o instanceof THREE.Mesh)) return
      const g = o.geometry as THREE.BufferGeometry
      for (const [k, a] of Object.entries(g.attributes)) check((a.array as Float32Array).every(Number.isFinite), `${f}: ${o.name} ${k} is whole`)
      if ((o.material as THREE.Material).vertexColors) check(!!g.getAttribute('color'), `${f}: ${o.name} has its tones`)
    })
    for (const n of PARTS[f]) check(names.has(n), `${f} ${quality}: has ${n}`)

    // nothing solid hangs in a walker's way, and it is as high as it says
    let [top, low] = [0, Infinity]
    for (const t of [0, 3, 11]) {
      for (let k = 0; k < t * 10; k++) c.update(0.1)
      points(c.group, (v, q) => {
        if (!(q.material as THREE.Material).depthWrite || q.name === 'water') return
        top = Math.max(top, v.y)
        low = Math.min(low, v.y)
        if (v.y > 0.16 && v.y < 2.2) assert.ok(Math.hypot(v.x, v.z) < spec.solid / Math.cos(Math.PI / spec.sides) + 0.35, `${f}: ${q.name} sticks out at ${v.toArray().map((n) => n.toFixed(2)).join()}`)
      })
    }
    check(Math.abs(top - spec.height) < 0.6, `${f}: ${top.toFixed(2)} m high`)
    check(low > -0.3, `${f}: stands on the ground (${low.toFixed(2)})`)
    c.dispose()
    c.dispose()
    c.update(0.1)
    check(c.group.children.length === 0, `${f}: gone`)
  }

  // the same seed gives the same one; another number, another
  const print = (seed: number): number => {
    const c = createCourtyardCenterpiece({ faction: f, seed, quality: 'low' })
    let sum = 0
    points(c.group, (v) => { sum += v.x * 1.3 + v.y * 0.7 - v.z })
    c.dispose()
    return sum
  }
  check(print(4) === print(4) && print(4) !== print(5), `${f}: seeded`)

  // it is placed, turned and sized as asked, and so is what it hands out
  const c = createCourtyardCenterpiece({ faction: f, x: 20, y: 2, z: -30, yaw: 1, grade: 5, quality: 'low' })
  check(c.scale === GRADE_SCALE[5] && c.group.position.x === 20 && c.lights.every((l) => l.y > 2 && Math.hypot(l.x - 20, l.z + 30) < 7), `${f}: placed`)
  check(c.heat.length === (f === 'flame' ? 1 : 0), `${f}: hot air`)
  c.update(NaN)
  c.setDaylight(NaN)
  c.dispose()
}
assert.throws(() => createCourtyardCenterpiece({ faction: 'moon' as never }))
console.log(`courtyard-centerpieces: ${checks} checks passed`)

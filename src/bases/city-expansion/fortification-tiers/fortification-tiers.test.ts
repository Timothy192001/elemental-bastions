import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import {
  FORT_DIMS, FORT_TIERS, GATE_MOTION, animateGatePortcullis, buildFortificationRing, dispose, fortificationMemory, gatePassable,
  getFortificationSpecs, leafAngle, makeGateState, planFortification, stepGate, tierForWallLevel, type FortSolid,
} from './index.ts'
import { Shape } from './shape.ts'
import { SURFACE_LAYERS, emblemDistance, paintFortSurfaces } from './textures.ts'

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

test('specs: every tier is taller, thicker and stronger than the last, for every faction', () => {
  for (const f of FACTION_IDS) {
    const names = new Set<string>()
    for (const t of FORT_TIERS) {
      const s = getFortificationSpecs(t, f)
      names.add(s.name)
      assert.equal(s.turrets, t >= 4)
      assert.equal(s.gate.kind, t >= 4 ? 'portcullis' : 'leaves')
      assert.equal(s.wall.kind, t === 1 ? 'palisade' : t <= 3 ? 'curtain' : 'double')
      if (t === 1) continue
      const b = getFortificationSpecs(t - 1, f)
      assert.ok(s.wall.walk > b.wall.walk && s.wall.thickness > b.wall.thickness && s.hp > b.hp && s.gate.height > b.gate.height && s.tower.platform > b.tower.platform)
    }
    assert.equal(names.size, 5)
  }
  assert.equal(getFortificationSpecs(99, 'tide').tier, 5)
  assert.equal(getFortificationSpecs(NaN, 'tide').tier, 1)
  assert.deepEqual([1, 2, 3, 9, 10, 40].map(tierForWallLevel), [1, 1, 2, 5, 5, 5])
  // What a caller does to its copy stays its own.
  getFortificationSpecs(5, 'stone').wall.walk = 1
  assert.equal(getFortificationSpecs(5, 'stone').wall.walk, 19)
})

test('specs: a raised portcullis has room inside the gatehouse, and the towers clear the way through', () => {
  for (const t of FORT_TIERS) {
    const g = FORT_DIMS[t].gate
    if (g.kind === 'portcullis') assert.ok(g.crown * 2 + 0.8 < g.height)
    assert.ok(g.half - g.towerHalf * 2.13 >= g.open - 0.06, `tier ${t}`)
  }
})

test('plan: the same seed gives the same ring, another seed another one', () => {
  const o = { tier: 4, faction: 'gale', seed: 12 } as const
  assert.deepEqual(planFortification(o), planFortification(o))
  assert.notEqual(JSON.stringify(planFortification(o).bays), JSON.stringify(planFortification({ ...o, seed: 13 }).bays))
})

test('plan: bays fill every run without gaps and stay near their own length', () => {
  for (const t of FORT_TIERS) for (const half of [34, 37, 86, 196]) {
    const p = planFortification({ tier: t, faction: 'stone', seed: 3, halfWidth: half, halfDepth: half })
    const front = p.bays.filter((b) => b.side === 'front').reduce((a, b) => a + b.stretch * 8, 0)
    assert.ok(Math.abs(front - (half - p.specs.gate.half) * 2) < 1e-6)
    for (const b of p.bays) assert.ok(b.stretch > 0.7 && b.stretch < 1.35, `stretch ${b.stretch}`)
    assert.equal(p.towers.filter((x) => x.role === 'corner').length, 4)
    assert.equal(new Set(p.towers.map((x) => x.id)).size, p.towers.length)
    assert.equal(p.hardpoints.length > 0, t >= 4)
  }
})

function inside(area: FortSolid['area'], x: number, z: number): boolean {
  let hit = false
  for (let i = 0, j = area.length - 1; i < area.length; j = i++) {
    const [a, b] = [area[i], area[j]]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) hit = !hit
  }
  return hit
}

/** Whether someone walking from the middle gets out into the open. */
function escapes(solids: readonly FortSolid[], reach: number): boolean {
  const step = 0.5
  const n = Math.ceil(reach / step) * 2 + 1
  const seen = new Uint8Array(n * n)
  const mid = (n - 1) / 2
  const queue = [mid * n + mid]
  seen[queue[0]] = 1
  const boxes = solids.map((s) => ({ s, x0: Math.min(...s.area.map((p) => p.x)), x1: Math.max(...s.area.map((p) => p.x)), z0: Math.min(...s.area.map((p) => p.z)), z1: Math.max(...s.area.map((p) => p.z)) }))
  while (queue.length) {
    const c = queue.pop()!
    const i = c % n
    const j = (c - i) / n
    if (i === 0 || j === 0 || i === n - 1 || j === n - 1) return true
    for (const d of [c - 1, c + 1, c - n, c + n]) {
      if (seen[d]) continue
      seen[d] = 1
      const x = ((d % n) - mid) * step
      const z = (Math.floor(d / n) - mid) * step
      if (!boxes.some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && inside(b.s.area, x, z))) queue.push(d)
    }
  }
  return false
}

test('solids: the ring is sealed, the open gate is the way through, and the ground inside stays clear', () => {
  for (const f of FACTION_IDS) for (const t of FORT_TIERS) {
    const p = planFortification({ tier: t, faction: f, seed: 5 })
    const reach = Math.max(p.outer.x, p.outer.z) + 4
    assert.equal(escapes(p.solids, reach), false, `${f} ${t} leaks`)
    assert.equal(escapes(p.solids.filter((s) => s.kind !== 'gate'), reach), true, `${f} ${t} gate blocked`)
    for (const s of p.solids) for (const q of s.area) {
      assert.ok(Math.abs(q.x) > p.halfWidth - 0.2 || Math.abs(q.z) > p.halfDepth - 0.2, `${f} ${t} ${s.id} stands inside`)
    }
  }
})

test('gate: the portcullis lifts on its winch, falls faster than it rose, bounces and settles', () => {
  const s = makeGateState('portcullis')
  const run = (open: boolean): { time: number; events: string[] } => {
    const events: string[] = []
    let time = 0
    while (time < 20) {
      const before = s.lift
      events.push(...stepGate(s, open, 1 / 60))
      if (open) assert.ok(s.lift >= before)
      assert.ok(s.lift >= 0 && s.lift <= 1 && s.swing >= 0 && s.swing <= 1)
      time += 1 / 60
      if (open ? s.lift === 1 && s.swing === 1 : s.lift === 0 && s.liftSpeed === 0 && s.swing === 0) break
    }
    return { time, events }
  }
  assert.equal(gatePassable(s), false)
  const up = run(true)
  assert.deepEqual(up.events, ['lift', 'swing', 'lifted', 'open'])
  assert.ok(gatePassable(s) && up.time > 2 && up.time < 6)
  assert.ok(Math.abs(leafAngle(s) - GATE_MOTION.open) < 1e-9)
  const down = run(false)
  assert.ok(down.events.includes('slam') && down.events.includes('shut') && down.time < up.time)
  // Turned round half way, and given nonsense.
  for (let i = 0; i < 60; i++) stepGate(s, true, 1 / 60)
  assert.ok(s.lift > 0 && s.lift < 1)
  run(false)
  const still = { ...s }
  stepGate(s, false, NaN)
  assert.deepEqual(s, still)
  const leaves = makeGateState('leaves')
  for (let i = 0; i < 200; i++) stepGate(leaves, true, 1 / 60)
  assert.ok(gatePassable(leaves))
})

test('shape: boxes, bevels, drums and slabs all face outward', () => {
  const outward = (name: string, draw: (s: Shape) => void): void => {
    const s = new Shape()
    s.footShade = false
    s.use('masonry')
    draw(s)
    const g = s.build()
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const idx = g.index!
    const [a, b, c, m] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let i = 0; i < idx.count; i += 3) {
      a.fromBufferAttribute(p, idx.getX(i))
      b.fromBufferAttribute(p, idx.getX(i + 1))
      c.fromBufferAttribute(p, idx.getX(i + 2))
      m.copy(a).add(b).add(c).divideScalar(3)
      const face = b.sub(a).cross(c.sub(a)).normalize()
      assert.ok(face.dot(m) > 0, `${name}: triangle ${i / 3} looks inward`)
      assert.ok(face.dot(new THREE.Vector3().fromBufferAttribute(n, idx.getX(i))) > 0.5, `${name}: normal ${i / 3}`)
    }
  }
  outward('box', (s) => s.box(0, -1, 0, 2, 2, 2))
  outward('bevelled box', (s) => s.box(0, -1, 0, 2, 2, 3, 0.2))
  outward('drum', (s) => s.turned([[1, -1], [0.9, 1]], 12, 0, 0, { capTop: true }))
  outward('slab', (s) => s.slab([[-1, -1], [1, -1], [1, 1], [-1, 1]], 0.5, 1))
  outward('pole', (s) => s.pole([0, 0, -1], [0, 0, 1], 0.4, 0.4, 8, false))
})

test('surfaces: painted the same twice, with every layer in use and every mark drawn', () => {
  for (const f of FACTION_IDS) {
    const s = paintFortSurfaces(f, 64)
    assert.equal(s.colour.length, 64 * 64 * 4 * SURFACE_LAYERS)
    if (f === 'tide') assert.deepEqual(s.detail, paintFortSurfaces(f, 64).detail)
    let ink = 0
    for (let y = -1; y <= 1; y += 0.05) for (let x = -1; x <= 1; x += 0.05) if (emblemDistance(f, x, y) < 0) ink++
    assert.ok(ink > 120 && ink < 1200, `${f} mark ${ink}`)
  }
})

test('ring: every faction and tier builds within its budget, keeps the yard clear and gives everything back', () => {
  for (const faction of FACTION_IDS) for (const tier of FORT_TIERS) {
    const ring = buildFortificationRing({ faction, tier, seed: 2, quality: 'low' })
    const info = ring.info()
    assert.ok(info.triangles < 140_000 && info.drawCalls <= 26, `${faction} ${tier}: ${info.triangles} in ${info.drawCalls}`)
    ring.root.updateMatrixWorld(true)
    const v = new THREE.Vector3()
    const m = new THREE.Matrix4()
    ring.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const p = (o.geometry as THREE.BufferGeometry).getAttribute('position')
      for (let i = 0; i < p.count * 3; i += 3) assert.ok(Number.isFinite(p.array[i] + p.array[i + 1] + p.array[i + 2]), o.name)
      const many = o instanceof THREE.InstancedMesh ? o.count : 1
      for (let k = 0; k < many; k++) {
        if (o instanceof THREE.InstancedMesh) o.getMatrixAt(k, m)
        else m.identity()
        m.premultiply(o.matrixWorld)
        for (let i = 0; i < p.count; i += 3) {
          v.fromBufferAttribute(p, i).applyMatrix4(m)
          if (v.y > 3) continue
          assert.ok(Math.abs(v.x) > ring.plan.halfWidth - 0.75 || Math.abs(v.z) > ring.plan.halfDepth - 1.3, `${faction} ${tier} ${o.name} reaches into the yard at ${v.x.toFixed(1)}, ${v.z.toFixed(1)}`)
        }
      }
    })
    ring.dispose()
    ring.dispose()
  }
  assert.deepEqual(fortificationMemory(), { rings: 0, shapes: 0, materials: 0 })
})

test('ring: gate, turrets, upgrades and shared shapes', () => {
  const a = buildFortificationRing({ faction: 'flame', tier: 5, seed: 1, quality: 'low' })
  const alone = fortificationMemory()
  const b = buildFortificationRing({ faction: 'flame', tier: 5, seed: 8, quality: 'low' })
  assert.deepEqual(fortificationMemory(), { ...alone, rings: 2 })

  const grille = a.root.getObjectByName('portcullis')!
  const down = grille.position.y
  assert.ok(a.solids().some((s) => s.kind === 'gate'))
  for (let i = 0; i < 400; i++) animateGatePortcullis(a, true, 1 / 60)
  assert.ok(grille.position.y > down + 8)
  assert.ok(!a.solids().some((s) => s.kind === 'gate'))
  // `update` carries on toward the same goal.
  a.update(1 / 60)
  assert.equal(a.gate.lift, 1)
  assert.equal(b.gate.lift, 0)

  const id = a.plan.hardpoints[0].id
  assert.ok(a.aim(id, 2) && !a.aim('nowhere', 1))
  for (let i = 0; i < 240; i++) a.update(1 / 60)
  assert.ok(Math.abs(a.muzzle(id)!.yaw - 2) < 0.01)

  const root = a.root
  a.setTier(3)
  assert.equal(a.root, root)
  assert.equal(a.specs.tier, 3)
  assert.equal(root.children.length, 1)
  assert.ok(gatePassable(a.gate) && a.muzzle(id) === null)
  dispose(a)
  assert.deepEqual(animateGatePortcullis(a, false, 0.1), [])
  assert.equal(fortificationMemory().rings, 1)
  dispose()
  assert.deepEqual(fortificationMemory(), { rings: 0, shapes: 0, materials: 0 })
})

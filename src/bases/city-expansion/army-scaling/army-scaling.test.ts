import assert from 'node:assert/strict'
import { InstancedMesh, PerspectiveCamera, Vector3, type BufferGeometry } from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import {
  ARMY, GARRISON_TRACKS, GarrisonScalingController, LOD, allocateGarrisonPoint, applySkillPointBonuses, bannerSpots, baseMastery,
  cityLevelFromBase, computeVisibleArmyCount, garrisonPoints, garrisonPosts, nextRankCost, noAllocation, normalizeAllocation, siteFromLayout,
  spentGarrisonPoints, type ArmyQuality, type GarrisonAllocation,
} from './index.ts'
import { texturesInUse } from './material.ts'
import { laneAt, laneLength } from './posts.ts'
import { BODY, BONES, CLIPS, FRAMES, ROWS, STRIDE, bakeClips, foldOf, poseAt, solvePose } from './rig.ts'
import { soldierGeometry } from './soldier.ts'

const top: GarrisonAllocation = { morale: 5, drill: 5, capacity: 5, walls: 5, mastery: 5 }

// ---- How many ----
const count = (cityLevel: number, barracksLevel: number, capacityRank = 0, quality: ArmyQuality = 'high'): number =>
  computeVisibleArmyCount({ cityLevel, barracksLevel, capacityRank, quality })
assert.equal(count(1, 1), 8)
assert.equal(count(1, 10, 5), 16)
assert.equal(count(5, 1), 150)
assert.equal(count(5, 10, 5), 300)
assert.ok(count(5, 1, 0, 'low') >= 150 && count(5, 10, 5, 'low') <= 300)
// No upgrade ever makes the army smaller, and it grows by small steps between levels.
for (const q of ['low', 'medium', 'high'] as const) {
  for (let l = 1; l <= 5; l += 0.25) {
    for (let b = 1; b <= 10; b++) {
      for (let c = 0; c <= 5; c++) {
        const n = count(l, b, c, q)
        if (l < 5) {
          const next = count(l + 0.25, b, c, q)
          assert.ok(next >= n && next - n <= 28, `${l}/${b}/${c}: ${n} -> ${next}`)
        }
        if (b < 10) assert.ok(count(l, b + 1, c, q) >= n)
        if (c < 5) assert.ok(count(l, b, c + 1, q) >= n)
      }
    }
  }
}
assert.equal(count(NaN, -4, NaN), 8)
assert.equal(count(99, 99, 99), 300)
assert.equal(cityLevelFromBase(1), 1)
assert.equal(cityLevelFromBase(10), 5)

// ---- Skill Points ----
assert.equal(garrisonPoints(1, 1), 4)
assert.equal(garrisonPoints(5, 10, 3), 28)
let a: GarrisonAllocation = noAllocation()
let bought = 0
for (let next: GarrisonAllocation | null = a; next; next = allocateGarrisonPoint(a, 'mastery', 6)) {
  a = next
  bought++
}
assert.equal(bought - 1, 4, 'six points buy four ranks: 1 + 1 + 2 + 2')
assert.equal(spentGarrisonPoints(a), 6)
assert.equal(allocateGarrisonPoint(top, 'walls', 999), null)
assert.equal(nextRankCost(top, 'walls'), null)
assert.deepEqual(normalizeAllocation({ morale: 9, drill: -2, capacity: 'x', walls: 2.9 }), { morale: 5, drill: 0, capacity: 0, walls: 2, mastery: 0 })
assert.deepEqual(normalizeAllocation(null), noAllocation())
assert.equal(baseMastery(noAllocation()).title, 'Levy')
assert.equal(baseMastery(top).title, 'Legendary')
assert.ok(spentGarrisonPoints(top) > garrisonPoints(5, 10), 'a city must choose')

const none = applySkillPointBonuses({})
assert.deepEqual(none.stats, { morale: 1, drillSpeed: 1, wallDefense: 1, factionPower: 1 })
assert.equal(none.look.veteranShare, 0)
assert.equal(none.look.trim, 0)
assert.equal(none.look.aura, 0)
const all = applySkillPointBonuses(top, { morale: 2, drillSpeed: 1, wallDefense: 1, factionPower: 1 }, 5)
assert.ok(Math.abs(all.stats.morale - 2.4) < 1e-9)
assert.ok(Math.abs(all.stats.drillSpeed - 1.4) < 1e-9)
assert.equal(all.look.trim, 1)
// Every track shows: one rank alone changes the bonuses' look or the count.
for (const t of GARRISON_TRACKS) {
  const one = applySkillPointBonuses({ [t]: 1 })
  assert.notEqual(JSON.stringify(one), JSON.stringify(none), `${t} shows`)
}

// ---- Posts ----
for (const faction of FACTION_IDS) {
  for (let seed = 1; seed <= 8; seed++) {
    const layout = starterBaseLayout(faction, seed)
    const site = siteFromLayout(layout)
    for (const share of [ARMY.wallShare.base, ARMY.wallShare.base + ARMY.wallShare.extra]) {
      const posts = garrisonPosts(site, seed, share, 300)
      assert.equal(posts.length, 300, `${faction}/${seed}: room for a giant army`)
      assert.equal(new Set(posts.map((p) => p.id)).size, 300)
      assert.deepEqual(garrisonPosts(site, seed, share, 60), posts.slice(0, 60), 'a bigger army keeps every post it had')
      const standing = posts.filter((p) => p.duty !== 'march')
      for (let i = 0; i < standing.length; i++) {
        const p = standing[i]
        if (p.y === 0) assert.ok(!site.blocked?.(p.x, p.z), `${p.id} is on free ground`)
        else assert.equal(p.y, layout.walls.height)
        for (let k = 0; k < i; k++) {
          const o = standing[k]
          if (o.y !== p.y || o.duty === 'patrol' || p.duty === 'patrol') continue
          assert.ok(Math.hypot(o.x - p.x, o.z - p.z) > 0.95, `${p.id} and ${o.id} stand apart`)
        }
      }
      const { outer } = layout.walls
      for (const p of posts) assert.ok(p.x > outer.minX && p.x < outer.maxX && p.z > outer.minZ && p.z < outer.maxZ)
      const has = (d: string): number => posts.filter((p) => p.duty === d).length
      for (const d of ['parade', 'drill', 'march', 'wall', 'patrol']) assert.ok(has(d) >= 9, `${d}: ${has(d)}`)
      // The smallest garrison already shows on the walls and in the streets.
      const small = posts.slice(0, 8)
      assert.ok(small.some((p) => p.duty === 'wall') && small.some((p) => p.duty === 'march') && small.some((p) => p.duty === 'parade'))
    }
    for (const b of bannerSpots(site, 32)) assert.ok(b.y > 0 || !site.blocked?.(b.x, b.z))
  }
}
// The street's loop is closed and even, its heading along the way walked.
{
  const lane = siteFromLayout(starterBaseLayout('tide', 3)).lanes[0]
  const loop = laneLength(lane)
  const p = { x: 0, z: 0, yaw: 0 }
  const q = { x: 0, z: 0, yaw: 0 }
  for (let s = 0; s < loop + 1; s += 0.5) {
    laneAt(lane, s, 0, p)
    laneAt(lane, s + 0.01, 0, q)
    assert.ok(Math.abs(Math.hypot(q.x - p.x, q.z - p.z) - 0.01) < 5e-4, `even at ${s}`)
    assert.ok((q.x - p.x) * Math.sin(p.yaw) + (q.z - p.z) * Math.cos(p.yaw) > 0.0098, `heads along at ${s}`)
  }
}

// ---- Bodies ----
for (const clip of CLIPS) {
  for (let f = 0; f < FRAMES; f++) {
    const { joints: j } = solvePose(poseAt(clip, f / FRAMES))
    for (const s of ['L', 'R'] as const) {
      const elbow = foldOf(j[`shoulder${s}`], j[`elbow${s}`], j[`wrist${s}`])
      const knee = foldOf(j[`hip${s}`], j[`knee${s}`], j[`ankle${s}`])
      assert.ok(elbow > 15 && elbow < 140, `${clip} ${f}: elbow ${s} ${elbow.toFixed(0)}`)
      assert.ok(knee > 8 && knee < 100, `${clip} ${f}: knee ${s} ${knee.toFixed(0)}`)
      const reach = j[`shoulder${s}`].distanceTo(j[`elbow${s}`])
      assert.ok(Math.abs(reach - (BODY.shoulder.y - BODY.elbow)) < 1e-6, 'arms keep their length')
      // An elbow never folds the wrong way: it stays behind the line from shoulder to wrist.
      const mid = j[`shoulder${s}`].clone().add(j[`wrist${s}`]).multiplyScalar(0.5)
      assert.ok(j[`elbow${s}`].z < mid.z + 0.03 || j[`elbow${s}`].y < mid.y, `${clip} ${f}: elbow ${s}`)
    }
  }
}
// A boot on the ground goes back exactly as fast as the body goes ahead: no skating.
for (const clip of ['march', 'patrol', 'stride'] as const) {
  for (let t = 0.02; t < 0.52; t += 0.02) {
    const a0 = solvePose(poseAt(clip, t)).joints.ankleL
    const a1 = solvePose(poseAt(clip, t + 0.01)).joints.ankleL
    assert.ok(Math.abs(a0.z - a1.z - 0.01 * STRIDE) < 0.002, `${clip} ${t.toFixed(2)}: slides ${(a0.z - a1.z - 0.01 * STRIDE).toFixed(4)}`)
  }
}
const rows = bakeClips()
assert.equal(rows.length, ROWS * BONES * 12)
assert.ok(rows.every(Number.isFinite))

const check = (g: BufferGeometry, name: string): number => {
  const p = g.attributes.position.array
  const n = g.attributes.normal.array
  const ix = g.index?.array ?? []
  let wrong = 0
  const at = (a: ArrayLike<number>, i: number): Vector3 => new Vector3(a[i * 3], a[i * 3 + 1], a[i * 3 + 2])
  for (let i = 0; i < p.length; i++) assert.ok(Number.isFinite(p[i]) && Number.isFinite(n[i]), name)
  for (let i = 0; i < ix.length; i += 3) {
    const [a0, b0, c0] = [at(p, ix[i]), at(p, ix[i + 1]), at(p, ix[i + 2])]
    const face = b0.sub(a0).cross(c0.sub(a0))
    const mean = at(n, ix[i]).add(at(n, ix[i + 1])).add(at(n, ix[i + 2]))
    if (face.lengthSq() > 1e-14 && face.normalize().dot(mean.normalize()) < -0.2) wrong++
  }
  assert.ok(wrong <= ix.length / 3 / 100, `${name}: ${wrong} of ${ix.length / 3} faces point away from their own shading`)
  const bones = g.attributes.aBone.array
  for (let i = 0; i < bones.length; i += 4) assert.ok(bones[i] < BONES && bones[i + 1] < BONES)
  return ix.length / 3
}
const most = [9000, 2600, 520]
for (const f of FACTION_IDS) {
  for (const k of ['spear', 'archer', 'officer'] as const) {
    for (const d of [0, 1, 2] as const) {
      const n = check(soldierGeometry(f, k, d), `${f} ${k} ${d}`)
      assert.ok(n <= most[d], `${f} ${k} ${d}: ${n} triangles`)
    }
  }
}

// ---- The controller ----
const camera = new PerspectiveCamera(60, 844 / 390, 0.1, 400)
camera.position.set(3, 3, 14)
camera.lookAt(0, 1.5, -10)
camera.updateMatrixWorld()
const matrices = (c: GarrisonScalingController): string =>
  c.group.children.map((o) => Array.from((o as InstancedMesh).instanceMatrix.array.slice(0, (o as InstancedMesh).count * 16)).join()).join('|')

for (const faction of FACTION_IDS) {
  const make = (seed: number): GarrisonScalingController =>
    new GarrisonScalingController({ faction, seed, quality: 'low', state: { cityLevel: 3, barracksLevel: 4, allocation: { mastery: 3 } } })
  const c1 = make(5)
  const c2 = make(5)
  const c3 = make(6)
  for (let i = 0; i < 40; i++) for (const c of [c1, c2, c3]) c.update(1 / 30, camera)
  assert.equal(matrices(c1), matrices(c2), 'the same seed is the same garrison')
  assert.notEqual(matrices(c1), matrices(c3), 'another seed is another one')
  assert.equal(texturesInUse(), 1, 'three cities, one set of textures')
  for (const c of [c1, c2, c3]) c.dispose()
  assert.equal(texturesInUse(), 0)
}

{
  let told = 0
  const army = new GarrisonScalingController({ faction: 'flame', seed: 2, quality: 'low', onChange: () => told++ })
  const run = (s: number): void => {
    for (let t = 0; t < s; t += 1 / 30) army.update(1 / 30)
  }
  run(0.1)
  assert.equal(army.info().soldiers, 8)
  assert.equal(army.info().veterans, 0)
  let before = 8
  for (let l = 1; l <= 5; l++) {
    army.setState({ cityLevel: l, barracksLevel: l * 2 })
    run(6)
    const i = army.info()
    assert.ok(i.soldiers > before || l === 1, `level ${l}: ${i.soldiers}`)
    assert.equal(i.near + i.mid + i.far, i.soldiers, 'everybody is drawn once the newcomers are in')
    before = i.soldiers
  }
  assert.ok(before >= 150)
  assert.equal(told, 5)
  const banners = army.info().banners
  assert.ok(army.allocate('mastery') && army.allocate('mastery') && army.allocate('morale'))
  run(4)
  assert.ok(army.info().veterans > 20)
  assert.ok(army.info().motes > 0)
  assert.ok(army.info().banners > banners)
  assert.equal(army.summary().points.spent, 3)
  // Respec and shrink: they stand down again.
  army.setState({ cityLevel: 1, barracksLevel: 1, allocation: noAllocation() })
  run(8)
  assert.equal(army.info().far + army.info().mid + army.info().near, 8)
  assert.equal(army.info().veterans, 0)
  army.dispose()
  army.dispose()
  army.update(1 / 60)
  assert.equal(army.group.children.length, 0)
  assert.equal(texturesInUse(), 0)
}

// Columns halt for the player, never run into each other, and go on once the way is free.
{
  const army = new GarrisonScalingController({ faction: 'gale', seed: 1, quality: 'low', state: { cityLevel: 5, barracksLevel: 10, allocation: { capacity: 5 } } })
  const at = { x: 1.95, z: 6 }
  const officers = (): Vector3[] => {
    const out: Vector3[] = []
    for (const o of army.group.children) {
      const mesh = o as InstancedMesh
      if (!mesh.name.startsWith('garrison-officer')) continue
      for (let i = 0; i < mesh.count; i++) {
        const e = mesh.instanceMatrix.array
        const p = new Vector3(e[i * 16 + 12], e[i * 16 + 13], e[i * 16 + 14])
        if (Math.abs(p.x) < 2.2) out.push(p)
      }
    }
    return out
  }
  for (let t = 0; t < 90; t += 1 / 20) {
    army.update(1 / 20, undefined, at)
    const list = officers()
    for (const p of list) assert.ok(Math.hypot(p.x - at.x, p.z - at.z) > 0.6, 'nobody marches through the player')
    for (let i = 0; i < list.length; i++) for (let k = 0; k < i; k++) assert.ok(list[i].distanceTo(list[k]) > 3, 'columns keep apart')
  }
  const stopped = officers().map((p) => p.z).sort().join()
  army.update(1 / 20, undefined, at)
  assert.equal(officers().map((p) => p.z).sort().join(), stopped, 'they wait')
  for (let t = 0; t < 4; t += 1 / 20) army.update(1 / 20, undefined, { x: 90, z: 90 })
  assert.notEqual(officers().map((p) => p.z).sort().join(), stopped, 'and go on')
  army.dispose()
}

// The budget of a giant army: a phone's view from the avenue, and the worst case with everyone in view.
{
  const army = new GarrisonScalingController({ faction: 'stone', seed: 1, quality: 'low', state: { cityLevel: 5, barracksLevel: 10, allocation: top, extraPoints: 99 } })
  army.update(1 / 60)
  const open = army.info()
  assert.equal(open.soldiers, ARMY.drawn.low)
  const t0 = performance.now()
  for (let i = 0; i < 300; i++) army.update(1 / 60, camera)
  const ms = (performance.now() - t0) / 300
  const seen = army.info()
  assert.ok(open.drawCalls <= 14, `${open.drawCalls} draw calls`)
  assert.ok(open.triangles < 170_000, `${open.triangles} triangles with nobody culled`)
  assert.ok(seen.near + seen.mid + seen.far < open.soldiers, 'soldiers out of view are left out')
  assert.ok(seen.near <= LOD.low.mostNear && seen.mid <= LOD.low.mostMid)
  assert.ok(ms < 4, `${ms.toFixed(2)} ms a frame`)
  assert.ok(army.colliders().length > 50)
  console.log(`  giant army, phone: ${open.soldiers} soldiers, ${open.drawCalls} draw calls, ${open.triangles} triangles (${seen.triangles} in view), ${ms.toFixed(2)} ms a frame`)
  army.dispose()
}

console.log('army scaling: ok')

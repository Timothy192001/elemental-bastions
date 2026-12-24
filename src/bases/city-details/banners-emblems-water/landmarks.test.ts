// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-details/banners-emblems-water/landmarks.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, makeRng } from '../../core/index.ts'
import { distanceToPolygon, isWalkable, starterBaseLayout } from '../../layout/index.ts'
import { glyphStrokes, emblemShapes, shapesDistance, DistanceField } from './emblems.ts'
import { BANNER, CENTERPIECE, GUARDIAN, PALETTES, basePlacements, createCityLandmarksSystem, createFactionBanner, createGuardianStatue, createPlazaCenterpiece, hemAt, plazaPlacements, resolveTheme, type Detail, type Landmark } from './index.ts'
import { FIGURES } from './statues.ts'
import { CLOTH, CLOTH_GLSL, LOOP, clothOffset, stepClock } from './motion.ts'
import { sculpt } from './sculpt.ts'
import { clothTexture, stoneTexture } from './textures.ts'

const meshes = (l: Landmark): THREE.Mesh[] => {
  const out: THREE.Mesh[] = []
  l.object.traverse((o) => { if (o instanceof THREE.Mesh) out.push(o) })
  return out
}
/** Everything about a landmark's shape in one number. */
const print = (l: Landmark): number => {
  let h = 0
  for (const m of meshes(l)) {
    const p = (m.geometry as THREE.BufferGeometry).attributes.position.array
    for (let i = 0; i < p.length; i += 7) h = Math.imul(h ^ Math.round(p[i] * 1e4), 16777619)
    if (m instanceof THREE.InstancedMesh) for (const v of m.instanceMatrix.array) h = Math.imul(h ^ Math.round(v * 1e4), 16777619)
  }
  return h
}

// ---- themes
assert.throws(() => resolveTheme('iron' as never), 'only the four factions')
assert.equal(resolveTheme({ faction: 'tide', palette: { glow: 1 } }).palette.glow, 1, 'a district may change a colour')
assert.equal(resolveTheme({ faction: 'tide', palette: { glow: 1 } }).palette.stone, PALETTES.tide.stone, 'and keeps the rest')

// ---- emblems: inside their square, the same on both sides but for Stone's split, no two alike
const coverage = FACTION_IDS.map((f) => {
  const shapes = emblemShapes(f)
  for (const s of shapes) for (const [x, y] of s.outline) assert.ok(Math.abs(x) <= 1.001 && Math.abs(y) <= 1.001, `${f} stays in its square`)
  const cells: boolean[] = []
  let odd = 0
  for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) {
    const x = (i + 0.5) / 20 - 1
    const y = (j + 0.5) / 20 - 1
    const on = shapesDistance(shapes, x, y) < 0
    cells.push(on)
    if (on !== shapesDistance(shapes, -x, y) < 0) odd++
  }
  if (f !== 'stone') assert.ok(odd <= 4, `${f} reads the same from behind (${odd})`)
  const full = cells.filter(Boolean).length / cells.length
  assert.ok(full > 0.1 && full < 0.5, `${f} is neither faint nor a blot (${full})`)
  const field = new DistanceField(shapes)
  assert.ok(Math.abs(field.at(0.3, 0.2) - shapesDistance(shapes, 0.3, 0.2)) < 0.03, `${f}'s field is true`)
  return cells
})
for (let a = 0; a < 4; a++) for (let b = 0; b < a; b++) {
  const both = coverage[a].filter((v, i) => v && coverage[b][i]).length
  const either = coverage[a].filter((v, i) => v || coverage[b][i]).length
  assert.ok(both / either < 0.45, `${FACTION_IDS[a]} and ${FACTION_IDS[b]} are told apart`)
}
for (const f of FACTION_IDS) {
  const g = glyphStrokes(f, makeRng(5))
  assert.deepEqual(g, glyphStrokes(f, makeRng(5)))
  for (const [a, b] of g) assert.ok([a, b].every(([x, y]) => Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5), `${f}'s glyphs keep to their cell`)
}

// ---- cloth: held where it is held, always moving, never torn, no jump when the clock goes round
{
  const spot = { u: 0.7, d: 1, length: 3.1, side: false, phase: 1.3, along: 4 }
  let most = 0
  const seen = new Set<string>()
  for (let t = 0; t < LOOP; t += 0.37) {
    assert.equal(Math.abs(clothOffset({ ...spot, d: 0 }, t, 2).out), 0, 'the top is tied')
    assert.equal(Math.abs(clothOffset({ ...spot, u: 0, side: true }, t, 2).out), 0, "a pennant's edge is tied")
    const { out, lift } = clothOffset(spot, t, 1)
    most = Math.max(most, Math.abs(out))
    seen.add(out.toFixed(2))
    assert.ok(lift >= 0 && lift < 0.3)
    assert.ok(Math.abs(clothOffset(spot, t + 1 / 60, 1).out - out) < 0.06, 'smooth from frame to frame')
  }
  assert.ok(most > 0.3 && most < 1.2, `swings ${most} m`)
  assert.ok(seen.size > 40, 'it flutters')
  assert.ok(Math.abs(clothOffset(spot, 0, 1).out - clothOffset(spot, LOOP, 1).out) < 1e-6, 'the loop closes')
  assert.equal(clothOffset(spot, 3, 0).out, clothOffset(spot, 9, 0).out, 'no wind, no motion')
  for (const w of CLOTH.waves) assert.ok(CLOTH_GLSL.includes(String(w[3])), 'the shader has the same waves')
  assert.equal(stepClock(5, NaN), 5)
  assert.equal(stepClock(5, -1), 5)
  assert.ok(stepClock(5, 90) <= 5.1001, 'a long sleep is one short tick')
  assert.ok(stepClock(LOOP - 0.01, 0.05) < 0.1)
}
for (const f of FACTION_IDS) for (const k of ['war', 'pennant', 'bunting'] as const) {
  for (let u = 0; u <= 1; u += 0.05) assert.ok(hemAt(f, k, u) > 0.6 && hemAt(f, k, u) <= 1.0001)
}

// ---- the sculptor: a ball comes out round, closed and facing outwards
{
  const g = sculpt((x, y, z) => Math.hypot(x, y, z) - 0.5, { min: [-0.7, -0.7, -0.7], max: [0.7, 0.7, 0.7] }, 0.07)
  const p = g.attributes.position
  const n = g.attributes.normal
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getY(i), p.getZ(i))
    assert.ok(Math.abs(r - 0.5) < 0.01)
    assert.ok((p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i)) / r > 0.99)
  }
  const edges = new Map<string, number>()
  const ix = g.index!.array
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < ix.length; i += 3) {
    for (const [s, e] of [[0, 1], [1, 2], [2, 0]]) edges.set(`${ix[i + s]}>${ix[i + e]}`, 1)
    a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]); c.fromBufferAttribute(p, ix[i + 2])
    assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).dot(a) > 0, 'wound outwards')
  }
  for (const e of edges.keys()) assert.ok(edges.has(e.split('>').reverse().join('>')), 'no holes')
}

// ---- figures: a natural build (1.8 m), elbows that bend
for (const f of FACTION_IDS) for (const arm of FIGURES[f].arms) {
  const v = (a: readonly number[], b: readonly number[]): THREE.Vector3 => new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const upper = v(arm.shoulder, arm.elbow)
  const fore = v(arm.elbow, arm.wrist)
  assert.ok(upper.length() > 0.25 && upper.length() < 0.34, `${f}'s upper arm ${upper.length()}`)
  assert.ok(fore.length() > 0.2 && fore.length() < 0.34, `${f}'s forearm ${fore.length()}`)
  const bend = (upper.angleTo(fore) * 180) / Math.PI
  assert.ok(bend > 35 && bend < 145, `${f}'s elbow bends ${bend}`)
}

// ---- pictures: in colour, with relief, the same from the same seed
for (const f of FACTION_IDS) {
  const theme = resolveTheme({ faction: f, seed: 3 })
  const { map, relief } = clothTexture(theme, 'war', 128)
  assert.deepEqual(map.image.data, clothTexture(theme, 'war', 128).map.image.data)
  assert.equal(map.colorSpace, THREE.SRGBColorSpace)
  assert.equal(relief.colorSpace, THREE.NoColorSpace)
  const s = stoneTexture(theme, 64).image.data as Uint8Array
  for (const ch of [0, 1, 2]) {
    let [lo, hi] = [255, 0]
    for (let i = ch; i < s.length; i += 4) { lo = Math.min(lo, s[i]); hi = Math.max(hi, s[i]) }
    assert.ok(hi - lo > 40, `${f}'s stone has relief and tone`)
  }
}

// ---- every builder, every faction: sound numbers, the same again from the same seed, all of it freed
const makers = {
  war: (t: Parameters<typeof createFactionBanner>[0]) => createFactionBanner(t),
  pennant: (t: Parameters<typeof createFactionBanner>[0]) => createFactionBanner(t, { kind: 'pennant' }),
  bunting: (t: Parameters<typeof createFactionBanner>[0]) => createFactionBanner(t, { kind: 'bunting', span: 6 }),
  guardian: (t: Parameters<typeof createFactionBanner>[0]) => createGuardianStatue(t),
  centerpiece: (t: Parameters<typeof createFactionBanner>[0]) => createPlazaCenterpiece(t),
}
for (const f of FACTION_IDS) for (const [name, make] of Object.entries(makers)) {
  const theme = { faction: f, seed: 7, detail: 'low' as const }
  const one = make(theme)
  const two = make(theme)
  assert.equal(print(one), print(two), `${f} ${name} repeats`)
  if (name === 'centerpiece') assert.notEqual(print(one), print(make({ ...theme, seed: 8 })), `${f}'s seed changes its ${name}`)
  let freed = 0
  let owned = 0
  for (const m of meshes(one)) {
    const g = m.geometry as THREE.BufferGeometry
    for (const [key, at] of Object.entries(g.attributes)) for (const v of at.array) if (!Number.isFinite(v)) assert.ok(false, `${f} ${name} ${key} is not a number`)
    const n = g.attributes.position.count
    if (g.index) for (const i of g.index.array) if (i >= n) assert.ok(false, `${f} ${name} index`)
    for (const thing of [g, m.material as THREE.Material]) {
      owned++
      thing.addEventListener('dispose', () => { freed++ })
    }
  }
  // Sparks and flames are placed by their shaders.
  const box = new THREE.Box3()
  for (const m of meshes(one)) if (m.name !== 'motes' && m.name !== 'fire') box.expandByObject(m)
  assert.ok(box.min.y > -0.1 && box.max.y > 1, `${f} ${name} stands on the ground (${box.min.y})`)
  const clockwork = one.object.children.map((c) => c.rotation.y + c.position.y)
  for (let i = 0; i < 40; i++) one.update(0.05)
  if (name === 'centerpiece' && (f === 'gale' || f === 'stone')) {
    assert.notEqual(JSON.stringify(one.object.children.map((c) => c.rotation.y + c.position.y)), JSON.stringify(clockwork), `${f}'s floating stone moves`)
  }
  const scene = new THREE.Scene()
  scene.add(one.object)
  one.dispose()
  one.dispose()
  assert.equal(scene.children.length, 0, 'out of the scene')
  assert.ok(freed >= owned, `${f} ${name} freed ${freed} of ${owned}`)
}
{
  // Copies cost no more draw calls, and a collider turns and scales with its copy.
  const many = createFactionBanner('stone', { placements: [{ x: 3, z: 4 }, { x: -3, z: 4, yaw: 1 }, { x: 0, z: 9, scale: 2 }] })
  assert.equal(meshes(many).length, 2)
  assert.equal(many.colliders.length, 3)
  assert.ok(distanceToPolygon(many.colliders[2].points.map(([x, z]) => ({ x, z })), 0, 9) <= 0)
  many.dispose()
  const none = createFactionBanner('gale', { placements: [] })
  assert.equal(meshes(none).length, 0)
  none.dispose()
}

// ---- a whole base: cheap enough for a phone, and nobody is walled in
const BUDGET: Record<Detail, number> = { low: 82_000, medium: 142_000, high: 260_000 }
for (const f of FACTION_IDS) {
  for (const detail of ['low', 'medium'] as const) {
    const s = createCityLandmarksSystem({ faction: f, seed: 1, detail })
    assert.ok(s.cost.calls <= 26, `${f}: ${s.cost.calls} draw calls`)
    assert.ok(s.cost.triangles <= BUDGET[detail], `${f} ${detail}: ${s.cost.triangles} triangles`)
    console.log(`  ${f} ${detail}: ${s.cost.calls} calls, ${Math.round(s.cost.triangles / 1000)}k triangles`)
    s.object.traverse((o) => assert.ok(!(o instanceof THREE.Light), 'adds no lights'))
    s.setWind(NaN)
    s.update(1 / 60)
    s.dispose()
  }
}
for (const f of FACTION_IDS) for (let seed = 0; seed < 12; seed++) {
  const layout = starterBaseLayout(f, seed)
  const p = basePlacements(layout)
  assert.ok(p.war.length >= 6 && p.pennants.length >= 8 && p.buntings.length >= 3, `${f} ${seed} is dressed (${p.war.length}, ${p.pennants.length}, ${p.buntings.length})`)
  // Every footing as a circle that holds it.
  const round: [number, number, number][] = [
    [p.centerpiece!.x, p.centerpiece!.z, CENTERPIECE.reach * 1.16],
    ...p.guardians.map((g): [number, number, number] => [g.x, g.z, GUARDIAN.reach * 1.42]),
    ...[...p.war, ...p.pennants].map((g): [number, number, number] => [g.x, g.z, 0.3]),
    ...p.buntings.filter((b) => b.posts).flatMap((b) => [-1, 1].map((s): [number, number, number] => [b.x + (s * Math.cos(b.yaw ?? 0) * b.span) / 2, b.z - (s * Math.sin(b.yaw ?? 0) * b.span) / 2, 0.3])),
  ]
  const free = (x: number, z: number): boolean => isWalkable(layout, x, z) && round.every(([cx, cz, r]) => Math.hypot(x - cx, z - cz) >= r + 0.5)
  assert.ok(free(layout.spawn.x, layout.spawn.z), `${f} ${seed}: the spawn is clear`)
  const cell = 0.25
  const key = (i: number, j: number): number => (i + 400) * 1000 + j + 400
  const seen = new Set<number>()
  const queue: [number, number][] = [[Math.round(layout.spawn.x / cell), Math.round(layout.spawn.z / cell)]]
  while (queue.length) {
    const [i, j] = queue.pop()!
    if (seen.has(key(i, j)) || !free(i * cell, j * cell)) continue
    seen.add(key(i, j))
    queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  for (const spot of layout.interactions) {
    let near = false
    for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) near ||= seen.has(key(Math.round(spot.x / cell) + di, Math.round(spot.z / cell) + dj))
    assert.ok(near, `${f} ${seed}: ${spot.id} can be reached`)
  }
  for (const n of layout.npcs) for (const [x, z, r] of round) assert.ok(Math.hypot(n.x - x, n.z - z) > r + 0.4, `${f} ${seed}: ${n.id} has room`)
}
assert.equal(plazaPlacements(5, 5).centerpiece!.x, 5)
assert.ok(BANNER.war.top - BANNER.war.length > 1.2)

console.log('city landmarks: ok')

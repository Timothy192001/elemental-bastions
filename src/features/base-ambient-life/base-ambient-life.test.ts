// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-ambient-life/base-ambient-life.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import type { Citizen } from '../../bases/city-details/living-citizens/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import type { CityAudioEngine } from '../../bases/city-expansion/city-audio/index.ts'
import { FACTION_IDS, makeRng } from '../../bases/core/index.ts'
import { plots } from '../../bases/integration/city-details/construction.ts'
import { CITY_SEED, planCityDetails, sideOf } from '../../bases/integration/city-details/plan.ts'
import { buildShapes } from '../../bases/walker/index.ts'
import { Brazier } from './brazier.ts'
import { hangOf, swayWalls } from './cloth.ts'
import { TownDust, type Borrowed } from './dust.ts'
import { Hum } from './hum.ts'
import { BRAZIER, FEET, HUMS, REST, SPOTS, SWAY, SWAY_GLSL, Tread, brazierSpot, nextPhrase, swayOut } from './rules.ts'

// ---- the wind: never into the wall, no jump where the clock goes round, nothing at the pole
for (let t = 0; t < SWAY.loop; t += 0.37) for (let d = 0; d <= 3; d += 0.25) for (const p of [0, 1.3, 5]) {
  const out = swayOut(d, p, t)
  assert.ok(out >= 0 && out < 0.35, `${out} m out at ${d}`)
  assert.ok(Math.abs(out - swayOut(d, p, t + SWAY.loop)) < 1e-9)
  assert.ok(Math.abs(swayOut(d, p, t + 1 / 30) - out) < 0.02, 'gentle')
}
assert.equal(swayOut(0, 2, 9), 0)
assert.ok(!/undefined|NaN/.test(SWAY_GLSL))

// ---- the wall banners of all four factions
for (const f of FACTION_IDS) {
  const { layout } = planCityDetails(f, CITY_SEED)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { height: 5, watchtowers: 1, stairs: false, textureSize: 64, detail: 'lite' }))
  const { inner } = layout.walls
  const found: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = []
  walls.group.traverse((o) => { if (o instanceof THREE.Mesh && o.material.name === 'fort-cloth') found.push(o) })
  assert.equal(found.length, 1)
  const [cloth] = found
  const { geometry, material } = cloth
  const { hang, banners } = hangOf(geometry, inner)
  assert.ok(banners >= 12, `${f}: ${banners} banners`)
  const p = geometry.attributes.position
  let hung = 0
  for (let i = 0; i < p.count; i++) {
    const [x, z, down] = [hang[i * 4], hang[i * 4 + 1], hang[i * 4 + 2]]
    if (!x && !z) {
      assert.equal(down, 0)
      continue
    }
    hung++
    assert.ok(Math.abs(Math.hypot(x, z) - 1) < 1e-5 && down >= 0 && down < 4)
    assert.ok(p.getX(i) * x + p.getZ(i) * z < 0, `${f}: it leans into the yard, away from its wall`)
  }
  assert.ok(hung > banners * 24)
  const time = { value: 0 }
  const sways = swayWalls(walls.group, inner, time)
  assert.equal(sways?.banners, banners)
  const now = cloth.material
  assert.ok(now !== material && now.name === 'fort-cloth' && now.customProgramCacheKey() !== material.customProgramCacheKey())
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: '' }
  now.onBeforeCompile(shader as never, null as never)
  assert.ok(shader.uniforms.uHang === time && shader.vertexShader.includes('aHang.xy * ebalOut.x') && shader.vertexShader.includes('objectNormal.y += ebalOut.y'))
  sways!.off()
  assert.equal(cloth.material, material, 'the walls have their own cloth back')
  walls.dispose()
}

// ---- the brazier's place
for (const f of FACTION_IDS) {
  const plan = planCityDetails(f, CITY_SEED)
  const side = sideOf(plan.layout, 'marketplace')
  const keep = [...plan.waypoints, ...plan.points]
  const at = brazierSpot(side, [], keep)!
  assert.ok(at && at.x * side > 20, 'by the market')
  assert.ok(plots.every((p) => Math.hypot(p.x - at.x, p.z - at.z) > 5), 'off the building plots')
  const block = buildShapes([{ kind: 'box', minX: at.x - 1, maxX: at.x + 1, minZ: at.z - 1, maxZ: at.z + 1, height: 2 }])
  const next = brazierSpot(side, block, keep)
  assert.ok(next && Math.hypot(next.x - at.x, next.z - at.z) > 1, 'another place where something stands')
  assert.equal(brazierSpot(side, buildShapes([{ kind: 'box', minX: -50, maxX: 50, minZ: -50, maxZ: 50, height: 2 }]), []), null)
}
assert.ok(SPOTS.every((s) => s.x > 13.4), 'the middle of the yard stays open')
{
  const b = new Brazier({ x: 5, z: 6 }, 'low', 1, false)
  const mesh = b.group.children[0] as THREE.Mesh
  assert.ok(mesh.geometry.attributes.position.count / 3 < 900)
  assert.ok([...(mesh.geometry.attributes.position.array as Float32Array)].every(Number.isFinite))
  mesh.geometry.computeBoundingBox()
  assert.ok(Math.abs(mesh.geometry.boundingBox!.min.y) < 0.03, 'it stands on the ground')
  for (let i = 0; i < 60 * 30; i++) b.update(1 / 30, 1)
  assert.ok(b.sparks.strikes >= 60 / BRAZIER.crackle[1] - 1 && b.sparks.strikes <= 60 / BRAZIER.crackle[0], `${b.sparks.strikes} crackles a minute`)
  const { strikes } = b.sparks
  for (let i = 0; i < 900; i++) b.update(1 / 30, SWAY.calm)
  assert.equal(b.sparks.strikes, strikes, 'Reduce motion: only the slow sparks')
  b.dispose()
}

// ---- feet
{
  const t = new Tread()
  let n = 0
  let left = 0
  for (let i = 0; i < 300; i++) if (t.step(1.2, 1 / 30)) { n++; left += t.side === 1 ? 1 : 0 }
  assert.ok(n >= 19 && n <= 20 && Math.abs(left - n / 2) <= 1, `${n} steps in 12 m`)
  assert.ok(!t.step(0.1, 100), 'who only shifts about makes none')

  const kicks: number[][] = []
  let gone = false
  const from: Borrowed = {
    CityDust: class {
      kicks = { mesh: new THREE.Mesh() }
      kick(_k: 'sprint', _on: 'dirt', hard: number, x: number, y: number, z: number): void { kicks.push([hard, x, y, z]) }
      update(): void {}
      dispose(): void { gone = true }
    },
    CityGround: class { level = 1; at(_v: 'outpost', x: number): string { return x > 5 ? 'stone' : 'dirt' } },
  }
  const inside = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }
  const scene = new THREE.Scene()
  assert.equal(TownDust.make(scene, 'stone', 'low', inside, 1, {}), null, 'without the hero\'s dust there is none')
  const dust = TownDust.make(scene, 'stone', 'low', inside, 1, from)!
  const who = (x: number, z: number, speed = 1): Citizen =>
    ({ id: 1, role: 'villager', x, z, yaw: 0, speed, state: 'walk', attending: false, partner: -1, speaking: false, waypoint: '' })
  const earth = who(0, 0)
  const others = [who(8, 0), who(0, 12), who(1, 1, 0)] // on paving, up on the wall, standing
  for (let i = 0; i < 90; i++) dust.walk([earth, ...others], 1 / 30, { x: 0, z: 0 })
  assert.ok(kicks.length >= 4 && kicks.length <= 6, `${kicks.length} puffs in 3 m`)
  assert.ok(kicks.every(([hard, x, y]) => hard === FEET.hard && Math.abs(x) < 0.1 && y === 0))
  const before = kicks.length
  for (let i = 0; i < 90; i++) dust.walk([earth], 1 / 30, { x: 0, z: FEET.near.low + 1 })
  assert.equal(kicks.length, before, 'none where nobody sees it')
  dust.dispose()
  assert.ok(gone)
}

// ---- the hum
const SCALE = [146.83, 155.56, 196, 220, 261.63]
for (const f of FACTION_IDS) {
  const h = HUMS[f]
  for (const hz of h.notes) assert.ok(SCALE.some((s) => Math.abs((((Math.log2(hz / s) % 1) + 1.5) % 1) - 0.5) < 0.004), `${f}: ${hz} Hz is in the music's scale`)
  const rnd = makeRng(3)
  const p = { low: 0, high: 0, seconds: 0 }
  let last = 0
  for (let i = 0; i < 200; i++) {
    nextPhrase(h, rnd, p)
    assert.ok(p.high !== last && h.notes.includes(p.high) && p.low === h.notes[0])
    assert.ok(p.seconds >= h.breath[0] + h.breath[1] + h.breath[2] + REST[0])
    last = p.high
  }
}
assert.equal(new Set(FACTION_IDS.map((f) => HUMS[f].vowel.join())).size, 4, 'four voices')
{
  type Graph = ConstructorParameters<typeof Hum>[1]
  let made = 0
  let stopped = 0
  const set: [number, number][] = []
  const param = () => ({ value: 0, setTargetAtTime(v: number, at: number) { set.push([v, at]) } })
  const node = () => {
    made++
    return { gain: param(), frequency: param(), detune: param(), Q: param(), type: '', connect: (to: unknown) => to, disconnect() {} }
  }
  const ctx = { currentTime: 0, createGain: node, createBiquadFilter: node, createOscillator: () => ({ ...node(), start() {}, stop() { stopped++ } }) }
  const graph = { ctx, city: {}, nodes: [] as unknown[], endless: [] as unknown[] } as unknown as Graph
  const hum = new Hum({ faction: 'gale', seed: 1 } as Pick<CityAudioEngine, 'faction' | 'seed'>, graph)
  const nodes = made
  assert.equal(graph.nodes.length, nodes, 'they end with the city')
  assert.equal(graph.endless.length, 5)
  for (let t = 0; t < 60; t += 1 / 30) {
    ctx.currentTime = t
    hum.update(true)
  }
  assert.ok(hum.phrases >= 4 && hum.phrases <= 7, `${hum.phrases} phrases a minute`)
  assert.equal(made, nodes, 'nothing is made while they sing')
  assert.ok(set.length < 80, 'a phrase is a few ramps, not one a frame')
  hum.update(false)
  assert.equal(set.at(-1)![0], 0, 'silent once the yard is left')
  const { phrases } = hum
  ctx.currentTime = 200
  hum.update(false)
  assert.equal(hum.phrases, phrases)
  hum.dispose()
  assert.ok(!graph.nodes.length && !graph.endless.length && stopped === 5)
}
console.log('base-ambient-life: ok')

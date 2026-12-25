// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-wall-stone-detail/city-wall-stone-detail.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { planRamparts } from '../../bases/city-expansion/wall-defense/rampartWalkway.ts'
import { RampartVisuals } from '../../bases/city-expansion/wall-defense/rampartVisuals.ts'
import type { FeatureContext } from '../types.ts'
import astra from '../astra-city-realism/register.ts'
import { TILE, WALL_LOOKS } from './looks.ts'
import { carvePixels, layCourses, WallTiles, type Pixels } from './masonry.ts'
import { dressWalls } from './dress.ts'
import plugin from './register.ts'

type Stone = THREE.MeshStandardMaterial

// the courses fill the tile, and no upright joint runs on through the course above
for (const f of FACTION_IDS) for (let seed = 1; seed < 9; seed++) {
  const courses = layCourses(WALL_LOOKS[f], seed)
  assert.equal(courses[0].from, 0)
  assert.equal(courses.at(-1)!.to, TILE)
  courses.forEach((c, i) => {
    const next = courses[(i + 1) % courses.length]
    if (i + 1 < courses.length) assert.equal(c.to, next.from)
    assert.ok(c.to - c.from > 0.2, `${f}: a course of ${c.to - c.from} m`)
    c.cuts.forEach((x, k) => {
      const wide = k ? x - c.cuts[k - 1] : x + TILE - c.cuts.at(-1)!
      assert.ok(wide > 0.2, `${f}: a block ${wide} m wide`)
      for (const y of next.cuts) assert.ok(Math.min(Math.abs(x - y), TILE - Math.abs(x - y)) > 0.05, `${f}: joints in line`)
    })
  })
}

// each faction's stone is its own colour
const N = 128
const mean = (p: Pixels): number[] => [0, 1, 2].map((i) => {
  let sum = 0
  for (let k = i; k < p.color.length; k += 4) sum += p.color[k]
  return sum / (N * N)
})
const pixels = {} as Record<FactionId, Pixels>
for (const f of FACTION_IDS) pixels[f] = await carvePixels(f, N)
const { tide, stone, flame, gale } = Object.fromEntries(FACTION_IDS.map((f) => [f, mean(pixels[f])])) as Record<FactionId, number[]>
const light = (c: number[]): number => (c[0] + c[1] + c[2]) / 3
assert.ok(tide[2] > tide[0] + 15 && light(tide) > 140, `Tide is ice-pale: ${tide}`)
assert.ok(stone[0] > stone[2] + 25 && light(stone) > 80 && light(stone) < 160, `Stone is earthy: ${stone}`)
assert.ok(light(flame) < 85 && Math.max(...flame) - Math.min(...flame) < 14, `Flame is dark basalt: ${flame}`)
assert.ok(light(gale) > 170 && gale[0] > gale[2], `Gale is pale limestone: ${gale}`)
assert.deepEqual((await carvePixels('gale', N)).color, pixels.gale.color, 'the same every time')
for (const f of FACTION_IDS) {
  let hot = 0
  for (let k = 0; k < N * N * 4; k += 4) if (pixels[f].surface[k] > 100) hot++
  assert.ok(f === 'flame' ? hot > 0 && hot < N * N * 0.03 : hot === 0, `${f}: ${hot} hot`)
}

// one material: laid on over what was there, and off again
{
  const tiles = new WallTiles(pixels.stone, N)
  const g = new THREE.BoxGeometry()
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(0.3), 3))
  const m = new THREE.MeshStandardMaterial({ name: 'fort-masonry', vertexColors: true, color: 0x123456 })
  let own = 0
  const before = (m.onBeforeCompile = () => { own++ })
  const other = new THREE.MeshStandardMaterial({ name: 'fort-timber' })
  const root = new THREE.Group().add(new THREE.Mesh(g, m), new THREE.Mesh(g, other))
  const undo = dressWalls(root, 'stone', tiles)
  assert.equal(m.map, tiles.at(4).map)
  assert.equal(other.map, null, 'only the stone')
  assert.equal(tiles.at(2.6).map.source, m.map!.source, 'one upload for every scale')
  const s = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
  m.onBeforeCompile(s as never, null as never)
  assert.equal(own, 1)
  assert.ok(s.vertexShader.includes('vWsAt =') && s.fragmentShader.includes('ebwsStreak') && !s.fragmentShader.includes('#include <color_fragment>'))
  assert.ok(Math.abs((s.uniforms.ebwsGain.value as number) - 3) < 1e-3, 'the module\'s tint is evened out')
  const again = dressWalls(root, 'stone', tiles)
  undo()
  again()
  assert.equal(m.map, null)
  assert.equal(m.onBeforeCompile, before)
  assert.equal(m.color.getHex(), 0x123456)
  tiles.dispose()
}

// the real city beside `astra-city-realism`, which changes the same materials and may let go of them first or last
const own = CityWorld.prototype.build
const ctx = { mode: 'city', hook: () => null } as unknown as FeatureContext
const leaveAstra = astra.mount!(ctx) as () => void
const leave = plugin.mount!(ctx) as () => void
const world = new CityWorld({ faction: 'flame', seed: 1, quality: 'low', time: 'goldenHour' })
const { scene } = world
assert.ok(await world.build(async () => {}))
const walls = new Set<Stone>()
scene.traverse((o) => { if (o instanceof THREE.Mesh && /^fort-(masonry|dressed|cap)$/.test(o.material.name)) walls.add(o.material) })
assert.ok(walls.size >= 3)
for (const m of walls) {
  assert.ok(m.customProgramCacheKey().endsWith('|eb-wall-stone'), m.name)
  assert.equal(m.emissiveMap, m.roughnessMap, 'the glow follows the new joints')
}
const raid = new THREE.Group()
raid.name = 'city-defense'
const ramp = new RampartVisuals(planRamparts(world.plan.layout), 'flame')
raid.add(ramp.group)
const rampart = (raid.getObjectByName('wall-defense-stone') as THREE.Mesh).material as Stone
const bare = [rampart.map, rampart.onBeforeCompile, rampart.color.getHex(), rampart.metalness]
for (let i = 0; i < 2; i++) {
  scene.add(raid)
  assert.match(rampart.customProgramCacheKey(), /eb-wall-stone/)
  raid.removeFromParent()
  assert.deepEqual([rampart.map, rampart.onBeforeCompile, rampart.color.getHex(), rampart.metalness], bare, 'left as it came')
}
ramp.dispose()
world.dispose()
for (const m of walls) assert.ok(!/eb-wall-stone/.test(m.customProgramCacheKey()), 'gone with the city')
leave()
leaveAstra()
if (CityWorld.prototype.build !== own) CityWorld.prototype.build = own

console.log('city-wall-stone-detail: ok')

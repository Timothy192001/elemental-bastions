// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-factions/flame/flame.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { isWalkable, LAYOUT, starterBaseLayout } from '../../layout/index.ts'
import * as geo from './geometry.ts'
import { applyFlameOverrides, buildFlameCitySkin, FLAME_THEME, FLAME_TIERS, PART_IDS, planFlameCity, resolveTheme, type FlameTier } from './index.ts'
import { paintedSurfaces } from './materials.ts'
import { PIECES } from './plan.ts'
import { flameMark, paintSurface, TILE, type SurfaceName } from './textures.ts'

const TIERS: FlameTier[] = [1, 2, 3, 4, 5]

// Themes: a district's own changes win, and nonsense is ignored.
{
  assert.deepEqual(resolveTheme(), FLAME_THEME)
  const t = resolveTheme('flame', { ember: 0x00ff00, soot: 9, glow: NaN, silk: undefined, jagged: -1 })
  assert.equal(t.ember, 0x00ff00)
  assert.equal(t.soot, 1)
  assert.equal(t.jagged, 0)
  assert.equal(t.glow, FLAME_THEME.glow)
  assert.equal(t.silk, FLAME_THEME.silk)
  assert.equal(new Set(FACTION_IDS.map((f) => resolveTheme(f).silk)).size, 4, 'each faction flies its own silk')
}

// Plans: the same config gives the same city, another seed breaks the stone differently but moves no wall.
{
  assert.deepEqual(planFlameCity({ seed: 8, tier: 4 }), planFlameCity({ seed: 8, tier: 4 }))
  const a = planFlameCity({ seed: 8, tier: 4 })
  const b = planFlameCity({ seed: 9, tier: 4 })
  assert.notEqual(JSON.stringify(a.pieces.column), JSON.stringify(b.pieces.column))
  const walls = (p: typeof a) => JSON.stringify(p.colliders.filter((c) => c.id.startsWith('wall-')))
  assert.equal(walls(a), walls(b))
  for (const p of [planFlameCity({ seed: NaN, tier: 9 as FlameTier, halfWidth: NaN }), a, b]) {
    for (const id of PIECES) for (const at of p.pieces[id]) assert(Object.values(at).every(Number.isFinite), `${id} is a real place`)
  }
  assert.equal(planFlameCity({ seed: 1, tier: 9 as FlameTier }).config.tier, 5)
}

// Every tier adds to the one before.
for (const tier of TIERS.slice(1)) {
  const now = FLAME_TIERS[tier]
  const before = FLAME_TIERS[(tier - 1) as FlameTier]
  assert(now.wallHeight > before.wallHeight && now.stacks > before.stacks && now.stackHeight > before.stackHeight, `tier ${tier}`)
}

// The kit stands on the starter base's own walls and leaves its people, paths and gate alone.
for (const faction of FACTION_IDS) {
  for (let seed = 0; seed < 12; seed++) {
    const base = starterBaseLayout(faction, seed)
    for (const tier of TIERS) {
      const plan = planFlameCity({ seed, tier, faction })
      const spots = [base.spawn, ...base.npcs, ...base.interactions]
      for (const path of base.paths) for (let k = 0; k <= 20; k++) spots.push({ id: path.id, zone: path.to, yaw: 0, x: path.start.x + ((path.end.x - path.start.x) * k) / 20, z: path.start.z + ((path.end.z - path.start.z) * k) / 20 })
      for (let z = LAYOUT.halfDepth - 2; z < 62; z += 0.5) for (const x of [-4, 0, 4]) spots.push({ id: 'gate', zone: 'war-gate', yaw: 0, x, z })
      const r = LAYOUT.bodyRadius
      for (const s of spots) {
        for (const c of plan.colliders) {
          assert(s.x + r <= c.minX || s.x - r >= c.maxX || s.z + r <= c.minZ || s.z - r >= c.maxZ, `${c.id} stands on ${s.id} (${faction} ${seed} tier ${tier})`)
        }
      }
      // No column or blade in the gate's way.
      for (const id of ['column', 'kerb', 'spout', 'brazier'] as const) {
        for (const p of plan.pieces[id]) assert(!(Math.abs(p.x) < LAYOUT.gateHalf - 0.4 && p.z > LAYOUT.halfDepth), `${id} blocks the gate`)
      }
    }
    assert(isWalkable(base, base.spawn.x, base.spawn.z))
  }
}

// Another size of district: walls follow it.
{
  const p = planFlameCity({ seed: 2, tier: 3, halfWidth: 60, halfDepth: 50 })
  assert.equal(Math.max(...p.colliders.filter((c) => c.id === 'wall-right').map((c) => c.maxX)), 63)
}

// Surfaces: right sizes, seeded, seamless, dark stone and bright heat.
{
  const names = Object.keys(TILE) as SurfaceName[]
  for (const name of names) {
    const m = paintSurface(name, FLAME_THEME, 5, 64)
    assert.equal(m.albedo.length, m.width * m.height * 4)
    assert.deepEqual(m.albedo, paintSurface(name, FLAME_THEME, 5, 64).albedo)
    assert(String(m.albedo) !== String(paintSurface(name, FLAME_THEME, 6, 64).albedo), `${name} changes with the seed`)
    let light = 0
    let up = 0
    for (let i = 0; i < m.albedo.length; i += 4) {
      light += (m.albedo[i] + m.albedo[i + 1] + m.albedo[i + 2]) / 3
      up += m.normal[i + 2]
    }
    const n = m.albedo.length / 4
    if (name !== 'silk' && name !== 'banner') assert(light / n < 90, `${name} is dark: ${light / n}`)
    assert(up / n > 170 && up / n < 254.9, `${name} has relief, not spikes: ${up / n}`)
    if (name === 'banner') continue
    // Opposite edges differ no more than neighbours in the middle do.
    const jump = (x0: number, x1: number): number => {
      let sum = 0
      for (let y = 0; y < m.height; y++) sum += Math.abs(m.albedo[(y * m.width + x0) * 4] - m.albedo[(y * m.width + x1) * 4])
      return sum / m.height
    }
    let widest = 0
    for (let x = 0; x < m.width - 1; x++) widest = Math.max(widest, jump(x, x + 1))
    assert(jump(m.width - 1, 0) <= widest + 4, `${name} tiles`)
  }
  const heat = (name: SurfaceName): number => Math.max(...paintSurface(name, FLAME_THEME, 5, 64).albedo.filter((_, i) => i % 4 === 3))
  assert(heat('lava') > 230)
  assert.equal(heat('iron'), 0)
  assert(paintSurface('iron', FLAME_THEME, 5, 64).orm.some((v, i) => i % 4 === 2 && v > 250), 'bare iron is metal')
  assert.equal(flameMark(3, 3), 0)
  assert(flameMark(0, -0.8) > 0.9)
}

// Shapes: whole numbers everywhere, faces outward, and every attribute the materials read.
{
  const closed: [string, THREE.BufferGeometry][] = [
    ['wall', geo.wallGeometry(7, true)], ['merlon', geo.merlonGeometry(false)], ['column', geo.columnGeometry(1)], ['blade', geo.bladeGeometry(1)],
    ['pike', geo.pikeGeometry(false)], ['band', geo.bandGeometry(false)], ['drum', geo.drumGeometry(7, true)], ['arch', geo.archGeometry(7)],
    ['stack', geo.stackStoneGeometry(20, false)], ['stack iron', geo.stackIronGeometry(20, true)], ['kerb', geo.kerbGeometry(1, false)],
    ['grate', geo.grateGeometry(false)], ['brazier', geo.brazierGeometry(false)], ['coals', geo.coalsGeometry(1)], ['rod', geo.rodGeometry(false)], ['spout', geo.spoutGeometry()],
  ]
  const open: [string, THREE.BufferGeometry][] = [
    ['stack fire', geo.stackGlowGeometry(20)], ['banner', geo.bannerGeometry(false)], ['fall', geo.fallGeometry(false)], ['pools', geo.poolsGeometry(planFlameCity({ seed: 1, tier: 3 }).lava)],
  ]
  for (const [name, g] of [...closed, ...open]) {
    for (const key of ['position', 'normal', 'uv', 'aHeat']) {
      const a = g.getAttribute(key)
      assert(a, `${name} has ${key}`)
      for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) throw new Error(`${name} ${key} ${i}`)
    }
  }
  for (const [name, g] of closed) {
    const p = g.getAttribute('position')
    let volume = 0
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let i = 0; i < p.count; i += 3) volume += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6
    assert(volume > 0, `${name} faces outward: ${volume}`)
  }
  const fall = geo.fallGeometry(false).getAttribute('normal')
  assert(fall.getY(3) > 0.3, 'a lavafall is seen from above')
}

// The city: cheap enough for a phone, alive, and gone without a trace.
for (const tier of TIERS) {
  for (const detail of ['full', 'lite'] as const) {
    const city = buildFlameCitySkin({ seed: 4, tier, detail, textureSize: 32 })
    assert(city.stats.drawCalls <= 28, `${city.stats.drawCalls} draw calls`)
    assert(city.stats.triangles <= (detail === 'lite' ? 92000 : 175000), `tier ${tier} ${detail}: ${city.stats.triangles} triangles`)
    assert.deepEqual(city.group.children.map((c) => c.name), PART_IDS.map((id) => `flame-${id}`))
    let lights = 0
    city.group.traverse((o) => void (lights += o instanceof THREE.Light ? 1 : 0))
    assert.equal(lights, 0, 'no lights of its own, so nothing recompiles')
    city.dispose()
  }
}
assert.equal(paintedSurfaces(), 0, 'every texture is given back')
{
  const scene = new THREE.Scene()
  const a = buildFlameCitySkin({ seed: 4, tier: 3, detail: 'lite', textureSize: 32 })
  const shared = paintedSurfaces()
  const b = buildFlameCitySkin({ seed: 4, tier: 5, detail: 'lite', textureSize: 32 })
  assert.equal(paintedSurfaces(), shared, 'two districts of one look share their textures')
  scene.add(a.group, b.group)

  const { uTime, uGlow } = a.materials.clock
  a.update(1 / 60)
  assert(Math.abs(uTime.value - 1 / 60) < 1e-9)
  for (const bad of [NaN, -1, 0]) a.update(bad)
  assert(Math.abs(uTime.value - 1 / 60) < 1e-9, 'a bad step is no step')
  a.update(50)
  assert(uTime.value < 0.2, 'a long stall does not jump')
  const seen = new Set<number>()
  for (let i = 0; i < 300; i++) {
    a.update(0.05)
    seen.add(Math.round(uGlow.value * 100))
  }
  assert(seen.size > 8, 'the glow breathes')
  assert.equal(b.materials.clock.uTime.value, 0, 'each city keeps its own time')

  const other = new THREE.Group()
  const old = new THREE.MeshBasicMaterial()
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), old)
  wall.userData.citySurface = 'masonry'
  const plain = new THREE.Mesh(new THREE.BoxGeometry(), old)
  plain.userData.citySurface = 'toString'
  other.add(wall, plain)
  const undo = applyFlameOverrides(other, a.materialOverrides)
  assert.equal(wall.material as unknown, a.materialOverrides.masonry)
  assert.equal(plain.material, old)
  undo()
  assert.equal(wall.material, old)

  let freed = 0
  a.group.traverse((o) => void (o instanceof THREE.Mesh && o.geometry.addEventListener('dispose', () => freed++)))
  a.dispose()
  a.dispose()
  assert(freed > 15)
  assert.equal(scene.children.length, 1)
  assert.equal(paintedSurfaces(), shared, 'the other district keeps the textures')
  b.dispose()
  assert.equal(paintedSurfaces(), 0)
}

console.log('flame city: all checks passed')

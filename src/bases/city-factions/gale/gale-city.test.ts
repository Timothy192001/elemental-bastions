// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-factions/gale/gale-city.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { bridgeAt, buildGaleCitySkin, floorAt, frontAt, GALE, GALE_PALETTES, GALE_SURFACES, planGaleCity, resolveGaleTheme, type GalePlan, type GaleTier } from './index.ts'
import { texturesHeld } from './materials.ts'
import { gustAt, omega, stepClock, vaneSpeed, vaneYaw, WIND } from './motion.ts'
import { paintSurface } from './textures.ts'

const TIERS: readonly GaleTier[] = [1, 2, 3, 4, 5]
let passed = 0
const test = (name: string, run: () => void): void => {
  try {
    run()
    passed++
  } catch (e) {
    throw new Error(`${name}: ${e instanceof Error ? e.message : String(e)}`)
  }
}

test('the same seed plans the same city, another seed another', () => {
  for (const tier of TIERS) {
    assert.deepEqual(planGaleCity({ seed: 5, tier }), planGaleCity({ seed: 5, tier }))
    assert.notEqual(JSON.stringify(planGaleCity({ seed: 5, tier })), JSON.stringify(planGaleCity({ seed: 6, tier })))
  }
})

test('a tier adds a terrace, a stair and a sky-bridge', () => {
  for (const tier of TIERS) {
    const p = planGaleCity({ seed: 3, tier })
    assert.equal(p.terraces.length, tier + 1)
    assert.equal(p.stairs.length, tier)
    assert.equal(p.bridges.length, tier)
    assert.equal(p.pavilions.filter((q) => q.great).length, 1)
    assert.ok(p.houses.length >= tier, 'people live here')
  }
})

const eachPlan = (run: (p: GalePlan, name: string) => void): void => {
  for (const tier of TIERS) for (let seed = 0; seed < 40; seed++) run(planGaleCity({ seed, tier }), `seed ${seed} tier ${tier}`)
}

test('a person can walk from the forecourt up every stair and out over every bridge', () => {
  eachPlan((p, name) => {
    for (const s of p.stairs) {
      let y = floorAt(p, s.x, s.foot + 0.5)
      assert.equal(y, p.terraces[s.level - 1].y, `${name}: foot of stair ${s.level}`)
      for (let z = s.foot + 0.5; z > s.top - 0.6; z -= 0.1) {
        const next = floorAt(p, s.x, z)
        assert.ok(next !== null && y !== null && Math.abs(next - y) < 0.3, `${name}: stair ${s.level} breaks off`)
        y = next
      }
      assert.equal(y, p.terraces[s.level].y, `${name}: top of stair ${s.level}`)
    }
    for (const b of p.bridges) {
      let y = floorAt(p, b.from.x - b.side * 0.5, b.from.z)
      assert.equal(y, b.from.y, `${name}: bridge ${b.level} leaves its terrace`)
      for (let t = 0; t <= 1; t += 0.01) {
        const q = bridgeAt(b, t)
        const next = floorAt(p, q.x, q.z)
        assert.ok(next !== null && y !== null && Math.abs(next - y) < 0.35, `${name}: bridge ${b.level} breaks off at ${t}`)
        y = next
      }
    }
  })
})

test('houses, stairs and pavilions keep out of one another', () => {
  eachPlan((p, name) => {
    for (const h of p.houses) {
      for (const s of p.stairs) {
        if (p.terraces[s.level - 1].y === h.y) assert.ok(Math.abs(s.x - h.x) > GALE.stairHalf + h.width / 2, `${name}: house on a stair`)
      }
      for (const o of p.houses) if (o !== h && o.y === h.y) assert.ok(Math.abs(o.x - h.x) > (o.width + h.width) / 2 + 1, `${name}: houses touch`)
      for (const q of p.pavilions) {
        if (q.y === h.y && !q.great) assert.ok(Math.abs(q.x - h.x) > q.radius + h.width / 2, `${name}: house in a pavilion`)
      }
    }
    for (const q of p.pavilions) for (const s of p.stairs) {
      if (p.terraces[s.level - 1].y !== q.y) continue
      assert.ok(Math.abs(q.x - s.x) > q.radius + GALE.stairHalf || q.z + q.radius < s.top, `${name}: pavilion on a stair`)
    }
    for (const a of p.stacks) for (const b of p.stacks) {
      if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.radius + b.radius, `${name}: stacks run together`)
    }
    for (let i = 1; i < p.terraces.length; i++) {
      for (let x = -20; x <= 20; x += 2) assert.ok(frontAt(p.terraces[i - 1], x) - frontAt(p.terraces[i], x) > 7, `${name}: terrace ${i} too shallow`)
    }
  })
})

test('the clock goes round without a jump', () => {
  assert.equal(stepClock(5, Number.NaN), 5)
  assert.equal(stepClock(5, -1), 5)
  assert.ok(stepClock(WIND.period - 0.01, 0.02) < 0.02)
  for (const n of [WIND.gust, WIND.gust2, WIND.flutter, WIND.ripple, WIND.chime]) {
    assert.ok(Math.abs(Math.sin(omega(n) * WIND.period + 0.4) - Math.sin(0.4)) < 1e-9)
  }
  assert.ok(Math.abs(gustAt(9, 4, 0) - gustAt(9, 4, WIND.period)) < 1e-9)
  for (let t = 0; t < WIND.period; t += 1.7) assert.ok(gustAt(20, -30, t) > 0.4 && gustAt(20, -30, t) < 1.3)
  assert.equal(vaneSpeed(1, 1, 3, 0), 0)
  // into the wind, give or take
  const yaw = vaneYaw(2, 3, 7, 1)
  assert.ok(Math.sin(yaw) * WIND.x + Math.cos(yaw) * WIND.z < -0.9)
})

test('settings are kept within bounds', () => {
  const t = resolveGaleTheme({ seed: -3.5, tier: 9 as GaleTier, variations: { wind: 99, weathering: -1, clouds: Number.NaN, palette: { cloth: 0x123456 } } })
  assert.equal(t.tier, 5)
  assert.equal(t.wind, 2)
  assert.equal(t.weathering, 0)
  assert.equal(t.clouds, 1)
  assert.equal(t.palette.cloth, 0x123456)
  assert.equal(t.palette.stone, GALE_PALETTES.gale.stone)
  assert.equal(t.faction, 'gale')
})

test('painted surfaces have grain and relief, and only brass is metal', () => {
  const size = 64
  for (const s of GALE_SURFACES) {
    const b = paintSurface(s, size)
    let low = 255
    let high = 0
    let metal = 0
    let bent = 0
    for (let i = 0; i < size * size; i++) {
      low = Math.min(low, b.albedo[i * 4])
      high = Math.max(high, b.albedo[i * 4])
      metal += b.orm[i * 4 + 2] / 255
      if (Math.abs(b.normal[i * 4] - 127) + Math.abs(b.normal[i * 4 + 1] - 127) > 3) bent++
    }
    assert.ok(high - low > 20, `${s} is flat paint`)
    assert.ok(bent > size, `${s} has no relief`)
    if (s === 'brass') assert.ok(metal / (size * size) > 0.6)
    else assert.equal(metal, 0)
  }
})

test('every tier builds sound geometry within the phone budget', () => {
  for (const tier of TIERS) {
    const city = buildGaleCitySkin({ seed: 11, tier, variations: { detail: 'low' } })
    city.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const g = o.geometry as THREE.BufferGeometry
      for (const [name, a] of Object.entries(g.attributes)) {
        // per copy, or per corner
        const want = a instanceof THREE.InstancedBufferAttribute ? (o as THREE.InstancedMesh).count : g.attributes.position.count
        assert.equal(a.count, want, `${o.name}: ${name}`)
        assert.ok((a.array as Float32Array).every(Number.isFinite), `${o.name}: ${name} has a hole`)
      }
      if (o instanceof THREE.InstancedMesh) assert.ok((o.instanceMatrix.array as Float32Array).every(Number.isFinite), o.name)
    })

    assert.ok(city.cost.drawCalls <= 32, `tier ${tier}: ${city.cost.drawCalls} draw calls`)
    assert.ok(city.cost.triangles < 210_000, `tier ${tier}: ${city.cost.triangles} triangles`)
    city.dispose()
  }
})

test('the wind moves cloth, vanes and clouds, and stops when told', () => {
  const city = buildGaleCitySkin({ seed: 2, tier: 2, variations: { detail: 'low' } })
  const cups = city.group.getObjectByName('gale-vane-cups') as THREE.InstancedMesh
  const before = [...cups.instanceMatrix.array]
  city.update(1 / 60)
  const after = [...cups.instanceMatrix.array]
  assert.notEqual(before.join(), after.join())
  city.update(0)
  city.update(Number.NaN)
  assert.equal([...cups.instanceMatrix.array].join(), after.join())
  city.dispose()
})

test('any faction can wear it, on the same ground plan', () => {
  const plans = new Set<string>()
  for (const faction of FACTION_IDS) {
    const city = buildGaleCitySkin({ seed: 4, tier: 1, faction, variations: { detail: 'low' } })
    assert.equal(city.materials.stone.color.getHex(), GALE_PALETTES[faction].stone)
    plans.add(JSON.stringify(city.plan))
    city.dispose()
  }
  assert.equal(plans.size, 1)
})

test('two cities share textures; the last one out frees everything, once', () => {
  const a = buildGaleCitySkin({ seed: 1, tier: 1, variations: { detail: 'low' } })
  const b = buildGaleCitySkin({ seed: 2, tier: 1, variations: { detail: 'low' } })
  assert.equal(a.materials.stone.map, b.materials.stone.map)
  assert.equal(texturesHeld(), 1)
  a.recolour({ stone: 0xff0000, cloth: 0x00ff00 })
  assert.equal(b.materials.stone.color.getHex(), GALE_PALETTES.gale.stone)

  const box = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())
  assert.equal(a.applyMaterials(box, () => 'cedar'), 1)
  assert.equal(box.material as unknown, a.materials.cedar)

  const scene = new THREE.Scene()
  scene.add(a.group, b.group)
  let freed = 0
  const geometries = new Set<THREE.BufferGeometry>()
  a.group.traverse((o) => { if (o instanceof THREE.Mesh) geometries.add(o.geometry) })
  for (const g of geometries) g.addEventListener('dispose', () => freed++)
  let texturesFreed = 0
  b.materials.stone.map?.addEventListener('dispose', () => texturesFreed++)
  a.dispose()
  a.dispose()
  a.update(1)
  assert.equal(freed, geometries.size)
  assert.equal(scene.children.length, 1)
  assert.equal(texturesFreed, 0)
  b.dispose()
  assert.equal(texturesFreed, 1)
  assert.equal(texturesHeld(), 0)
})

console.log(`gale-city: ${passed} tests passed`)

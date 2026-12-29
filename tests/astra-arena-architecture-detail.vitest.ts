// Arena architecture detail, without a picture: where the arcade stands and what it leaves open, how sound its geometry
// is, how much each tier builds, the coliseum's crown, the woods on the hills and the far ridges, the plugin's comings
// and goings, and what a frame of it leaves for the garbage collector.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterAll, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { FACTION_SKIES } from '../src/game/faction-sky.ts'
import { currentMap, useMap } from '../src/game/maps.ts'
import { ruinAt } from '../src/game/ruins.ts'
import { setSky, skyMaterial, skyUniforms } from '../src/game/sky-dome.ts'
import { heightAt, surfaceAt } from '../src/game/terrain.ts'
import { DETAIL, buildArcade } from '../src/features/astra-arena-architecture-detail/arcade.ts'
import { buildCrown } from '../src/features/astra-arena-architecture-detail/crown.ts'
import { Woods, findHills, hillHeight, plant } from '../src/features/astra-arena-architecture-detail/forest.ts'
import { masonryMaterial } from '../src/features/astra-arena-architecture-detail/material.ts'
import plugin, { _now, openings, takenOf } from '../src/features/astra-arena-architecture-detail/register.ts'
import { Ridges, layRidge } from '../src/features/astra-arena-architecture-detail/ridges.ts'
import { KEEP_CLEAR, RIDGE, RINGS, WOODS, inOpening, layRuns, ridgeCrest, wanted, type Tier } from '../src/features/astra-arena-architecture-detail/rules.ts'
import { Backdrop } from '../src/features/ref-vibrant-arena-atmosphere/backdrop.ts'
import { HILLS } from '../src/features/ref-vibrant-arena-atmosphere/rules.ts'
import { gateSites } from '../src/features/ov85-faction-gate-arches/plan.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = 'src/features/astra-arena-architecture-detail'
/** the words nobody may use, put together so that this file does not hold them either */
const WORDS = new RegExp(['av', 'atar|b', 'end'].join(''), 'i')
const TIERS: readonly Tier[] = ['low', 'medium', 'high']
const ARENA_MAPS = ['drowned-field', 'tide-meadow'] as const
const first = currentMap().id
afterAll(() => void useMap(first))

/** Check every vertex and index, returning the distance of the nearest stone to the arena centre. */
function checkGeometry(g: THREE.BufferGeometry): number {
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const idx = g.getIndex()!
  expect(pos.count).toBeGreaterThan(0)
  expect(nor.count).toBe(pos.count)
  // A high-tier arcade has hundreds of thousands of scalar checks. Only invoke Vitest on a failure inside these loops.
  let nearestSq = Infinity
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      expect.fail(`Non-finite vertex ${i}: (${x}, ${y}, ${z})`)
    }
    nearestSq = Math.min(nearestSq, x * x + z * z)
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i)
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (!(Math.abs(length - 1) < 1e-3)) expect.fail(`Normal ${i} has length ${length}`)
  }
  expect(idx.count % 3).toBe(0)
  for (let i = 0; i < idx.count; i++) {
    const v = idx.getX(i)
    if (!Number.isInteger(v) || v < 0 || v >= pos.count) expect.fail(`Index ${i} refers to vertex ${v} of ${pos.count}`)
  }
  expect(g.getAttribute('aCarve').count).toBe(pos.count)
  expect(g.boundingSphere).not.toBeNull()
  return Math.sqrt(nearestSq)
}

/** A match's scene with the sky and the field day's hills, and the few hooks the plugin asks. */
function game(map: string, withHills = true) {
  useMap(map)
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0xcde6f6, 210, 980)
  const sky = skyUniforms()
  setSky(sky, 'stone', FACTION_SKIES.stone)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 8, 6), skyMaterial(sky)))
  const backdrop = withHills ? new Backdrop(sky, scene.fog.color, 'medium', 5) : null
  if (backdrop) scene.add(backdrop.group)
  const state = { mode: 'menu', phase: 'menu', paused: false, tier: 'medium' }
  const hooks: Record<string, (...a: unknown[]) => unknown> = {
    perfInfo: () => ({ tier: state.tier }),
    mapInfo: () => ({ map: currentMap().id, built: 1 }),
    weather: () => 'clear',
  }
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(), renderer: {}, hud: {}, element: 'earth', player: () => null,
    get mode() { return state.mode }, get phase() { return state.phase }, get paused() { return state.paused },
    hook: (name: string, ...a: unknown[]) => hooks[name](...a),
  } as unknown as FeatureContext
  return { scene, sky, state, ctx, backdrop }
}

const ours = (scene: THREE.Object3D): THREE.Object3D[] => {
  const out: THREE.Object3D[] = []
  scene.traverse((o) => void (o.name.startsWith('aad-') && out.push(o)))
  return out
}

describe('the plugin', () => {
  it('says who it is', () => {
    expect(plugin.id).toBe('astra-arena-architecture-detail')
    expect(plugin.label).toBeTruthy()
    expect(typeof plugin.mount).toBe('function')
    expect(typeof plugin.update).toBe('function')
  })

  it('uses only its own words, adds nothing to the page to press, and no light', () => {
    const files = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(`${FOLDER}/${f}`).isFile())
    expect(files.length).toBeGreaterThanOrEqual(8)
    for (const f of [...files.map((f) => `${FOLDER}/${f}`), 'tests/astra-arena-architecture-detail.vitest.ts']) {
      const text = readFileSync(f, 'utf8')
      expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
      expect(text).not.toMatch(WORDS)
      if (f.startsWith('tests/')) continue
      expect(text).not.toMatch(/createElement\(|new THREE\.\w*Light\(|Math\.random|game\/game\.ts|Math\.hypot/)
    }
  })

  it('is wanted in the one-on-one arenas from the intro on, and nowhere else', () => {
    for (const m of ['duel', 'trial', 'trial2']) for (const p of ['intro', 'play', 'ending', 'ended']) expect(wanted(m, p)).toBe(true)
    for (const m of ['duel', 'trial', 'trial2']) expect(wanted(m, 'menu')).toBe(false)
    for (const m of ['siege', 'conquest', 'city', 'menu', 'stand', 'assault', 'base']) expect(wanted(m, 'play')).toBe(false)
  })
})

describe('the arcade', () => {
  // Share only the triangle counts with the tier test so the sector buffers can be collected.
  const fieldCounts: Partial<Record<Tier, number>> = {}
  function build(map: typeof ARENA_MAPS[number], tier: Tier) {
    useMap(map)
    const def = currentMap()
    const ring = RINGS[map]
    const open = openings(def, ring.r)
    const taken = takenOf(def)
    const built = buildArcade(ring, open, taken, { heightAt }, tier)
    if (map === 'drowned-field') fieldCounts[tier] = built.triangles
    return { def, ring, open, taken, built }
  }

  for (const map of ARENA_MAPS) {
    it(`stands past the fight round the ${map}, and leaves the gates, the torii and what stands there open`, () => {
      const { def, ring, open, taken, built } = build(map, 'high')
      // four gates, and on the drowned shrine its two torii too
      expect(open.length).toBe(map === 'drowned-field' ? 6 : 4)
      const runs = layRuns(ring, open, taken)
      expect(runs.length).toBeGreaterThan(3)
      // most of the way round
      const bays = runs.reduce((n, r) => n + r.bays, 0)
      expect(bays / Math.floor((Math.PI * 2 * ring.r) / (5.4 * ring.scale))).toBeGreaterThan(0.45)
      for (const s of built.spots) {
        const a = Math.atan2(s.x, s.z)
        const pillar = s.r < 2 * ring.scale
        if (!pillar) expect(inOpening(a, open)).toBe(false)
        else for (const o of open) expect(Math.abs(Math.atan2(Math.sin(a - o.a), Math.cos(a - o.a)))).toBeGreaterThan(o.half * 0.5)
      }
      // Check every bay end against every pool, prop and outcrop without a matcher per pair.
      for (const s of built.spots) if (s.r >= 2) for (const c of taken) {
        const dx = s.x - c.x, dz = s.z - c.z
        const distance = Math.sqrt(dx * dx + dz * dz)
        if (!(distance > c.r)) {
          expect.fail(`Bay end (${s.x}, ${s.z}) is ${distance} from (${c.x}, ${c.z}), needs more than ${c.r}`)
        }
      }
      // a gate's arch looks out on sky: nothing of ours in the line behind it
      for (const g of gateSites(def)) expect(inOpening(g.a, open)).toBe(true)
      let near = Infinity
      for (const g of built.sectors) if (g) near = Math.min(near, checkGeometry(g))
      expect(near).toBeGreaterThan(KEEP_CLEAR)
      expect(built.sectors.filter(Boolean).length).toBeGreaterThanOrEqual(5)
    })
  }

  it('stands on its ground, never over a hollow', () => {
    for (const map of ARENA_MAPS) {
      const { built } = build(map, 'medium')
      for (const g of built.sectors) {
        if (!g) continue
        const p = g.getAttribute('position')
        // the lowest stone of every sector goes below the ground under it
        let low = Infinity
        let at = 0
        for (let i = 0; i < p.count; i++) if (p.getY(i) < low) { low = p.getY(i); at = i }
        expect(low).toBeLessThan(heightAt(p.getX(at), p.getZ(at)))
      }
    }
  })

  it('builds finer on a better tier, and is the same every time', () => {
    // Build missing tiers when this test runs alone, and always make a fresh second medium arcade.
    const tri = TIERS.map((t) => fieldCounts[t] ?? build('drowned-field', t).built.triangles)
    console.info(`arcade triangles low / medium / high: ${tri.join(' / ')}`)
    expect(tri[0]).toBeLessThan(tri[1])
    expect(tri[1]).toBeLessThan(tri[2])
    expect(tri[0]).toBeLessThan(90000)
    expect(tri[2]).toBeLessThan(260000)
    expect(build('drowned-field', 'medium').built.triangles).toBe(tri[1])
    expect(DETAIL.low.flutes).toBe(0)
  })
})

describe('the crown', () => {
  it('stands merlons along the coliseum\'s coping, above it, on every tier', () => {
    useMap('ruined-plain')
    const floor = { surfaceAt, ruined: (x: number, z: number, r: number) => ruinAt(x, z, r) !== null }
    const made = TIERS.map((t) => buildCrown(floor, t))
    for (const c of made) {
      checkGeometry(c.geometry)
      expect(c.merlons).toBeGreaterThan(80)
      c.geometry.computeBoundingBox()
      expect(c.geometry.boundingBox!.max.y).toBeGreaterThan(c.top + 1)
    }
    expect(made[0].geometry.index!.count).toBeLessThan(made[2].geometry.index!.count)
  })
})

describe('the far woods and ridges', () => {
  it('stand on the hills as they are drawn', () => {
    const { scene, backdrop } = game('drowned-field')
    const hills = findHills(scene, HILLS.from, HILLS.to, [HILLS.rings.low, HILLS.rings.medium, HILLS.rings.high], [HILLS.round.low, HILLS.round.medium, HILLS.round.high])
    expect(hills).not.toBeNull()
    expect(hills!.rings).toBe(HILLS.rings.medium)
    const p = plant(hills!, 31)
    console.info(`${p.count} clumps of trees`)
    expect(p.count).toBeGreaterThan(800)
    expect(p.count).toBeLessThanOrEqual(WOODS.most)
    const ln = Math.log(HILLS.to / HILLS.from)
    for (let i = 0; i < p.count; i++) {
      const x = p.spot[i * 4]
      const y = p.spot[i * 4 + 1]
      const z = p.spot[i * 4 + 2]
      const tall = p.spot[i * 4 + 3]
      const r = Math.sqrt(x * x + z * z)
      expect(r).toBeGreaterThan(HILLS.from * 1.05)
      expect(r).toBeLessThan(HILLS.to)
      const fi = Math.log(r / HILLS.from) / ln
      const fj = (((Math.atan2(x, z) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)
      // its foot sunk into the hill under it, a fifth of its height
      expect(Math.abs(hillHeight(hills!, fi, fj) - y - tall * WOODS.sink)).toBeLessThan(1e-3)
      // drawn a hair before that hill, and behind the nearer ones
      const at = p.kind[i * 4]
      expect(at).toBeLessThan(0.9999 + 0.00008 * fi)
      expect(at).toBeGreaterThan(0.9999 + 0.00008 * (fi - 1 / hills!.rings))
    }
    const w = new Woods(hills!, 31)
    for (const t of TIERS) {
      w.tier(t)
      expect(w.mesh.geometry.instanceCount).toBe(Math.round(w.count * WOODS.share[t]))
    }
    w.dispose()
    backdrop!.dispose()
  })

  it('crown each ridge between its lowest and highest line, all round, closed at the seam', () => {
    for (let b = 0; b < RIDGE.bands.length; b++) {
      for (let a = 0; a < Math.PI * 2; a += 0.01) {
        const c = ridgeCrest(b, a)
        expect(c).toBeGreaterThanOrEqual(RIDGE.bands[b].lo - 1e-9)
        expect(c).toBeLessThanOrEqual(RIDGE.bands[b].hi + 1e-9)
      }
      expect(Math.abs(ridgeCrest(b, 0) - ridgeCrest(b, Math.PI * 2))).toBeLessThan(1e-9)
      for (const t of TIERS) {
        const g = layRidge(b, RIDGE.round[t])
        const p = g.getAttribute('position')
        expect(p.count).toBe((RIDGE.round[t] + 1) * 2)
        for (let i = 0; i < p.count; i++) expect(Number.isFinite(p.getY(i))).toBe(true)
        g.dispose()
      }
    }
    // the farther band stands behind the nearer, both behind the hills' farthest ring
    expect(RIDGE.bands[0].at).toBeGreaterThan(RIDGE.bands[1].at)
    expect(RIDGE.bands[1].at).toBeGreaterThan(0.99998)
    const { sky, scene } = game('tide-meadow', false)
    const r = new Ridges(sky, { value: scene.fog!.color }, 'high')
    expect(r.meshes.length).toBe(2)
    r.dispose()
  })

  it('carves with one program whatever the tier, and gives its pictures back', () => {
    const a = masonryMaterial(RINGS['drowned-field'].stone)
    const b = masonryMaterial(RINGS['tide-meadow'].stone)
    expect(a.material.customProgramCacheKey()).toBe(b.material.customProgramCacheKey())
    let freed = 0
    a.material.map!.addEventListener('dispose', () => freed++)
    a.material.normalMap!.addEventListener('dispose', () => freed++)
    a.dispose()
    expect(freed).toBe(2)
    b.dispose()
  })
})

describe('in a match', () => {
  it('comes with the arena, stays through it, and takes everything away again', () => {
    for (const [map, mode] of [['drowned-field', 'trial'], ['tide-meadow', 'trial2'], ['ruined-plain', 'duel']] as const) {
      const { ctx, state, scene, backdrop } = game(map)
      if (map === 'ruined-plain') {
        const stone = new THREE.Object3D()
        stone.name = 'coliseum-stone'
        scene.add(stone)
      }
      const off = plugin.mount!(ctx) as () => void
      plugin.update!(ctx, 1 / 60)
      expect(ours(scene).length).toBe(0)
      state.mode = mode
      state.phase = 'intro'
      plugin.update!(ctx, 1 / 60)
      const names = ours(scene).map((o) => o.name)
      expect(names).toContain('aad-ridge-0')
      expect(names).toContain('aad-ridge-1')
      if (map === 'ruined-plain') expect(names).toContain('aad-crown')
      else expect(names.filter((n) => n.startsWith('aad-arcade-')).length).toBeGreaterThanOrEqual(5)
      // the woods, once the hills are found, shown while they are
      for (let i = 0; i < 150; i++) plugin.update!(ctx, 1 / 60)
      const woods = scene.getObjectByName('aad-woods')!
      expect(woods).toBeTruthy()
      expect(woods.visible).toBe(true)
      backdrop!.group.visible = false
      plugin.update!(ctx, 1 / 60)
      expect(woods.visible).toBe(false)
      backdrop!.group.visible = true
      // a lower tier draws less, but builds nothing new
      const arcade = scene.getObjectByName('aad-arcade-0') as THREE.Mesh | undefined
      const geo = arcade?.geometry
      const count = (woods as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry.instanceCount
      state.tier = 'low'
      for (let i = 0; i < 150; i++) plugin.update!(ctx, 1 / 60)
      expect((woods as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry.instanceCount).toBeLessThan(count)
      if (arcade) expect((scene.getObjectByName('aad-arcade-0') as THREE.Mesh).geometry).toBe(geo)
      // everything it made is freed when it goes
      let made = 0
      let freed = 0
      const seen = new Set<THREE.EventDispatcher<{ dispose: object }>>()
      for (const o of ours(scene)) {
        const m = o as THREE.Mesh
        for (const thing of [m.geometry, m.material as THREE.Material]) if (thing && !seen.has(thing)) {
          seen.add(thing)
          made++
          thing.addEventListener('dispose', () => freed++)
        }
      }
      state.mode = state.phase = 'menu'
      plugin.update!(ctx, 1 / 60)
      expect(ours(scene).length).toBe(0)
      expect(freed).toBe(made)
      // and back again, then the mount's own end
      state.mode = mode
      state.phase = 'play'
      plugin.update!(ctx, 1 / 60)
      expect(ours(scene).length).toBeGreaterThan(0)
      off()
      expect(ours(scene).length).toBe(0)
      expect(_now()).toBeNull()
      backdrop!.dispose()
    }
  })

  it('builds anew for another arena', () => {
    const { ctx, state, scene, backdrop } = game('drowned-field')
    const off = plugin.mount!(ctx) as () => void
    state.mode = 'trial'
    state.phase = 'play'
    plugin.update!(ctx, 1 / 60)
    const one = _now()!.group
    useMap('tide-meadow')
    plugin.update!(ctx, 1 / 60)
    expect(_now()!.group).not.toBe(one)
    expect(one.parent).toBeNull()
    expect(scene.children).toContain(_now()!.group)
    off()
    backdrop!.dispose()
  })

  it('leaves far less than 2,000 bytes a tick', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { ctx, state, backdrop } = game('drowned-field')
    const off = plugin.mount!(ctx) as () => void
    state.mode = 'trial'
    state.phase = 'play'
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) plugin.update!(ctx, 1 / 60)
    }
    run(3000)
    expect(_now()!.triangles).toBeGreaterThan(1000)
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const was = process.memoryUsage().heapUsed
      run(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - was) / 400)
    }
    off()
    backdrop!.dispose()
    console.info(`${least.toFixed(0)} bytes a tick`)
    expect(least).toBeLessThan(2000)
  })
})

// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/wall-cannon-upgrades/wall-cannon-upgrades.test.ts
// (with a faction's name: only that one's raids)
import assert from 'node:assert/strict'
import type * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { loadProfile, saveProfile } from '../../bases/integration/stage2/profile.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { TIERS, newArsenal, type Arsenal, type CannonTier } from '../../bases/city-expansion/cannon-upgrades/cannonRules.ts'
import { CANNON, CANNON_LOAD, CANNON_SHELLS } from '../../bases/city-expansion/wall-defense/wallCannons.ts'
import { RaidBattery } from './battery.ts'
import plugin from './register.ts'
import { CANNONS_KEY, buyTier, loadArsenal, readPurse } from './store.ts'
import { MOUNTS, MOUNT_IDS, reachAt, shellAt, speedAt, statsOf, tierOf } from './tiers.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)
const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']

function city(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}
const all = (f: FactionId, tier: CannonTier): Arsenal => ({ faction: f, cannons: newArsenal(f, MOUNT_IDS).cannons.map((c) => ({ ...c, tier })) })
const FRAME = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }

// ---- the rules ----

for (const f of FACTION_IDS) {
  assert.equal(shellAt(f, 1), CANNON_SHELLS[f], 'a cannon nobody bought is the raid\'s own')
  for (const t of [1, 2] as const) {
    const up = (t + 1) as CannonTier
    assert.ok(reachAt(up) > reachAt(t) + 5 && TIERS[up].reload < TIERS[t].reload)
    const [a, b] = [shellAt(f, t), shellAt(f, up)]
    const own = { flame: 'zone', tide: 'freeze', stone: 'shards', gale: 'knock' } as const
    assert.ok(b[own[f]]! > a[own[f]]!, `${f}: its own effect grows`)
    assert.deepEqual([b.damage, b.radius, b.gravity], [a.damage, a.radius, a.gravity])
    for (const s of statsOf(f, t)) assert.notEqual(s.now, s.then, `${f} ${t} ${s.name}: the player sees a difference`)
  }
  assert.ok(statsOf(f, 3).every((s) => s.then === null))
}

// ---- the shop: paid and built, or nothing changes ----

{
  const kept = new Map<string, string>()
  let full = ''
  ;(globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => { if (k === full) throw new Error('full'); kept.set(k, v) },
    removeItem: (k: string) => kept.delete(k),
  }
  const [id, other] = MOUNT_IDS
  const levels = (n: number, gold: number): void => {
    const p = loadProfile(1000)
    saveProfile({ ...p, wallet: { ...p.wallet, gold }, levels: Object.fromEntries(Object.keys(p.levels).map((k) => [k, n])) as unknown as typeof p.levels })
  }
  levels(1, 5000)
  assert.deepEqual(readPurse(1000), { gold: 5000, level: 1 })
  assert.deepEqual(buyTier('flame', id, 1000), { ok: false, text: 'Base level 2 needed.' })
  levels(2, 449)
  assert.equal(buyTier('flame', id, 1000).text, '1 more gold needed.')
  assert.equal(readPurse(1000).gold, 449)
  assert.equal(kept.has(CANNONS_KEY), false)
  levels(4, 2000)
  assert.ok(buyTier('flame', id, 1000).ok)
  assert.equal(readPurse(1000).gold, 1550)
  assert.ok(buyTier('flame', id, 1000).ok)
  assert.equal(readPurse(1000).gold, 150)
  assert.equal(tierOf(loadArsenal('flame'), id), 3)
  assert.equal(tierOf(loadArsenal('flame'), other), 1)
  assert.equal(tierOf(loadArsenal('tide'), id), 1, 'each faction has its own')
  levels(4, 9000)
  assert.equal(buyTier('flame', id, 1000).text, 'Fully upgraded.')
  assert.equal(buyTier('flame', 'cannon-left-1', 1000).ok, false, 'the flanks are not sold')
  for (full of [CANNONS_KEY, 'elemental-bases-progress-v1']) {
    assert.equal(buyTier('tide', id, 1000).ok, false)
    assert.equal(tierOf(loadArsenal('tide'), id), 1)
    assert.equal(readPurse(1000).gold, 9000, `no room for ${full}: nothing is paid`)
  }
  full = ''
  for (const bad of ['{', '7', '{"arsenals":{"stone":{"cannons":[{"id":"cannon-front-1","tier":99},{"id":"x","tier":2},null]}}}']) {
    kept.set(CANNONS_KEY, bad)
    for (const f of FACTION_IDS) assert.ok(loadArsenal(f).cannons.length === 4 && loadArsenal(f).cannons.every((c) => c.tier >= 1 && c.tier <= 3))
  }
}

// ---- on the walls ----

{
  const d = city('flame')
  const { cannons, shots } = d.walls
  const own = { ...cannons } as Record<string, unknown>
  const [far, , , low] = MOUNTS.map((m) => cannons.list.find((c) => c.id === m.id)!)
  assert.ok(far && low && far.x > 20 && low.x < -20 && MOUNTS.every((m) => cannons.list.find((c) => c.id === m.id)!.out === 0))
  // those that are not sold can indeed not shoot at anybody: the raid stays between the gate and the haze
  for (const c of cannons.list.filter((g) => !MOUNT_IDS.includes(g.id))) {
    for (let x = -40; x <= 40; x += 8) for (let z = 45; z <= 112; z += 4) {
      const off = Math.atan2(Math.sin(Math.atan2(x - c.x, z - c.z) - c.out), Math.cos(Math.atan2(x - c.x, z - c.z) - c.out))
      assert.ok(Math.abs(off) > CANNON.yaw || Math.abs(x) > 24, `${c.id} at ${x},${z}`)
    }
  }
  const arsenal: Arsenal = { ...all('flame', 1), cannons: all('flame', 1).cannons.map((c) => (c.id === far.id ? { ...c, tier: 3 } : c)) }
  const b = new RaidBattery(d, arsenal)
  assert.deepEqual([b.guns.tier(far), b.guns.tier(low)], [3, 1])
  // the page's reach is what the cannon does
  far.pitch = low.pitch = CANNON.up
  near(cannons.mark(far).z - far.z, reachAt(3), 1, 'reach of tier 3')
  near(cannons.mark(low).z - low.z, reachAt(1), 1, 'reach of tier 1')
  assert.equal(CANNON.speed, 34)
  // a better cannon's shell, speed and loading; the other's are as they were
  for (const [c, t] of [[far, 3], [low, 1]] as const) {
    c.gunner = null
    c.load = 0
    assert.ok(cannons.fire(c))
    const s = shots.flying.at(-1)!
    near(Math.hypot(s.v.x, s.v.y, s.v.z), speedAt(t), 1e-6, 'muzzle speed')
    assert.deepEqual(s.spec, shellAt('flame', t))
    near(c.load, CANNON.reload * CANNON_LOAD.flame * TIERS[t].reload, 1e-6, 'loading')
    assert.equal(c.load, c.loadTime)
    const n = shots.flying.length
    assert.equal(cannons.fire(c), false)
    assert.equal(shots.flying.length, n)
  }
  // while the player serves it the arcs over the field are that cannon's, and no longer
  cannons.take(far, 'player')
  d.update(1 / 30, { ...FRAME, player: { x: far.x, y: 7, z: far.z - 2, yaw: 0 } })
  near(CANNON.speed, speedAt(3), 1e-9, 'served')
  cannons.leave('player')
  d.update(1 / 30, FRAME)
  assert.equal(CANNON.speed, 34)

  // the looks: the old gun stands until the new one's shader is there, then the new one, and only where it was bought
  const old = d.group.getObjectByName('wall-defense-cannons')!
  const mesh = old.children[1] as THREE.InstancedMesh
  const size = (i: number): number => Math.hypot(...mesh.instanceMatrix.array.slice(i * 16, i * 16 + 3))
  const [i3, i1] = [far, low].map((c) => cannons.list.indexOf(c))
  assert.ok(size(i3) > 0.9 && !b.looks.group.visible)
  b.looks.show()
  d.update(1 / 30, FRAME)
  assert.ok(size(i3) === 0 && size(i1) > 0.9 && b.looks.group.visible)
  const parts = b.looks.group.children as THREE.InstancedMesh[]
  assert.equal(parts.length, 4, 'three calls a tier and one for what they stand on')
  assert.ok(parts.every((m) => m.count === 1))
  let triangles = 0
  for (const m of parts) triangles += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3
  assert.ok(triangles < 13000, `${triangles} triangles`)
  // its pins hang where the shells are worked out from
  near(parts[2].instanceMatrix.array[13], far.y, 1e-4, 'height of the barrel')

  b.dispose()
  assert.deepEqual(Object.keys(cannons).sort(), Object.keys(own).sort(), 'nothing of it is left on the raid')
  assert.equal(d.group.getObjectByName('wall-cannon-upgrades'), undefined)
  assert.equal(CANNON.speed, 34)
  d.update(1 / 30, FRAME)
  assert.ok(size(i3) > 0.9, 'the old gun is back')
  d.dispose()
}

{
  // taken off under somebody else's wrapping, it only passes on
  const d = city('stone')
  const b = new RaidBattery(d, all('stone', 2))
  const mine = d.walls.cannons.fire
  d.walls.cannons.fire = (c) => mine(c)
  b.dispose()
  const c = d.walls.cannons.list[0]
  c.load = 0
  assert.ok(d.walls.cannons.fire(c))
  near(c.load, CANNON.reload, 1e-9, 'its own loading again')
  d.dispose()
}

// ---- whole raids ----

{
  /** The garrison serves the cannons and nobody does anything at the gate. How long it stands, and what is struck down. */
  const play = (f: FactionId, t: CannonTier): { wave: number; held: boolean; felled: number; seconds: number } => {
    const d = city(f)
    const b = t > 1 ? new RaidBattery(d, all(f, t)) : null
    d.order('man-cannons')
    let seconds = 0
    for (; seconds < 700 && !d.raid.over; seconds += 1 / 20) d.update(1 / 20, FRAME)
    const { wave, felled, phase } = d.raid
    b?.dispose()
    d.dispose()
    return { wave, held: phase === 'held', felled, seconds: Math.round(seconds) }
  }
  const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
  for (const f of argv[2] ? [argv[2] as FactionId] : FACTION_IDS) {
    const [one, two, three] = ([1, 2, 3] as const).map((t) => play(f, t))
    console.log(f, JSON.stringify([one, two, three]))
    // (held sooner, or held where the tier below let the gate fall)
    const better = (a: typeof one, b: typeof one): boolean => (a.held && !b.held) || (a.held === b.held && (a.felled > b.felled || a.seconds < b.seconds))
    assert.ok(better(two, one) && better(three, two) && three.held, `${f}: every tier is felt`)
  }
}

{
  // the plugin: nothing outside the city, and a clean end
  ;(globalThis as { document?: unknown }).document = { getElementsByClassName: () => [] }
  const off = plugin.mount!({} as never) as () => void
  plugin.update!({ mode: 'duel', hook: () => { throw new Error('not asked') } } as never, 0.016)
  plugin.onModeChange!({} as never, 'menu')
  off()
}
console.log('wall-cannon-upgrades ok')

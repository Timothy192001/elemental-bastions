// The volley without a picture: its clock, and the real raid of every faction with it and without it. How it looks, and
// that it adds nothing to the page, is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CANNON, SOLDIER_ORDERS, type WallCannon } from '../../bases/city-expansion/wall-defense/index.ts'
import { recoilOf } from '../../bases/city-expansion/wall-defense/wallCannons.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { FeatureContext } from '../types.ts'
import { MOST } from './bursts.ts'
import { Recoil, type Guns } from './recoil.ts'
import { createVolley } from './register.ts'
import { DEFENSIVE, KICK, STYLES, kickAge, nodAt } from './rules.ts'
import * as code from './volley.ts'

// ---- the clock ----

{
  assert.deepEqual(SOLDIER_ORDERS.filter((o) => !DEFENSIVE.has(o)), ['forward-sally'])
  const back = (t: number): number => recoilOf({ since: kickAge(t) } as WallCannon)
  assert.ok(back(KICK.snap) > CANNON.kick * 0.999 && back(KICK.hold - 1e-3) > CANNON.kick * 0.999, 'all the way back, and held')
  assert.ok(back(0.02) > 1.3 * recoilOf({ since: 0.02 } as WallCannon), 'sooner than before')
  assert.equal(back(KICK.out), 0)
  let was = 0
  for (let t = 0; t < 2; t += 0.005) {
    assert.ok(kickAge(t) >= was, 'never back in time')
    was = kickAge(t)
    if (t > KICK.snap) assert.ok(Math.abs(back(t) - back(t + 0.005)) < 0.02, `no jump at ${t}`)
  }
  for (const f of FACTION_IDS) {
    const { nod } = STYLES[f]
    assert.ok(nodAt(0.04, nod) > nod * 0.5, `${f}: the mouth goes up first`)
    assert.ok(Math.abs(nodAt(KICK.out - 1e-3, nod)) < 0.001, `${f}: and is still at the end`)
  }
}

// ---- laid over the drawing, and off again ----

{
  const drawn: { pitch: number; since: number }[] = []
  class Plain implements Guns {
    update(list: readonly WallCannon[]): void {
      drawn.push({ pitch: list[0].pitch, since: list[0].since })
    }
  }
  const last = () => drawn[drawn.length - 1]
  const guns: Guns = new Plain()
  const list = [{ id: 'c', x: 0, y: 5, z: 0, out: 0, yaw: 0, pitch: 0.1, since: 0.03, load: 3, loadTime: 5, gunner: 1 }] as WallCannon[]
  const ours = [true]
  const r = new Recoil(guns, list, ours, 0.05, () => undefined)
  guns.update(list, 0)
  assert.equal(last().since, KICK.peak)
  assert.ok(last().pitch > 0.1)
  assert.deepEqual([list[0].since, list[0].pitch], [0.03, 0.1], 'the cannon itself is as it was')
  // better guns laid over ours later: they draw from our list too, and nothing is done twice
  const inner = guns.update
  const theirs: number[] = []
  const over: Guns['update'] = (l, t) => {
    inner.call(guns, l, t)
    theirs.push(l[0].since)
  }
  guns.update = over
  r.lay()
  const n = drawn.length
  guns.update(list, 0)
  assert.deepEqual([theirs[0], last().since, drawn.length], [KICK.peak, KICK.peak, n + 1])
  r.nods = false
  guns.update(list, 0)
  assert.equal(last().pitch, 0.1, 'Reduce motion: no nod')
  ours[0] = false
  guns.update(list, 0)
  assert.equal(last().since, 0.03, 'a shot that is not ours is drawn as it always was')
  ours[0] = true
  r.dispose()
  assert.equal(guns.update, over)
  guns.update(list, 0)
  assert.equal(last().since, 0.03, 'and what is left below only passes on')

  const alone: Guns = new Plain()
  new Recoil(alone, list, ours, 0.05, () => undefined).dispose()
  assert.ok(!Object.prototype.hasOwnProperty.call(alone, 'update'))
}

// ---- on the real raid ----

// (there is no page in this test at all: whatever the volley put on one would throw)
assert.equal(typeof (globalThis as { document?: unknown }).document, 'undefined')

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const TICK = 1 / 20
const camera = { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } }

function stand(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const materials = new Map<string, THREE.Material>()
  buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  const d = new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
  new THREE.Scene().add(d.group)
  return d
}

/** A raid from its horn on, `seconds` long: what it came to, shots counted beside the volley's own count. */
function fight(d: CityDefense, volley: code.CannonVolley | null, seconds: number) {
  let shots = 0
  let bursts = 0
  const was = d.walls.cannons.list.map((c) => c.since)
  d.raid.sound()
  for (let t = 0; t < seconds; t += TICK) {
    d.update(TICK, { player: null, camera })
    d.walls.cannons.list.forEach((c, i) => {
      if (c.since < was[i]) shots++
      was[i] = c.since
    })
    for (const i of d.walls.shots.impacts) if (i.spec.source === 'cannon' && i.spec.look !== 'shard') bursts++
    volley?.update(TICK)
  }
  return { shots, bursts, state: JSON.stringify([d.raid.raiders.map((r) => [r.x, r.z, r.hp]), d.walls.cannons.list.map((c) => [c.yaw, c.pitch, c.load, c.since])]) }
}

for (const faction of FACTION_IDS) {
  const d = stand(faction)
  const own = d.group.children.length
  const v = new code.CannonVolley(d, 'low')
  d.order('man-cannons')
  const a = fight(d, v, 45)
  assert.ok(a.shots >= 4, `${faction}: the guns fire (${a.shots})`)
  assert.equal(v.shots, a.shots, `${faction}: every shot once`)
  assert.ok(v.fronts > 0 && v.fronts <= a.bursts, `${faction}: fronts where shells came down (${v.fronts} of ${a.bursts})`)
  assert.equal(v.group.children.length, 2, 'two draw calls')

  // the same raid without it goes the same way, blow for blow
  const plain = stand(faction)
  plain.order('man-cannons')
  assert.equal(fight(plain, null, 45).state, a.state, `${faction}: the raid itself is untouched`)

  // time that stands still: nothing new, nothing told twice
  const [s, f] = [v.shots, v.fronts]
  for (let i = 0; i < 10; i++) v.update(TICK)
  assert.deepEqual([v.shots, v.fronts], [s, f])

  // out in the field it is an attack: the guns are as they were
  d.order('forward-sally')
  const gun = d.walls.cannons.list[0]
  d.walls.cannons.take(gun, 'player')
  gun.load = 0
  assert.ok(d.walls.cannons.fire(gun))
  d.update(TICK, { player: { x: gun.x, y: gun.y - CANNON.hinge, z: gun.z, yaw: 0 }, camera })
  v.update(TICK)
  assert.equal(gun.since < 0.2, true)
  assert.equal(v.shots, s, `${faction}: no volley in a sally`)

  // the player's own under a defensive order
  d.order('hold-ramparts')
  gun.load = 0
  gun.since = 5
  d.update(TICK, { player: { x: gun.x, y: gun.y - CANNON.hinge, z: gun.z, yaw: 0 }, camera })
  v.update(TICK)
  d.walls.cannons.take(gun, 'player')
  assert.ok(d.walls.cannons.fire(gun))
  d.update(TICK, { player: { x: gun.x, y: gun.y - CANNON.hinge, z: gun.z, yaw: 0 }, camera })
  v.update(TICK)
  assert.ok(v.shots > s, `${faction}: the player's shot counts too`)
  assert.ok(v.bursts.mesh.count === MOST)
  for (let t = 0; t < 1; t += TICK) v.bursts.update(TICK)
  assert.equal(v.bursts.mesh.count, 0, 'nothing is drawn between two shots')

  v.dispose()
  assert.equal(d.group.children.length, own, 'all of it goes')
  d.dispose()
  plain.dispose()
}

// ---- the plugin: one volley a raid, none anywhere else ----

{
  let raid: CityDefense | null = null
  let mode = 'menu'
  let loads = 0
  const ctx = { get mode() { return mode }, hook: (name: string) => (name === 'cityRaid' ? raid : { quality: 'low' }) } as unknown as FeatureContext
  const p = createVolley(() => (loads++, Promise.resolve(code)))
  const leave = p.mount!(ctx) as () => void
  p.update!(ctx, 0.02)
  assert.equal(loads, 0, 'nothing is fetched in the menu')
  mode = 'city'
  p.update!(ctx, 0.02)
  await new Promise((go) => setTimeout(go, 0))
  p.update!(ctx, 0.02)
  assert.deepEqual([loads, p.now], [1, null])
  raid = stand('gale')
  p.update!(ctx, 0.02)
  const first = p.now
  assert.ok(first && first.raid === raid)
  raid = stand('gale')
  p.update!(ctx, 0.02)
  assert.ok(p.now && p.now !== first && p.now.raid === raid, 'Defend again: a new one')
  assert.equal(first!.group.parent, null)
  mode = 'menu'
  p.onModeChange!(ctx, mode)
  assert.equal(p.now, null)
  leave()
}

console.log('elemental-cannon-volley: ok')

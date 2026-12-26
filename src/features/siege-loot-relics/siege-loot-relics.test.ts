// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-loot-relics/siege-loot-relics.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { plots } from '../../bases/integration/city-details/construction.ts'
import { outpostWaypoints } from '../../bases/integration/city-details/plan.ts'
import type { FightEnd, HeroEdge } from '../../bases/integration/stage2/index.ts'
import { buildShapes, pushOut, type BaseCollider } from '../../bases/walker/index.ts'
import { placesOf, solidOf } from '../base-growth-and-army-camp/rules.ts'
import { planCloth } from '../city-banner-cloth-sway/places.ts'
import arches from '../faction-gate-arches/register.ts'
import { layEdge, type EdgeSource, type RaidParts } from '../hero-skill-tree/fights.ts'
import { BRANCHES, TREES, WORTH, type Gains, type Stat } from '../hero-skill-tree/rules.ts'
import type { FeatureContext } from '../types.ts'
import { Fights, siegeNow, type SiegeParts } from './fights.ts'
import { FOOT, HEIGHT, PLACES } from './place.ts'
import plugin from './register.ts'
import { RELICS, RELICS_KEY, Vault, bonusOf, lootOf, perks, readRelics, summary, wonLine, type Deed, type Relic, type Store } from './rules.ts'
import { raise } from './shapes.ts'
import { RelicYard } from './yard.ts'

const ids = (list: readonly Relic[]): string[] => list.map((r) => r.id)
const close = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a}, not ${b}`)

// ---- the relics
assert.equal(new Set(ids(RELICS)).size, 8)
assert.equal(new Set(RELICS.map((r) => r.name)).size, 8)
{
  const worth = (g: Gains): number => Object.entries(g).reduce((a, [k, v]) => a + v * WORTH[k as Stat], 0)
  const skills = Math.max(...FACTION_IDS.flatMap((f) => BRANCHES.flatMap((b) => TREES[f][b].map((s) => worth(s.gives)))))
  for (const r of RELICS) assert.ok(worth(r.gives) <= 1.001, `${r.name} is subtle`)
  assert.ok(worth(bonusOf(RELICS)) <= skills * 2 + 0.001, `all eight: ${worth(bonusOf(RELICS))}, a skill at most ${skills}`)
}
for (const deed of ['attack', 'defend'] as const) for (const f of FACTION_IDS) {
  assert.equal(lootOf([], deed, f)!.id, `${f}-${deed}`, 'the work of whom you beat')
  const won: Relic[] = []
  for (let r = lootOf(won, deed, f); r; r = lootOf(won, deed, f)) won.push(r)
  assert.equal(new Set(won).size, 4, 'one foe beaten again and again brings all four, none twice')
  assert.ok(won.every((r) => r.deed === deed))
}
assert.equal(summary([]).count, 'Relics 0 of 8')
assert.ok(!/undefined|NaN/.test(summary([]).text))
assert.equal(summary(RELICS).text, 'In your sieges: +2% damage, +1% armor, +1% health, +1% speed, +5% recovery, +3% wall strength, +5% push from the walls.')
assert.equal(wonLine(RELICS[0]), 'Relic won: Keystone Idol, +1% armor in your sieges')
assert.equal(perks({}), '')

// ---- kept on the device
{
  const kept = new Map<string, string>()
  let shut = false
  const store: Store = {
    getItem: (k) => { if (shut) throw new Error('shut'); return kept.get(k) ?? null },
    setItem: (k, v) => { if (shut) throw new Error('full'); kept.set(k, v) },
  }
  const vault = new Vault(store)
  assert.equal(vault.take('attack', 'tide')!.id, 'tide-attack')
  assert.deepEqual(ids(new Vault(store).won()), ['tide-attack'], 'there after a reload')
  const next = FACTION_IDS[(FACTION_IDS.indexOf('tide') + 1) % 4]
  assert.equal(vault.take('attack', 'tide')!.id, `${next}-attack`, 'then the next that is missing')
  shut = true
  assert.equal(vault.take('defend', 'gale')!.id, 'gale-defend')
  assert.ok(ids(vault.won()).includes('gale-defend'), 'kept while the page is open')
  shut = false
  assert.equal(vault.won().length, 3)
  vault.take('defend', 'gale')
  assert.equal(new Vault(store).won().length, 4, 'and written with the next one')
  for (let i = 0; i < 9; i++) for (const d of ['attack', 'defend'] as const) vault.take(d, 'stone')
  assert.equal(new Vault(store).won().length, 8)
  assert.equal(vault.take('attack', 'stone'), null)
  for (const bad of [null, '', '{', '3', '[]', '{"won":3}', '{"won":["x",null,{}]}']) assert.deepEqual(readRelics(bad), [])
  assert.deepEqual(ids(readRelics('{"won":["x","gale-attack","gale-attack"]}')), ['gale-attack'])
  const none = new Vault(null)
  none.take('attack', 'stone')
  assert.equal(none.won().length, 1)
}

// ---- which fights pay
{
  const paid: [Deed, FactionId][] = []
  const now = { mode: 'menu', siege: null as SiegeParts | null, raid: null as RaidParts | null }
  const ctx = {
    get mode() { return now.mode },
    hook: (n: string) => (n === 'siegeMatch' ? now.siege : n === 'cityRaid' ? now.raid : { faction: 'stone' }),
  } as unknown as FeatureContext
  const fights = new Fights({
    won: (d, f) => paid.push([d, f]),
    bonus: () => bonusOf(RELICS),
    raiders: { stone: 'flame', flame: 'tide', tide: 'gale', gale: 'stone' },
  })
  const look = (): string => {
    paid.length = 0
    for (let i = 0; i < 3; i++) fights.update(ctx)
    return paid.map((p) => p.join(' ')).join()
  }
  const siege = (player: 'attacker' | 'defender' | null, winner: 'attacker' | 'defender' | null): SiegeParts =>
    ({ o: { attacker: 'tide', defender: 'gale', player }, result: winner && { winner } }) as SiegeParts
  now.mode = 'siege'
  assert.equal(look(), '', 'Bastion Siege from the menu is no base siege')
  for (const [player, winner, pays] of [
    ['attacker', null, ''], ['attacker', 'defender', ''], ['attacker', 'attacker', 'attack gale'],
    ['defender', 'attacker', ''], ['defender', 'defender', 'defend tide'], [null, 'attacker', ''],
  ] as const) {
    now.siege = siege(player, winner)
    assert.equal(look(), pays, `${player}, ${winner} wins: once at most`)
    assert.equal(look(), '')
  }
  now.siege = null
  now.mode = 'city'
  const raidOf = (over: boolean, phase: string): { parts: RaidParts; blows: number[]; hits: number[] } => {
    const [blows, hits]: number[][] = [[], []]
    const parts = {
      raid: { over, phase, hurt: (_: number, b: { damage: number }) => { blows.push(b.damage) } },
      city: { hitWall: (_: string, d: number) => { hits.push(d) } },
    } as unknown as RaidParts
    return { parts, blows, hits }
  }
  const strike = (r: ReturnType<typeof raidOf>): void => {
    r.parts.raid.hurt(1, { damage: 100 } as never)
    r.parts.city.hitWall('gate', 100, 'fire' as never)
  }
  const r = raidOf(false, 'wave')
  now.raid = r.parts
  assert.equal(look(), '')
  now.mode = 'base'
  look()
  now.mode = 'city'
  look()
  strike(r)
  close(r.blows[0], 102, 'the perks once, also with a screen of the base opened over the raid')
  close(r.hits[0], 97, 'walls')
  Object.assign(r.parts.raid, { over: true, phase: 'held' })
  assert.equal(look(), 'defend flame')
  assert.equal(look(), '')
  const lost = raidOf(false, 'wave')
  now.raid = lost.parts
  look()
  Object.assign(lost.parts.raid, { over: true, phase: 'fallen' })
  assert.equal(look(), '')
}

// ---- the perks lie on the hero in a base siege, and nowhere else
{
  const own: HeroEdge = { health: 1.1, dealt: 1, taken: 1, speed: 1, heal: 1, locked: [] }
  const stage: EdgeSource = { edge: own, started: () => true }
  let match: object | null = null
  // (as the game is while it sets a match up)
  const ctx = { mode: 'menu', phase: 'menu', hook: () => match } as unknown as FeatureContext
  const off = layEdge(stage, () => bonusOf(siegeNow(ctx) ? RELICS : []))
  assert.equal(stage.edge, own, 'any other match as it was')
  match = {}
  stage.started(null as unknown as FightEnd)
  const e = stage.edge!
  close(e.dealt, 1.02, 'damage')
  close(e.taken, 0.99, 'armor')
  close(e.health, 1.1 * 1.01, 'health, over the gear’s')
  close(e.speed, 1.01, 'speed')
  close(e.heal, 1.05, 'recovery')
  off()
  assert.equal(stage.edge, own)
}

// ---- the shapes
const size = new THREE.Vector3()
for (const own of FACTION_IDS) {
  let most = 0
  for (const won of [[], RELICS]) {
    const parts = raise(own, won)
    assert.equal(parts.has('glow'), won.length > 0)
    let triangles = 0
    for (const [skin, g] of parts) {
      const p = g.getAttribute('position')
      const n = g.getAttribute('normal')
      assert.ok((p.array as Float32Array).every(Number.isFinite), `${skin}: a corner is nowhere`)
      // (what is drawn: triangles without area are left out of the index)
      for (const i of g.index!.array) {
        assert.ok(p.getY(i) > -0.001 && p.getY(i) < HEIGHT + 0.4, `${skin}: ${p.getY(i)} high`)
        assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.02, `${skin}: normal ${i}`)
        assert.ok(PLACES.some((q) => Math.hypot(q.x - p.getX(i), q.z - p.getZ(i)) < FOOT + 0.08), `${skin}: over the edge of its pedestal`)
      }
      triangles += g.index!.count / 3
      const again = raise(own, won).get(skin)!
      assert.deepEqual(again.getAttribute('position').array, p.array)
    }
    most = Math.max(most, triangles)
  }
  assert.ok(most < 16000, `${own}: ${most} triangles`)
}
for (const relic of RELICS) {
  const box = new THREE.Box3()
  for (const g of raise('stone', [relic]).values()) {
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.31) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i))
  }
  box.getSize(size)
  assert.ok(size.y > 0.45 && size.y < 1.1 && size.x > 0.3 && size.x < 1, `${relic.name}: ${size.toArray().map((v) => v.toFixed(2))}`)
}

// ---- in the real bases
const ours = (o: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = []
  o.traverse((m) => { if (m instanceof THREE.Mesh && m.name.startsWith('siege-relics')) out.push(m) })
  return out
}
const seen = (o: THREE.Object3D | null): boolean => !o || (o.visible && seen(o.parent))
const isOurs = (c: BaseCollider): boolean => c.kind === 'poly' && c.height === HEIGHT && c.points.length === 8
const kept = new Map([[RELICS_KEY, '{"version":1,"won":["stone-attack"]}']])
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) } })
/** Only for as long as the feature is put on: the bases are built as in any node test, without a page. */
const mount = (ctx: FeatureContext): (() => void) => {
  const el = (): object => ({ append() {}, remove() {} })
  Object.assign(globalThis, { document: { createElement: el, head: el(), getElementsByClassName: () => [] } })
  try {
    return plugin.mount!(ctx) as () => void
  } finally {
    delete (globalThis as { document?: unknown }).document
  }
}

const now = { mode: 'city' }
const ctx = now as unknown as FeatureContext
const { build } = CityWorld.prototype
for (const faction of FACTION_IDS) {
  const others = arches.mount!(ctx) as () => void
  const cleanup = mount(ctx)
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'midday' })
  try {
    assert.ok(await world.build(async () => {}))
    ;(world as unknown as { sky: { mirror(): void } }).sky.mirror = () => undefined
    const { vault } = plugin.running!
    const yard = plugin.running!.yard!
    assert.ok(yard instanceof RelicYard, `${faction}: they stand`)
    const made = ours(world.scene)
    assert.equal(made.length, 3, 'three draw calls')
    assert.ok(made.every(seen))
    assert.ok(yard.group.parent!.name === 'outpost', 'in the starter base’s own group')

    // on free ground, in nobody's way
    const all = world.colliders()
    const mine = all.filter(isOurs)
    assert.equal(mine.length, 8)
    const rest = buildShapes(all.filter((c) => !isOurs(c)))
    const camp = buildShapes(placesOf(world.plan.layout).map(solidOf))
    const whole = buildShapes(all)
    for (const { relic, x, z } of PLACES) {
      const at = `${faction}: ${relic.name} at ${x}, ${z}`
      for (const shapes of [rest, camp]) {
        const free = pushOut(shapes, x, z, FOOT)
        assert.ok(free.x === x && free.z === z, `${at}: something stands there (${free.x}, ${free.z})`)
      }
      const blocked = pushOut(whole, x, z - 0.4, 0.3)
      assert.ok(blocked.x !== x || blocked.z !== z - 0.4, `${at}: solid`)
      // (one walks up to it)
      const near = pushOut(whole, x, z - 1.3, 0.4)
      assert.ok(near.x === x && near.z === z - 1.3, `${at}: out of reach`)
      for (const w of [...outpostWaypoints(world.plan), ...world.plan.points]) assert.ok(Math.hypot(w.x - x, w.z - z) > 1.4, `${at}: in the way at ${w.x}, ${w.z}`)
      for (const p of plots) assert.ok(Math.hypot(p.x - x, p.z - z) > 5, `${at}: on a building plot`)
      for (const h of planCloth(world.plan.layout, 'outpost', [])) if (h.y < 4.5) assert.ok(Math.hypot(h.x - x, h.z - z) > 0.8, `${at}: in the cloth ${h.id}`)
    }
    for (const x of [-5, 0, 5]) for (let z = 14; z < 40; z += 0.5) assert.deepEqual(pushOut(whole, x, z, 0.4), pushOut(rest, x, z, 0.4), 'the way to the gate')

    // one more is won: it stands there at once, in the same three meshes
    const before = made.map((m) => m.geometry.getAttribute('position').count)
    let freed = 0
    for (const m of made) m.geometry.addEventListener('dispose', () => { freed++ })
    vault.take('defend', faction)
    yard.show(vault.won())
    assert.equal(freed, 3)
    assert.deepEqual(ours(world.scene), made)
    assert.ok(made.some((m, i) => m.geometry.getAttribute('position').count > before[i]))

    // the Giant City shows and blocks nothing of them
    world.switchView('city', { x: 0, z: 17 })
    assert.ok(!made.some(seen) && !world.colliders().some(isOurs))
    world.switchView('outpost', { x: 0, z: 17 })
    assert.ok(made.every(seen) && world.colliders().some(isOurs))

    // everything goes, once, whoever goes first
    freed = 0
    const owned = new Set<THREE.EventDispatcher<{ dispose: object }>>(made.flatMap((m) => [m.geometry, m.material as THREE.Material]))
    for (const o of owned) o.addEventListener('dispose', () => { freed++ })
    let told = 0
    world.onColliders = () => { told++ }
    if (faction === 'stone' || faction === 'gale') world.dispose()
    else {
      cleanup()
      assert.ok(told > 0, 'the walker hears of it')
      assert.ok(!world.colliders().some(isOurs))
      assert.equal(ours(world.scene).length, 0)
    }
    assert.equal(freed, owned.size, `${faction}: ${freed} of ${owned.size} freed`)
    assert.ok(!plugin.running?.yard)
  } finally {
    cleanup()
    others()
    world.dispose()
  }
  assert.equal(CityWorld.prototype.build, build)
}
assert.equal(readRelics(kept.get(RELICS_KEY)!).length, 5, 'each base found what was won before it')

// in somebody else's base there are none
{
  now.mode = 'visit'
  const cleanup = mount(ctx)
  const world = new CityWorld({ faction: 'stone', seed: 1, quality: 'low', time: 'midday' })
  await world.build(async () => {})
  assert.equal(ours(world.scene).length, 0)
  world.dispose()
  cleanup()
}

console.log('siege-loot-relics: ok')

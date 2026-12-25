// The army orders without their page: the rules, and the real raid (walls, garrison, gate, cannons) without a picture, for
// every faction. The popup and the switch on the page, both ways up, are lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { FeatureContext } from '../types.ts'
import { Army } from './army.ts'
import { CALLS } from './horn.ts'
import { PULSE, RallyBanner, muzzleBlast, pulseAt } from './look.ts'
import { createArmyOrders } from './register.ts'
import { ARMY, ORDER_OF, phaseOf, phaseText, stanceOf, stepLine, type Facts, type Phase } from './rules.ts'

// ---- the rules ----

{
  for (const s of ['charge', 'hold'] as const) assert.equal(stanceOf(ORDER_OF[s]), s)
  assert.equal(stanceOf('hold-ramparts'), null)
  assert.equal(stanceOf(null), null)
}

{
  const f = (o: Partial<Facts> = {}): Facts => ({ free: true, men: 20, out: 0, nearest: Infinity, guns: 3, crewed: 0, foes: 0, ...o })
  assert.equal(phaseOf('charge', null, f({ free: false })), 'rally')
  assert.equal(phaseOf('charge', 'rally', f({ out: 4 })), 'sally')
  assert.equal(phaseOf('charge', 'sally', f({ out: 4, nearest: 9 })), 'engage')
  assert.equal(phaseOf('charge', 'sally', f({ out: 14 })), 'field')
  assert.equal(phaseOf('charge', 'engage', f({ out: 3 })), 'field', 'a line that has fought does not sally again')
  assert.equal(phaseOf('hold', null, f({ out: 2 })), 'recall')
  assert.equal(phaseOf('hold', 'recall', f({ crewed: 1 })), 'crew')
  assert.equal(phaseOf('hold', 'crew', f({ crewed: 3 })), 'ready')
  assert.equal(phaseOf('hold', 'ready', f({ crewed: 3, foes: 5 })), 'fire')
  for (const p of ['rally', 'sally', 'engage', 'field', 'recall', 'crew', 'ready', 'fire'] as Phase[]) {
    const t = phaseText(p, f({ out: 20 }))
    assert.ok(t.length > 0 && t.length <= 14, t)
  }
}

{
  // the line goes to them, not past its reach, not at once, and comes back
  const l = { ahead: ARMY.form, aside: 0 }
  const foe = (x: number, z: number) => ({ id: 1, x, z, r: 0.45 })
  stepLine(l, [foe(4, 45 + 27)], 45, 1)
  assert.equal(l.ahead, ARMY.form + ARMY.pace)
  for (let i = 0; i < 30; i++) stepLine(l, [foe(4, 45 + 27)], 45, 1)
  assert.deepEqual(l, { ahead: 22, aside: 4 })
  for (let i = 0; i < 30; i++) stepLine(l, [foe(-40, 45 + 39)], 45, 1)
  assert.deepEqual(l, { ahead: ARMY.far, aside: -ARMY.aside })
  for (let i = 0; i < 30; i++) stepLine(l, [foe(0, 45 + 2)], 45, 1)
  assert.equal(l.ahead, ARMY.near)
  for (let i = 0; i < 30; i++) stepLine(l, [foe(0, 45 + 60)], 45, 1)
  assert.deepEqual(l, { ahead: ARMY.form, aside: 0 })
}

{
  assert.deepEqual(pulseAt(PULSE.time), { swell: 0, ring: 1, light: 0 })
  assert.ok(pulseAt(0.3).swell > 0.2 && pulseAt(0.01).light > 0.9)
  assert.notEqual(CALLS.charge.length, CALLS.hold.length)
}

// ---- on the real raid ----

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const TICK = 1 / 20

function stand(faction: FactionId) {
  const layout = starterBaseLayout(faction, 1)
  const materials = new Map<string, THREE.Material>()
  buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  const kit = createCityThemeKit({ faction, seed: 1, textureSize: 64 })
  const d = new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit, cards: quiet })
  const army = new Army(d)
  const seen: Phase[] = []
  let shots = 0
  const run = (seconds: number, until: () => boolean = () => false): number => {
    let t = 0
    for (; t < seconds && !until(); t += TICK) {
      d.update(TICK, { player: army.player && { ...army.player, yaw: 0 }, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } })
      army.update(TICK)
      shots += army.shots.length
      if (army.phase && army.phase !== seen[seen.length - 1]) seen.push(army.phase)
    }
    return t
  }
  return { d, army, seen, run, shots: () => shots }
}

for (const faction of FACTION_IDS) {
  const { d, army, seen, run, shots } = stand(faction)
  const men = d.walls.garrison
  const gate = army.gate
  assert.equal(army.stance, null, 'a raid begins as it always did')

  // Hold & Fire: crews where the road can be reached, the rest over the gate and behind it
  assert.equal(army.give('hold'), true)
  assert.equal(army.give('hold'), false, 'not twice')
  assert.equal(d.walls.order, 'man-cannons')
  run(20, () => army.phase === 'ready' || army.phase === 'fire')
  assert.ok(army.phase === 'ready' || army.phase === 'fire', `${faction}: ${army.phase}`)
  const crews = d.walls.cannons.list.filter((c) => typeof c.gunner === 'number')
  assert.equal(crews.length, army.facts.guns)
  assert.ok(crews.length >= 2 && army.kept && army.kept.gunner === null, 'one is kept for the player')
  assert.ok(men.living.filter((s) => s.post?.stance === 'shoot' && s.post.up).length >= 10, 'bows on the walls')
  assert.ok(men.living.filter((s) => s.post?.stance === 'shield').length >= ARMY.keep, 'spears at the gate')
  assert.equal(new Set(d.walls.posts!.posts.map((p) => p.soldier)).size, 20, 'everybody has one post')
  run(40, () => shots() >= 3)
  assert.ok(shots() >= 3 && seen.includes('fire'), `${faction}: the cannons fire`)

  // Charge, with the gate shut and barred: they wait for it, and go out by it
  assert.equal(d.brace(), true)
  assert.equal(d.portcullis(), true)
  run(5)
  seen.length = 0
  army.give('charge')
  run(40, () => army.facts.out >= 14)
  assert.ok(army.facts.out >= 14, `${faction}: ${army.facts.out} out`)
  assert.equal(seen[0], 'rally')
  assert.ok(seen.includes('sally') || seen.includes('engage'))
  assert.ok(d.walls.cannons.list.every((c) => c.gunner === null), 'nobody is left at a cannon')
  assert.ok(men.living.filter((s) => s.z > gate).every((s) => Math.abs(s.x) < 30), 'by the front gate, not round the back')
  d.raid.sound()
  const felled = d.raid.felled
  run(60, () => d.raid.felled > felled + 3)
  assert.ok(d.raid.felled > felled + 3 && seen.includes('engage'), `${faction}: they fight in the field`)

  // a wounded spear comes in, mends, and goes out again
  const fit = () => men.living.find((s) => s.role === 'guard' && s.post?.stance === 'charge' && s.hp > ARMY.hurt)
  run(40, () => !!fit())
  const hurt = fit()!
  const post = hurt.post
  hurt.hp = 20
  run(0.2)
  assert.ok(hurt.post !== post && hurt.post!.z < gate)
  hurt.x = 0
  hurt.z = d.walls.space.plan.gate.minZ - 6
  hurt.hp = ARMY.fit
  run(0.2)
  assert.equal(hurt.post, post)

  // back in: the gate waits for them, then shuts, and the cannons are crewed again
  seen.length = 0
  army.give('hold')
  assert.equal(d.walls.posts!.order, 'man-cannons')
  run(45, () => army.phase === 'ready' || army.phase === 'fire')
  assert.equal(seen[0], 'recall')
  assert.ok(seen.includes('crew') && (army.phase === 'ready' || army.phase === 'fire'), `${faction}: ${seen}`)
  run(3)
  assert.equal(d.walls.posts!.gate, 'shut')
  assert.equal(d.walls.abroad, 0)

  // a crew that falls is replaced
  const gun = d.walls.cannons.list.find((c) => typeof c.gunner === 'number')!
  const fell = gun.gunner as number
  men.hurt(fell, 1e6)
  run(20, () => typeof gun.gunner === 'number')
  assert.ok(typeof gun.gunner === 'number' && gun.gunner !== fell, 'somebody else serves it')

  // the player's own cannon: only up on the wall and near; its element is the city's
  assert.equal(army.takeCannon(), false, 'nobody up there')
  army.player = { x: army.kept!.x, y: 0, z: army.kept!.z - 3 }
  assert.equal(army.offered, null, 'not from the ground')
  army.player = { x: gun.x, y: d.walls.space.plan.height, z: gun.z - 2.5 }
  assert.ok(army.offered)
  const kept = army.kept
  const crew = gun.gunner as number
  const mine = army.offered!
  assert.equal(army.takeCannon(), true)
  assert.equal(d.walls.manning, mine)
  if (mine === gun) assert.equal(men.living.find((s) => s.id === crew)!.post!.cannon, kept!.id, 'its soldier goes to the free one')
  assert.equal(d.walls.cannons.faction, faction)
  mine.load = 0
  assert.equal(d.walls.fire(), true)
  army.update(0)
  assert.ok(army.shots.some((s) => s.mine), 'the player\'s shot is seen')
  army.update(0)
  assert.equal(army.shots.length, 0, 'once')

  // an order given on another bar is taken up, and one that is neither lets go
  d.order('forward-sally')
  army.update(TICK)
  assert.equal(army.stance, 'charge')
  d.order('lockdown-gate')
  army.update(TICK)
  assert.deepEqual([army.stance, army.phase], [null, null])
  d.raid.lose()
  assert.equal(army.give('charge'), false, 'not after the end')
  d.dispose()
}

// ---- what is seen ----

for (const faction of FACTION_IDS) {
  const made: string[] = []
  const cards = new Proxy({}, {
    get: (_t, name: string) => (...a: number[]) => {
      if (name === 'count') return Math.round(a[0])
      made.push(name)
      assert.ok(a.every((v) => Number.isFinite(v)), name)
    },
  }) as unknown as Parameters<typeof muzzleBlast>[0]
  muzzleBlast(cards, faction, { from: { x: 0, y: 8, z: 44 }, dir: { x: 0, y: 0.1, z: 0.99 }, mine: true }, 0)
  const small = made.length
  assert.ok(!made.includes('glow'), 'no flash in the player\'s eyes')
  made.length = 0
  muzzleBlast(cards, faction, { from: { x: 0, y: 8, z: 44 }, dir: { x: 0, y: 0.1, z: 0.99 }, mine: false }, 0)
  const own = { flame: 'flame', tide: 'wisp', stone: 'smoke', gale: 'coil' }[faction]
  assert.ok(made.includes(own) && made.includes('glow') && made.length > small && made.length < 40, `${faction}: ${made.length}`)
}

{
  const b = new RallyBanner('flame', () => false)
  b.update(0.1, null)
  assert.ok(b.group.scale.x < 0.01, 'not seen before an order')
  b.beat()
  b.update(0.2, { x: 0, y: 0, z: 50 })
  assert.ok(b.group.scale.x > 1.2 && b.group.position.z === 50)
  b.update(2, { x: 0, y: 0, z: 52 })
  assert.equal(b.group.scale.x, 1)
  b.dispose()
}

// ---- the plugin ----

{
  let listening = 0
  let linked = 0
  let live = 0
  const page = globalThis as unknown as { window: unknown }
  page.window = { addEventListener: () => void listening++, removeEventListener: () => void listening-- }
  const plugin = createArmyOrders({
    gate: async () => (linked++, { key: () => false, dispose: () => void linked-- }),
    command: async (raid) => (live++, { raid, key: () => false, update: () => undefined, dispose: () => void live-- }),
  })
  assert.equal(plugin.id, 'war-gate-army-orders')
  const asked: string[] = []
  let raid: unknown = null
  const ctx = (mode: string): FeatureContext => ({ mode, hook: (n: string) => (asked.push(n), raid) }) as unknown as FeatureContext
  const rest = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
  const off = plugin.mount!(ctx('menu')) as () => void
  plugin.onModeChange!(ctx('menu'), 'menu')
  plugin.update!(ctx('menu'), 0.016)
  assert.deepEqual([asked.length, linked], [0, 0], 'nothing before the base')
  plugin.onModeChange!(ctx('city'), 'city')
  plugin.onModeChange!(ctx('city'), 'city')
  await rest()
  assert.equal(linked, 1)
  raid = { group: { parent: {} }, walls: { hud: { root: { parentElement: {} } } } }
  plugin.update!(ctx('city'), 0.016)
  plugin.update!(ctx('city'), 0.016)
  await rest()
  assert.equal(live, 1)
  raid = null
  plugin.update!(ctx('city'), 0.016)
  assert.equal(live, 0, 'gone with the raid')
  off()
  assert.deepEqual([listening, linked], [0, 0])
}

console.log('war-gate-army-orders ok')

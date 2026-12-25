// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-festival-events/city-festival-events.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId, type Resources } from '../../bases/core/index.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { distanceToSegment } from '../../bases/layout/index.ts'
import { BaseWalker, buildShapes, pushOut, type BaseCollider, type InteractionPoint } from '../../bases/walker/index.ts'
import { Chest } from './chest.ts'
import { Confetti } from './confetti.ts'
import { Fair, waysOf, type FairWorld } from './fair.ts'
import { ZONE } from './foothold.ts'
import { lanternShape } from './lanterns.ts'
import { BUDGET, LOOKS, confettiCount } from './looks.ts'
import { freeRow } from './notice.ts'
import { Book, FEST, KEY, chestFor, holds, levelAt, openedText, readBook, welcomeText, type Store } from './rules.ts'
import { SITE, blocked, layOut, solidsOf, type Ground, type YardView } from './site.ts'
import { DefenseWatch, type RaidLook, type SiegeLook } from './watch.ts'

const shelf = (): Store & { all: Map<string, string> } => {
  const all = new Map<string, string>()
  return { all, getItem: (k) => all.get(k) ?? null, setItem: (k, v) => void all.set(k, v) }
}
const everything = (g: Resources): Resources => g

// ---- the book
{
  const full = chestFor('raid', 3, 1, 0)
  assert.ok(full.gold > 0 && full.essence > 0)
  assert.ok(chestFor('siege', 3, 1, 0).gold < full.gold, 'a siege has paid already')
  assert.equal(chestFor('raid', 3, 1, 1).gold, Math.round(full.gold * FEST.again), 'the second of a day is worth half')
  assert.ok(chestFor('raid', 3, 0.2, 0).gold <= full.gold && chestFor('raid', 8, 1, 0).gold > full.gold, 'gate and level count')
  assert.ok(Number.isFinite(chestFor('raid', 1, NaN, 0).gold))

  const store = shelf()
  let day = '2026-1-1'
  const book = new Book(store, () => day)
  assert.ok(!holds(book.page('flame')) && book.page('flame').left === 0)
  const won = book.win('flame', 'raid', 3, 1)
  assert.deepEqual(won, { left: FEST.lasts, ...full })
  assert.ok(!holds(book.page('tide')), 'every faction has its own page')
  book.spend('flame', 100)
  const two = book.win('flame', 'raid', 3, 1)
  assert.equal(two.gold, full.gold + chestFor('raid', 3, 1, 1).gold, 'what nobody fetched is kept')
  day = '2026-1-2'
  assert.equal(book.win('flame', 'raid', 3, 1).gold, two.gold + full.gold, 'a new day counts anew')
  book.lose('flame')
  assert.equal(book.page('flame').left, 0)
  assert.ok(holds(book.page('flame')), 'the chest stays')

  // a vault without much room, then one with
  const due = book.page('flame')
  const some = book.open('flame', (g) => ({ gold: Math.min(10, g.gold), essence: 0 }))!
  assert.deepEqual(some.rest, { gold: due.gold - 10, essence: due.essence })
  assert.match(openedText(some), /rest waits/)
  assert.match(openedText({ added: { gold: 0, essence: 0 }, rest: due }), /vault is full/)
  // (two tabs)
  const other = new Book(store, () => day)
  assert.equal(other.open('flame', everything)!.added.gold, due.gold - 10)
  assert.equal(book.open('flame', everything), null, 'it pays once')

  for (const raw of [null, '', '{', '7', '[]', '{"pages":{"flame":3}}', '{"pages":{"flame":{"left":"x","gold":-5,"essence":null}},"wins":"no"}']) {
    const { pages, wins } = readBook(raw)
    assert.ok(wins === 0 && (!pages.flame || (pages.flame.gold === 0 && pages.flame.left === 0)), `damaged: ${raw}`)
  }
  assert.equal(readBook('{"pages":{"gale":{"left":1e9,"gold":1e99,"essence":2}}}').pages.gale!.left, FEST.lasts)
  assert.ok(store.all.has(KEY) && store.all.size === 1)
  // a browser that keeps nothing: it lasts for the visit
  const none = new Book({ getItem() { throw new Error('no') }, setItem() { throw new Error('no') } })
  none.win('gale', 'raid', 1, 1)
  assert.ok(holds(none.page('gale')) && none.open('gale', everything))
  assert.ok(!holds(none.page('gale')))
  assert.deepEqual([levelAt(0), levelAt(FEST.fades / 2), levelAt(200)], [0, 0.5, 1])
  assert.ok(welcomeText(true, true) !== welcomeText(true, false) && welcomeText(false, true) !== welcomeText(true, true))
}

// ---- which defenses count
{
  const log: string[] = []
  const watch = new DefenseWatch({ held: (f, won, gate) => log.push(`held ${f} ${won} ${gate}`), lost: (f) => log.push(`lost ${f}`) })
  const raid = (phase: string): RaidLook => ({ raid: { over: phase === 'held' || phase === 'lost', phase }, report: () => ({ gate: 0.5 }) }) as unknown as RaidLook
  const tide = (): FactionId => 'tide'
  assert.equal(watch.raid(null, tide), 'none')
  assert.equal(watch.raid(raid('wave'), tide), 'fighting')
  const held = raid('held')
  for (let i = 0; i < 3; i++) assert.equal(watch.raid(held, tide), 'held')
  assert.deepEqual(log, ['held tide raid 0.5'], 'once for one raid')
  assert.equal(watch.raid(raid('lost'), tide), 'lost')
  assert.equal(watch.raid(raid('held'), tide), 'held')
  assert.equal(log.length, 3)
  log.length = 0
  const siege = (winner: string | null, player: string, what: unknown): void => {
    const m = { o: { player }, result: winner ? { winner } : null } as SiegeLook
    watch.siege('play', () => m, () => what as never)
    watch.siege('ending', () => m, () => what as never)
    watch.siege('ended', () => m, () => what as never)
  }
  const mine = { kind: 'siege', side: 'defender', faction: 'gale', level: 2 }
  siege('defender', 'defender', mine)
  siege('attacker', 'defender', mine)
  siege('defender', 'attacker', { ...mine, side: 'attacker' })
  siege('defender', 'defender', null)
  siege('defender', 'defender', { kind: 'arena' })
  siege(null, 'defender', mine)
  assert.deepEqual(log, ['held gale siege 1', 'lost gale'], 'only the player\'s own base, once each')
}

// ---- where everything stands, on every faction's real ground
const groundOf = (faction: FactionId, view: YardView, people: number): Ground => {
  const plan = planCityDetails(faction)
  // (as measured in the running city: its centrepiece; the outpost's market stalls and lamps)
  const taken: BaseCollider[] = view === 'city' ? [{ kind: 'box', minX: -3, maxX: 3, minZ: 4.5, maxZ: 10.3 }] : [
    ...[-1, 1].map((k): BaseCollider => ({ kind: 'box', minX: k * 6.6 - 1.5, maxX: k * 6.6 + 1.5, minZ: 2, maxZ: 6 })), ...[-5, 5].map((x): BaseCollider => ({ kind: 'box', minX: x - 0.3, maxX: x + 0.3, minZ: 11, maxZ: 11.6 })),
  ]
  return { view, seed: plan.seed, people, shapes: buildShapes(taken), ways: waysOf(plan, view), points: plan.points, player: { x: 0, z: 15 } }
}
for (const faction of FACTION_IDS) for (const view of ['outpost', 'city'] as const) for (const people of [BUDGET.low.people, BUDGET.high.people]) {
  const g = groundOf(faction, view, people)
  const l = layOut(g)
  const where = `${faction} ${view} ${people}`
  assert.deepEqual(l, layOut(g), 'the same every time')
  assert.ok(Math.hypot(l.chest.x - SITE.chest[view].x, l.chest.z - SITE.chest[view].z) < 3, `${where}: the chest is on the plaza (${l.chest.x}, ${l.chest.z})`)
  assert.ok(l.seats.length >= Math.min(people, 8) && l.seats.length <= people, `${where}: ${l.seats.length} came`)
  assert.ok(l.poles.length >= 4 && l.spans.length >= 3, `${where}: ${l.poles.length} poles`)
  for (const s of l.seats) {
    assert.ok(Math.abs(s.x) >= SITE.lane + SITE.person, `${where}: the avenue is open`)
    assert.ok(g.ways.every(([a, b]) => distanceToSegment(a, b, s.x, s.z) >= 1), `${where}: out of the townsfolk's ways`)
    assert.ok(Math.abs(Math.sin(s.yaw) * (l.chest.z - s.z) - Math.cos(s.yaw) * (l.chest.x - s.x)) < 1e-6, 'they look at the chest')
  }
  const parts = { chest: true, party: true }
  assert.ok(!blocked(l, g.shapes, parts), `${where}: nothing in anything`)
  const mine = buildShapes(solidsOf(l, parts))
  assert.equal(mine.length, 1 + l.poles.length + l.seats.length)
  assert.ok(blocked(l, buildShapes([{ kind: 'box', minX: l.chest.x, maxX: l.chest.x + 1, minZ: l.chest.z, maxZ: l.chest.z + 1 }]), parts))
  // down the avenue, up to the chest, without a bump
  for (let z = l.chest.z + 1.6; z < 24; z += 0.2) {
    const at = pushOut(mine, l.chest.x, z, 0.45)
    assert.ok(at.x === l.chest.x && at.z === z, `${where}: the way to the chest`)
  }
}

// ---- the picture's parts
for (const faction of FACTION_IDS) {
  const shape = lanternShape()
  const p = shape.getAttribute('position')
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  assert.ok(!shape.index && p.count % 3 === 0)
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1).sub(a)
    c.fromBufferAttribute(p, i + 2).sub(a)
    assert.ok(b.cross(c).length() > 1e-7, 'no triangle without area')
  }
  const chest = new Chest({ faction, seed: 3, coins: 6, shadows: false, calm: false })
  const lid = chest.group.children[1] as THREE.Mesh
  lid.geometry.computeBoundingBox()
  assert.ok(lid.geometry.boundingBox!.max.y > 0.25 && lid.geometry.boundingBox!.min.y > -0.2, 'the lid is a lid, and not a bowl')
  for (let i = 0; i < 30; i++) chest.update(0.05)
  assert.equal(chest.lift, 0)
  chest.open()
  for (let i = 0; i < 60; i++) chest.update(0.05)
  assert.equal(chest.lift, 1)
  chest.dispose()
}
assert.equal(confettiCount('low', 0, false), 0)
assert.ok(confettiCount('high', 1, true) < confettiCount('high', 0.5, false) && confettiCount('low', 1, false) <= BUDGET.low.confetti)
{
  const scene = new THREE.Scene()
  const c = new Confetti(scene, LOOKS.flame, 1, 20)
  c.update(0.1, 1)
  assert.ok(c.mesh.visible)
  c.update(0.1, 0)
  assert.ok(!c.mesh.visible, 'nothing is drawn when it is over')
  c.dispose()
}

// ---- the line on the page
{
  const page = { w: 390, h: 844 }
  const size = { w: 300, h: 50 }
  assert.equal(freeRow(size, page, [], 84), 710)
  const low = { x: 0, y: 690, w: 390, h: 60 }
  assert.ok(freeRow(size, page, [low], 84)! + 50 <= 684, 'over what is in its way')
  assert.equal(freeRow(size, page, [{ x: 352, y: 700, w: 38, h: 40 }], 84), 710, 'what stands beside it does not matter')
  assert.equal(freeRow(size, page, [{ x: 0, y: 0, w: 390, h: 844 }], 84), null)
}

// ---- a whole festival, with a real walker, in a city without a picture
{
  const plan = planCityDetails('stone')
  const scene = new THREE.Scene()
  let view: FairWorld['view'] = 'defend'
  const world = { plan, scene, quality: 'high', rim() {}, get view() { return view } } as unknown as FairWorld
  const renderer = { compileAsync: () => Promise.resolve() } as unknown as THREE.WebGLRenderer
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(0, 3, 18)
  const said: string[] = []
  let paid = 0
  let veil = true
  const book = new Book(shelf())
  const fair = new Fair(book, {
    pay: (g) => ((paid += g.gold), g), phone: () => true, calm: () => false, particles: () => 1, say: (t) => !veil && said.push(t) > 0,
  })
  const opened: string[] = []
  const others = groundOf('stone', 'outpost', 1).shapes.length
  const door: InteractionPoint = { zoneId: 'arena', x: 0, z: 7.4, range: 1, label: 'Arena' }
  const shop: InteractionPoint = { ...door, x: 30 }
  const walker = new BaseWalker({ spawn: { x: 0, z: 15, yaw: Math.PI }, colliders: solidsAsColliders(), points: [shop], onInteract: (id) => opened.push(id) })
  const step = (dt = 0.05): void => {
    fair.walks(walker)
    fair.step(world, dt, walker.state, camera, renderer)
  }
  const wait = (): Promise<void> => new Promise((r) => setTimeout(r))
  step()
  assert.equal(scene.children.length, 0, 'no win, no festival')
  book.win('stone', 'raid', 2, 1)
  fair.turn()
  step()
  assert.equal(scene.children.length, 0, 'not in the middle of a fight')
  fair.raid = 'held'
  step()
  assert.ok(!scene.children[0].visible, 'nothing is shown before its shaders are there')
  await wait()
  step()
  assert.ok(scene.children[0].visible && !fair.info().chest && fair.info().page.left === FEST.lasts, 'over the walls: only what flies')
  assert.equal(walker['shapes'].length, others)
  view = 'outpost'
  for (let i = 0; i < 20; i++) step()
  const l = fair.festival!.layout!
  assert.ok(Math.abs(fair.info().page.left - (FEST.lasts - 1)) < 1e-6 && fair.info().crowd!.people >= 6)
  assert.equal(walker['shapes'].length, others + 1 + l.seats.length + l.poles.length)
  assert.equal(said.length, 0)
  veil = false
  step()
  step()
  assert.equal(said.length, 1, 'said once, when it can be read')
  // the city tells its walker anew what stands about: we are still there, once
  walker.setColliders(solidsAsColliders())
  walker.interactions.setPoints([shop])
  step()
  assert.equal(walker['shapes'].length, others + 1 + l.seats.length + l.poles.length)
  assert.equal(walker.interactions['points'].length, 2)
  assert.ok(fair.festival!.layout === l, 'and nobody has moved')
  // the player builds something on the chest's place
  walker.setColliders([...solidsAsColliders(), { kind: 'box', minX: -0.5, maxX: 0.5, minZ: 6.8, maxZ: 7.6 }])
  step()
  const moved = fair.festival!.layout!
  assert.ok(moved.chest.z !== l.chest.z || moved.chest.x !== l.chest.x, 'then it stands elsewhere')
  // up to it, and open
  walker.interactions.update(moved.chest.x, moved.chest.z + 2, false)
  assert.equal(walker.prompt!.zoneId, ZONE)
  const due = fair.info().page.gold
  assert.ok(fair.tap(walker.prompt!.zoneId) && !fair.tap('arena'))
  assert.ok(paid === due && due > 0 && !holds(book.page('stone')))
  assert.ok(fair.tap(ZONE) && paid === due, 'twice pays once')
  step()
  walker.interactions.update(moved.chest.x, moved.chest.z + 2, false)
  assert.equal(walker.prompt, null)
  assert.ok(said.length === 2 && opened.length === 0)
  // it ends by itself; crowd and chest stay until the city is left
  for (let i = 0; i < 250; i++) step(1)
  assert.equal(fair.info().page.left, 0)
  assert.ok(fair.info().joy! < 0.01 && fair.info().confetti === 0)
  assert.equal(book.page('stone').left, 0)
  fair.end()
  assert.ok(scene.children.length === 0 && walker['shapes'].length === others + 1 && walker.interactions['points'].length === 1, 'nothing is left behind')
  step()
  assert.equal(scene.children.length, 0, 'the next visit is an ordinary one')
  // a city that takes its scene down
  book.win('stone', 'raid', 2, 1)
  fair.turn()
  step()
  assert.ok(!fair.orphaned)
  scene.clear()
  assert.ok(fair.orphaned)
  fair.end()

  function solidsAsColliders(): BaseCollider[] {
    return [...[-1, 1].map((k): BaseCollider => ({ kind: 'box', minX: k * 6.6 - 1.5, maxX: k * 6.6 + 1.5, minZ: 2, maxZ: 6 })), ...[-5, 5].map((x): BaseCollider => ({ kind: 'box', minX: x - 0.3, maxX: x + 0.3, minZ: 11, maxZ: 11.6 }))]
  }
}

console.log('city-festival-events: ok')

// The prisoner cage: where it stands, when it can be broken, that whoever is freed fights as a squad and costs the player
// nobody, what the summary says and pays, that nothing is left behind, and what a tick costs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-prisoner-rescue/siege-prisoner-rescue.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { buildingBoxes, turned } from '../../bases/integration/stage3/ground.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../bases/integration/stage3/types.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { generateAiBase } from '../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { fakePage } from '../combat-siege/testing.ts'
import type { FeatureContext } from '../types.ts'
import { CageLook, fallen } from './look.ts'
import plugin from './register.ts'
import { CAGE_ID, Rescue, SQUAD } from './rescue.ts'
import { CAGE, RESCUE, captivesOf, rowOf } from './rules.ts'

/** Bytes a tick of the feature's own, on top of the siege's: the motion graph's limit is taken for it too. */
const BUDGET = 6000
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const DT = 1 / 30

const siegeOf = (attacker: FactionId, defender: FactionId, player: SiegeSide, seed = 24): SiegeMatch => {
  const base = generateAiBase(1200, seed, defender)
  const army = generateAiBase(1200, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: 1200, defend: 1200 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  return m
}
const tick = (m: SiegeMatch, r: Rescue): void => {
  m.step(DT)
  r.step(DT)
  m.events.length = 0
}
/** The front wall is beaten down and the fight goes inside. */
const breach = (m: SiegeMatch, r: Rescue): void => {
  for (let i = 0; i < 3000 && m.stage !== 'inner'; i++) {
    if (m.stage === 'outer') for (const q of m.heroTargets('attacker').filter((k) => k.thing && k.tall === 7)) m.strikeAt('attacker', q.id, 5000, 0, 0, 0)
    tick(m, r)
  }
  assert.equal(m.stage, 'inner')
}
const inReach = (m: SiegeMatch, side: SiegeSide): boolean => m.heroTargets(side).some((q) => q.id === CAGE_ID)

// ---- how many, and where: in the courtyard, on free ground beside the avenue, in every base ----
{
  const seen = new Set<number>()
  for (let s = 0; s < 40; s++) seen.add(captivesOf(s * 7919))
  assert.deepEqual([...seen].sort(), [2, 3])
  assert.equal(captivesOf(123456789), captivesOf(123456789))
  for (const f of FACTION_IDS) for (let seed = 0; seed < 25; seed++) {
    const layout = starterBaseLayout(f, seed)
    const { inner } = layout.walls
    assert.ok(CAGE.x - 3 > inner.minX && CAGE.z + 3 < inner.maxZ, 'inside the walls')
    for (const b of buildingBoxes(layout)) {
      const dx = Math.max(b.minX - turned(CAGE.x), 0, turned(CAGE.x) - b.maxX)
      const dz = Math.max(b.minZ - turned(CAGE.z), 0, turned(CAGE.z) - b.maxZ)
      assert.ok(Math.hypot(dx, dz) > CAGE.solid + 1.2, `${f} ${seed}: room to walk round it (${b.id})`)
    }
    for (const p of layout.paths) {
      const u = Math.max(0, Math.min(1, ((CAGE.x - p.start.x) * (p.end.x - p.start.x) + (CAGE.z - p.start.z) * (p.end.z - p.start.z)) / ((p.end.x - p.start.x) ** 2 + (p.end.z - p.start.z) ** 2)))
      const d = Math.hypot(CAGE.x - p.start.x - (p.end.x - p.start.x) * u, CAGE.z - p.start.z - (p.end.z - p.start.z) * u)
      assert.ok(d > p.width / 2 + CAGE.solid, `${f} ${seed}: no squad marches through it (${p.id}, ${d.toFixed(1)} m)`)
    }
  }
}

// ---- one siege, for each number of captives ----
for (const seed of [24, 25, 26, 27, 28, 29].filter((s, i, all) => all.findIndex((q) => captivesOf(q) === captivesOf(s)) === i)) {
  const m = siegeOf('tide', 'stone', 'attacker', seed)
  const own = { heroTargets: m.heroTargets, strikeAt: m.strikeAt }
  const said: string[] = []
  const r = new Rescue(m, (t) => void said.push(t))
  const n = r.held
  assert.ok(r.figures.length === n && r.figures.every((f) => f.key < 0 && f.side === 'attacker'), 'in their element, and not on the road with the army')
  assert.equal(new Set(r.figures.map((f) => f.key)).size, n)
  for (const f of r.figures) assert.ok(Math.abs(f.x - r.at.x) < CAGE.half - 0.4 && Math.abs(f.z - r.at.z) < CAGE.half - 0.4, 'behind the bars')
  tick(m, r)
  assert.ok(!inReach(m, 'attacker') && !m.strikeAt('attacker', CAGE_ID, 1e5, 0, 0, 0) && r.stands, 'not through a standing wall')
  const solid: { x: number; z: number; r: number }[] = []
  r.solids(solid)
  assert.equal(solid.length, 1)

  breach(m, r)
  m.hero = { x: r.at.x - 5, z: r.at.z, yaw: 0, up: true }
  assert.ok(inReach(m, 'attacker') && !inReach(m, 'defender'))
  assert.ok(!m.strikeAt('defender', CAGE_ID, 1e5, 0, 0, 0), 'its own side does not break it')
  for (let t = 0; t < RESCUE.tell + 0.2; t += DT) tick(m, r)
  assert.ok(said.length === 1 && /cage/.test(said[0]), 'it is told of once')
  for (const f of r.figures) assert.ok(Math.abs(Math.sin(f.yaw) + 1) < 0.2, 'they look to the hero')

  const before = m.own('attacker').left
  const reserve = m['reserveMen'].length
  const key = m.solidsKey
  assert.ok(m.strikeAt('attacker', CAGE_ID, CAGE.health - 1, 0, 0, 0) && r.stands && r.freed === 0, 'it holds to the last')
  assert.ok(m.strikeAt('attacker', CAGE_ID, 5, 0, 0, 0) && !r.stands)
  assert.ok(m.solidsKey !== key && !inReach(m, 'attacker') && !m.strikeAt('attacker', CAGE_ID, 5, 0, 0, 0), 'broken once')
  solid.length = 0
  r.solids(solid)
  assert.equal(solid.length, 0)
  const bodies = [...r.figures]
  r.step(DT)
  const unit = m.inner!.units.find((u) => u.id === SQUAD)!
  assert.ok(unit.side === 'attacker' && unit.soldiers === n && unit.faction === 'tide' && r.figures.length === 0)
  assert.equal(m.own('attacker').left, before + n, 'the assault is that many stronger')
  const drawn = m.figures()
  assert.ok(bodies.every((f) => drawn.filter((q) => q === f).length === 1), 'each is drawn once: the very ones from the cage')
  assert.equal(m['reserveMen'].length, reserve, 'nobody of the player\u2019s reserve is taken for them')
  assert.ok(said.length === 2 && /free/.test(said[1]))

  // they march, take orders, and find foes of their own
  const from = { x: unit.x, z: unit.z }
  let fought = false
  for (let t = 0; t < 12 && !m.result; t += DT) {
    tick(m, r)
    fought ||= unit.doing === 'fight'
  }
  assert.ok(fought || Math.hypot(unit.x - from.x, unit.z - from.z) > 5, `on their way: ${unit.doing}`)
  assert.ok(bodies.every((f) => f.lift === 0), 'down from the deck')
  if (!m.result && unit.soldiers) {
    const c = m.command({ command: 'regroup' })
    assert.ok(c.ok && c.squads.includes(SQUAD) && unit.order === 'gate-court')
  }
  // they fall: no soldier of the player's is counted lost for them
  if (!m.result && unit.soldiers) {
    const men = [...m['innerBodies'].get(SQUAD)!.men]
    unit.hp = 1
    // (`inner` counts in ticks of 1/16 s)
    for (let i = 0; i < 4; i++) m.step(DT)
    const gone = m['gone'].attacker.filter((k) => men.includes(k))
    assert.ok(unit.soldiers <= 1 && gone.length >= men.length - 1 && gone.every((k) => k.levy), 'nobody\u2019s loss')
  }

  // the summary: paid once, and only when it is won
  const paid: number[] = []
  const pay = (g: number): number => (paid.push(g), g)
  if (!m.result) assert.equal(r.summary(pay), null)
  const won = new Rescue(siegeOf('tide', 'stone', 'attacker', seed))
  breach(won.match, won)
  won.match.strikeAt('attacker', CAGE_ID, 1e5, 0, 0, 0)
  tick(won.match, won)
  won.match.inner!.zones.forEach((z) => (z.open = z.taken = true))
  tick(won.match, won)
  assert.equal(won.match.result?.winner, 'attacker')
  assert.deepEqual(won.summary(pay), { label: 'Rescue bonus, gold', value: `+${n * RESCUE.gold}` })
  won.summary(pay)
  assert.deepEqual(paid, [n * RESCUE.gold])
  const lostOne = new Rescue(siegeOf('tide', 'stone', 'attacker', seed))
  lostOne.match.retreat()
  assert.deepEqual(lostOne.summary(pay), { label: 'Captives freed', value: `0 of ${n}` })
  assert.equal(paid.length, 1)

  r.dispose()
  assert.ok(m.heroTargets === own.heroTargets && m.strikeAt === own.strikeAt, 'the match has its own again')
}
assert.deepEqual([rowOf(3, 3, null), rowOf(3, 3, 0)], [{ label: 'Captives freed', value: '3 of 3' }, { label: 'Captives freed, vault full', value: '3 of 3' }])

// ---- as it is seen ----
{
  assert.ok(fallen(-1) === 0 && fallen(CAGE.fall) === 1 && fallen(9) === 1)
  const state = { at: { x: 8.5, z: -16.5 }, yaw: -Math.PI / 2, hp: 1, hitT: 9, brokenT: -1 }
  const look = new CageLook(state, 'flame', () => 2)
  const box = (): THREE.Box3 => new THREE.Box3().setFromObject(look.group, true)
  let b = box()
  assert.ok(b.min.y < 2 && b.max.y > 5 && b.max.x - b.min.x < 4.6, 'whole, its feet in the ground')
  let draws = 0
  let triangles = 0
  look.group.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    draws++
    triangles += (mesh.geometry.getAttribute('position').count / 3) * ((mesh as THREE.InstancedMesh).count ?? 1)
  })
  assert.ok(draws === 4 && triangles < 9000, `${draws} draws, ${triangles} triangles`)
  state.brokenT = 3
  look.update(state, false)
  b = box()
  assert.ok(b.max.x - b.min.x > 7, 'its sides lie round it')
  state.brokenT = CAGE.lies + CAGE.sinks + 0.1
  look.update(state, false)
  assert.ok(!look.group.visible)
  look.dispose()
}

// ---- the plugin: in Attack only, and nothing of it is left ----
{
  fakePage()
  // (the campaign's end card, not there yet)
  const cards: { append(row: { children: { textContent: string }[] }): void }[] = []
  const row = (): object => {
    const children: object[] = []
    return { children, append: (...c: object[]) => void children.push(...c) }
  }
  Object.assign(document, { getElementsByClassName: () => cards, createElement: row })
  const scene = new THREE.Scene()
  let match: SiegeMatch | null = null
  const ctx = { scene, mode: 'siege', phase: 'play', paused: false, hook: (n: string) => (n === 'siegeMatch' ? match : null) } as unknown as FeatureContext
  const page = Object.getOwnPropertyDescriptor(Stage3.prototype, 'page')!.get
  const { circles } = Stage3.prototype
  const off = plugin.mount!(ctx) as () => void
  assert.ok(Stage3.prototype.circles !== circles && Object.getOwnPropertyDescriptor(Stage3.prototype, 'page')!.get !== page)
  const { followersOf } = await import('../../bases/integration/stage3/followers.ts')
  match = siegeOf('gale', 'flame', 'defender')
  assert.equal(followersOf(match).length, 0, 'not when the player defends')
  match = siegeOf('gale', 'flame', 'attacker')
  const [mine] = followersOf(match)
  assert.ok(mine && scene.children.length === 1)
  const said: string[] = []
  const stage = Object.assign(Object.create(Stage3.prototype) as object, { match, side: 'attacker', kills: 0, fixed: [], h: { announce: (t: string) => void said.push(t) } }) as unknown as Stage3
  const round = stage.circles().filter((c) => c.r === CAGE.solid).length
  assert.equal(round, 1, 'solid')
  plugin.update!(ctx, DT)
  breach(match, mine as Rescue)
  match.strikeAt('attacker', CAGE_ID, 1e5, 0, 0, 0)
  assert.equal(said.length, 1, 'the siege\u2019s own announcer says it')
  assert.equal(stage.circles().filter((c) => c.r === CAGE.solid).length, 0)
  match.retreat()
  const { rows } = stage.page
  assert.ok(rows.length === 7 && rows[6].label === 'Captives freed', 'one line more on the summary')
  plugin.update!(ctx, DT)
  const facts: string[] = []
  cards.push({ append: (r) => void facts.push(...r.children.map((c) => c.textContent)) })
  plugin.update!(ctx, DT)
  plugin.update!(ctx, DT)
  assert.deepEqual(facts, [rows[6].label, rows[6].value], 'the campaign\u2019s card has the same line, once')
  match = null
  plugin.update!(ctx, DT)
  assert.equal(scene.children.length, 0)
  off()
  assert.ok(Stage3.prototype.circles === circles && Object.getOwnPropertyDescriptor(Stage3.prototype, 'page')!.get === page)
}

// ---- what it costs, whole and broken ----
{
  const m = siegeOf('tide', 'stone', 'attacker')
  const r = new Rescue(m)
  const look = new CageLook(r, 'tide', () => 0)
  breach(m, r)
  m.hero = { x: r.at.x - 5, z: r.at.z, yaw: 0, up: true }
  const run = (n: number, bare = false): number => {
    gc?.()
    const was = node!.memoryUsage().heapUsed
    for (let i = 0; i < n; i++) {
      // (the match stands still meanwhile: only the feature is measured, and it is struck all along)
      if (bare) {
        // the match's own share of it: its list of what the hero can hit, as it is without the cage
        r['own'].heroTargets.call(m, 'attacker')
        continue
      }
      if (i % 40 === 0) r.hitT = 0
      r.step(1 / 60)
      look.update(r, false)
      m.heroTargets('attacker')
    }
    return (node!.memoryUsage().heapUsed - was) / n
  }
  run(600)
  run(600, true)
  const match = run(1200, true)
  const whole = run(1200)
  m.strikeAt('attacker', CAGE_ID, 1e5, 0, 0, 0)
  r.step(1 / 60)
  const broken = run(1200)
  if (gc) assert.ok(whole < BUDGET && broken < BUDGET, `${whole.toFixed(0)} and ${broken.toFixed(0)} bytes a tick`)
  console.log(`a tick: ${whole.toFixed(0)} bytes, broken ${broken.toFixed(0)}, of which the match's own ${match.toFixed(0)} (limit ${BUDGET})`)
}

console.log('siege-prisoner-rescue: ok')

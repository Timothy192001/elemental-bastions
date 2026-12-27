// The gatehouse portcullis: how it falls and rises, what it holds and how it breaks, the watch, the winch, the pikes in the
// gateway; what is left behind, what is drawn, and what a tick costs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/ov83-gatehouse-portcullis/ov83-gatehouse-portcullis.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../bases/matchmaking/ai-bases/index.ts'
import { squadOf } from '../../bases/siege/defense/lanes/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import type { FeatureContext } from '../types.ts'
import { PortcullisLooks, leafShape } from './looks.ts'
import plugin from './register.ts'
import { HOLD, IRON, WATCH, WINCH, low, makeIron, release, shut, stageOf, stepIron, takeBlow, thrust, wind, wish, type Beat, type Iron } from './rules.ts'
import { Portcullis, WINCH_ID } from './siege.ts'
import { wordsOf } from './tile.ts'

/** Bytes a tick of the feature's own (the motion graph's limit is taken for it too). */
const BUDGET = 6000
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const DT = 1 / 60

const until = (i: Iron, want: Beat, haste = false, beats: Beat[] = []): number => {
  for (let t = 0; t < 20; t += DT) {
    const b = stepIron(i, DT, haste)
    if (b) beats.push(b)
    if (b === want) return t
  }
  throw new Error(`no ${want}`)
}

// ---- it falls and is wound up ----
{
  const i = makeIron(100)
  assert.ok(!shut(i) && !low(i) && !wind(i))
  assert.ok(release(i) && !release(i), 'let go of once')
  let last = 0
  for (let t = 0; t < 0.6; t += DT) {
    stepIron(i, DT)
    assert.ok(i.down > last, 'faster and faster')
    last = i.down
  }
  assert.ok(!shut(i) && takeBlow(i, 50, { through: 0, beat: null }).through === 50, 'on its way it holds nothing')
  const fall = 0.6 + until(i, 'slam')
  assert.ok(fall > 0.7 && fall < 1.1, `it falls in ${fall.toFixed(2)} s`)
  assert.ok(shut(i) && low(i))
  let up = 1
  for (let t = 0; t < 1; t += DT) {
    assert.equal(stepIron(i, DT), null, 'one slam a fall')
    up = Math.min(up, i.down)
  }
  assert.ok(up < 0.999 && up > 0.93 && i.down === 1, `it leaps a hand's breadth: ${((1 - up) * IRON.lift).toFixed(2)} m`)
  assert.ok(wind(i) && !shut(i))
  const beats: Beat[] = []
  const rise = until(i, 'home', false, beats)
  assert.ok(Math.abs(rise - IRON.teeth * IRON.tooth) < 0.1 && beats.filter((b) => b === 'tooth').length === IRON.teeth - 1, `${rise.toFixed(1)} s, a tooth at a time`)
  assert.equal(i.down, 0)
  release(i)
  until(i, 'slam')
  wind(i)
  assert.ok(until(i, 'home', true) < rise / 1.8, 'quicker with their own people under it')
  // let go of halfway it falls from where it hangs
  release(i)
  until(i, 'slam')
  for (let t = 0; t < 1; t += DT) stepIron(i, DT)
  wind(i)
  for (let t = 0; t < 1.7; t += DT) stepIron(i, DT)
  const { down } = i
  assert.ok(down > 0.4 && down < 0.8 && release(i))
  stepIron(i, DT)
  assert.ok(Math.abs(i.down - down) < 0.02 && until(i, 'slam') < fall)
  // the same at 20 ticks a second
  const slow = makeIron(1)
  release(slow)
  let t = 0
  while (stepIron(slow, 0.05) !== 'slam') t += 0.05
  assert.ok(Math.abs(t - fall) < 0.12)
}

// ---- what it holds, and how it looks for it ----
{
  const i = makeIron(100)
  const out = { through: 0, beat: null as Beat | null }
  assert.equal(takeBlow(i, 10, out).through, 10, 'drawn up it holds nothing')
  release(i)
  until(i, 'slam')
  const seen: number[] = [stageOf(i)]
  const beats: (Beat | null)[] = []
  let held = 0
  for (let n = 0; n < 99 && i.phase !== 'broken'; n++) {
    takeBlow(i, 10, out)
    held += 10 - out.through
    beats.push(out.beat)
    if (stageOf(i) !== seen.at(-1)) seen.push(stageOf(i))
  }
  assert.deepEqual(seen, [0, 1, 2, 3], 'whole, dented, buckled, broken')
  assert.ok(Math.abs(held - 100) < 1e-9, 'its own health and no more')
  assert.deepEqual([beats.filter((b) => b === 'buckle').length, beats.filter((b) => b === 'break').length, beats.at(-1)], [2, 1, 'break'])
  assert.ok(takeBlow(i, 10, out).through === 10 && !wind(i) && !release(i) && !low(i), 'scrap')
  assert.equal(wish(i, { sealed: true, out: false, foe: 1, told: 'down' }), null)
  // hammered straight while it hangs in peace, never as good as new
  const j = makeIron(100)
  j.hp = 20
  j.calm = 0
  for (let t = 0; t < IRON.mend.after - 0.1; t += DT) stepIron(j, DT)
  assert.equal(j.hp, 20)
  for (let t = 0; t < 300; t += 0.1) stepIron(j, 0.1)
  assert.ok(Math.abs(j.hp - IRON.mend.to * 100) < 1e-9)
}

// ---- the watch ----
{
  const i = makeIron(1)
  const s = { sealed: true, out: false, foe: 99, told: null as 'down' | 'up' | null }
  assert.equal(wish(i, { ...s, foe: WATCH.near - 1 }), 'down')
  assert.equal(wish(i, { ...s, foe: WATCH.near + 1 }), null)
  assert.equal(wish(i, s), 'up')
  assert.equal(wish({ ...i, calm: 1 }, s), null, 'not right after a blow')
  assert.equal(wish(i, { ...s, foe: 1, out: true }), 'up', 'nobody of their own is shut out')
  assert.equal(wish(i, { ...s, foe: 1, sealed: false, told: 'down' }), 'up', 'nor a sally')
  assert.equal(wish(i, { ...s, foe: 1, told: 'up' }), 'up', 'the player has the word')
  assert.ok(thrust(-1) === 0 && thrust(0) === 0 && thrust(HOLD.lands) === 1 && thrust(HOLD.back) === 0)
}

// ---- in a siege ----
const siegeOf = (attacker: FactionId, defender: FactionId, player: SiegeSide | null, seed = 24): SiegeMatch => {
  const base = generateAiBase(1200, seed, defender)
  const army = generateAiBase(1200, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: 1200, defend: 1200 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  if (player) m.hero = { x: 0, z: player === 'defender' ? FACE + 14 : FACE - 60, yaw: 0, up: true }
  return m
}
type Hidden = { strikeWall(section: string, damage: number, element?: FactionId | null): number }
const gateId = (m: SiegeMatch): number => m.heroTargets('attacker').find((q) => q.thing && q.tall === 7 && Math.abs(q.x) < 1)!.id
/** Both armies, at rest: only the feature's own clock runs. */
const settle = (m: SiegeMatch, p: Portcullis, sec: number): void => {
  for (let t = 0; t < sec; t += 0.05) {
    m.step(0.05)
    p.step(0.05)
    m.events.length = 0
  }
}

// a blow on the gate goes through the iron, one beside it does not
{
  const m = siegeOf('flame', 'stone', 'attacker')
  const p = new Portcullis(m)
  m.begin()
  const [gate, wall] = [p.gate, m.walls.parts.find((q) => q.id === 'front-left-1')!]
  const hit = (section: string, part: typeof gate): number => {
    const was = part.hp
    ;(m as unknown as Hidden).strikeWall(section, 40)
    return was - part.hp
  }
  const open = hit('gate', gate)
  assert.ok(open > 0 && p.iron.hp === p.iron.max)
  Object.assign(p.iron, { phase: 'down', down: 1 })
  const behind = hit('gate', gate)
  assert.ok(Math.abs(behind - open * (1 - IRON.hold)) < 1e-6, `${open.toFixed(1)} -> ${behind.toFixed(1)}`)
  assert.ok(p.iron.hp < p.iron.max)
  p.pikesN = HOLD.least
  assert.ok(Math.abs(hit('gate', gate) - behind * (1 - HOLD.brace)) < 1e-6, 'braced by those behind it')
  p.pikesN = 0
  const { hp } = p.iron
  assert.ok(hit('weak-left', wall) > 0 && p.iron.hp === hp, 'the wall beside it is only stone')
  // the attacking hero beats it to scrap by striking the gate
  const heard: string[] = []
  p.onBeat = (b) => void heard.push(b)
  const id = gateId(m)
  for (let n = 0; n < 200 && p.iron.phase !== 'broken'; n++) assert.ok(m.strikeAt('attacker', id, 12, 0, 0, FACE - 2))
  assert.ok(p.iron.phase === 'broken' && gate.hp > 0, 'the iron goes first')
  assert.ok(heard.includes('clang') && heard.includes('buckle') && heard.at(-1) === 'break')
  assert.ok(Math.abs(hit('gate', gate) - open) < 1e-6)
  // and the gate takes what is left of it down
  for (let n = 0; n < 900 && gate.hp > 0; n++) m.strikeAt('attacker', id, 60, 0, 0, FACE - 2)
  p.step(DT)
  assert.ok(p.fallen && !p.live && p.order() !== null)
  p.dispose()
}

// a defending player: the winch and the tile's order, whose word holds; nobody is shut out; solid only for who is outside
{
  const m = siegeOf('tide', 'gale', 'defender')
  const p = new Portcullis(m)
  assert.equal(p.order(), 'Not yet.')
  m.begin()
  settle(m, p, 4)
  assert.equal(m.stances.phase, 'sealed')
  assert.equal(p.iron.phase, 'raised', 'nobody near: it is up')
  const winch = () => m.heroTargets('defender').some((q) => q.id === WINCH_ID)
  assert.ok(!winch(), 'from afar no blow is meant for it')
  assert.equal(m.strikeAt('defender', WINCH_ID, 10, 0, 0, 0), false)
  assert.equal(p.iron.phase, 'raised')
  Object.assign(m.hero!, { x: WINCH.x - 1.4, z: FACE + WINCH.behind + 0.6 })
  assert.ok(winch())
  assert.equal(m.strikeAt('defender', WINCH_ID, 10, 0, 0, 0), false, 'no number over it, nothing counted')
  assert.equal(p.iron.phase, 'falling')
  settle(m, p, 1.5)
  assert.ok(shut(p.iron) && p.made.drops === 1)
  settle(m, p, 3)
  assert.ok(shut(p.iron), 'the word holds')
  // the hero outside: solid, and wound up as they come home
  const solid = (): number => {
    const out: { x: number; z: number; r: number }[] = []
    p.solids(out)
    return out.length
  }
  assert.equal(solid(), 1)
  Object.assign(m.hero!, { x: 0, z: FACE - 30 })
  assert.ok(solid() > 8, 'a closed row before the gate')
  settle(m, p, 1)
  assert.ok(shut(p.iron))
  m.hero!.z = FACE - 6
  const key = m.solidsKey
  settle(m, p, 3)
  assert.ok(!low(p.iron) && solid() === 1 && m.solidsKey > key, 'they are let in')
  m.hero!.z = FACE + 2
  settle(m, p, 0.5)
  assert.match(p.order()!, /in the way/)
  m.hero!.z = FACE + 14
  assert.equal(p.order(), null)
  settle(m, p, 1.5)
  assert.equal(p.order(), null)
  assert.equal(p.iron.phase, 'rising')
  p.dispose()
}

/** Attackers put before the doors, as many as asked for, and kept there. */
const crowd = (m: SiegeMatch, n: number): number => {
  let i = 0
  for (const b of m.bands.values()) if (b.q.side === 'attack') for (const s of b.q.members) if (i < n) Object.assign(s, { x: -3 + (i % 5) * 1.5, z: FACE - 0.9 - Math.floor(i++ / 5) * 1.2, kz: 0 })
  return i
}

// the choke point: the iron comes down on them, a squad climbs down behind it, and its pikes reach through
for (const defender of FACTION_IDS) {
  const m = siegeOf(defender === 'flame' ? 'tide' : 'flame', defender, 'defender')
  const p = new Portcullis(m)
  m.begin()
  settle(m, p, 5)
  const post = m.stances.orders.get('d1')!.x
  const foes = (): number => [...m.bands.values()].reduce((k, b) => k + (b.q.side === 'attack' ? b.q.members.reduce((h, s) => h + s.hp, 0) : 0), 0)
  const own = (): number => [...m.bands.values()].reduce((k, b) => k + (b.q.side === 'defend' ? b.q.members.reduce((h, s) => h + s.hp, 0) : 0), 0)
  const was = foes()
  const run = (sec: number): void => {
    for (let t = 0; t < sec; t += 0.05) {
      crowd(m, 8)
      // (what the gate takes meanwhile is not what is looked at here)
      p.gate.hp = p.gate.maxHp
      settle(m, p, 0.05)
    }
  }
  run(1.4)
  assert.ok(shut(p.iron) && p.made.crushed >= 3 && foes() < was, `${defender}: ${p.made.crushed} under it`)
  run(9)
  assert.ok(p.pikesN >= HOLD.least, `${defender}: ${p.pikesN} pikes in the gateway`)
  const holder = m.bands.get(p.info().holder as string)!
  for (const s of holder.q.members) assert.ok(s.z > FACE + 3 && s.z < FACE + 8 && Math.abs(s.x) < 5 && (holder.bodies.get(s.id)?.lift ?? 0) < 0.1, `${defender}: ${s.x.toFixed(1)}, ${(s.z - FACE).toFixed(1)} behind the iron, on the ground`)
  assert.equal([...m.stances.orders.values()].filter((o) => o.task === 'plug').length, 1, 'one squad, no more')
  p.iron.hp = p.iron.max
  const mine = own()
  const { struck } = p.made
  // (whole again, so that what they lose is what they lose here; the fallen are replaced from the camp)
  for (const b of m.bands.values()) if (b.q.side === 'attack') for (const s of b.q.members) s.hp = s.maxHp
  run(8)
  assert.ok(p.made.struck > struck + 8 && [...m.bands.values()].some((b) => b.q.side === 'attack' && b.q.members.some((s) => s.hp < s.maxHp - 5)), `${defender}: ${p.made.struck - struck} thrusts met somebody`)
  assert.ok(p.made.answered === 0 && holder.q.members.every((s) => s.hp === s.maxHp) && own() <= mine, 'behind the iron nobody reaches them')
  // without it they are reached
  Object.assign(p.iron, { phase: 'broken', hp: 0 })
  run(8)
  assert.ok(p.made.answered > 0 && holder.q.members.some((s) => s.hp < s.maxHp), 'the timber alone does not keep them')
  // nobody there any more: back to their post up on the wall
  for (let t = 0; t < 14; t += 0.05) {
    for (const b of m.bands.values()) if (b.q.side === 'attack') for (const s of b.q.members) s.z = Math.min(s.z, FACE - 60)
    settle(m, p, 0.05)
  }
  assert.equal(p.info().holder, null)
  assert.ok(holder.onWall && Math.abs(holder.proxy.x) > 6 && Math.abs(post) > 6, 'back on the wall')
  p.dispose()
}

// the computer defends against a player's storm: its squad on the wall over the gate is lent to the gateway, and has its post
// again afterwards
{
  const m = siegeOf('stone', 'flame', 'attacker')
  const p = new Portcullis(m)
  m.begin()
  let said = 0
  for (let t = 0; t < 200 && p.made.struck < 4 && !m.result; t += 0.05) {
    if ((said -= 0.05) <= 0) {
      said = 20
      m.command({ command: 'attack-wall', target: 'gate' })
    }
    p.gate.hp = p.gate.maxHp
    p.iron.hp = p.iron.max
    settle(m, p, 0.05)
  }
  const id = p.info().holder as string
  assert.ok(id && p.made.struck >= 4, JSON.stringify(p.info()))
  const b = m.bands.get(id)!
  const q = squadOf(m.lanes, id)!
  assert.ok(!b.onWall && q.phase === 'reserve')
  assert.deepEqual([q.post?.line, q.post?.lane], ['wall', 'center'], 'it keeps its post')
  p.dispose()
  assert.equal(q.phase, 'holding')
  m.step(0.05)
  assert.ok(b.onWall && Math.abs(b.goal!.x) < 6 && b.goal!.z > FACE && b.goal!.z < FACE + 4, 'and goes back up')
}

// with foes pressed against the doors it comes down and stays down: their champion does not stand under it
for (const [attacker, defender] of [['stone', 'tide'], ['tide', 'gale']] as const) {
  const m = siegeOf(attacker, defender, 'attacker')
  const p = new Portcullis(m)
  m.begin()
  let down = 0
  for (let t = 0; t < 40; t += 0.05) {
    crowd(m, 8)
    p.gate.hp = p.gate.maxHp
    p.iron.hp = p.iron.max
    settle(m, p, 0.05)
    if (t > 20 && shut(p.iron)) down += 0.05
  }
  assert.ok(down > 8, `${attacker} against ${defender}: down for ${down.toFixed(0)} of 20 s`)
  p.dispose()
}

// a squad the player sent down a road is never called to the gateway, and the iron lets it through
{
  const m = siegeOf('flame', 'stone', 'defender')
  const p = new Portcullis(m)
  m.begin()
  settle(m, p, 5)
  p.order()
  settle(m, p, 1.5)
  assert.ok(shut(p.iron))
  assert.equal(m.send('d1', 'center', true), null)
  let through = false
  for (let t = 0; t < 25 && !through; t += 0.05) {
    settle(m, p, 0.05)
    const b = m.bands.get('d1')!
    if (b.proxy.z < FACE - 2) through = true
    if (!b.onWall && b.q.members.some((s) => Math.abs(s.x) < 5 && Math.abs(s.z - FACE - 0.4) < 0.4)) assert.ok(!low(p.iron) || p.iron.phase === 'rising', 'nobody walks through lowered iron')
  }
  assert.ok(through && squadOf(m.lanes, 'd1')?.post?.line === 'road')
  p.dispose()
}

// a whole siege led by the computer, and nothing left on it afterwards
{
  const m = siegeOf('stone', 'tide', null)
  const { strikeAt, heroTargets, step } = { strikeAt: m.strikeAt, heroTargets: m.heroTargets, step: m.stances.step }
  const p = new Portcullis(m)
  assert.ok(m.strikeAt !== strikeAt && m.stances.step !== step)
  m.begin()
  for (let t = 0; t < 400 && !m.result; t += 0.05) settle(m, p, 0.05)
  assert.ok(m.result && !p.live)
  p.dispose()
  for (const k of ['strikeWall', 'heroTargets', 'strikeAt']) assert.ok(!Object.hasOwn(m, k), `${k} is the match's own again`)
  assert.ok(!Object.hasOwn(m.stances, 'step') && m.strikeAt === strikeAt && m.heroTargets === heroTargets && m.stances.step === step)
  // somebody laid over ours: theirs stays, ours only passes on
  const q = siegeOf('stone', 'tide', 'defender')
  const mine = new Portcullis(q)
  const over = q.strikeAt
  q.strikeAt = (...a) => over.call(q, ...a)
  const theirs = q.strikeAt
  mine.dispose()
  assert.equal(q.strikeAt, theirs)
  assert.equal(q.strikeAt('defender', WINCH_ID, 1, 0, 0, 0), false)
}

// ---- the tile's words ----
{
  const w = { iron: makeIron(10), fallen: false, pikesN: 0, order: () => null }
  assert.equal(wordsOf(w).act, 'Drop')
  Object.assign(w.iron, { phase: 'down', down: 1 })
  assert.equal(wordsOf(w).act, 'Raise')
  w.iron.phase = 'broken'
  assert.match(wordsOf(w).is, /Broken/)
  for (const phase of ['raised', 'falling', 'down', 'rising', 'broken'] as const) for (const pikesN of [0, 3]) assert.ok(wordsOf({ ...w, pikesN, iron: { ...w.iron, phase } }).is.length < 30, 'short enough for a phone')
}

// ---- seen ----
{
  let last = 0
  for (const stage of [0, 1, 2, 3] as const) {
    const g = leafShape(stage)
    const at = g.getAttribute('position') as THREE.BufferAttribute
    const box = new THREE.Box3().setFromBufferAttribute(at)
    assert.ok(Number.isFinite(box.min.x + box.max.y + box.max.z))
    assert.ok(box.max.x < 5.1 && box.min.x > -5.1 && box.min.y > -0.5 && box.max.y < IRON.tall + 0.2)
    assert.ok(box.max.z > last, `stage ${stage}: pushed in further`)
    last = box.max.z
    assert.ok(at.count / 3 < 4200, `${at.count / 3} triangles`)
    g.dispose()
  }
  const iron = makeIron(100)
  const shown = { iron, fallen: false, pikes: Array.from({ length: HOLD.pikes }, () => ({ x: 1, z: FACE + 5, out: 1 })), pikesN: 0 }
  let puffs = 0
  const looks = new PortcullisLooks(shown, 'flame', () => 0.2, () => ({ count: (n) => n, smoke: () => void puffs++ }))
  assert.equal(looks.group.children.length, 5, 'five draw calls')
  const leaf = looks.group.getObjectByName('ov83-leaf') as THREE.InstancedMesh
  const pikes = looks.group.getObjectByName('ov83-pikes') as THREE.InstancedMesh
  const m = new THREE.Matrix4()
  const y = (): number => (leaf.getMatrixAt(0, m), m.elements[13])
  looks.update(DT)
  assert.ok(Math.abs(y() - IRON.lift - 0.2) < 1e-4)
  release(iron)
  for (let t = 0; t < 3; t += DT) {
    const b = stepIron(iron, DT)
    if (b) looks.beat(b)
    looks.update(DT)
  }
  assert.ok(Math.abs(y() - 0.2) < 1e-4 && puffs > 0, 'on the sill, in its dust')
  const whole = leaf.geometry
  iron.hp = 30
  looks.update(DT)
  assert.notEqual(leaf.geometry, whole, 'its dents are seen')
  shown.pikesN = 4
  looks.update(DT)
  assert.equal(pikes.count, 4)
  pikes.getMatrixAt(0, m)
  assert.ok(m.elements[14] - 4.7 < FACE - 1, 'a thrust comes out before the doors')
  shown.fallen = true
  for (let t = 0; t < 2; t += DT) looks.update(DT)
  assert.ok(!looks.group.getObjectByName('ov83-gantry')!.visible && y() < 0.6, 'it lies in the road')
  const scene = new THREE.Scene()
  scene.add(looks.group)
  looks.dispose()
  assert.equal(scene.children.length, 0)
}

// ---- the plugin puts everything back ----
{
  assert.equal(plugin.id, 'ov83-gatehouse-portcullis')
  assert.deepEqual(plugin.modes, ['siege'])
  const page: unknown[] = []
  const had = (globalThis as { document?: unknown }).document
  Object.assign(globalThis, { document: { createElement: () => ({ textContent: '', remove() { page.length = 0 } }), head: { append: (e: unknown) => page.push(e) } } })
  const was = Stage3.prototype.circles
  const ctx = { scene: new THREE.Scene(), hook: () => null, mode: 'menu', paused: false } as unknown as FeatureContext
  const undo = plugin.mount!(ctx) as () => void
  assert.ok(Stage3.prototype.circles !== was && page.length === 1)
  plugin.update?.(ctx, DT)
  undo()
  assert.ok(Stage3.prototype.circles === was && page.length === 0)
  Object.assign(globalThis, { document: had })
}

// ---- what a tick makes and takes ----
{
  const m = siegeOf('flame', 'stone', 'defender')
  const p = new Portcullis(m)
  const looks = new PortcullisLooks(p, 'stone', () => 0)
  m.begin()
  for (let t = 0; t < 12; t += 0.05) {
    crowd(m, 8)
    p.gate.hp = p.gate.maxHp
    settle(m, p, 0.05)
  }
  assert.ok(p.pikesN >= 2)
  // (the match itself stands still meanwhile: a crowd at the doors, pikes at work, the iron up and down)
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      if (i % 60 === 0) for (const b of m.bands.values()) for (const s of b.q.members) s.hp = s.maxHp
      if (i % 400 === 0) p.order()
      ;(m as unknown as Hidden).strikeWall('gate', 0.01)
      p.step(DT)
      looks.update(DT)
      m.events.length = 0
    }
  }
  run(4000)
  gc?.()
  const { thrusts } = p.made
  const before = node!.memoryUsage().heapUsed
  const t0 = performance.now()
  run(900)
  const ms = (performance.now() - t0) / 900
  const bytes = (node!.memoryUsage().heapUsed - before) / 900
  assert.ok(p.made.thrusts > thrusts + 10, 'with everything going on')
  if (gc) assert.ok(bytes < BUDGET, `${bytes.toFixed(0)} bytes a tick`)
  assert.ok(ms < 0.5, `${ms} ms a tick`)
  console.log(`a tick: ${bytes.toFixed(0)} bytes (limit ${BUDGET}), ${ms.toFixed(3)} ms`)
}
console.log('ov83-gatehouse-portcullis: ok')

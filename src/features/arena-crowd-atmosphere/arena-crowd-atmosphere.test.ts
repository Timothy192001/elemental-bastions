import assert from 'node:assert/strict'
import * as THREE from 'three'
import { DUEL } from '../../game/duel.ts'
import { chargeNow, tellThrown } from '../../game/hold-charge.ts'
import { useMap } from '../../game/maps.ts'
import { ruinAt } from '../../game/ruins.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import { HAND, dressCrowd, figure } from './crowd.ts'
import { Dust } from './dust.ts'
import { DustPool, PUFF, puffAt } from './dust-pool.ts'
import { dyePennants, pennant } from './pennants.ts'
import plugin from './register.ts'
import { BLOW, CrowdMood, MOOD, PEOPLE, PUFFS, SIDES, STAND, bigness, isHeavy, layBays, rowAt, seatPeople, tierFrom, widthAt } from './rules.ts'
import { buildStands } from './stands.ts'

const flat = (): number => 0
const [STONE, TIDE, FLAME, GALE] = [0, 1, 2, 3]
assert.deepEqual([...SIDES], ['stone', 'tide', 'flame', 'gale'], 'the shaders count on this order')

// ---- the stands, on the Duel's real court ----

useMap('ruined-plain')
const bays = layBays(surfaceAt, (x, z, r) => ruinAt(x, z, r) !== null)
assert.ok(bays.length >= 24, `${bays.length} bays`)
for (const f of SIDES) assert.ok(bays.filter((b) => b.faction === f).length >= 5, `${f} has a stand`)
// nobody fights, and no camera stands behind a fighter at the ring's edge, where a stand is
assert.ok(STAND.from - 0.2 > DUEL.ring + 8.5, 'clear of the ring and the camera')
for (const b of bays) {
  assert.ok(b.rows >= STAND.least && b.rows <= STAND.rows)
  for (let r = 0; r < b.rows; r++) assert.equal(ruinAt(Math.sin(b.a) * rowAt(r), Math.cos(b.a) * rowAt(r), STAND.depth / 2), null, 'not in a ruin')
  for (let r = 0; r <= b.rows; r++) for (const e of [-0.5, 0, 0.5]) {
    const d = STAND.from + r * STAND.depth
    const w = widthAt(b, d) * e
    const g = surfaceAt(Math.sin(b.a) * d + Math.cos(b.a) * w, Math.cos(b.a) * d - Math.sin(b.a) * w)
    assert.ok(g < b.y - 0.3 && g > b.foot - 0.4, 'the ground is under the floor and over the foot of the boards')
  }
  // the four ways in stay open
  const toWay = Math.abs(((b.a + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4)
  assert.ok((toWay - STAND.half / STAND.bays) * STAND.from > 7, 'a way in is 14 m wide')
}
assert.equal(layBays(flat, () => true).length, 0, 'no room: no stand')
assert.equal(layBays(flat, () => false).length, STAND.bays * 4)

// ---- the people ----

const seats = seatPeople(bays, PEOPLE.high)
assert.equal(seats.length, PEOPLE.high, 'there is a place for everybody')
assert.deepEqual(seatPeople(bays, PEOPLE.high), seats, 'the same every time')
for (const tier of ['low', 'medium', 'high'] as const) {
  const there = seats.slice(0, PEOPLE[tier])
  for (let side = 0; side < 4; side++) {
    const n = there.filter((s) => (s.x > 0 ? 0 : 1) + (s.z > 0 ? 0 : 2) === side).length
    assert.ok(n > PEOPLE[tier] * 0.17, `${tier}: ${n} in a stand`)
  }
}
assert.ok(seats.every((s, i) => !s.flag || i < PEOPLE.low), 'no pennant without a hand on Low')
for (let i = 0; i < seats.length; i++) for (let k = 0; k < i; k++) {
  const d = Math.hypot(seats[i].x - seats[k].x, seats[i].z - seats[k].z)
  if (d < 0.42) assert.ok(false, `two people ${d.toFixed(2)} m apart`)
}
for (const s of seats) assert.ok(Math.sin(s.yaw) * -s.x + Math.cos(s.yaw) * -s.z > 0.9 * Math.hypot(s.x, s.z), 'they look at the court')

// ---- a blow ----

assert.equal(bigness(BLOW.big - 0.001, false), 0, 'a light blow leaves them in their places')
assert.ok(bigness(BLOW.big, false) >= 0.35)
assert.ok(bigness(0.06, true) > 0 && bigness(0.06, false) === 0, 'a charged one counts sooner')
assert.equal(bigness(0.9, false), 1)
assert.equal(bigness(NaN, false), 0)
assert.ok(bigness(0.05, false, 1) > 0.8 && bigness(0.02, false, 1) === 0, 'they have seen a full charge build up')
assert.ok(isHeavy('heavy') && !isHeavy('target'))
assert.equal(tierFrom(undefined), 'medium')

// ---- the mood ----

const run = (m: CrowdMood, s: number, fps = 60): void => { for (let i = 0; i < s * fps; i++) m.update(1 / fps) }
{
  const m = new CrowdMood()
  m.blow('flame', 'tide', 1)
  run(m, 0.4)
  assert.ok(m.cheer[FLAME] > 0.7 && m.groan[FLAME] === 0, 'their own cheer')
  assert.ok(m.groan[TIDE] > 0.4 && m.cheer[TIDE] === 0, 'the other side groans')
  assert.ok(m.cheer[STONE] > 0.3 && m.cheer[STONE] < m.cheer[FLAME] && m.cheer[GALE] === m.cheer[STONE], 'the rest enjoy it')
  assert.equal(m.wave, 0)
  run(m, 6)
  assert.ok(Math.max(...m.cheer, ...m.groan) < 0.01, 'and they sit down again')
  m.blow('flame', 'flame', 0.5)
  run(m, 0.3)
  assert.ok(m.cheer[FLAME] > 0.3 && m.groan[FLAME] < 0.01, 'Flame against Flame: they cheer')
}
{
  const m = new CrowdMood()
  m.round('gale', 'stone', true)
  run(m, 3)
  assert.ok(m.cheer[GALE] > 0.95 && m.wave > 0.95, 'a knockout keeps them up, and a wave runs round')
  assert.ok(m.cheer[STONE] < 0.01)
  const at = m.waveAt
  run(m, MOOD.lap / 2)
  assert.ok(Math.abs(Math.abs(m.waveAt - at) - Math.PI) < 0.1, 'half round in half a lap')
  run(m, 9)
  assert.ok(m.wave < 0.01 && m.cheer[GALE] < 0.01)
  m.round(null, null, false)
  run(m, 0.3)
  assert.ok(m.cheer.every((c) => c > 0.3) && m.wave < 0.01, 'a draw on time: everybody claps, no wave')
  const [slow, fast] = [new CrowdMood(), new CrowdMood()]
  for (const k of [slow, fast]) k.round('tide', 'flame', true)
  run(slow, 7, 30)
  run(fast, 7, 120)
  assert.ok(Math.abs(slow.cheer[TIDE] - fast.cheer[TIDE]) < 0.03, 'the same at any frame rate')
}

// ---- the dust ----

{
  const p = new DustPool(PUFFS.high)
  assert.equal(p.live(0), false)
  const n = p.burst(10, 3, 4, 1, 0, 1, 1, () => 2)
  assert.ok(n >= 20 && n <= PUFFS.high)
  assert.equal(p.count, n)
  let wide = 0
  let high = 0
  for (let i = 0; i < n; i++) {
    const a = puffAt(p.data, i, 10.6)
    if (!a) continue
    wide = Math.max(wide, Math.hypot(a.x - 3, a.z - 4))
    high = Math.max(high, a.y - 2)
    assert.ok(a.y > 2, 'over its ground')
  }
  assert.ok(wide > 1.8 && wide < 6, `rolls out ${wide.toFixed(1)} m`)
  assert.ok(high > 1.8 && high < 6, `and goes up ${high.toFixed(1)} m`)
  assert.ok(p.live(11) && !p.live(14), 'gone within four seconds')
  for (let i = 0; i < n; i++) assert.equal(puffAt(p.data, i, 14), null)
  assert.ok(new DustPool(96).burst(0, 0, 0, 0, 0, 0.35, 0.5, flat) < n / 2, 'less of it for a smaller blow')
  // a full pool begins again at its front, and only what is new is sent
  const small = new DustPool(PUFFS.low)
  for (let i = 0; i < 9; i++) {
    small.count = 0
    const from = small.from
    const k = small.burst(i, 0, 0, 0, 0, 1, 1, flat, i === 8)
    assert.ok(k <= small.max && small.count === k && small.from < small.max && (i === 0 || small.from !== from))
  }
}
{
  const scene = new THREE.Scene()
  const d = new Dust(PUFFS.low, scene)
  d.draw(0)
  assert.equal(d.mesh.geometry.instanceCount, 0, 'no draw while the air is clear')
  for (let i = 0; i < 2; i++) d.pool.burst(0.1, 0, 0, 0, 0, 1, 0.7, flat)
  const sent = d.pool.count
  d.draw(0.1)
  assert.equal(d.mesh.geometry.instanceCount, PUFFS.low)
  const rows = (d.mesh.geometry.getAttribute('aFrom') as THREE.InterleavedBufferAttribute).data
  assert.equal(rows.updateRanges.reduce((n, r) => n + r.count, 0), sent * PUFF)
  assert.ok(rows.updateRanges.every((r) => r.start + r.count <= rows.array.length))
  const v = rows.version
  d.draw(0.2)
  assert.equal(rows.version, v, 'nothing is sent while it hangs')
  d.draw(9)
  assert.equal(d.mesh.geometry.instanceCount, 0)
}

// ---- what is drawn ----

for (const [name, g] of [['figure', figure()], ['pennant', pennant()], ['stands', buildStands(bays)]] as const) {
  const at = g.getAttribute('position')
  const normal = g.getAttribute('normal')
  const [a, b, c, n, m] = Array.from({ length: 5 }, () => new THREE.Vector3())
  let inside = 0
  const { index } = g
  for (let i = 0; i < index!.count; i += 3) {
    a.fromBufferAttribute(at, index!.getX(i))
    b.fromBufferAttribute(at, index!.getX(i + 1))
    c.fromBufferAttribute(at, index!.getX(i + 2))
    n.crossVectors(b.sub(a), c.sub(a))
    assert.ok(n.length() > 1e-7, `${name}: a triangle without area is a white square under the bloom`)
    if (n.dot(m.fromBufferAttribute(normal, index!.getX(i))) < 0) inside++
  }
  assert.equal(inside, 0, `${name}: ${inside} triangles inside out`)
}
assert.ok(figure().index!.count / 3 <= 190, 'a figure stays cheap')
assert.ok(HAND.y > 1.6 && HAND.z > 0.3, 'the pennant is held up')
// every place the shaders are cut into is still there in three.js
for (const dress of [dressCrowd, dyePennants]) {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
  const s = { vertexShader, fragmentShader }
  dress(s)
  assert.ok(s.vertexShader.includes('ebcaUp(') && s.vertexShader.includes('+= ebcaFeet'))
  assert.equal(s.vertexShader.includes('vColor.rgb = aPart'), dress === dressCrowd)
  assert.equal(s.fragmentShader.includes('ebcaSign(vec2'), dress === dyePennants)
}

// ---- the plugin in a duel ----

const scene = new THREE.Scene()
const events: { t: number; kind: string; by: number }[] = []
const duel = {
  active: true, phase: 'intro', round: 1, wins: [0, 0] as [number, number],
  player: { id: 1, x: 0, z: 6, hp: 200 }, foe: { id: 2, x: 0, z: 8, hp: 200, maxHp: 200 },
}
let spots = [{ id: 2, f: 'water', x: 0, z: 8, hp: 200 }]
const game = { phase: 'menu', mode: 'menu', paused: false, tier: 'low' }
const ctx = {
  scene,
  get phase() { return game.phase },
  get mode() { return game.mode },
  get paused() { return game.paused },
  element: 'fire',
  player: () => ({ x: 0, y: 0, z: 6, yaw: 0, hp: duel.player.hp, maxHp: 200 }),
  hook(name: string, id?: number) {
    if (name === 'duelInfo') return { ...duel, wins: [...duel.wins] }
    if (name === 'fightInfo') return { last: events.slice(-5) }
    if (name === 'perfInfo') return { tier: game.tier }
    if (name === 'fighterSpots') return spots.filter((s) => s.hp > 0)
    if (name === 'unit') return spots.filter((s) => s.id === id).map((s) => ({ ...s, alive: s.hp > 0 }))[0] ?? null
    throw new Error(`no hook ${name}`)
  },
} as unknown as FeatureContext
const step = (s: number): void => { for (let i = 0; i < s * 30; i++) plugin.update!(ctx, 1 / 30) }

const off = plugin.mount!(ctx) as () => void
step(0.1)
assert.equal(scene.children.length, 0, 'nothing in the menu')
Object.assign(game, { phase: 'intro', mode: 'duel' })
plugin.onModeChange!(ctx, 'duel')
step(0.1)
assert.equal(scene.children.length, 4, 'four things to draw: stands, crowd, pennants, dust')
const now = plugin.now!
assert.equal(now.crowd.mesh.count, PEOPLE.low)
assert.ok(scene.children.every((o) => !o.castShadow), 'none is drawn a second time for shadows')
game.phase = 'play'
duel.phase = 'fight'
step(0.3)
assert.ok(now.mood.cheer[STONE] > 0.1, 'a cheer as the round begins')
step(5)
duel.foe.hp -= 9
step(0.3)
assert.ok(now.mood.cheer[FLAME] < 0.02 && !now.dust.mesh.geometry.instanceCount, 'a jab: nothing')
events.push({ t: 1, kind: 'heavy', by: 1 })
step(0.5)
duel.foe.hp -= 14
step(0.3)
assert.ok(now.mood.cheer[FLAME] > 0.2 && now.mood.groan[TIDE] > 0.1, 'the same and a little, charged: they are up')
assert.ok(now.dust.mesh.geometry.instanceCount > 0, 'and dust flies')
step(6)
duel.foe.hp -= 14
step(0.2)
assert.ok(now.mood.cheer[FLAME] < 0.02, 'the charge is forgotten')
// a move held back (hold-charge.ts): dust at the hero's own feet as it goes off, and a cheer as it lands
tellThrown(chargeNow.match, 'flame', 1)
step(0.2)
assert.equal(now.dust.mesh.geometry.instanceCount, 0, 'still on its way')
chargeNow.match.blows++
step(0.1)
assert.ok(now.dust.mesh.geometry.instanceCount > 0 && now.mood.cheer[FLAME] < 0.02, 'it goes off')
duel.foe.hp -= 14
step(0.3)
assert.ok(now.mood.cheer[FLAME] > 0.6, 'and lands: a full charge is a big blow')
step(6)
duel.player.hp -= 50
step(0.3)
assert.ok(now.mood.cheer[TIDE] > 0.5 && now.mood.groan[FLAME] > 0.3, 'struck themselves: the other side cheers')
step(6)
game.paused = true
duel.foe.hp = 0
step(0.3)
assert.ok(now.mood.cheer[FLAME] < 0.02, 'paused: they wait')
game.paused = false
Object.assign(duel, { phase: 'outro', wins: [1, 0] })
step(2)
assert.ok(now.mood.cheer[FLAME] > 0.9 && now.mood.wave > 0.9 && now.mood.cheer[TIDE] < 0.05, 'a knockout')
Object.assign(duel, { phase: 'intro', round: 2 })
duel.foe.hp = duel.player.hp = 200
step(9)
duel.phase = 'fight'
step(4)
Object.assign(duel, { phase: 'outro', wins: [1, 1] })
step(1)
assert.ok(now.mood.cheer[TIDE] > 0.6 && now.mood.wave < 0.05, 'lost on time: no wave')
// a rematch: two new fighters, whole again, are no blow
Object.assign(duel, { phase: 'intro', wins: [0, 0], player: { ...duel.player, id: 7, hp: 200 }, foe: { ...duel.foe, id: 8, hp: 90 } })
spots = [{ id: 8, f: 'water', x: 0, z: 8, hp: 90 }]
step(8)
assert.ok(Math.max(...now.mood.cheer) < 0.02 && plugin.now === now, 'the same stands, nobody up')
// a team duel: the one foe is taken off the field, others come (src/features/arena-team-modes/roster.ts)
duel.foe = { ...duel.foe, hp: 0, x: 400, z: 400 }
Object.assign(duel, { phase: 'fight' })
duel.player.hp = 400
spots = [{ id: 11, f: 'water', x: 4, z: 9, hp: 230 }, { id: 12, f: 'water', x: 4, z: 13, hp: 230 }, { id: 13, f: 'fire', x: -4, z: 13, hp: 230 }]
step(0.2)
assert.ok(now.mood.cheer[TIDE] > 0.1 && now.mood.wave < 0.01 && !now.dust.mesh.geometry.instanceCount, 'it begins: nobody was struck')
step(6)
spots[2].hp -= 60
step(0.3)
assert.ok(now.mood.cheer[TIDE] > 0.5 && now.mood.groan[FLAME] > 0.3 && now.dust.mesh.geometry.instanceCount > 0, 'an ally struck')
step(6)
spots[0].hp = 0
step(0.3)
assert.ok(now.mood.cheer[FLAME] > 0.7 && now.mood.wave < 0.01, 'one of theirs down, the other fights on')
step(6)
duel.player.hp = 0
step(0.3)
assert.ok(now.mood.cheer[TIDE] > 0.7 && now.mood.wave < 0.01, 'the player down, the ally fights on')
step(6)
spots[1].hp = 0
step(1)
assert.ok(now.mood.cheer[FLAME] > 0.9 && now.mood.wave > 0.9, 'a whole side down: the wave')
duel.wins = [1, 0]
step(11)
assert.ok(now.mood.wave < 0.01 && now.mood.cheer[FLAME] < 0.02, 'told once')
game.tier = 'high'
step(2.1)
assert.equal(now.crowd.mesh.count, PEOPLE.high)
assert.equal(scene.children.length, 4)
let freed = 0
for (const o of scene.children as THREE.Mesh[]) {
  o.geometry.addEventListener('dispose', () => freed++)
  ;(o.material as THREE.Material).addEventListener('dispose', () => freed++)
}
Object.assign(game, { phase: 'menu', mode: 'menu' })
plugin.onModeChange!(ctx, 'menu')
step(0.1)
assert.equal(scene.children.length, 0, 'all gone')
assert.equal(freed, 8, 'and freed')
Object.assign(game, { phase: 'play', mode: 'stand' })
step(0.1)
assert.equal(scene.children.length, 0, 'Last Stand is fought where the stands would be')
game.mode = 'duel'
step(0.1)
assert.equal(scene.children.length, 4)
off()
step(0.1)
assert.equal(scene.children.length, 0)
console.log('arena-crowd-atmosphere: ok')

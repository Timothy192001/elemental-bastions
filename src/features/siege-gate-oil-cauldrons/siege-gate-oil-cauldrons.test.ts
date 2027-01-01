// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-gate-oil-cauldrons/siege-gate-oil-cauldrons.test.ts
// (npm test runs it through tests/siege-gate-oil-cauldrons.vitest.ts; the running game is lab/check.cjs)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { CauldronLooks, type LookOptions } from './looks.ts'
import { RaidFront } from './raid.ts'
import plugin from './register.ts'
import { BREWS, Cauldrons, HANG, VATS, covers, shareOf, stateOf, wordOf, type Front, type VatEvent } from './rules.ts'
import { SIEGE_BLOW, SiegeFront } from './siege.ts'

const { gc, process: node } = globalThis as unknown as { gc?: () => void; process: { memoryUsage(): { heapUsed: number } } }
const near = (a: number, b: number, e: number, what: string): void => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} for ${b}`)

// ---- the clock, whatever the steps
class Stub implements Front {
  faction: FactionId = 'stone'
  gate = { x: 0, z: 0, out: 1 as const, deck: 7 }
  no: string | null = null
  men = 0
  blows: number[] = []
  told: VatEvent[] = []
  shut = (): string | null => this.no
  crowd = (): number => this.men
  strike = (beat: number): void => void this.blows.push(beat)
  tell = (what: VatEvent): void => void this.told.push(what)
}

for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.25]) {
  const f = new Stub()
  const c = new Cauldrons(f)
  const run = (s: number): void => {
    for (let i = 0; i < Math.round(s / dt); i++) c.step(dt)
  }
  assert.deepEqual([stateOf(c), wordOf(c), shareOf(c)], ['ready', 'Pour at gate', 1])
  assert.equal(c.pour(), 'Nobody there')
  assert.equal(stateOf(c), 'ready', 'nothing is spent on nobody')
  f.men = VATS.crowd - 1
  run(10)
  assert.equal(c.pours, 0, 'two are no crowd')
  f.men = VATS.crowd
  run(1)
  f.men = 0
  run(0.25)
  f.men = VATS.crowd
  run(1)
  assert.equal(c.pours, 0, 'they have to stay a moment')
  run(0.5)
  assert.deepEqual([c.pours, c.unasked, stateOf(c), wordOf(c)], [1, 1, 'on', 'Pouring'])
  assert.equal(c.pour(), 'Pouring')
  run(c.lands + c.brew.beats * VATS.every + 0.5)
  assert.deepEqual(f.blows, [0, 1, 2, 3, 4, 5, 6, 7, 8], `each beat once at ${dt}`)
  assert.equal(stateOf(c), 'wait')
  assert.match(c.pour()!, /^Ready in \d+ s$/)
  const left = c.left
  run(left - 0.5)
  assert.equal(c.pours, 1, 'not before its time, whoever stands there')
  f.men = 1
  run(1)
  assert.deepEqual([c.pours, f.told], [1, ['tipped', 'poured', 'landed', 'ready']])
  // one man is enough to be asked for
  assert.equal(c.pour(), null)
  assert.deepEqual([c.pours, c.unasked], [2, 1])
  // nothing goes on in a fight that is over
  f.no = 'Over'
  f.blows.length = 0
  run(5)
  assert.deepEqual([f.blows.length, c.pour()], [0, 'Over'])
}
assert.equal(new Set(FACTION_IDS.map((f) => BREWS[f].name)).size, 4)
for (const f of FACTION_IDS) {
  const { first, beat, beats } = BREWS[f]
  assert.ok(first + beat * beats > 60 && first + beat * beats < 90, `${f}: hurts everybody, fells nobody who is whole`)
}
assert.ok(covers({ x: 0, z: 43, out: 1, deck: 7 }, 0, 47, 0.4) && !covers({ x: 0, z: 43, out: 1, deck: 7 }, 0, 40, 0.4))
assert.ok(covers({ x: 0, z: -43, out: -1, deck: 7 }, 0, -47, 0.4) && !covers({ x: 0, z: -43, out: -1, deck: 7 }, 0, -40, 0.4))

// ---- a base siege
const men = (n: number) => (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: n }] })
const siege = (defender: FactionId, attacker: FactionId = defender === 'flame' ? 'stone' : 'flame', player: 'attacker' | 'defender' = 'defender'): SiegeMatch => new SiegeMatch({
  seed: 7, attacker, defender, attackers: ['a', 'b', 'c', 'd'].map(men(6)), defenders: ['e', 'f', 'g'].map(men(6)),
  wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
const soldiers = (m: SiegeMatch, side: 'attack' | 'defend') => [...m.bands.values()].filter((b) => b.q.side === side).flatMap((b) => b.q.members)

for (const f of FACTION_IDS) {
  const m = siege(f)
  const front = new SiegeFront(m)
  assert.equal(front.vats.pour(), 'Not now', 'not in the walk-up')
  m.begin()
  for (let i = 0; i < 15; i++) m.step(1 / 30)
  assert.equal(front.vats.pour(), 'Nobody there')
  const all = soldiers(m, 'attack')
  const own = soldiers(m, 'defend')
  const [under, away] = [all.slice(0, 5), all.slice(5)]
  under.forEach((s, i) => Object.assign(s, { x: i * 1.6 - 3.2, z: front.gate.z - 2 }))
  own.slice(0, 2).forEach((s, i) => Object.assign(s, { x: i, z: front.gate.z - 2 }))
  const before = new Map([...all, ...own].map((s) => [s.id, s.hp]))
  assert.equal(front.crowd(), 5)
  // (the match stands still here: only what the cauldrons do)
  m.events.length = 0
  let t = 0
  for (; !front.vats.pours && t < 3; t += 1 / 30) front.step(1 / 30)
  near(t, VATS.gather, 0.07, 'the crew waits for a moment')
  assert.equal(front.vats.unasked, 1)
  while (front.vats.since < front.vats.lands) front.step(1 / 30)
  const first = under.map((s) => before.get(s.id)! - s.hp)
  assert.ok(first.every((n) => n > 0), `${f}: everybody under it is hurt (${first})`)
  assert.ok(first.every((n) => n <= BREWS[f].first * SIEGE_BLOW + 0.01))
  assert.deepEqual([...away, ...own].filter((s) => s.hp !== before.get(s.id)), [], 'and nobody else, never their own')
  assert.equal(m.events.length, 2, 'heard and seen as a trap is')
  // the gate comes down: so do they
  const part = m.walls.parts.find((p) => p.id === 'war-gate')!
  assert.ok(front.standing)
  const was = part.hp
  part.hp = 0
  assert.deepEqual([front.standing, front.vats.pour()], [false, 'The gate is down'])
  part.hp = was
  assert.equal(front.info().id, 'siege-gate-oil-cauldrons')
}

// ---- the raid on the walkable city
const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
function city(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const materials = new Map<string, THREE.Material>()
  buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}
const camera = { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } }

for (const f of FACTION_IDS) {
  const d = city(f)
  const { raid } = d
  const plain = raid.update
  const front = new RaidFront(d)
  assert.ok(raid.update !== plain)
  raid.sound()
  for (let t = 0; t < 30 && raid.raiders.length < 5; t += 1 / 30) d.update(1 / 30, { player: null, camera })
  const [a, b, c, far] = raid.raiders
  ;[a, b, c].forEach((r, i) => Object.assign(r, { x: i * 2 - 2, y: 0, z: front.gate.z + 2.5 }))
  Object.assign(far, { x: 0, y: 0, z: front.gate.z + 20 })
  assert.equal(front.crowd(), 3)
  const hp = [a, b, c, far].map((r) => r.hp)
  assert.equal(front.vats.pour(), null)
  while (front.vats.since < front.vats.lands) front.vats.step(1 / 30)
  assert.ok([a, b, c].every((r, i) => r.hp < hp[i]) && far.hp === hp[3], `${f}: those under it, and no other`)
  // one update of the raid is one step of theirs, and a pause none
  const { time } = front.vats
  raid.update(1 / 30)
  near(front.vats.time - time, 1 / 30, 1e-9, 'the raid\'s own clock')
  front.dispose()
  assert.ok(raid.update === plain && !Object.hasOwn(raid, 'update'), 'left as it was found')
  // somebody laid theirs over it: it stays, and only passes on
  const other = new RaidFront(d)
  const ours = raid.update
  const theirs: typeof ours = (dt) => ours(dt)
  raid.update = theirs
  other.dispose()
  assert.ok(raid.update === theirs)
  raid.update(1 / 30)
  assert.equal(other.vats.time, 0)
  d.dispose()
}

// ---- what is seen
const looks: LookOptions = { ground: (x, z) => x * 0.02 + z * 0.01, lift: 0.1, shadows: false, cards: () => null }
let most = 0
for (const f of FACTION_IDS) {
  const m = siege(f)
  const front = new SiegeFront(m)
  const look = new CauldronLooks(front.vats, looks)
  look.group.updateMatrixWorld(true)
  const meshes = look.group.children as THREE.Mesh[]
  assert.ok(meshes.length <= 5, `${meshes.length} draw calls`)
  assert.equal(new Set(meshes.map((o) => o.material)).size, 2)
  let tris = 0
  look.group.traverse((o) => {
    assert.ok(!(o as THREE.Light).isLight && o.visible, 'no light, and nothing that is first compiled as it is poured')
    const { geometry: g } = o as THREE.Mesh
    if (g) tris += ((g.index ?? g.getAttribute('position')).count / 3) * ((o as THREE.InstancedMesh).isInstancedMesh ? 2 : 1)
  })
  most = Math.max(most, tris)
  // they hang out over the attackers' side, and the pool lies on the ground
  const [still, pots, , , pool] = meshes
  const box = new THREE.Box3().setFromObject(still)
  assert.ok(box.min.z < front.gate.z - HANG.z && box.min.y > front.gate.deck - 0.3)
  const at = pool.geometry.getAttribute('position')
  const p = new THREE.Vector3()
  const own = new THREE.Matrix4()
  ;(pool as THREE.InstancedMesh).getMatrixAt(0, own)
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).applyMatrix4(own).applyMatrix4(pool.matrixWorld)
    near(p.y, looks.ground(p.x, p.z) + looks.lift, 1e-3, 'laid on the ground')
    assert.ok(p.z < front.gate.z + VATS.under + 0.3)
  }
  // still while the fight stands still; over, out, and upright again
  front.crowd = () => 1
  m.begin()
  const counts = (): number[] => [2, 3, 4].map((i) => (meshes[i] as THREE.InstancedMesh).count)
  const tilt = (): number => {
    ;(pots as THREE.InstancedMesh).getMatrixAt(0, own)
    return new THREE.Euler().setFromRotationMatrix(own).x
  }
  const go = (s: number): void => {
    for (let t = 0; t < s; t += 1 / 60) {
      front.step(1 / 60)
      look.draw(true)
    }
  }
  go(0.1)
  assert.ok(counts().join() === '2,0,0' && Math.abs(tilt()) < 1e-6)
  assert.equal(front.vats.pour(), null)
  go(VATS.tip + 0.4)
  assert.ok(counts()[1] === 2 && counts()[2] === 0 && tilt() > 1.3, 'over, and it falls')
  go(1.2)
  assert.deepEqual(counts(), [2, 2, 1], 'on the ground')
  go(8)
  assert.ok(counts()[1] === 0 && counts()[2] === 0 && Math.abs(tilt()) < 1e-6, 'gone, and upright')
  look.draw(false)
  assert.equal(look.group.visible, false, 'the gate is down')
  look.dispose()
}
assert.ok(most < 6000, `${most} triangles`)

// ---- the plugin
{
  assert.equal(plugin.id, 'siege-gate-oil-cauldrons')
  const w = globalThis as unknown as Record<string, unknown>
  let ears = 0
  let sheets = 0
  w.addEventListener = () => void ears++
  w.removeEventListener = () => void ears--
  w.window = w
  w.document = { createElement: () => ({ textContent: '', remove: () => void sheets-- }), head: { append: () => void sheets++ } }
  const asked: string[] = []
  const ctx = { mode: 'menu', hook: (n: string) => { asked.push(n); return null } } as unknown as FeatureContext
  const off = plugin.mount!(ctx) as () => void
  plugin.update!(ctx, 1 / 60)
  assert.deepEqual(asked, [], 'nothing is asked for outside a base')
  assert.deepEqual([ears, sheets], [1, 1])
  off()
  assert.deepEqual([ears, sheets], [0, 0])
}

// ---- what a tick costs, with the hero's motion graph beside it
{
  const m = siege('tide')
  const front = new SiegeFront(m)
  m.begin()
  soldiers(m, 'attack').slice(0, 6).forEach((s, i) => Object.assign(s, { x: i - 3, z: front.gate.z - 2 }))
  const look = new CauldronLooks(front.vats, looks)
  const hero = new TestHero(fighter('fire'), false)
  const { body: rig, place } = hero.drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  hero.frame(0)
  delete (rig as Partial<typeof rig>).update
  const strikes = front.strike.bind(front)
  // (nobody dies of it here, and the match's own list of events is emptied as the game does)
  front.strike = (beat, brew) => {
    strikes(beat, brew)
    for (const s of soldiers(m, 'attack')) s.hp = 100
    m.events.length = 0
  }
  const tick = (): void => {
    front.step(1 / 60)
    look.draw(true)
    rig.graph.update(1 / 60, input, place)
  }
  const measure = (what: () => void): number => {
    for (let i = 0; i < 12_000; i++) what()
    const kept: number[] = []
    for (let k = 0; k < 11; k++) {
      gc?.()
      const was = node.memoryUsage().heapUsed
      for (let i = 0; i < 480; i++) what()
      kept.push((node.memoryUsage().heapUsed - was) / 480)
    }
    return kept.sort((a, b) => a - b)[5]
  }
  const both = measure(tick)
  const alone = measure(() => { front.step(1 / 60); look.draw(true) })
  assert.ok(front.vats.pours > 5)
  assert.ok(both > 0 && both < 6000, `${both} bytes a tick`)
  console.log(`cauldrons ${alone.toFixed(0)} bytes a tick, with the hero's motion graph ${both.toFixed(0)} (limit 6,000); ${most} triangles`)
}
console.log('siege-gate-oil-cauldrons: ok')

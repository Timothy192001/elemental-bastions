// Rules, bus, and the front door without a page. How it looks is checked with lab/shots.cjs.
// (needs --experimental-transform-types: the shared ReactionBody is written with parameter properties)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ACCENT, LIMIT } from '../../../combat/hit-reactions/config.ts'
import { CHANNELS, makePose } from '../../../combat/hit-reactions/pose.ts'
import { FACTION_IDS } from '../../core/index.ts'
import {
  CURVES, ElementalHitReactions, HitReaction, ImpactFeedbackBus, STATUS, StatusSurface, feltOf, kindOf, localPush, makeReaction, microStop,
  planted, reactionAt, resolveImpact, shoveAt, statusAt, within, type ImpactEvent, type ImpactHit,
} from './index.ts'

const near = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) <= eps
const p = makePose(), q = makePose()

// ---- force: three kinds, growing evenly inside each
assert.deepEqual([0, 0.5, 1, 1.5, 1.6, 9].map(kindOf), ['flinch', 'flinch', 'stagger', 'stagger', 'knockback', 'knockback'])
assert.ok(within(0) === 0 && within(1) === 0 && near(within(99), 1))
for (const f of FACTION_IDS) {
  let was = -1
  for (let force = 0; force <= 3; force += 0.1) {
    const r = makeReaction(force, f, 0, -1)
    assert.ok(r.shove >= was - 1e-9, `${f}: a harder blow never drives less far`)
    was = r.shove
  }
}

// ---- direction: by the body's own left and ahead, whichever way it faces
for (const yaw of [0, 0.7, 2.5, -1.9]) {
  const ahead = localPush(Math.sin(yaw), Math.cos(yaw), yaw)
  const left = localPush(Math.cos(yaw), -Math.sin(yaw), yaw)
  assert.ok(near(ahead[0], 0) && near(ahead[1], 1) && near(left[0], 1) && near(left[1], 0))
}
const mid = (force: number, px: number, pz: number): typeof p => reactionAt(makeReaction(force, 'tide', px, pz), 0.08, p)
assert.ok(mid(0.5, 0, -1).pitch < 0 && p.headPitch < 0, 'from the front: arched back')
assert.ok(mid(0.5, 0, 1).pitch > 0, 'from behind: thrown forward')
const right = mid(0.5, -1, 0).roll
assert.ok(right > 0 && near(mid(0.5, 1, 0).roll, -right), 'left and right mirror each other')
{
  // no jump between one angle and the next, all the way round
  const at = (a: number): number[] => { mid(1.2, Math.sin(a), Math.cos(a)); return [p.pitch, p.roll, p.headPitch, p.headRoll, p.hipX, p.hipZ] }
  let was = at(0)
  for (let a = 0.05; a < 6.3; a += 0.05) {
    const now = at(a)
    now.forEach((v, i) => assert.ok(Math.abs(v - was[i]) < 0.04))
    was = now
  }
}
// ---- struck high it is the head that goes, struck low the hips
reactionAt(makeReaction(0.6, 'flame', 0, -1, 1), 0.06, p)
reactionAt(makeReaction(0.6, 'flame', 0, -1, 0), 0.06, q)
assert.ok(Math.abs(p.headPitch) > Math.abs(q.headPitch) && Math.abs(p.hipZ) < Math.abs(q.hipZ))

// ---- every reaction starts and ends at rest, never jumps on the way, and stays within the joints
for (const f of FACTION_IDS) for (const force of [0.2, 0.9, 1, 1.5, 1.6, 3]) for (const a of [0, 0.8, 2, 4, 5.5]) {
  const r = makeReaction(force, f, Math.sin(a), Math.cos(a))
  const where = `${f} ${force} ${a}`
  reactionAt(r, 0, p)
  const dt = 1 / 240
  for (let t = dt; t < r.time + dt; t += dt) {
    reactionAt(r, t, q)
    for (const c of CHANNELS) {
      assert.ok(Number.isFinite(q[c]))
      const most = c === 'spin' ? 0.25 : c === 'drop' || c.startsWith('hip') || c.startsWith('foot') || c === 'lift' ? 0.02 : 0.12
      const turn = c === 'spin' ? Math.atan2(Math.sin(q[c] - p[c]), Math.cos(q[c] - p[c])) : q[c] - p[c]
      assert.ok(Math.abs(turn) < most, `${where}: ${c} jumps at ${t.toFixed(3)} by ${turn.toFixed(3)}`)
      p[c] = q[c]
    }
    assert.ok(q.pitch >= LIMIT.spine[0] && q.pitch <= LIMIT.spine[1] && Math.abs(q.headPitch) <= LIMIT.neck[1])
    assert.ok(q.lift >= 0 && (q.lift === 0 || !planted(r, t)), `${where}: planted feet are on the ground`)
  }
  for (const c of CHANNELS) assert.ok(near(q[c], 0), `${where}: ${c} is left at ${q[c]}`)
  assert.ok(near(shoveAt(r, r.time), r.shove) && near(shoveAt(r, 99), r.shove) && shoveAt(r, 0) === 0)
}
// ---- the elements are told apart
const shoves = Object.fromEntries(FACTION_IDS.map((f) => [f, makeReaction(2, f, 0, -1).shove]))
assert.ok(shoves.gale > shoves.tide && shoves.tide > shoves.flame && shoves.flame > shoves.stone)
assert.ok(ACCENT.gale.spin === 1 && ACCENT.stone.lift < ACCENT.gale.lift)

// ---- the machine: the same distance at any frame rate, one landing, a light blow does not cut a hard one short
for (const hz of [30, 60, 144]) {
  const m = new HitReaction()
  assert.ok(m.hit(makeReaction(2, 'stone', 0, -1)))
  let moved = 0, lands = 0, readies = 0
  for (let i = 0; i < hz * 2; i++) {
    m.step(1 / hz)
    moved += m.moved
    for (const b of m.beats) b === 'land' ? lands++ : readies++
    if (i === Math.floor(hz * 0.2)) assert.ok(!m.hit(makeReaction(0.4, 'flame', 1, 0)))
  }
  assert.ok(near(moved, shoves.stone, 1e-5) && lands === 1 && readies === 1 && !m.active)
}
{
  const m = new HitReaction()
  m.hit(makeReaction(1.4, 'tide', 0, -1))
  m.step(0.1)
  const was = { ...m.pose(p) }
  m.hit(makeReaction(2.5, 'gale', 1, 0))
  m.step(1e-6)
  m.pose(q)
  for (const c of CHANNELS) assert.ok(Math.abs(was[c] - q[c]) < 0.01, `handed over without a jump: ${c}`)
}

// ---- one call, resolved the same for everybody
const target = { id: 7, x: 0, y: 1, z: 0, yaw: 0 }
const hit = (over: Partial<ImpactHit> = {}): ImpactHit => ({ element: 'fire', target, force: 1.2, from: { x: 0, z: 3 }, ...over })
const e = resolveImpact(hit())
assert.ok(e.faction === 'flame' && near(e.dirZ, -1) && e.z > 0 && e.y! > 2 && e.kind === 'stagger')
assert.equal(resolveImpact(hit({ element: 'tide' })).faction, 'tide')
assert.ok(near(resolveImpact(hit({ from: { x: 0, z: 0 } })).dirZ, -1), 'from its very spot: as from ahead')
assert.ok(near(resolveImpact(hit({ from: undefined, dir: { x: 4, z: 0 } })).dirX, 1))
assert.ok(resolveImpact(hit({ blocked: true })).kind === 'flinch' && resolveImpact(hit({ target: { ...target, mass: 3 } })).kind === 'flinch')
assert.equal(resolveImpact(hit({ force: NaN })).force, 0)
assert.equal(resolveImpact(hit({ force: 1e9 })).force, CURVES.most)
{
  const bus = new ImpactFeedbackBus()
  const heard: ImpactEvent[] = []
  const off = bus.on('strike', (x) => heard.push(x))
  bus.strike(hit())
  off()
  bus.strike(hit())
  assert.equal(heard.length, 1)
}
// ---- what the screen does: micro holds, stone straight down and hardest
const of = (element: ImpactHit['element'], force = 1.2): ImpactEvent => resolveImpact(hit({ element, force }))
for (const f of FACTION_IDS) for (const force of [0.2, 0.6, 1.2, 3]) assert.ok(microStop(of(f, force)) > 0 && microStop(of(f, force)) <= 0.15)
assert.ok(microStop(of('stone')) > microStop(of('flame')) && microStop(of('flame')) > microStop(of('gale')))
for (let yaw = 0; yaw < 6.3; yaw += 0.3) {
  const s = feltOf(of('stone'), yaw)
  assert.ok(s.up < -0.5 && Math.hypot(s.right, s.up) <= 1.1, 'a thud goes down, wherever one looks from')
}
assert.equal(feltOf(of('stone', 0.2), 0).thud, 0)

// ---- the surface comes and goes
const look = { r: 0, g: 0, b: 0, tint: 0, rough: 1 }
for (const f of FACTION_IDS) {
  const life = STATUS[f].life
  let most = 0
  for (let t = 0; t < life; t += 0.01) {
    statusAt(f, t, 1, look)
    most = Math.max(most, look.r, look.g, look.b, look.tint)
    assert.ok(look.r >= 0 && look.g >= 0 && look.b >= 0 && look.tint >= 0 && look.tint <= 1 && look.rough > 0)
  }
  assert.ok(most > 0.03)
  statusAt(f, life - 0.002, 1, look)
  assert.ok(look.tint < 0.01 && look.r < 0.01 && near(look.rough, 1, 0.01), `${f} is gone before it ends`)
}
const skin = new THREE.MeshStandardMaterial({ color: 0x884422, roughness: 0.7, emissive: 0x111111, emissiveIntensity: 0.5 })
const values = (m: THREE.MeshStandardMaterial): number[] => [...m.color.toArray(), ...m.emissive.toArray(), m.roughness, m.emissiveIntensity]
const fresh = values(skin)
{
  const body = new THREE.Mesh(new THREE.BoxGeometry(), [skin, skin])
  const a = new StatusSurface(body), b = new StatusSurface(body)
  a.start('flame', 1)
  b.start('tide', 1)
  for (let i = 0; i < 30; i++) {
    b.undo()
    a.undo()
    assert.deepEqual(values(skin), fresh)
    a.apply(1 / 60)
    b.apply(1 / 60)
    assert.ok(skin.emissive.r > 0.01)
  }
  // the owner writes its own colour meanwhile: it stays
  skin.color.set(0x123456)
  const own = skin.color.clone()
  b.undo()
  a.undo()
  assert.ok(skin.color.equals(own) && skin.roughness === 0.7 && skin.emissiveIntensity === 0.5)
  skin.color.set(0x884422)
}

// ---- the front door: driven back, given back, let go of; no body, no yaw and no camera of one's own do no harm
{
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
  camera.position.set(0, 2, 6)
  camera.updateMatrixWorld()
  const bus = new ImpactFeedbackBus()
  const hits = new ElementalHitReactions(scene, { camera, bus, viewer: () => 'me', tier: 'low' })
  const root = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), skin))
  const at = { x: 0, z: 0 }
  const beats: string[] = []
  bus.on('land', () => beats.push('land'))
  bus.on('ready', () => beats.push('ready'))
  const frame = (dt = 1 / 60): void => { hits.before(); assert.equal(camera.position.distanceTo(home) < 1e-6, true); hits.update(dt * hits.timeScale(), dt) }
  const home = camera.position.clone()
  frame()
  bus.strike({ element: 'earth', by: 'me', force: 2, from: { x: 0, z: 2 }, target: { id: 'foe', x: 0, y: 0, z: 0, yaw: 0, root, move: (dx, dz) => { at.x += dx; at.z += dz } } })
  assert.ok(hits.timeScale() < 0.5, 'the world holds')
  frame()
  assert.ok(camera.position.y < home.y, 'the picture is knocked down')
  assert.ok(hits.vfx.info().chips > 0 && hits.vfx.info().cards)
  assert.ok(hits.poseOf('foe', p) && !hits.poseOf('nobody', p))
  bus.strike({ element: 'gale', force: 0.5, target: { id: 'wall', x: 3, z: 1 }, point: { x: 3, y: 2, z: 1 } })
  bus.strike({ element: 'tide', force: 0, target: { id: 'untouched', x: 0, z: 0, yaw: 0 } })
  assert.equal(hits.poseOf('untouched', p), null)
  for (let i = 0; i < 300; i++) frame()
  assert.ok(near(at.z, -shoves.stone, 1e-3) && near(at.x, 0) && beats.join() === 'land,ready')
  assert.deepEqual(values(skin), fresh)
  const rest = hits.vfx.info()
  assert.ok(rest.chips === 0 && !rest.cards && !rest.ribbons && hits.timeScale() === 1 && !hits.poseOf('foe', p))
  // a pool that is full takes more without a word, and somebody else's fight is not felt
  for (let i = 0; i < 200; i++) bus.strike({ element: FACTION_IDS[i % 4], force: 3, by: 'them', target: { id: i, x: i % 7, z: 0, yaw: i, root } })
  assert.equal(hits.timeScale(), 1)
  frame()
  hits.dispose()
  assert.deepEqual(values(skin), fresh)
  assert.equal(scene.children.length, 0)
  bus.strike(hit())
}
console.log('elemental hit reactions ok')

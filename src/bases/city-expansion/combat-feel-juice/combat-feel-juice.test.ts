// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/combat-feel-juice/combat-feel-juice.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import {
  CameraShakeController, CombatFeelJuice, ElementalLimbTrails, IMPACTS, ImpactSparksPool, LIMBS, SHAKE, SPARKS, SPARK_POOL, TRAIL,
  TRAIL_LIMITS, nearness, trailMoveOf, type JuiceTier, type ShakeSettings,
} from './index.ts'

const TIERS: readonly JuiceTier[] = ['low', 'medium', 'high']
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`)
const camera = (): THREE.PerspectiveCamera => {
  const c = new THREE.PerspectiveCamera(60, 2, 0.1, 100)
  c.position.set(3, 4, 5)
  c.lookAt(0, 1, 0)
  return c
}
const ON: ShakeSettings = { reduceMotion: false, screenShake: true, shakeIntensity: 1 }

// ---------------- the camera ----------------

// It trembles, never moves from its place, dies away, and leaves the camera exactly as it was.
{
  const c = camera()
  const place = c.position.clone()
  const rest = c.quaternion.clone()
  const s = new CameraShakeController(c, () => ON)
  s.add(IMPACTS.gate.shake)
  let most = 0
  let first = 0
  let end = 0
  for (let i = 0; i < 120; i++) {
    s.remove()
    assert.ok(c.quaternion.equals(rest), 'put back exactly')
    s.apply(1 / 60)
    assert.ok(c.position.equals(place), 'never moved')
    const a = THREE.MathUtils.radToDeg(c.quaternion.angleTo(rest))
    if (i === 0) first = a
    if (!c.quaternion.equals(rest)) end = i / 60
    most = Math.max(most, a)
  }
  assert.ok(most > 0.1 && most < 0.8, `a small tremble: ${most}`)
  assert.ok(first < most * 0.9, 'eases in')
  assert.ok(end > 0.2 && end < 0.8, `over soon: ${end}`)
  s.remove()
  assert.ok(c.quaternion.equals(rest))
}

// However much happens at once it stays under the most it may turn, and a battery of cannons is not an earthquake.
{
  const c = camera()
  const rest = c.quaternion.clone()
  const s = new CameraShakeController(c, () => ON)
  const bound = SHAKE.most ** 2 * Math.hypot(SHAKE.pitch, SHAKE.yaw, SHAKE.roll) + 0.01
  let late = 0
  for (let i = 0; i < 360; i++) {
    if (i % 6 === 0) s.add(IMPACTS.cannon.shake)
    s.apply(1 / 60)
    assert.ok(THREE.MathUtils.radToDeg(c.quaternion.angleTo(rest)) < bound)
    if (i > 180) late = Math.max(late, s.info().level)
  }
  assert.ok(late < IMPACTS.cannon.shake ** 2 * 0.6, `tires: ${late}`)
}

// The same at 30, 60 and 120 frames a second.
{
  const at = (hz: number): number => {
    const s = new CameraShakeController(camera(), () => ON)
    s.add(0.7)
    for (let i = 0; i < hz * 0.2; i++) s.apply(1 / hz)
    return s.info().level
  }
  near(at(30), at(60), 0.004, '30 Hz')
  near(at(120), at(60), 0.004, '120 Hz')
}

// Reduce Motion, Screen shake off or no intensity: nothing, at once, also in the middle of a tremble.
for (const off of [{ reduceMotion: true }, { screenShake: false }, { shakeIntensity: 0 }]) {
  const c = camera()
  const rest = c.quaternion.clone()
  let now = ON
  const s = new CameraShakeController(c, () => now)
  s.add(0.7)
  for (let i = 0; i < 4; i++) s.apply(1 / 60)
  assert.ok(!c.quaternion.equals(rest))
  now = { ...ON, ...off }
  s.apply(1 / 60)
  assert.ok(c.quaternion.equals(rest), 'stops at once')
  assert.equal(s.add(1), 0)
  assert.equal(s.shock(1, 3, 4, 5, 5, 50), 0)
  now = ON
  s.apply(1 / 60)
  assert.ok(c.quaternion.equals(rest), 'and nothing was kept for later')
}

// A camera that was placed anew is left alone; nonsense does no harm.
{
  const c = camera()
  const s = new CameraShakeController(c, () => ON)
  s.add(0.7)
  for (let i = 0; i < 4; i++) s.apply(1 / 60)
  c.lookAt(9, 0, 0)
  const placed = c.quaternion.clone()
  s.remove()
  assert.ok(c.quaternion.equals(placed))
  for (const bad of [NaN, -1, Infinity, 0]) assert.equal(s.add(bad), 0)
  s.apply(NaN)
  s.apply(-1)
  assert.ok(Number.isFinite(c.quaternion.x))
}

// Far off nothing is felt.
{
  assert.equal(nearness(3, 8, 45), 1)
  assert.equal(nearness(45, 8, 45), 0)
  assert.equal(nearness(NaN, 8, 45), 0)
  assert.ok(nearness(20, 8, 45) > nearness(30, 8, 45))
  const s = new CameraShakeController(camera(), () => ON)
  assert.equal(s.shock(0.6, 200, 0, 0, 8, 55), 0)
  assert.ok(s.shock(0.6, 3, 4, 6, 8, 55) > 0.5)
  assert.ok(IMPACTS.strike.shake === 0 && IMPACTS.finisher.shake === 0, 'blows are the hit-feel\'s')
}

// ---------------- the ribbons ----------------

const turn = (t: number, l: number): [number, number, number] => [l * 0.2, 1.2 + Math.sin(t * 12) * 0.8, Math.cos(t * 12) * 0.8 - t]
function flip(tr: ElementalLimbTrails, by: number, hz: number, seconds: number): void {
  for (let i = 0; i < hz * seconds; i++) {
    for (let l = 0; l < 4; l++) if (tr.wants(by, l)) tr.feed(by, l, ...turn(i / hz, l))
    tr.update(1 / hz)
  }
}
const arrays = (tr: ElementalLimbTrails): THREE.TypedArray[] => ['position', 'aWay', 'aT'].map((n) => tr.mesh.geometry.getAttribute(n).array)

// Which moves, and which limbs, on every tier.
{
  assert.equal(trailMoveOf('back'), 'backflip')
  assert.equal(trailMoveOf('left'), 'sideflip')
  assert.equal(trailMoveOf('right'), 'sideflip')
  assert.equal(trailMoveOf('front'), null)
  for (const tier of TIERS) {
    const tr = new ElementalLimbTrails(new THREE.Scene(), { tier })
    tr.start(1, 'flame', 'backflip')
    assert.equal(LIMBS.filter((_, l) => tr.wants(1, l)).length, tier === 'low' ? 2 : 4)
    tr.start(1, 'flame', 'finisher', 'hand_l')
    assert.equal(LIMBS.filter((_, l) => tr.wants(1, l)).join(), 'hand_l')
    tr.clear()
    // room for so many; then only the player still gets a place
    for (let i = 0; i < TRAIL.fighters[tier]; i++) assert.ok(tr.start(i, 'gale', 'sideflip'))
    assert.ok(!tr.start(50, 'gale', 'sideflip'))
    assert.ok(tr.start(51, 'gale', 'sideflip', 'foot_r', true))
    assert.ok(tr.wants(51, 0) && !tr.wants(0, 0), 'the oldest gave way')
  }
}

// About as long at any frame rate, never past its room, all numbers sound; it fades when the move ends and is then gone.
for (const faction of FACTION_IDS) {
  for (const hz of [24, 60, 144]) {
    const tr = new ElementalLimbTrails(new THREE.Scene())
    tr.start(1, faction, 'backflip')
    flip(tr, 1, hz, 0.6)
    assert.equal(tr.info().ribbons, 4)
    assert.ok(tr.mesh.visible)
    const [P, W, T] = arrays(tr)
    let oldest = 0
    let most = 0
    for (let v = 0; v < (tr.info().triangles / 2 + 4) * 2; v++) {
      for (let k = 0; k < 3; k++) assert.ok(Number.isFinite(P[v * 3 + k]) && Number.isFinite(W[v * 3 + k]))
      assert.ok(Math.hypot(P[v * 3 + 1] - 1.2, 0) < 0.95, 'the curve does not overshoot')
      assert.ok(T[v * 4] >= 0 && T[v * 4] <= 1 && T[v * 4 + 2] >= 0 && T[v * 4 + 2] <= TRAIL.alpha + 1e-6)
      oldest = Math.max(oldest, T[v * 4])
      most = Math.max(most, T[v * 4 + 2])
    }
    assert.ok(oldest > 0.8, `${faction} ${hz}: its whole length ${oldest}`)
    assert.ok(most > TRAIL.alpha * 0.5)
    tr.end(1)
    for (let i = 0; i < hz * (TRAIL.life[faction] + 0.05); i++) tr.update(1 / hz)
    assert.ok(!tr.mesh.visible && tr.info().ribbons === 0)
  }
}

// A limb at rest leaves nothing to see; one that is put elsewhere draws no line across the field.
{
  const tr = new ElementalLimbTrails(new THREE.Scene())
  tr.start(1, 'stone', 'finisher', 'foot_l')
  for (let i = 0; i < 20; i++) {
    tr.feed(1, 0, 1, 1, 1)
    tr.update(1 / 60)
  }
  assert.ok(arrays(tr)[2].every((v, i) => i % 4 !== 2 || v === 0))
  assert.ok(arrays(tr).every((a) => a.every(Number.isFinite)))
  tr.clear()
  tr.start(1, 'stone', 'finisher', 'foot_l')
  for (let i = 0; i < 20; i++) {
    tr.feed(1, 0, i * 0.1 + (i >= 12 ? 40 : 0), 1, 0)
    tr.update(1 / 60)
  }
  const P = arrays(tr)[0]
  for (let v = 0; v < TRAIL_LIMITS.vertices / 24; v++) assert.ok(P[v * 3] > 40, 'only the new place')
  tr.feed(1, 0, NaN, 0, 0)
  tr.update(1 / 60)
  assert.ok(P.every(Number.isFinite))
}

// Nobody feeds it any more (the fighter died): its place comes free by itself.
{
  const tr = new ElementalLimbTrails(new THREE.Scene(), { tier: 'low' })
  tr.start(1, 'tide', 'backflip')
  flip(tr, 1, 60, 0.3)
  for (let i = 0; i < 60; i++) tr.update(1 / 60)
  assert.equal(tr.info().fighters, 0)
}

// ---------------- the sparks ----------------

for (const tier of TIERS) {
  const room = SPARK_POOL.room[tier]
  const p = new ImpactSparksPool(new THREE.Scene(), { tier })
  assert.ok(!p.mesh.visible, 'nothing is drawn while nothing happens')
  assert.equal(p.mesh.geometry.instanceCount, room)
  // a frame takes only so many bursts, but always the player's own
  let made = 0
  for (let i = 0; i < 20; i++) made += p.burst({ x: 0, y: 1, z: 0, faction: 'flame', count: 5 }) > 0 ? 1 : 0
  assert.equal(made, SPARK_POOL.bursts[tier])
  assert.ok(p.burst({ x: 0, y: 1, z: 0, faction: 'flame', count: 5, mine: true }) > 0)
  // never more than its room, however long the battle, and everything goes
  for (let i = 0; i < 400; i++) {
    for (const faction of FACTION_IDS) p.burst({ x: i, y: 1, z: 0, nx: 1, faction, count: 30, size: 2, ground: 0 })
    p.update(1 / 60)
    assert.ok(p.info().alive <= room)
  }
  assert.ok(p.info().alive > room * 0.6)
  for (let i = 0; i < 60; i++) p.update(1 / 60)
  assert.ok(!p.mesh.visible && p.info().alive === 0)
  assert.equal(p.burst({ x: NaN, y: 0, z: 0, faction: 'tide', count: 5 }), 0)
}

// What is written is what the graphics card is told of, also where the ring starts over.
{
  const p = new ImpactSparksPool(new THREE.Scene(), { tier: 'low' })
  const from = p.mesh.geometry.getAttribute('aFrom') as THREE.InstancedBufferAttribute
  const card = new Float32Array(from.array.length)
  for (let i = 0; i < 40; i++) {
    p.burst({ x: i + 1, y: 1, z: 0, faction: 'stone', count: 40, mine: true })
    if (i % 3 === 0) p.burst({ x: i + 1, y: 2, z: 0, faction: 'gale', count: 90, mine: true })
    p.update(1 / 60)
    for (const r of from.updateRanges) for (let k = r.start; k < r.start + r.count; k++) card[k] = from.array[k]
    if (i % 5) from.clearUpdateRanges() // (now and then a frame is not drawn)
  }
  assert.deepEqual([...card], [...from.array])
}

// They fly off the wall, not into it.
{
  const p = new ImpactSparksPool(new THREE.Scene())
  p.burst({ x: 0, y: 1, z: 0, nz: 4, faction: 'flame', count: 60 })
  const go = p.mesh.geometry.getAttribute('aGo')
  let z = 0
  for (let i = 1; i <= 60; i++) z += go.getZ(i) > 0 ? 1 : 0
  assert.equal(z, 60)
  for (const f of FACTION_IDS) assert.ok(SPARKS[f].life <= 0.7 && SPARKS[f].drag > 0)
}

// ---------------- all of it ----------------

{
  const scene = new THREE.Scene()
  const c = camera()
  let set = ON
  const j = new CombatFeelJuice(scene, c, { tier: 'medium', settings: () => set })
  assert.equal(scene.children.length, 2)
  for (const kind of ['cannon', 'gate', 'slam'] as const) {
    j.clear()
    j.impact(kind, { x: 0, y: 1, z: 0, faction: 'stone' })
    assert.ok(j.shake.info().trauma > 0 && j.sparks.info().alive > 5, kind)
  }
  j.clear()
  j.impact('finisher', { x: 0, y: 1, z: 0, faction: 'gale' })
  j.impact('cannon', { x: 0, y: 1, z: 900, faction: 'gale', power: 1.5 })
  j.impact('cannon', { x: 0, y: 1, z: 0, faction: 'gale', power: NaN })
  assert.equal(j.shake.info().trauma, 0)
  // Reduce Motion takes the tremble and leaves the sparks
  set = { ...ON, reduceMotion: true }
  j.clear()
  j.impact('gate', { x: 0, y: 1, z: 0, faction: 'tide' })
  assert.ok(j.shake.info().trauma === 0 && j.sparks.info().alive > 0)
  j.dispose()
  assert.equal(scene.children.length, 0)
  // by itself it asks the game's own settings
  new CombatFeelJuice(scene, c).impact('gate', { x: 0, y: 1, z: 0, faction: 'tide' })
}

console.log('combat feel juice: ok')

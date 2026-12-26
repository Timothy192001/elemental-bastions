import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ContactShadows } from '../../game/contact-shadow.ts'
import { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { Momentum } from './momentum.ts'
import plugin from './register.ts'
import { Scuff } from './scuff.ts'

const dt = 1 / 60
const deg = 180 / Math.PI

function push(accel: number, relaxed: boolean): number {
  const m = new Momentum()
  for (let i = 0; i <= 8; i++) m.step(dt, { vx: 0, vz: 4 + accel * i * dt }, relaxed)
  return m.z.x
}
assert.ok(push(0, true) === 0 && push(-15, true) < -0.05)
assert.ok(push(15, true) > push(5, true) && push(5, true) > 0)
assert.ok(push(15, false) > push(15, true) && push(50, false) < 0.3)

// Follow an arc to straight ahead, then leave the curve.
function turn(speed: number, rate: number, fps = 60): number {
  const m = new Momentum()
  for (let i = 0; i <= fps; i++) {
    const yaw = (i / fps - 1) * rate
    m.step(1 / fps, { vx: speed * Math.sin(yaw), vz: speed * Math.cos(yaw) }, true)
  }
  const peak = m.x.x
  m.step(1 / fps, { vx: 0, vz: speed }, true)
  assert.ok(Math.abs(m.x.x - peak) < 0.02, 'no snap out of the turn')
  for (let i = 0; i < fps; i++) m.step(1 / fps, { vx: 0, vz: speed }, true)
  assert.ok(Math.abs(m.x.x) < 0.0001)
  return peak
}
assert.equal(turn(0, 4), 0)
assert.ok(turn(4, 1) > turn(2, 1) && turn(4, 2) > turn(4, 1))
assert.ok(turn(4, 1) > 0.04 && Math.abs(turn(4, 1) + turn(4, -1)) < 1e-6)
assert.ok(Math.abs(turn(4, 1, 30) - turn(4, 1, 120)) < 0.005)
assert.ok(turn(7, 4) < 0.15)

const scene = new THREE.Scene()
const shadows = new ContactShadows(scene, true)
const camera = new THREE.PerspectiveCamera()
const sun = new THREE.Vector3(0, 1, 0)
const mark = new Scuff()
function scuff(gap: number, speed: number): number {
  mark.step(dt, 0, gap, gap ? 9 : 2, { vx: 0, vz: speed }, null, 0)
  shadows.begin(camera, sun, 0)
  mark.draw(shadows)
  shadows.end()
  return shadows.mesh.count
}
assert.equal(scuff(0, 1.5), 0)
assert.equal(scuff(0.04, 1.5), 0)
assert.equal(scuff(0, 4), 0)
assert.equal(scuff(0.02, 4), 0)
assert.equal(scuff(0.04, 4), 3)
assert.equal(shadows.mesh.instanceMatrix.array[14], 2, 'left at the last planted toe')
assert.ok(shadows.mesh.instanceMatrix.array[30] < 2, 'trails against travel')
const jog = shadows.mesh.geometry.getAttribute('aDark').getX(0)
for (let i = 0; i < 20; i++) scuff(0.04, 4)
assert.equal(shadows.mesh.count, 0, 'one release per plant')
scuff(0, 5.2)
scuff(0.05, 5.2)
assert.ok(shadows.mesh.geometry.getAttribute('aDark').getX(0) > jog)
scuff(0, 5.2)
mark.step(dt, 0, 0.05, 2, { vx: 0, vz: 5.2 }, (_x, z) => z < 2 ? -0.3 : 0, 0)
assert.equal(scuff(0.05, 5.2), 0, 'no mark over a ledge')

// Compare against a bare drive on every frame, including the settling steps.
const lib = fighter('fire')
const update = MotionDrive.prototype.update, reset = MotionDrive.prototype.reset
const write = MotionBody.prototype.write, end = ContactShadows.prototype.end
for (const calm of [true, false]) {
  for (const fps of [30, 60]) {
    const h = new TestHero(lib, calm), bare = new TestHero(lib, calm)
    if (calm) {
      h.holder.name = 'base-hero-flame'
      scene.add(h.holder)
    } else {
      const figure = new THREE.Group(), ring = new THREE.Group()
      ring.name = 'ring'
      figure.add(h.holder, ring)
      scene.add(figure)
    }
    const ctx = { mode: calm ? 'city' : 'duel', scene, player: () => h.holder.position } as unknown as FeatureContext
    const off = plugin.mount!(ctx) as () => void
    let start = 0, steady = 0, brake = 90, scrapes = 0
    for (let i = -fps; i < fps * 3; i++) {
      const t = i / fps
      const stick = t >= 0 && t < 2 ? 1 : 0
      h.frame(stick, 0, true, 1 / fps)
      bare.frame(stick, 0, true, 1 / fps)
      for (const joint of ['pelvis', 'ball_l', 'ball_r', 'foot_l', 'foot_r'])
        assert.ok(h.at(joint).distanceTo(bare.at(joint)) < 1e-7, joint)
      const trunk = h.at('neck_01', true).sub(h.at('pelvis', true))
      const pitch = Math.atan2(trunk.z, trunk.y) * deg
      if (t >= 0 && t < 0.45) start = Math.max(start, pitch)
      if (t > 1 && t < 2) steady = Math.max(steady, pitch)
      if (t >= 2) brake = Math.min(brake, pitch)
      if ((t > 1 && t < 2) || t > 2.9) assert.deepEqual(h.turns(), bare.turns(), 'at ' + t)
      shadows.begin(camera, sun, 0)
      shadows.end()
      if (shadows.mesh.count > 0) scrapes++
    }
    assert.ok(start > steady + 2 && start < 35, 'drive peaks on the first step')
    assert.ok(brake < 0 && brake > -13, 'brakes against travel')
    assert.ok(scrapes > fps, 'scuffs at running speed')
    // Both the sign of the roll and its projection onto the actual skeleton.
    for (let i = 0; i < fps; i++) {
      h.camYaw = bare.camYaw = 1.5 * i / fps
      h.frame(1, 0, true, 1 / fps)
      bare.frame(1, 0, true, 1 / fps)
    }
    const bank = (actor: TestHero) => actor.at('neck_01', true).x - actor.at('pelvis', true).x
    assert.ok(bank(h) - bank(bare) > 0.02, 'leftward arc rolls into the turn')
    h.state.blocking = bare.state.blocking = true
    h.frame(1, 0, true, 1 / fps)
    bare.frame(1, 0, true, 1 / fps)
    assert.deepEqual(h.turns(), bare.turns(), 'guard owns the pose')
    shadows.begin(camera, sun, 0)
    shadows.end()
    assert.equal(shadows.mesh.count, 0)
    off()
    scene.remove(calm ? h.holder : h.holder.parent!)
  }
}
assert.equal(MotionDrive.prototype.update, update)
assert.equal(MotionDrive.prototype.reset, reset)
assert.equal(MotionBody.prototype.write, write)
assert.equal(ContactShadows.prototype.end, end)
console.log('Momentum and toe release passed')

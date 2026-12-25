// node --experimental-transform-types src/features/astra-city-run-polish-v8/city.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CityWalk } from '../../bases/hero/walk.ts'
import { thumbStick } from '../../bases/walker/controls.ts'
import { placeWalker } from '../../bases/walker/view.ts'
import { BaseWalker, WALKER } from '../../bases/walker/walker.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import stride from '../astra-hero-motion-v7/register.ts'
import breath from '../hero-breathing-micro-motion/register.ts'
import polish from '../hero-locomotion-polish/register.ts'
import { fighter, TestHero } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'
import { CitySignal } from './signal.ts'

const ctx = { mode: 'city', scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), element: 'fire', hook: () => [] } as unknown as FeatureContext
const lib = fighter('fire')
function play(fps: number, active: boolean) {
  const clean = (active ? [plugin, stride, breath, polish] : [stride, breath, polish]).map(p => p.mount!(ctx))
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const h = new TestHero(lib, true)
  h.holder.name = 'base-hero-flame'
  const district = new THREE.Group()
  district.name = 'city'
  new THREE.Scene().add(h.holder, district)
  const walk = new CityWalk()
  const dt = 1 / fps
  const speeds: number[] = []
  let opposition = 0, peak = 0, prior = 0, slow = 0
  let previous: THREE.Vector3 | undefined
  let jolt = 0
  for (let i = 0; i < fps * 9; i++) {
    const t = i / fps
    // Burst into a diagonal from rest, reverse it, ease through jog and walk, then stop.
    const push = t >= 8 ? thumbStick(0, 0)
      : t >= 7.5 ? thumbStick(-17, 17)
      : t >= 7 ? thumbStick(-36, 36)
      : t >= 6.5 ? thumbStick(-48, 48)
      : t >= 6 ? thumbStick(48, -48)
      : thumbStick(t >= 4 && t < 5 ? 60 : 0, t < 1 ? -13 : t < 2 ? -30 : t < 3 ? -54 : t < 4 ? -60 : 0)
    walker.update(dt, { moveX: push.x, moveY: push.y, sprint: push.sprint, lookX: 0, lookY: 0, wheel: 0, interact: false })
    placeWalker(walker, h.holder, ctx.camera)
    walker.locomotion(h.state)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
    walk.update(dt, h.drive.body, h.state)
    h.holder.updateMatrixWorld(true)
    const at = (name: string) => h.at(name, true)
    const upper = at('lowerarm_l').sub(at('upperarm_l'))
    if (previous && t >= 6) jolt = Math.max(jolt, upper.angleTo(previous) / dt)
    previous = upper
    if (i === 6.5 * fps - 1 || i === 7 * fps - 1) {
      const sign = t < 6.5 ? 1 : -1
      const component = sign * WALKER.speed * WALKER.sprint / Math.SQRT2
      assert.ok(Math.abs(h.drive.place.vx + component) < .001 && Math.abs(h.drive.place.vz - component) < .001)
    }
    const trunk = at('neck_01').sub(at('pelvis'))
    peak = Math.max(peak, Math.abs(Math.atan2(trunk.x, trunk.y)))
    if (i === fps - 1) {
      assert.ok(walker.state.z > .25 && walker.state.z < .5)
      slow = at('calf_l').z
      if (active) assert.equal(h.drive.body.graph.state, 'loco')
    }
    if (active) {
      if (t > 4 && t < 4.2) assert.equal(h.drive.body.graph.state, 'loco')
      assert.ok(Math.abs(walk.mix.run - prior) < 9 * dt)
      prior = walk.mix.run
      if (i === 4 * fps - 1) {
        assert.ok(h.drive.place.sprint && walk.mix.run > .95)
        assert.ok(Math.abs(h.drive.place.vz - WALKER.speed * WALKER.sprint) < 1e-6)
      }
    }
    if (t >= 3.4 && t < 4) {
      const arm = at('lowerarm_l').sub(at('upperarm_l'))
      const fore = at('hand_l').sub(at('lowerarm_l'))
      assert.ok(arm.angleTo(fore) < 2.3)
      opposition += (at('lowerarm_l').z - at('lowerarm_r').z) * (at('calf_r').z - at('calf_l').z)
    }
    if ((i + 1) % (fps / 30) === 0) speeds.push(h.state.speed)
  }
  for (const off of clean.reverse()) off?.()
  assert.ok(peak < .18 && opposition > .1, JSON.stringify({ peak, opposition }))
  assert.ok(jolt < 7 && walk.mix.move < .01)
  return { speeds, slow, peak }
}
const before = play(60, false)
const after = play(60, true)
const phone = play(30, true)
console.log('Calf Z before/after, peak bank radians at 60/30 Hz', before.slow, after.slow, after.peak, phone.peak)
assert.ok(Math.abs(before.slow - after.slow) > .001)
assert.ok(Math.abs(after.peak - phone.peak) < .05)
after.speeds.forEach((v, i) => {
  assert.ok(Math.abs(v - phone.speeds[i]) < .22)
  // The reversal brakes harder than a release.
  const reversing = i >= 6.5 * 30 && i < 7 * 30
  if (i) assert.ok(Math.abs(v - after.speeds[i - 1]) < (reversing ? 1.4 : 1.3))
})

// Same graph-only heap sampling as motion-graph.test.ts, including the city signal.
const h = new TestHero(lib, true)
const { body, place } = h.drive
let input!: MotionInput
body.update = (_, value) => { input = value }
h.frame(1)
const signal = new CitySignal()
for (const sign of [-1, 1]) {
  const turn = new CitySignal()
  place.vz = 5
  h.walk.wantX = 4 * sign
  h.walk.wantZ = 1
  for (let i = 0; i < 30; i++) {
    turn.step(1 / 60, h.walk, place)
    assert.ok(turn.preview * sign > 0 && Math.abs(turn.preview) <= .04)
    assert.equal(place.vz, 5)
  }
}
h.walk.wantX = 0
const runtime = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
function run(n: number) {
  for (let i = 0; i < n; i++) {
    place.vz = input.vz = 3 + 2 * Math.sin(i / 40)
    place.z += place.vz / 60
    signal.step(1 / 60, h.walk, place)
    input.wishZ = place.wishZ
    body.graph.update(1 / 60, input, place)
  }
}
run(12000)
const samples = []
for (let i = 0; i < 9; i++) {
  const start = runtime.memoryUsage().heapUsed
  run(480)
  samples.push((runtime.memoryUsage().heapUsed - start) / 480)
}
const bytes = samples.sort((a, b) => a - b)[4]
console.log('Graph and city signal median bytes/tick', bytes)
assert.ok(bytes < 6000)

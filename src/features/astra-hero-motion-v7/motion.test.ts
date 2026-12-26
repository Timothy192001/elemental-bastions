// node --experimental-transform-types src/features/astra-hero-motion-v7/motion.test.ts
import { chargeNow } from '../../game/hold-charge.ts'
import { MotionBody } from '../../game/motion-body.ts'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import ts from 'typescript'
import { CityWalk } from '../../bases/hero/walk.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { copyPose, makePose } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'
import { fighter, TestHero } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { MotionLayer } from './motion.ts'
import plugin from './register.ts'

const dt = 1 / 60
const ctx = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), mode: 'duel', element: 'fire' } as FeatureContext & { mode: string }
const before = [MotionDrive.prototype.update, MotionDrive.prototype.reset, CityWalk.prototype.update, MotionBody.prototype.write]
assert.equal(plugin.id, 'astra-hero-motion-v7')
const dispose = plugin.mount!(ctx)
assert.ok(typeof dispose === 'function')
const lib = fighter('fire')
const hooks = [MotionDrive.prototype.update, MotionDrive.prototype.reset, CityWalk.prototype.update, MotionBody.prototype.write]
// A player-only charge must leave an adjacent AI captain on its own clock.
const player = new TestHero(lib, false)
const rival = new TestHero(lib, false)
const figure = new THREE.Group()
const ring = new THREE.Group()
ring.name = 'ring'
player.drive.body.root.name = 'body'
figure.add(player.holder, ring)
ctx.scene.add(figure)
player.frame(0)
rival.frame(0)
assert.deepEqual(player.turns(), rival.turns())
chargeNow.match.on = true
chargeNow.match.level = 1
for (let i = 0; i < 20; i++) {
  player.frame(0)
  rival.frame(0)
}
assert.notEqual(player.turns().join(), rival.turns().join())
chargeNow.match.on = false
chargeNow.match.level = 0
ctx.scene.remove(figure)

for (const city of [false, true]) {
  ctx.mode = city ? 'city' : 'duel'
  plugin.onModeChange!(ctx, ctx.mode)
  const hero = new TestHero(lib, city)
  const walk = new CityWalk()
  if (city) hero.holder.name = 'base-hero-flame'
  // Move the camera with the fighter so that a long run stays in the near tier.
  for (const speed of [.35, 1, 2]) {
    let opposition = 0
    let peakSwing = 0
    for (let tick = 0; tick < 100; tick++) {
      ctx.camera.position.copy(hero.holder.position)
      hero.frame(Math.min(1, speed), 0, speed > 1)
      if (city) walk.update(dt, hero.drive.body, hero.state)
      hero.holder.updateMatrixWorld(true)
      if (tick < 30) continue
      for (const side of ['l', 'r']) {
        const arm = hero.at('upperarm_' + side, true)
        const elbow = hero.at('lowerarm_' + side, true)
        const hand = hero.at('hand_' + side, true)
        const upper = elbow.clone().sub(arm)
        const flex = upper.angleTo(hand.sub(elbow))
        assert.ok(flex > .06 && flex < 2.35, 'elbow ' + flex)
        peakSwing = Math.max(peakSwing, Math.abs(Math.atan2(upper.z, -upper.y)))
      }
      opposition += (hero.at('hand_l', true).z - hero.at('hand_r', true).z) *
        (hero.at('calf_r', true).z - hero.at('calf_l', true).z)
    }
    // The sprint drives the elbow back to shoulder height with the trunk pitched forward.
    if (speed > 1) assert.ok(peakSwing > 1.48 && peakSwing < 96 * Math.PI / 180, 'sprint shoulder swing')
    else assert.ok(peakSwing < 1.48, 'shoulder swing')
    assert.ok(opposition > 0, 'arm follows opposite knee')
  }
  hero.drive.reset()
}
// Wall charging still reaches the graph write with CityWalk passing through.
const home = new TestHero(lib, true)
home.holder.name = 'base-hero-flame'
const idle = new TestHero(lib, true)
home.frame(0)
idle.frame(0)
assert.deepEqual(home.turns(), idle.turns())
chargeNow.wall.on = true
chargeNow.wall.level = 1
try {
  for (let i = 0; i < 20; i++) {
    home.frame(0)
    idle.frame(0)
  }
  assert.notEqual(home.turns().join(), idle.turns().join())
} finally {
  chargeNow.wall.on = false
  chargeNow.wall.level = 0
}
if (dispose) dispose()
assert.deepEqual([MotionDrive.prototype.update, MotionDrive.prototype.reset, CityWalk.prototype.update, MotionBody.prototype.write], before)

const layer = new MotionLayer()
const slots = layer.slots
assert.ok(slots.byteLength < 6000)
const test = new TestHero(lib, false)
test.frame(0)
const { body } = test.drive
const { pose, shown } = body.graph
const original = copyPose(makePose(), pose)
const s = test.state
const peaks = new Set<number>()
const angle = (bone: number) => {
  let dot = 0
  for (let n = bone * 4; n < bone * 4 + 4; n++) dot += pose.rot[n] * original.rot[n]
  return 2 * Math.acos(Math.min(1, Math.abs(dot)))
}
for (const el of ['flame', 'stone', 'gale', 'tide'] as const) {
  layer.clear()
  const tick = (casting = false, detail = 1) => {
    copyPose(pose, original)
    layer.apply(body, s, dt, el, casting, detail)
    for (const bone of [BONE.spine1, BONE.spine2, BONE.spine3, BONE.armL, BONE.armR])
      assert.ok(angle(bone) <= .161)
    for (const bone of [BONE.pelvis, BONE.thighL, BONE.thighR, BONE.footL, BONE.footR])
      for (let j = bone * 4; j < bone * 4 + 4; j++) assert.equal(pose.rot[j], original.rot[j])
  }
  s.charging = true
  for (let i = 0; i < 30; i++) tick()
  peaks.add(Math.round(angle(BONE.armL) * 1000))
  s.charging = false
  shown.clip = lib.get('fire.ball')
  shown.t = shown.clip.strike * .55
  for (let i = 0; i < 8; i++) tick(true)
  assert.ok(angle(BONE.spine3) > .025)
  shown.t = shown.clip.strike
  for (let i = 0; i < 4; i++) tick(true)
  assert.ok(angle(BONE.spine1) > .014)
  for (let i = 0; i < 45; i++) tick()
  assert.deepEqual(pose.rot, original.rot)
  s.hits++
  tick()
  assert.ok(angle(BONE.spine1) > .008)
  tick(false, 0)
  assert.deepEqual(pose.rot, original.rot)
}
assert.equal(peaks.size, 4)
assert.equal(slots, layer.slots)
layer.clear()
assert.ok(slots.every(x => x === 0))

// Static guard against transient allocations that a retained-heap comparison misses.
function check(node: ts.Node) {
  assert.ok(!ts.isNewExpression(node) && !ts.isArrayLiteralExpression(node) && !ts.isObjectLiteralExpression(node)
    && !ts.isArrowFunction(node) && !ts.isSpreadElement(node) && !ts.isTemplateExpression(node), node.getText())
  ts.forEachChild(node, check)
}
for (const hook of hooks) {
  check(ts.createSourceFile('hook.ts', '(' + hook.toString() + ')', ts.ScriptTarget.Latest, true))
}
for (const fn of [layer.apply, layer.forget]) {
  const source = ts.createSourceFile('hot.ts', 'class Layer {' + fn.toString() + '}', ts.ScriptTarget.Latest, true)
  check(source)
}
console.log('Stride, posture, four combat styles, storage and cleanup passed')

// Same median-of-nine budget as motion-graph.test.ts, for graph + pose math. Capture the
// real drive input once. Three.js bone writes are outside the graph budget.
const runtime = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
ctx.mode = 'duel'
ctx.camera.position.set(0, 0, 0)
const drive = test.drive
let input!: import("../../game/motion-types.ts").MotionInput
body.update = (_, value) => { input = value }
drive.update(dt, s)
delete (body as Partial<MotionBody>).update
function run(count: number) {
  for (let i = 0; i < count; i++) {
    s.speed = 3.5 + 2 * Math.sin(i / 40)
    drive.place.vz = s.speed
    drive.place.z += dt * s.speed
    input.vz = s.speed
    body.graph.update(dt, input, drive.place)
    layer.apply(body, s, dt, "flame", false, 1)
  }
}
run(24000)
const samples: number[] = []
for (let i = 0; i < 9; i++) {
  const start = runtime.memoryUsage().heapUsed
  run(480)
  samples.push((runtime.memoryUsage().heapUsed - start) / 480)
}
const bytes = samples.sort((a, b) => a - b)[4]
console.log('Graph with plugin, median heap bytes per tick', bytes)
assert.ok(bytes < 6000)

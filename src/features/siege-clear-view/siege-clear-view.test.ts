// Run by tests/siege-clear-view.vitest.ts under plain node, which can be asked to tidy its memory: who is seen through, from
// where, and that a frame of it leaves nothing behind.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { SEE } from '../../game/see-through.ts'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'
import { CLEAR, Sight } from './rules.ts'

// ---- the rule: the camera 7 m behind the hero and 3.2 m up, looking along +z ----
const sight = new Sight()
const cam = [0, 3.2, -6.4] as const
const hero = [0, 1.3, 0] as const
const one = new THREE.Matrix4()
const out = new Float32Array(1)
/** the part of a soldier at (x, z) that is left out */
const at = (x: number, z: number, own = true): number => {
  out[0] = 0
  sight.soldiers(one.makeTranslation(x, 0, z).elements, 1, own, out)
  return out[0]
}
const ALL = Math.fround(CLEAR.own)
assert.equal(at(0, -3), 0, 'before anybody looks nobody is in the way')
sight.look(...cam, ...hero)

assert.equal(at(0, 2), 0, 'whoever is past the hero stays')
assert.equal(at(1.1, -0.1), 0, 'and whoever is shoulder to shoulder with them')
assert.equal(at(-3, 0), 0)
assert.equal(at(3.2, -1.2), 0, 'to the side and hardly nearer: stays')
assert.equal(at(0, -2.2), ALL, 'right before the hero: gone')
assert.ok(at(0, -1) > 0.6, `close before the hero: nearly, ${at(0, -1)}`)
assert.equal(at(1.8, -3.6), ALL, 'much nearer than the hero, beside them: gone, they fill a corner of the picture')
assert.equal(at(0.4, -5.9), 1, 'at the lens: nothing is left')
assert.equal(at(0, -9), 1, 'behind the camera')

// nobody pops: over a whole field of places a step of 2 cm changes little
let jump = 0
for (let x = -4; x <= 4; x += 0.25) for (let z = -7; z <= 1; z += 0.02) jump = Math.max(jump, Math.abs(at(x, z + 0.02) - at(x, z)))
for (let z = -7; z <= 1; z += 0.25) for (let x = -4; x <= 4; x += 0.02) jump = Math.max(jump, Math.abs(at(x + 0.02, z) - at(x, z)))
assert.ok(jump < 0.08, `a step of 2 cm changes at most ${jump}`)

assert.equal(at(0, -2.2, false), CLEAR.foe, 'half of an enemy is always seen ...')
assert.equal(at(0, -9, false), 1, '... but at the lens')

// (the hero on the wall, the camera behind them: soldiers on the ground below are not in the way)
sight.look(0, 9.2, -6.4, 0, 7.3, 0)
assert.equal(at(0.2, -1), 0)
// no hero to look at, or the camera in their head
sight.look(0, 1.3, 0, 0, 1.3, 0)
assert.equal(at(0, 0), 0)

// ---- the plugin, on the real `Stage3.draw` and `Crowd.end` ----
const inst = (n: number, size: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size)
const MEN = 60
function stand(crowd: Crowd, el: ElementId, men: readonly (readonly [number, number])[]): Float32Array {
  const band = { meshes: [], matrix: inst(MEN, 16), anim: inst(MEN, 4), glow: inst(MEN, 3), fade: inst(MEN, 1), count: men.length, tris: 0 }
  men.forEach(([x, z], i) => new THREE.Matrix4().makeTranslation(x, 0, z).toArray(band.matrix.array, i * 16))
  ;(crowd as unknown as { els: Map<ElementId, unknown> }).els.set(el, { bands: [band, { ...band, count: 0 }] })
  return band.fade.array as Float32Array
}
const scene = new THREE.Scene()
const crowd = new Crowd(scene)
const spots = [[0, -2.2], [0, 2], [1.8, -3.6]] as const
const mine = stand(crowd, 'earth', spots)
const theirs = stand(crowd, 'fire', spots)
const others = stand(crowd, 'air', spots)
const flags = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 3)
flags.name = 'squad-pennants'
const raise = (): void => spots.forEach(([x, z], i) => flags.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, z)))
raise()
scene.add(flags)
const size = (i: number): number => Math.hypot(...[0, 1, 2].map((k) => flags.instanceMatrix.array[i * 16 + k]))

const { draw } = Stage3.prototype
const { end } = Crowd.prototype
// (a siege with nothing in it: only what the plugin reads)
let filmed = false
Stage3.prototype.draw = function () {}
const bare = Stage3.prototype.draw
const siege = Object.create(Stage3.prototype, {
  side: { value: 'attacker' }, match: { value: { o: { attacker: 'stone', defender: 'flame' } } }, cutscene: { get: () => (filmed ? {} : null) },
}) as Stage3
const frame = (stage: Stage3 | null = siege): void => {
  stage?.draw(1 / 60, new THREE.PerspectiveCamera(), true, () => {})
  crowd.end()
}
SEE.a.value.set(...cam)
SEE.b.value.set(...hero)
SEE.on.value = 1
const off = plugin.mount!({ scene, mode: 'siege' } as unknown as FeatureContext) as () => void

filmed = true
frame()
assert.deepEqual([...mine.slice(0, 3)], [0, 0, 0], 'the walk-up is filmed as it was')
filmed = false
frame(null)
assert.deepEqual([...mine.slice(0, 3)], [0, 0, 0], 'a crowd without a siege is left alone')
SEE.on.value = 0
frame()
assert.deepEqual([...mine.slice(0, 3)], [0, 0, 0], 'and so is a picture that is not the player\'s')
SEE.on.value = 1
mine[1] = 0.3
frame()
const near = (a: ArrayLike<number>, b: readonly number[]): void => b.forEach((v, i) => assert.ok(Math.abs(a[i] - v) < 1e-6, `${a[i]} for ${v}`))
near(mine, [CLEAR.own, 0.3, CLEAR.own]) // (what somebody else left out stays out)
near(theirs, [CLEAR.foe, 0, CLEAR.foe])
near(others, [0, 0, 0])
assert.ok(size(0) < 0.1 && Math.abs(size(1) - 1) < 1e-6 && size(2) < 0.05, `pennants: ${[0, 1, 2].map(size)}`)
const once = [...flags.instanceMatrix.array]
frame()
assert.deepEqual([...flags.instanceMatrix.array], once, 'drawn twice is as drawn once')

// ---- garbage: 120 soldiers and their pennants, some in the way ----
const many = Array.from({ length: MEN }, (_, i) => [(i % 10) - 4.5, Math.floor(i / 10) * 1.7 - 6.1] as const)
const { gc, process } = globalThis as unknown as { gc(): void; process: { memoryUsage(): { heapUsed: number } } }
stand(crowd, 'earth', many)
stand(crowd, 'fire', many)
const work = (n: number): void => {
  for (let i = 0; i < n; i++) {
    SEE.a.value.x = (i % 7) * 0.13
    Stage3.prototype.draw.call(siege, 1 / 60, null as never, true, null as never)
    // (`Crowd.end`'s own lists are not ours: this calls through to an empty one)
    Crowd.prototype.end.call(crowd)
  }
}
off()
assert.equal(Stage3.prototype.draw, bare, 'nothing of it is left behind')
assert.equal(Crowd.prototype.end, end)
frame()
Crowd.prototype.end = function () {}
const again = plugin.mount!({ scene, mode: 'siege' } as unknown as FeatureContext) as () => void
work(12000)
let bytes = Infinity
for (let k = 0; k < 4; k++) {
  gc()
  const from = process.memoryUsage().heapUsed
  work(1000)
  const left = (process.memoryUsage().heapUsed - from) / 1000
  if (left >= 0) bytes = Math.min(bytes, left)
}
assert.ok(bytes < 1000, `${bytes.toFixed(0)} bytes a picture`)
again()
Crowd.prototype.end = end
Stage3.prototype.draw = draw

console.log(`siege clear view: ok (${bytes.toFixed(0)} bytes a picture for ${MEN * 2} soldiers)`)

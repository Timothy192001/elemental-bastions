import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CastClock, moves, escapeMove } from '../src/game/v68-moves.ts'
import { validateClips } from '../src/game/v68-avatar.ts'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

for (const hz of [10, 30, 60, 144]) {
  for (const [i, m] of moves.entries()) {
    const c = new CastClock()
    assert(c.start(i))
    assert(!c.start(i))
    assert.equal(c.stamina, 100 - m.cost)
    const fired = []
    for (let tick = 0; tick < hz * 3; tick++) c.step(1 / hz, (e) => fired.push([String(c.frame), e]))
    assert.deepEqual(fired, Object.entries(m.events))
    assert.equal(c.active, null)
  }
}
const c = new CastClock()
c.stamina = 0
assert(!c.start(2))
assert(c.start(11, true))
assert.equal(c.active, escapeMove)
c.step(2, () => {})
assert(!c.start(11, true))
c.step(6, () => {})
assert.equal(c.stamina, 100)
assert(c.start(7))
c.step(0.1, () => {})
assert(c.immune)
c.step(0.57, () => {})
assert(!c.immune)
assert.throws(() => validateClips([]))
const file = process.argv[2] ?? 'public/models/V68-preview.glb'
const buf = readFileSync(file)
const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString())
assert(gltf.skins?.length)
assert(gltf.nodes.some((n) => n.name === 'hand_l') && gltf.nodes.some((n) => n.name === 'hand_r'))
assert(!gltf.buffers.some((b) => b.uri))
assert(!gltf.images?.some((b) => b.uri))
const loader = new GLTFLoader()
// Parse only animation tracks, with no browser texture decoding.
gltf.nodes.forEach((n) => {
  delete n.mesh
  delete n.skin
})
delete gltf.images
delete gltf.textures
delete gltf.materials
delete gltf.meshes
delete gltf.skins
const bin = 28 + buf.readUInt32LE(12)
gltf.buffers[0].uri = 'data:application/octet-stream;base64,' + buf.subarray(bin).toString('base64')
globalThis.ProgressEvent ??= class {}
const { animations } = await loader.parseAsync(JSON.stringify(gltf), '')
validateClips(animations)
console.log(
  '12 casts × 4 frame rates, resources, evade, Break-Free and',
  animations.length,
  'GLB clips checked in',
  file,
)

// Exercise the real scene and collision paths with a stationary opponent.
const { Bending } = await import('../src/game/v68.ts')
const { Scene, Group } = await import('three')
const { keys } = await import('../src/game/v68-moves.ts')
let keydown
globalThis.window = { addEventListener: (k, f) => (keydown = f), removeEventListener: () => (keydown = null) }
globalThis.document = {
  body: { append() {} },
  createElement: () => ({
    children: [],
    append(b) {
      this.children.push(b)
      this.firstChild ??= b
    },
    remove() {},
  }),
}
const body = (z) => ({
  x: 0,
  z,
  yaw: 0,
  radius: 0.4,
  alive: true,
  stunT: 0,
  frostT: 0,
  slowT: 0,
  mv: { grounded: true, y: 0 },
  figure: { root: new Group() },
})
for (const hz of [30, 60]) {
  for (let i = 0; i < 14; i++) {
    const scene = new Scene(),
      p = body(0),
      foe = body([2, 2, 6, 1, 1, 2, 12, 12, 6, 2, 6, 4, 1, 6][i])
    let hits = 0,
      clean = false,
      covered = false
    const game = new Bending(
      {
        scene,
        ground: () => 0,
        ready: () => true,
        shake: () => {},
        hit: () => hits++,
        cover: () => i === 13,
        travel: (x, z) => {
          p.x += x
          p.z += z
        },
        cleanse: () => (clean = true),
      },
      p,
      foe,
      async () => {
        throw Error('fallback')
      },
    )
    if (i === 12) p.frostT = 1
    keydown({ key: keys[i === 12 ? 11 : i === 13 ? 2 : i], stopImmediatePropagation() {} })
    for (let t = 0; t < 4 * hz; t++) {
      game.step(1 / hz)
      covered ||= game.blocks(0, 0.7, i === 0 ? 1.55 : 1.28, 0.28)
    }
    assert.equal(hits, [2, 0, 1, 2, 1, 2, 0, 0, 4, 0, 3, 1, 1, 0][i], 'hits for ' + i + ' at ' + hz)
    if ([0, 1, 4, 9].includes(i)) assert(covered, 'cover ' + i)
    if (i === 6) assert(Math.abs(p.z - (52 * 5) / 30) < 0.001)
    if (i === 7) assert(Math.abs(p.x - 3.4) < 0.001)
    if (i === 12) assert(clean)
    assert.equal(scene.children.length, 0)
    game.dispose()
    assert(!keydown)
  }
}
console.log('All hit counts, cover, movement, cleanse and cleanup passed')

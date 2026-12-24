// node --experimental-transform-types tools/shots/standing.test.mjs
// Measure actual skinned soles and elbows without a WebGL context.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { buildBody, freshBody } from '../../src/game/bending-body.ts'
import { LibraryShelf, wearMotion } from '../../src/game/motion-body.ts'
import { readMotion } from '../../src/game/motion-glb.ts'
import { Standing } from '../../src/hub/standing.ts'

// GLTFLoader only needs image dimensions and the embedded blobs here.
globalThis.self = globalThis
globalThis.matchMedia = () => ({ matches: false })
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} })
const fetchBlob = globalThis.fetch
globalThis.fetch = (input, options) => String(input.url ?? input).startsWith('blob:')
  ? fetchBlob(input, options) : Promise.resolve(new Response(null, { status: 404 }))

const bytes = path => readFileSync(new URL(`../../public/models/forge/${path}.glb`, import.meta.url)).buffer
const shelf = new LibraryShelf()
for (const pack of ['locomotion', 'fire_bending']) {
  const { rest, scale, clips } = readMotion(bytes('packs/' + pack))
  shelf.add({ from: 'pack', rest, scale, clips })
}

function check(cap) {
  cap.root.updateMatrixWorld(true)
  const point = name => cap.root.getObjectByName(name).getWorldPosition(new Vector3())
  for (const side of ['l', 'r']) {
    const shoulder = point('upperarm_' + side)
    const elbow = point('lowerarm_' + side)
    const wrist = point('hand_' + side)
    assert.ok(wrist.y < elbow.y && elbow.y < shoulder.y)
    const flex = wrist.sub(elbow).angleTo(elbow.sub(shoulder)) * 180 / Math.PI
    assert.ok(flex >= 10 && flex <= 18, `elbow flexion ${flex}`)
  }
  const low = [Infinity, Infinity]
  const v = new Vector3()
  for (const { mesh } of cap.lod.parts()) {
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)
      const side = v.x > 0 ? 1 : 0
      low[side] = Math.min(low[side], v.y)
    }
  }
  for (const y of low) assert.ok(Math.abs(y) < 0.0001, `sole height ${y}`)
  return [point('foot_l'), point('foot_r')]
}

for (const el of ['earth', 'fire', 'water', 'air']) {
  for (const outfit of ['', '_battlegear', '_samurai']) {
    const [info, model] = await buildBody(bytes('fighters/' + el + outfit), 'site')
    assert.ok(model, info.note)
    const cap = freshBody(model, el)
    wearMotion(cap, shelf)
    const pose = new Standing(cap)
    const feet = check(cap)
    if (el === 'earth' && !outfit) {
      pose.play('fire.arc.l')
      pose.update(0, 1 / 60)
      assert.ok(pose.playing)
    }
    for (let i = 1; i <= 360; i++) pose.update(i / 60, 1 / 60)
    assert.ok(!pose.playing)
    check(cap).forEach((p, side) => assert.ok(p.distanceTo(feet[side]) < 0.0001))
  }
}
console.log('Standing pose passed for all 12 faction outfits')

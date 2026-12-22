import assert from 'node:assert/strict'
import { BODY_BONES, boneName, glbProblem, isGlb, readGlb } from './bending-glb.ts'

// ---- small files built here ----
type Doc = Record<string, unknown>

/** A .glb with this list of contents and `bin` bytes of data after it. */
function glb(js: Doc, bin = 16, version = 2): Uint8Array {
  let text = JSON.stringify(js)
  while (text.length % 4) text += ' '
  const json = new TextEncoder().encode(text)
  const out = new Uint8Array(12 + 8 + json.length + 8 + bin)
  const v = new DataView(out.buffer)
  v.setUint32(0, 0x46546c67, true)
  v.setUint32(4, version, true)
  v.setUint32(8, out.length, true)
  v.setUint32(12, json.length, true)
  v.setUint32(16, 0x4e4f534a, true)
  out.set(json, 20)
  v.setUint32(20 + json.length, bin, true)
  v.setUint32(24 + json.length, 0x004e4942, true)
  return out
}

/** A character: a skinned mesh of 40 triangles on the given bones, with two clips. */
function person(bones: readonly string[], more: Doc = {}): Doc {
  return {
    asset: { version: '2.0' },
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ name: 'Body', mesh: 0, skin: 0 }, { name: 'root', children: bones.map((_, i) => i + 2) }, ...bones.map((name) => ({ name }))],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    skins: [{ joints: bones.map((_, i) => i + 2) }],
    accessors: [{ count: 60 }, { count: 120 }, { count: 46, min: [0], max: [1.5] }, { count: 73, min: [1 / 30], max: [2.4 + 1 / 30] }],
    animations: [
      { name: 'Bend_E01_Splitstone_v01', samplers: [{ input: 2 }] },
      { name: 'Armature|BendWS_S03_StoneRide_v02', samplers: [{ input: 3 }, { input: 2 }] },
    ],
    buffers: [{ byteLength: 16 }],
    ...more,
  }
}

const says = (bytes: Uint8Array, want: RegExp) => assert.match(glbProblem(bytes) ?? '(no problem)', want)

// ---- a good file ----
const good = glb(person(BODY_BONES))
assert.equal(glbProblem(good), null)
assert.ok(isGlb(good))
const info = readGlb(good)!
assert.equal(info.length, good.length)
assert.equal(info.triangles, 40)
assert.equal(info.skinned, 1)
assert.equal(info.joints.length, BODY_BONES.length)
assert.deepEqual(info.missing, [])
assert.deepEqual(info.clips.map((c) => c.name), ['Bend_E01_Splitstone_v01', 'Armature|BendWS_S03_StoneRide_v02'])
assert.ok(Math.abs(info.clips[0].seconds - 1.5) < 1e-9)
// a clip whose keys start on frame 1 instead of time 0 is as long as it plays
assert.ok(Math.abs(info.clips[1].seconds - (2.4 + 1 / 30)) < 1e-9)
// (an ArrayBuffer does as well)
assert.equal(glbProblem(good.slice().buffer), null)

// more bones than the game knows (robe, hood) and no clips at all are both fine
assert.equal(glbProblem(glb(person([...BODY_BONES, 'robe_front', 'hood'], { animations: undefined }))), null)
assert.deepEqual(readGlb(glb(person(BODY_BONES, { animations: undefined })))!.clips, [])
// ... and so is meshopt compression
assert.equal(glbProblem(glb(person(BODY_BONES, { extensionsUsed: ['EXT_meshopt_compression', 'EXT_texture_webp'] }))), null)

// ---- bone names as exporters write them ----
assert.equal(boneName('pelvis'), 'pelvis')
assert.equal(boneName('Armature|Pelvis'), 'pelvis')
assert.equal(boneName('rig:head'), 'Head')
assert.equal(boneName('hand_l.001'), 'hand_l')
assert.equal(boneName('Index_01_L'), 'index_01_l')
assert.equal(boneName('robe_front'), 'robe_front')
assert.equal(glbProblem(glb(person(BODY_BONES.map((b) => `Armature|${b.toUpperCase()}`)))), null)

// ---- what goes wrong, in plain words ----
const bytes = (s: string) => new TextEncoder().encode(s)
says(bytes('<!DOCTYPE html><html><body>Not found</body></html>'), /web page/)
assert.equal(isGlb(bytes('<!DOCTYPE html>')), false)
assert.equal(readGlb(bytes('<!DOCTYPE html>')), null)
says(bytes(''), /empty/)
says(bytes('{ "asset": { "version": "2.0" } }'), /glTF Binary/)
says(bytes('BLENDER-v403RENDH'), /Blender project/)
says(bytes('Kaydara FBX Binary  '), /FBX/)
says(bytes('PK\u0003\u0004 some zip'), /zip/)
says(bytes('something else altogether'), /not a \.glb/)

// cut short on the way: anywhere, even inside the list of contents
says(good.subarray(0, good.length - 9), /cut short/)
says(good.subarray(0, 200), /cut short/)
says(glb(person(BODY_BONES), 3_000_000).subarray(0, 1_500_000), /1\.5 MB of 3\.0 MB/)
const broken = good.slice()
broken[22] = 0x07
says(broken, /damaged/)
says(glb(person(BODY_BONES), 16, 1), /glTF 2\.0/)

says(glb(person(BODY_BONES, { extensionsUsed: ['KHR_draco_mesh_compression'], extensionsRequired: ['KHR_draco_mesh_compression'] })), /without it .*Compression off/)
says(glb(person(BODY_BONES, { extensionsUsed: ['KHR_texture_basisu'] })), /without KTX2/)
says(glb(person(BODY_BONES, { buffers: [{ uri: 'V68.bin' }] })), /V68\.bin/)
assert.equal(glbProblem(glb(person(BODY_BONES, { images: [{ uri: 'data:image/png;base64,AAAA' }] }))), null)

const loose = person(BODY_BONES)
loose.nodes = [{ name: 'Body', mesh: 0 }]
loose.skins = undefined
says(glb(loose), /not tied to a skeleton/)
says(glb(person(BODY_BONES, { nodes: [{ name: 'Armature' }], meshes: undefined })), /no body/)

// bones missing: they are named
says(glb(person(BODY_BONES.filter((b) => b !== 'Head' && b !== 'hand_r'))), /Head and hand_r/)
says(glb(person(BODY_BONES.filter((b) => !/_(l|r)$/.test(b)))), /clavicle_l, .* and 10 more/)
says(glb(person(['Hips', 'Spine', 'LeftArm'])), /different one/)

// of two skins, the one that knows the body counts
const two = person(BODY_BONES)
two.skins = [{ joints: [2] }, ...(two.skins as unknown[])]
assert.equal(glbProblem(glb(two)), null)

console.log('bending-glb: ok')

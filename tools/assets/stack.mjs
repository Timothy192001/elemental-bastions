// Stack kit pieces into one model (realism Stage 3), e.g. a castle keep from its base and tiers.
// Dev only. Uses glTF-Transform's libraries from the npx cache (MIT; never shipped): run
// `npx @gltf-transform/cli@4.5.1 --version` once first so they are there.
//
// usage:
//   node tools/assets/stack.mjs <out.glb> <piece.glb>[@overlap] <piece.glb>[@overlap] ...
//     Each piece sits on top of the last one (bottom on the last one's top, minus <overlap> metres),
//     centred on x / z. Writes one GLB with every piece's meshes (materials kept by name, flat colours),
//     to be simplified and compressed with `process.mjs model`.
//   FAR=<triangles> node tools/assets/stack.mjs ...   (also works with one piece)
//     A far copy: tiny parts (window bars, single bricks) are dropped (meshopt simplifyPrune, PRUNE share of
//     the size, default 0.006), then each material's mesh is simplified to its share of <triangles>, normals
//     (ERR: the largest error allowed, a share of the size, default 0.2) removed (three.js draws a glTF without normals flat-shaded) and the result meshopt-compressed.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

function gltfTransform() {
  const base = path.join(process.env.HOME || '/root', '.npm/_npx')
  for (const d of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    const dir = path.join(base, d, 'node_modules')
    if (fs.existsSync(path.join(dir, '@gltf-transform/functions'))) return createRequire(path.join(dir, 'x.js'))
  }
  throw new Error('run `npx @gltf-transform/cli@4.5.1 --version` first')
}

const req = gltfTransform()
const { NodeIO } = req('@gltf-transform/core')
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions')
const { getBounds, mergeDocuments, unpartition, flatten, join, dedup, prune, dequantize, meshopt } = req('@gltf-transform/functions')
const { MeshoptSimplifier, MeshoptEncoder } = req('meshoptimizer')

const [out, ...pieces] = process.argv.slice(2)
if (!out || !pieces.length) throw new Error('usage: stack.mjs <out.glb> <piece.glb>[@overlap] ...')

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': req('meshoptimizer').MeshoptDecoder })
const doc = await io.read(pieces[0].split('@')[0])
const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0]
let top = 0
for (let i = 0; i < pieces.length; i++) {
  const [file, overlap] = pieces[i].split('@')
  let roots
  if (i === 0) roots = scene.listChildren()
  else {
    const other = await io.read(file)
    const before = new Set(scene.listChildren())
    const map = mergeDocuments(doc, other)
    const added = map.get(other.getRoot().getDefaultScene() || other.getRoot().listScenes()[0])
    for (const n of added.listChildren()) scene.addChild(n)
    added.dispose()
    roots = scene.listChildren().filter((n) => !before.has(n))
  }
  // this piece's bounds, then move it so its bottom sits on the stack and it is centred
  const g = doc.createNode('piece-' + i)
  for (const n of roots) { scene.removeChild(n); g.addChild(n) }
  scene.addChild(g)
  const b = getBounds(g)
  const y = top - (+overlap || 0) - b.min[1]
  g.setTranslation([-(b.min[0] + b.max[0]) / 2, y, -(b.min[2] + b.max[2]) / 2])
  top = b.max[1] + y
}
for (const s of doc.getRoot().listScenes()) if (s !== scene) s.dispose()
await doc.transform(unpartition(), flatten(), dedup(), join({ keepNamed: false }), prune())
// one material per name (each piece brought its own copy)
const byName = new Map()
for (const m of doc.getRoot().listMaterials()) {
  const k = m.getName()
  if (!byName.has(k)) { byName.set(k, m); continue }
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) if (p.getMaterial() === m) p.setMaterial(byName.get(k))
  m.dispose()
}
await doc.transform(join({ keepNamed: false }), prune())
let tris = 0
for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) tris += (p.getIndices()?.getCount() ?? 0) / 3
if (process.env.FAR) {
  await MeshoptSimplifier.ready
  await MeshoptEncoder.ready
  await doc.transform(dequantize())
  const want = Number(process.env.FAR)
  const pruneErr = Number(process.env.PRUNE || 0.006)
  const total = tris
  tris = 0
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute('POSITION')
    const P = new Float32Array(pos.getArray())
    let I = new Uint32Array(p.getIndices().getArray())
    // weld by position only, so separate faces of a box count as one part
    const remap = MeshoptSimplifier.generatePositionRemap(P, 3)
    I = I.map((i) => remap[i])
    I = MeshoptSimplifier.simplifyPrune(I, P, 3, pruneErr)
    const target = Math.max(12, Math.floor((want * (p.getIndices().getCount() / 3)) / total) * 3)
    if (I.length > target) I = MeshoptSimplifier.simplify(I, P, 3, target, Number(process.env.ERR || 0.2), ['Prune'])[0]
    if (!I.length) { p.dispose(); continue } // all of it was tiny
    // keep only the used vertices, positions only
    const [map, n] = MeshoptSimplifier.compactMesh(I)
    const outP = new Float32Array(n * 3)
    for (let v = 0; v < map.length; v++) if (map[v] !== 0xffffffff) outP.set(P.subarray(v * 3, v * 3 + 3), map[v] * 3)
    for (const sem of p.listSemantics()) if (sem !== 'POSITION') p.setAttribute(sem, null)
    pos.setArray(outP)
    p.getIndices().setArray(I)
    tris += I.length / 3
  }
  await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
}
await io.write(out, doc)
console.log(`triangles ${tris}`)
console.log(`${out}: ${pieces.length} pieces, ${top.toFixed(2)} m tall, materials ${[...byName.keys()].join(', ')}`)

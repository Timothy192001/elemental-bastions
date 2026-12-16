// Trial mode people (Tim 16 Dec: "take the new Fogline design for the characters ... but put the elemental
// samurai outfits on them"). Each element's captain keeps his samurai armour, skeleton, bind pose and
// clips; his face, eyes, brows and hair are swapped for a Fogline Forge soldier's (MakeHuman CC0
// bodies, via Tim's Character Forge): the head and neck are cut out of the soldier's skin (triangles
// whose corners are carried mostly by Head / neck_01) and moved, with his eyes, brows, lashes and hair,
// from the soldier's bind pose to the captain's, each vertex with its own bones (linear blend skinning
// with M = captainBind * soldierInverseBind per bone), normals too, and the head grown by HEAD (1.08) to
// the taller captain. The captain keeps his own hands (the soldier's poked through the gauntlets),
// tinted to the new face's skin colour (linear-space ratio of the averaged skin texels). Both use
// the same 65 UAL bones. The reverse of Fogline's tools/forge/eb_soldier.mjs.
//
//   node tools/rigging/trial_people.mjs <captain.glb> <fogline soldier_N.glb> <out.glb>
// Needs @gltf-transform/core, /extensions, /functions and meshoptimizer where it runs (Fogline has them).
// Part names stay the captain's (fire_face_skin, fire_eyes, fire_brows, fire_hair) so
// captain.ts's skin, face rig, hand rig and hair code treat them as before; the lashes are fire_lashes.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { prune, dequantize, mergeDocuments, unpartition, weld, reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'

const [capFile, solFile, out] = process.argv.slice(2)
await MeshoptDecoder.ready
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(capFile)
const sol = await io.read(solFile)
for (const d of [doc, sol]) await d.transform(dequantize())

const root = doc.getRoot()
const capSkin = root.listSkins()[0]
const capMesh = root.listMeshes()[0]
const capNames = capSkin.listJoints().map((j) => j.getName())
const capIbm = capSkin.getInverseBindMatrices().getArray().slice()
const HEAD_K = +(process.env.HEAD || 1.08)
const hi = capNames.indexOf('Head')
const headAt = invert(capIbm.subarray(hi * 16, hi * 16 + 16)).subarray(12, 15)

// the captain loses his own face, eyes, brows and cropped hair; the armour, the topknot's
// strands (kept only if KEEP_TOPKNOT=1) and everything else stay
// the captain's own hands stay: they were made to sit inside his gauntlets (the Forge hands poke through them)
const DROP = ['fire_face_skin', 'fire_eyes', 'fire_brows', 'fire_hair']
if (process.env.KEEP_TOPKNOT !== '1') DROP.push('fire_hair_strands')
for (const p of capMesh.listPrimitives()) {
  const nm = p.getMaterial()?.getName() ?? ''
  // the topknot's tie (a 32-triangle band of torso cloth on top of the head) goes with the cropped hair
  const tie = nm.endsWith('_torso_cloth') && p.getIndices().getCount() / 3 < 64
  if (!DROP.includes(nm) && !tie) continue
  capMesh.removePrimitive(p)
  p.dispose()
}

const solSkin = sol.getRoot().listSkins()[0]
const solNames = solSkin.listJoints().map((j) => j.getName())
const solIbm = solSkin.getInverseBindMatrices().getArray().slice()
const map = mergeDocuments(doc, sol)
const merged = [...map.values()]

const HEAD = /^(Head|neck_01)$/
/** the share of a vertex carried by bones matching `re` */
const share = (J, W, i, re) => {
  const j = [0, 0, 0, 0], w = [0, 0, 0, 0]
  J.getElement(i, j); W.getElement(i, w)
  let s = 0, t = 0
  for (let k = 0; k < 4; k++) { t += w[k]; if (re.test(solNames[j[k]])) s += w[k] }
  return t > 0 ? s / t : 0
}

let tris = 0
const RENAME = { fire_eyes: 'fire_eyes', fire_brows: 'fire_brows', fire_lashes: 'fire_lashes', fire_hair: 'fire_hair' }
for (const sp of sol.getRoot().listMeshes()[0].listPrimitives()) {
  const name = sp.getMaterial()?.getName() ?? ''
  const isSkin = name === 'mh_skin'
  if (!isSkin && !(name in RENAME)) continue
  const p = map.get(sp)
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0')
  const parts = []
  if (isSkin) {
    // two pieces of skin: head and neck, both hands (each its own primitive and material, as the captain had)
    const idx = p.getIndices().getArray()
    for (const [re, mat, keep] of [[HEAD, 'fire_face_skin', 0.5]]) {
      const tri = []
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t], b = idx[t + 1], c = idx[t + 2]
        if (share(J, W, a, re) >= keep && share(J, W, b, re) >= keep && share(J, W, c, re) >= keep) tri.push(a, b, c)
      }
      const q = p.clone()
      const ind = q.getIndices().clone().setArray(new Uint32Array(tri))
      q.setIndices(ind)
      const m = p.getMaterial().clone().setName(mat)
      q.setMaterial(m)
      parts.push(q)
    }
    for (const parent of p.listParents()) if (parent.propertyType === 'Mesh') parent.removePrimitive(p)
  } else {
    p.getMaterial().setName(RENAME[name])
    for (const parent of p.listParents()) if (parent.propertyType === 'Mesh') parent.removePrimitive(p)
    parts.push(p)
  }
  for (const q of parts) {
    // clone() shares accessors with p: carry each accessor across once
    const P2 = q.getAttribute('POSITION'), N2 = q.getAttribute('NORMAL'), J2 = q.getAttribute('JOINTS_0'), W2 = q.getAttribute('WEIGHTS_0')
    if (!P2.getExtras().carried) {
      carry(P2, N2, J2, W2)
      grow(P2, J2, W2)
      P2.setExtras({ carried: true })
    }
    capMesh.addPrimitive(q)
    tris += q.getIndices().getCount() / 3
  }
  void P; void N; void J; void W
}

// The Forge soldiers are 1.70 m, the captains 1.85 m: carried bone by bone the head keeps the soldier's size
// and looks small on the armour. Grow it about the Head bone by HEAD (default 1.08), as much as each vertex
// follows the head, so the neck blends into the collar.
function grow(P, J, W) {
  const j = [0, 0, 0, 0], w = [0, 0, 0, 0], v = [0, 0, 0]
  for (let i = 0; i < P.getCount(); i++) {
    J.getElement(i, j); W.getElement(i, w); P.getElement(i, v)
    let s = 0, t = 0
    for (let k = 0; k < 4; k++) { t += w[k]; if (j[k] === hi) s += w[k] }
    const g = 1 + (HEAD_K - 1) * (t > 0 ? s / t : 0)
    if (g === 1) continue
    P.setElement(i, v.map((x, r) => headAt[r] + (x - headAt[r]) * g))
  }
}

function carry(P, N, J, W) {
  const j = [0, 0, 0, 0], w = [0, 0, 0, 0], v = [0, 0, 0], n = [0, 0, 0]
  for (let i = 0; i < P.getCount(); i++) {
    J.getElement(i, j); W.getElement(i, w); P.getElement(i, v)
    if (N) N.getElement(i, n)
    const s = w[0] + w[1] + w[2] + w[3] || 1
    const vo = [0, 0, 0], no = [0, 0, 0], jn = [0, 0, 0, 0]
    for (let k = 0; k < 4; k++) {
      const nm = solNames[j[k]], ci = capNames.indexOf(nm)
      if (ci < 0) throw new Error('no bone ' + nm + ' on the captain')
      jn[k] = ci
      if (!w[k]) continue
      const M = mul(invert(capIbm.subarray(ci * 16, ci * 16 + 16)), solIbm.subarray(j[k] * 16, j[k] * 16 + 16))
      const a = w[k] / s
      for (let r = 0; r < 3; r++) {
        vo[r] += a * (M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r])
        no[r] += a * (M[r] * n[0] + M[4 + r] * n[1] + M[8 + r] * n[2])
      }
    }
    P.setElement(i, vo)
    if (N) { const l = Math.hypot(...no) || 1; N.setElement(i, no.map((x) => x / l)) }
    J.setElement(i, jn)
  }
}

// The captain's hands keep their own texture: tint them to the Forge face's skin (mean colour of the skin
// texels, ignoring the atlas's empty background) so a darker or lighter face gets matching hands.
async function skinMean(mat) {
  const tex = mat?.getBaseColorTexture()
  if (!tex) return null
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const sum = [0, 0, 0]
  let n = 0
  for (let i = 0; i < info.width * info.height * 4; i += 16) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    if (data[i + 3] < 200 || r + g + b < 60 || r < g) continue // background, shadows, non-skin texels
    sum[0] += r; sum[1] += g; sum[2] += b; n++
  }
  return n ? sum.map((x) => x / n / 255) : null
}
// The hand texture is a near-white detail map coloured by the material's factor, so the hands' colour is
// lin(texture mean) x factor: set the skin factor to the face's linear mean over it, and move the nails by the same ratio.
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
{
  const prims = capMesh.listPrimitives()
  const matOf = (n) => prims.find((p) => p.getMaterial()?.getName() === n)?.getMaterial()
  const face = matOf('fire_face_skin'), hand = matOf('fire_hand_skin'), nail = matOf('fire_hand_nail')
  const want = await skinMean(face), have = await skinMean(hand)
  if (want && have && hand) {
    const f = hand.getBaseColorFactor()
    const next = [0, 1, 2].map((k) => Math.min(1, lin(want[k]) / lin(have[k])))
    const ratio = next.map((x, k) => x / f[k])
    hand.setBaseColorFactor([...next, f[3]])
    if (nail) { const g = nail.getBaseColorFactor(); nail.setBaseColorFactor([0, 1, 2].map((k) => Math.min(1, g[k] * ratio[k])).concat(g[3])) }
    console.log('hands tinted', next.map((x) => x.toFixed(2)).join(' '))
  }
}

for (const prop of merged) if (['Scene', 'Node', 'Skin', 'Mesh', 'Animation'].includes(prop.propertyType) && !prop.isDisposed()) prop.dispose()
for (const a of root.listAnimations()) a.dispose()
for (const e of root.listExtensionsUsed()) if (e instanceof EXTMeshoptCompression || e instanceof KHRMeshQuantization) e.dispose()
for (const a of root.listAccessors()) a.setExtras({})
await doc.transform(prune(), unpartition(), weld())
let all = 0
for (const p of capMesh.listPrimitives()) all += p.getIndices().getCount() / 3
// meshopt-compressed like the captains (the game's loader has the decoder), but with filters only: plain
// quantization folds a scale into the skin's inverse bind matrices, and the bones captain.ts adds at load
// (addHangBones: shoulder and waist guards) take their inverse from the bone alone, so those parts were
// drawn stretched. The filters keep float positions with no node or bind change.
await doc.transform(reorder({ encoder: MeshoptEncoder, level: 'medium' }))
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
await io.write(out, doc)
console.log('trial person', tris, 'new triangles,', all, 'in all ->', out)

// column-major 4x4 helpers
function mul(a, b) {
  const o = new Float64Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s }
  return o
}
function invert(m) {
  // rigid + uniform scale: inverse of [R t] is [R^-1, -R^-1 t]; R^-1 = R^T / s^2
  const s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2]
  const o = new Float64Array(16)
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r] = m[r * 4 + c] / s2
  for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14])
  o[15] = 1
  return o
}

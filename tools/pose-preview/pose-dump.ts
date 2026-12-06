// Deform the GLB captain with the game's own rig maths (rig.ts) and dump vertex positions per pose.
// Usage: node --experimental-strip-types pose-dump.ts <rig.ts path> <glb> <outdir>
import { readFileSync, writeFileSync } from 'node:fs'
const [rigPath, glbPath, outDir] = process.argv.slice(2)
const rig = await import(rigPath)
const { JOINTS, BONE_COUNT, HIPS, ARM_P, computeSkin, makePose, walkPose, applyMotion, makeMotion, makeStrikeBody, rollOffset, STRIKE_SHAPES } = rig

// --- tiny GLB reader ---
const buf = readFileSync(glbPath)
const jsonLen = buf.readUInt32LE(12)
const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
const binStart = 20 + jsonLen + 8
function accessor(i: number): Float32Array | Uint32Array | Uint16Array {
  const a = gltf.accessors[i]
  const v = gltf.bufferViews[a.bufferView]
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type as 'VEC3'] as number
  const off = binStart + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  const n = a.count * comps
  const T = a.componentType === 5126 ? Float32Array : a.componentType === 5125 ? Uint32Array : Uint16Array
  const stride = v.byteStride
  const out = new T(n)
  const size = T.BYTES_PER_ELEMENT
  for (let k = 0; k < a.count; k++) {
    const base = off + (stride ? k * stride : k * comps * size)
    for (let c = 0; c < comps; c++) {
      const p = base + c * size
      out[k * comps + c] = T === Float32Array ? buf.readFloatLE(p) : T === Uint32Array ? buf.readUInt32LE(p) : buf.readUInt16LE(p)
    }
  }
  return out
}
// 4x4 column-major helpers
type M = number[]
const I = (): M => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
function mul(a: M, b: M): M {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o
}
function T(x: number, y: number, z: number): M { const m = I(); m[12] = x; m[13] = y; m[14] = z; return m }
function S(s: number): M { const m = I(); m[0] = m[5] = m[10] = s; return m }
function Rx(a: number): M { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1] }
function Ry(a: number): M { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1] }
function Rz(a: number): M { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }
// three Euler 'XYZ': R = Rx * Ry * Rz
const euler = (x: number, y: number, z: number) => mul(mul(Rx(x), Ry(y)), Rz(z))
function axisAngle(ax: number, ay: number, az: number, a: number): M {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c
  return [t * ax * ax + c, t * ax * ay + s * az, t * ax * az - s * ay, 0, t * ax * ay - s * az, t * ay * ay + c, t * ay * az + s * ax, 0, t * ax * az + s * ay, t * ay * az - s * ax, t * az * az + c, 0, 0, 0, 0, 1]
}
function nodeMatrix(n: any): M {
  if (n.matrix) return n.matrix
  const [tx, ty, tz] = n.translation ?? [0, 0, 0]
  const [qx, qy, qz, qw] = n.rotation ?? [0, 0, 0, 1]
  const [sx, sy, sz] = n.scale ?? [1, 1, 1]
  const r = [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy + qz * qw), 2 * (qx * qz - qy * qw), 0, 2 * (qx * qy - qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qx * qw), 0, 2 * (qx * qz + qy * qw), 2 * (qy * qz - qx * qw), 1 - 2 * (qx * qx + qy * qy), 0, 0, 0, 0, 1]
  return mul(mul(T(tx, ty, tz), r), [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1])
}
// find the mesh node (walk the scene tree for world matrix)
let meshNode = -1, meshWorld = I()
function walk(i: number, parent: M) {
  const n = gltf.nodes[i]; const w = mul(parent, nodeMatrix(n))
  if (n.mesh !== undefined && meshNode < 0) { meshNode = i; meshWorld = w }
  for (const c of n.children ?? []) walk(c, w)
}
for (const r of gltf.scenes[gltf.scene ?? 0].nodes) walk(r, I())
const prim = gltf.meshes[gltf.nodes[meshNode].mesh].primitives[0]
const raw = accessor(prim.attributes.POSITION) as Float32Array
const idx = accessor(prim.indices)
const nv = raw.length / 3
const pos = new Float32Array(raw.length)
for (let i = 0; i < nv; i++) {
  const x = raw[i * 3], y = raw[i * 3 + 1], z = raw[i * 3 + 2], m = meshWorld
  pos[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12]
  pos[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
  pos[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
}
let minY = Infinity, maxY = -Infinity
for (let i = 0; i < nv; i++) { minY = Math.min(minY, pos[i * 3 + 1]); maxY = Math.max(maxY, pos[i * 3 + 1]) }
const scale = 1.85 / (maxY - minY), footY = -minY * scale
const skin = computeSkin(pos)
writeFileSync(`${outDir}/indices.bin`, Buffer.from(new Uint32Array(idx).buffer))

// --- deform one pose (mirrors samurai.ts: bones + holder + twist group) ---
function deform(pose: any, twistM: M): Float32Array {
  const D: M[] = []
  const W: M[] = []
  for (let b = 0; b < BONE_COUNT; b++) {
    const j = JOINTS[b]
    let local: M
    if (j.parent < 0) local = T(j.pos[0], j.pos[1] - pose.dip, j.pos[2])
    else {
      const pp = JOINTS[j.parent].pos
      const rz = b === ARM_P ? pose.armPZ : 0
      local = mul(T(j.pos[0] - pp[0], j.pos[1] - pp[1], j.pos[2] - pp[2]), euler(b === HIPS ? 0 : pose.rot[b], 0, rz))
    }
    W[b] = j.parent < 0 ? local : mul(W[j.parent], local)
    D[b] = mul(W[b], T(-j.pos[0], -j.pos[1], -j.pos[2]))
  }
  const outer = mul(twistM, mul(T(0, footY, 0), S(scale)))
  const out = new Float32Array(nv * 3)
  for (let i = 0; i < nv; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
    let ox = 0, oy = 0, oz = 0
    for (let k = 0; k < 4; k++) {
      const w = skin.weights[i * 4 + k]; if (!w) continue
      const m = D[skin.indices[i * 4 + k]]
      ox += w * (m[0] * x + m[4] * y + m[8] * z + m[12])
      oy += w * (m[1] * x + m[5] * y + m[9] * z + m[13])
      oz += w * (m[2] * x + m[6] * y + m[10] * z + m[14])
    }
    out[i * 3] = outer[0] * ox + outer[4] * oy + outer[8] * oz + outer[12]
    out[i * 3 + 1] = outer[1] * ox + outer[5] * oy + outer[9] * oz + outer[13]
    out[i * 3 + 2] = outer[2] * ox + outer[6] * oy + outer[10] * oz + outer[14]
  }
  return out
}

const poses: { name: string; build: () => { pose: any; twist: M } }[] = []
const body = makeStrikeBody()
function std(name: string, phase: number, stride: number, motion: any = null) {
  poses.push({ name, build: () => {
    const p = makePose(); walkPose(phase, stride, 0, p)
    const m = { ...makeMotion(), ...(motion ?? {}) }
    applyMotion(m, p, body)
    // twist group as samurai.ts rig branch: rotation.x = stride*0.08, y = twist+spin, x += lean
    const tw = mul(T(0, Math.abs(Math.sin(body.lean)) * 0.18, 0), euler(stride * 0.08 + body.lean + 0.45 * (m.dash ?? 0), body.twist + body.spin, 0))
    return { pose: p, twist: tw }
  } })
}
std('rest', 0, 0)
std('run', Math.PI / 2, 1)
std('jump-rise', Math.PI / 2, 1, { tuck: 1 })
std('jump-fall', Math.PI / 2, 1, { tuck: 0.25 })
std('land-heavy', 0, 0, { land: 1 })
std('air-dash', 0, 0, { dash: 1 })
std('block', 0, 0, { guard: 1 })
for (const kind of Object.keys(STRIKE_SHAPES)) {
  std(`${kind}-windup`, 0, 0, { strike: kind, strike01: 0.3, strikeImpact: 0.45 })
  std(`${kind}-impact`, 0, 0, { strike: kind, strike01: 0.47, strikeImpact: 0.45 })
  std(`${kind}-follow`, 0, 0, { strike: kind, strike01: 0.62, strikeImpact: 0.45 })
}
// ground roll a quarter and half way through (forward), tucked
for (const [n, ang] of [['roll-90', Math.PI / 2], ['roll-180', Math.PI]] as const) {
  poses.push({ name: n, build: () => {
    const p = makePose(); walkPose(0, 0, 0, p); applyMotion({ ...makeMotion(), tuck: 1 }, p, body)
    const o = { axisX: 0, axisZ: 0, x: 0, y: 0, z: 0 }
    rollOffset(0, 1, ang, 0.72, o)
    return { pose: p, twist: mul(T(o.x, o.y, o.z), axisAngle(o.axisX, 0, o.axisZ, ang)) }
  } })
}
const names: string[] = []
for (const p of poses) {
  const { pose, twist } = p.build()
  writeFileSync(`${outDir}/${p.name}.bin`, Buffer.from(deform(pose, twist).buffer))
  names.push(p.name)
}
writeFileSync(`${outDir}/poses.json`, JSON.stringify({ names, nv, joints: JOINTS, scale, footY }))
console.log(`vertices ${nv}, triangles ${idx.length / 3}, poses ${names.length}`)

// The fighters' bodies, held against people: how long their limbs are and how far their joints go. First every exported
// body, then every clip, then what the graph makes of them (blends, layers, planted feet) in a run of everything at once.
// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/anatomy.test.ts   (VERBOSE=1: the numbers)
import assert from 'node:assert/strict'
import { samplePose, toPoseClip } from './motion-clip.ts'
import { readMotion } from './motion-glb.ts'
import { makeGraph } from './motion-graph.ts'
import { buildLibrary } from './motion-library.ts'
import { mergeManifests, parseManifest } from './motion-manifest.ts'
import { makeJoints, makePose, placeJoints, type Joints, type Pose } from './motion-pose.ts'
import { BONE, restPoint, type RigRest } from './motion-rig.ts'
import type { MotionInput } from './motion-types.ts'

interface Fs { readFileSync(p: string): Uint8Array; readdirSync(p: string): string[]; existsSync(p: string): boolean }
const node = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs; env: Record<string, string | undefined>; exit(code: number): never } }).process
const fs = node.getBuiltinModule('node:fs')
const say = (...a: unknown[]): void => void (node.env.VERBOSE && console.log(...a))
const FORGE = new URL('../../public/models/forge', import.meta.url).pathname
if (!fs.existsSync(`${FORGE}/fighters`)) {
  console.log('anatomy: no exported fighters')
  node.exit(0)
}
const open = (p: string) => {
  const b = fs.readFileSync(p)
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
type V = [number, number, number]
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

// ---- how the bodies are built: each length as a share of the height, beside what is measured on people ----
const PEOPLE: Record<string, readonly [number, number]> = {
  shoulders: [0.2, 0.26], // joint to joint
  clavicle: [0.08, 0.13],
  upperArm: [0.135, 0.19],
  forearm: [0.13, 0.165],
  hips: [0.09, 0.14], // joint to joint
  thigh: [0.22, 0.265],
  shin: [0.23, 0.265],
  shoulderHeight: [0.79, 0.84],
  hipHeight: [0.5, 0.565],
  kneeHeight: [0.27, 0.32],
  span: [0.98, 1.08], // fingertip to fingertip
}
const bodies = fs.readdirSync(`${FORGE}/fighters`).filter((n) => n.endsWith('.glb'))
assert.ok(bodies.length >= 5, 'every element has a fighter')
for (const name of bodies) {
  const { rest, scale } = open(`${FORGE}/fighters/${name}`)
  assert.ok(rest, `${name} has the skeleton`)
  const at = (b: number): V => restPoint(rest!, b)
  const far = (a: number, b: number): number => Math.hypot(...sub(at(a), at(b)))
  // (the skull reaches an eighth of the height past the bone that carries it: bending-body.ts)
  const tall = (at(BONE.head)[1] - Math.min(at(BONE.ballL)[1], at(BONE.ballR)[1])) * 1.13
  const arm = far(BONE.armL, BONE.foreL) + far(BONE.foreL, BONE.handL)
  const shares: Record<string, number> = {
    shoulders: far(BONE.armL, BONE.armR),
    clavicle: far(BONE.clavL, BONE.armL),
    upperArm: far(BONE.armL, BONE.foreL),
    forearm: far(BONE.foreL, BONE.handL),
    hips: far(BONE.thighL, BONE.thighR),
    thigh: far(BONE.thighL, BONE.calfL),
    shin: far(BONE.calfL, BONE.footL),
    shoulderHeight: at(BONE.armL)[1],
    hipHeight: at(BONE.thighL)[1],
    kneeHeight: at(BONE.calfL)[1],
    span: far(BONE.armL, BONE.armR) + 2 * (arm + 0.108 * tall),
  }
  for (const k of Object.keys(shares)) shares[k] /= tall
  say(name, `${tall.toFixed(2)} (x${scale})`, Object.entries(shares).map(([k, v]) => `${k} ${v.toFixed(3)}`).join('  '))
  for (const [k, [lo, hi]] of Object.entries(PEOPLE)) assert.ok(shares[k] >= lo && shares[k] <= hi, `${name}: ${k} is ${shares[k].toFixed(3)} of the height, people have ${lo} to ${hi}`)
  for (const [l, r] of [[BONE.armL, BONE.armR], [BONE.foreL, BONE.foreR], [BONE.handL, BONE.handR], [BONE.thighL, BONE.thighR], [BONE.calfL, BONE.calfR], [BONE.footL, BONE.footR]]) {
    const a = at(l)
    const b = at(r)
    assert.ok(Math.hypot(a[0] + b[0], a[1] - b[1], a[2] - b[2]) < 0.012 * tall, `${name}: both sides alike`)
  }
}

// ---- how far elbows and knees go ----
const files = fs.readdirSync(`${FORGE}/packs`).filter((n) => n.endsWith('.glb')).map((n) => open(`${FORGE}/packs/${n}`))
// (what a person's do by themselves is about 145 and 150; a hand or the ground can push them a little further)
const HINGES = [
  { name: 'left elbow', a: BONE.armL, b: BONE.foreL, c: BONE.handL, most: 150 },
  { name: 'right elbow', a: BONE.armR, b: BONE.foreR, c: BONE.handR, most: 150 },
  { name: 'left knee', a: BONE.thighL, b: BONE.calfL, c: BONE.footL, most: 153 },
  { name: 'right knee', a: BONE.thighR, b: BONE.calfR, c: BONE.footR, most: 153 },
]
const turn = (q: Float32Array, i: number, v: V, back = false): V => {
  const s = back ? -1 : 1
  const u: V = [q[i * 4] * s, q[i * 4 + 1] * s, q[i * 4 + 2] * s]
  const t = cross(u, v).map((x) => 2 * x) as V
  const w = cross(u, t)
  const k = q[i * 4 + 3]
  return [v[0] + k * t[0] + w[0], v[1] + k * t[1] + w[1], v[2] + k * t[2] + w[2]]
}
const spot = (j: Joints, b: number): V => [j.pos[b * 3], j.pos[b * 3 + 1], j.pos[b * 3 + 2]]
const pose = makePose()
const joints = makeJoints()
const limbs = (j: Joints, h: (typeof HINGES)[number]): [V, V] => [unit(sub(spot(j, h.b), spot(j, h.a))), unit(sub(spot(j, h.c), spot(j, h.b)))]
// the axis each one bends about, in the bone above it: the way it bends over all the clips
const axis = HINGES.map((): V => [0, 0, 0])
const each = (f: (j: Joints, what: string) => void): void => {
  for (const file of files)
    for (const src of file.clips) {
      const clip = toPoseClip(src, { rest: file.rest!, scale: file.scale })
      for (let t = 0; t < clip.duration; t += 1 / 15) f(placeJoints(joints, samplePose(pose, clip, t), file.rest!), `${src.name} at ${t.toFixed(2)} s`)
    }
}
each((j) => HINGES.forEach((h, i) => {
  const [u, v] = limbs(j, h)
  const x = turn(j.turn, h.a, cross(u, v), true)
  for (let k = 0; k < 3; k++) axis[i][k] += x[k]
}))
axis.forEach((a, i) => (axis[i] = unit(a)))
const bends = (j: Joints, h: (typeof HINGES)[number], i: number): number => {
  const [u, v] = limbs(j, h)
  return (Math.atan2(dot(cross(u, v), turn(j.turn, h.a, axis[i])), dot(u, v)) * 180) / Math.PI
}
const range = HINGES.map(() => [999, -999, ''] as [number, number, string])
const measure = (j: Joints, what: string): void => HINGES.forEach((h, i) => {
  const d = bends(j, h, i)
  if (d < range[i][0]) range[i][2] = what
  range[i][0] = Math.min(range[i][0], d)
  range[i][1] = Math.max(range[i][1], d)
})
const judge = (where: string): void => HINGES.forEach((h, i) => {
  say(where, h.name, `${range[i][0].toFixed(0)} to ${range[i][1].toFixed(0)} degrees`, range[i][2])
  // (a stretched one may give a few degrees the other way, as people's do)
  assert.ok(range[i][0] > -8, `${where}: the ${h.name} bends the wrong way, ${range[i][0].toFixed(0)} degrees (${range[i][2]})`)
  assert.ok(range[i][1] < h.most, `${where}: the ${h.name} folds further than it can, ${range[i][1].toFixed(0)} degrees`)
  range[i] = [999, -999, '']
})
each(measure)
judge('clips')

// ---- and in motion: everything over everything, in quick succession ----
const manifest = mergeManifests([parseManifest(JSON.parse(new TextDecoder().decode(fs.readFileSync(`${FORGE}/animation-manifest.json`))))])
const own = open(new URL('../../public/models/rigged/captain_anims.glb', import.meta.url).pathname)
const rest: RigRest = own.rest!
const lib = buildLibrary(rest, [
  ...files.map((f) => ({ from: 'pack' as const, rest: f.rest!, scale: f.scale, clips: f.clips })),
  { from: 'game' as const, rest, scale: own.scale, clips: own.clips },
], manifest)
for (const bend of ['stone', 'water', 'fire', 'air'] as const) {
  const g = makeGraph(lib, { seed: 3 })
  const place = { x: 0, y: 0, z: 0, yaw: 0, ground: () => 0 }
  const input: MotionInput = { vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false, grounded: true, y: 0, vy: 0, bend, ready: 1, guard: false, lookYaw: 0, lookPitch: 0, move: null }
  let n = 7
  const chance = (): number => (n = (n * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 60 * 25; i++) {
    if (i % 40 === 0) {
      const a = chance() * Math.PI * 2
      const go = chance() < 0.3 ? 0 : 1
      input.wishX = Math.sin(a) * go
      input.wishZ = Math.cos(a) * go
      input.sprint = chance() < 0.4
      input.guard = chance() < 0.25
      input.lookYaw = chance() * 2 - 1
      const r = chance()
      if (r < 0.25) g.event({ kind: 'hit', side: r < 0.12 ? 'front' : 'left', strength: chance() })
      else if (r < 0.35) g.event({ kind: 'blocked', side: 'front', strength: 1 })
      else if (r < 0.45) g.event({ kind: 'land', fall: 9 * chance() })
      else if (r < 0.5) g.event({ kind: 'knockback' })
    }
    const pace = input.sprint ? 7 : 5
    input.vx += (input.wishX * pace - input.vx) * 0.12
    input.vz += (input.wishZ * pace - input.vz) * 0.12
    place.x += (input.vx * Math.cos(place.yaw) + input.vz * Math.sin(place.yaw)) / 60
    place.z += (input.vz * Math.cos(place.yaw) - input.vx * Math.sin(place.yaw)) / 60
    g.update(1 / 60, input, place)
    measure(placeJoints(joints, g.pose as Pose, rest), `${g.state} at ${(i / 60).toFixed(2)} s`)
  }
  judge(`${bend} in motion`)
}
console.log(`anatomy: ok (${bodies.length} bodies)`)

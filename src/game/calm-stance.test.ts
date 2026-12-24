// calm-stance.ts, and who doubles over to catch their breath (motion-graph.ts `GRAPH.tired`), on the exported clips.
import assert from 'node:assert/strict'
import { CALM_CLIP } from './calm-stance.ts'
import { framePose } from './motion-clip.ts'
import { readMotion } from './motion-glb.ts'
import { makeGraph } from './motion-graph.ts'
import { buildLibrary } from './motion-library.ts'
import { mergeManifests, parseManifest } from './motion-manifest.ts'
import { makeJoints, makePose, placeJoints, restPose, type Pose } from './motion-pose.ts'
import { BONE } from './motion-rig.ts'
import type { MotionInput, MotionPlace } from './motion-types.ts'

interface Fs { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] }
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs')
const forge = new URL('../../public/models/forge/', import.meta.url)
const read = (p: URL) => {
  const b = fs.readFileSync(p)
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
const own = read(new URL('../../public/models/rigged/captain_anims.glb', import.meta.url))
const packs = fs.readdirSync(new URL('packs/', forge)).filter((n) => n.endsWith('.glb')).map((n) => read(new URL(`packs/${n}`, forge)))
const told = mergeManifests([parseManifest(JSON.parse(new TextDecoder().decode(fs.readFileSync(new URL('animation-manifest.json', forge)))))])
const lib = buildLibrary(own.rest!, [
  ...packs.map((f) => ({ from: 'pack' as const, rest: f.rest!, scale: f.scale, clips: f.clips })),
  { from: 'game' as const, rest: own.rest!, scale: own.scale, clips: own.clips },
], told)
const { rest } = lib
const DEG = 180 / Math.PI
const j = makeJoints()
const way = (a: number, b: number): number[] => [0, 1, 2].map((k) => j.pos[b * 3 + k] - j.pos[a * 3 + k])
const pitch = (p: Pose): number => {
  placeJoints(j, p, rest)
  const t = way(BONE.pelvis, BONE.neck)
  return Math.atan2(t[2], t[1]) * DEG
}
/** the trunk's lean against the skeleton standing straight (degrees, + = forward) */
const straight = pitch(restPose(makePose(), rest))
const lean = (p: Pose): number => pitch(p) - straight

// ---- the stance: tall, arms hanging beside the body
{
  const { clip } = lib.named(CALM_CLIP)!
  const p = makePose()
  for (let i = 0; i < clip.frames; i++) {
    assert.ok(Math.abs(lean(framePose(p, clip, i))) < 1.5, 'tall')
    for (const [a, f, h, s] of [[BONE.armL, BONE.foreL, BONE.handL, 1], [BONE.armR, BONE.foreR, BONE.handR, -1]]) {
      const u = way(a, f)
      const v = way(f, h)
      const bend = Math.acos((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v))) * DEG
      const swing = Math.atan2(u[2], -u[1]) * DEG
      const out = Math.atan2(u[0] * s, -u[1]) * DEG
      assert.ok(bend > 15 && bend < 35 && Math.abs(swing) < 7 && out > 5 && out < 13, `arm: bent ${bend}, ahead ${swing}, out ${out}`)
    }
  }
}

// ---- resting is not being spent
const place: MotionPlace = { x: 0, y: 0, z: 0, yaw: 0, ground: () => 0 }
/** The furthest a body leans over `seconds` of standing, after `sprint` seconds of sprinting. */
function stand(sprint: number, seconds: number, more: Partial<MotionInput>): number {
  const g = makeGraph(lib, { seed: 3 })
  const input: MotionInput = { vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false, grounded: true, y: 0, vy: 0, bend: 'earth', ready: 0, guard: false, lookYaw: 0, lookPitch: 0, move: null, ...more }
  const at = { ...place }
  const run = (s: number, v: number): number => {
    let most = -90
    Object.assign(input, { vz: v, wishZ: v ? 1 : 0, sprint: v > 0 })
    for (let t = 0; t < s; t += 1 / 60) {
      at.z += v / 60
      g.update(1 / 60, input, at)
      most = Math.max(most, lean(g.pose))
    }
    return most
  }
  run(sprint, 7)
  run(0.6, 0)
  return run(seconds, 0)
}
const calm = stand(4, 9, { calm: true })
assert.ok(calm < 4, `at home nobody doubles over after a run: ${calm}`)
const rested = stand(0, 9, {})
assert.ok(rested < 20, `standing quietly is no reason to either: ${rested}`)
const spent = stand(30, 4, {})
assert.ok(spent > 35, `a long sprint still is: ${spent}`)
console.log('calm-stance: all good')

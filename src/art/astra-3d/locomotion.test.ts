import assert from 'node:assert/strict'
import { easeArms } from '../../game/arm-bend.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { makeGraph } from '../../game/motion-graph.ts'
import { buildLibrary } from '../../game/motion-library.ts'
import { mergeManifests, parseManifest } from '../../game/motion-manifest.ts'
import { makeJoints, makePose, placeJoints } from '../../game/motion-pose.ts'
import { BONE, boneIndex } from '../../game/motion-rig.ts'
import type { MotionInput, MotionPlace } from '../../game/motion-types.ts'

interface Fs { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] }
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs')
const forge = new URL('../../../public/models/forge/', import.meta.url)
const read = (p: URL) => {
  const b = fs.readFileSync(p)
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
const own = read(new URL('../../../public/models/rigged/captain_anims.glb', import.meta.url))
const packs = fs.readdirSync(new URL('packs/', forge)).filter((n) => n.endsWith('.glb')).map((n) => read(new URL(`packs/${n}`, forge)))
const told = mergeManifests([parseManifest(JSON.parse(new TextDecoder().decode(fs.readFileSync(new URL('animation-manifest.json', forge)))))])

for (const name of ['stone', 'earth', 'fire', 'air', 'water'] as const) {
  const rest = read(new URL(`fighters/${name}.glb`, forge)).rest!
  const lib = buildLibrary(rest, [
    ...packs.map(f => ({ from: 'pack' as const, rest: f.rest!, scale: f.scale, clips: f.clips })),
    { from: 'game', rest: own.rest!, scale: own.scale, clips: own.clips },
  ], told)
  const graph = makeGraph(lib, { seed: 3 })
  const input: MotionInput = {
    vx: 0, vz: 0, wishX: 0, wishZ: 0, sprint: false, grounded: true, y: 0, vy: 0,
    bend: name === 'stone' ? 'earth' : name, ready: 0, guard: false, lookYaw: 0, lookPitch: 0, move: null, calm: true,
  }
  const place: MotionPlace = { x: 0, y: 0, z: 0, yaw: 0, ground: () => 0 }
  const j = makeJoints()
  const p = makePose()
  const delta = (a: number, b: number, axis = 0) => (j.pos[b * 3 + axis] - j.pos[a * 3 + axis]) / rest.leg
  for (const [v, clip] of [[0, 'Idle_Calm'], [1.3, 'Walk_Forward'], [3.9, 'Jog_Forward'], [5.15, 'Sprint_Loop'], [0, 'Idle_Calm']] as const) {
    let opposition = 0
    for (let i = 0; i < 130; i++) {
      input.vz = v
      input.wishZ = v ? 1 : 0
      place.z += v / 60
      graph.update(1 / 60, input, place)
      p.rot.set(graph.pose.rot)
      easeArms(p.rot, rest, graph.loose)
      placeJoints(j, p, rest)
      const msg = `${name} at ${v} frame ${i}`
      const pitch = Math.atan2(delta(BONE.pelvis, BONE.neck, 2), delta(BONE.pelvis, BONE.neck, 1))
      const target = !v ? 0 : v < 3 ? 0.045 : v < 5 ? 0.13 : 0.37
      assert.ok(i < 30 ? Math.abs(pitch) < 0.44 : Math.abs(pitch - target) < 0.055, msg + ' trunk pitch ' + pitch)
      for (const [a, f, h, s] of [[BONE.armL, BONE.foreL, BONE.handL, 1], [BONE.armR, BONE.foreR, BONE.handR, -1]]) {
        assert.ok(s * delta(BONE.spine3, a) > 0.17, msg + ' shoulder')
        assert.ok(s * delta(BONE.spine3, f) > 0.275, msg + ' elbow')
        assert.ok(s * delta(BONE.spine3, h) > 0.29 && s * delta(BONE.pelvis, h) > 0.29, msg + ' wrist')
        if (v && i > 30) {
          const finger = boneIndex(s === 1 ? 'middle_03_l' : 'middle_03_r')
          const calf = s === 1 ? BONE.calfL : BONE.calfR
          const foot = s === 1 ? BONE.footL : BONE.footR
          assert.ok(s * delta(BONE.spine3, f) > 0.32 && s * delta(BONE.pelvis, h) > 0.34, msg + ' moving sleeve')
          assert.ok(s * delta(BONE.pelvis, finger) > 0.28, msg + ' fingers clear the robe')
          assert.ok(delta(foot, calf, 1) > 0.26 && delta(foot, BONE.pelvis, 1) > 0.60, msg + ' heel below the rear hem')
        }
        if (!v && i > 60) {
          assert.ok(s * delta(BONE.pelvis, h) > 0.321, msg + ' sash clearance')
          const bend = Math.atan2(delta(f, h, 2), -delta(f, h, 1)) - Math.atan2(delta(a, f, 2), -delta(a, f, 1))
          assert.ok(bend > 0.22 && bend < 0.55, msg + ' relaxed elbow')
        }
      }
      if (i > 30) opposition += delta(BONE.handR, BONE.handL, 2) * delta(BONE.calfL, BONE.calfR, 2)
    }
    assert.equal(graph.shown.clip?.clip.name, clip)
    if (v) assert.ok(opposition > 0, name + ' opposite knee leads the arm')
  }
}
console.log('City locomotion passed on all five exported rigs')

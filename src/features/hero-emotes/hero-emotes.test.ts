// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-emotes/hero-emotes.test.ts
// The emotes on the skeleton the game's clips were made for, the clock that brings them on and takes them off, the wheel's
// geometry, and the plugin on a stand-in hero. The drawn robe, and the page, are lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { easeArms } from '../../game/arm-bend.ts'
import { CALM_CLIP } from '../../game/calm-stance.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { samplePose } from '../../game/motion-clip.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { buildLibrary } from '../../game/motion-library.ts'
import { copyPose, makeJoints, makePose, mixPose, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, CLOTH_START, FINGER_START, boneIndex } from '../../game/motion-rig.ts'
import type { FeatureContext } from '../types.ts'
import { ALL_EMOTES, emotesOf, fingersOf, poseEmote, type Emote } from './emotes.ts'
import { EMOTE, EmoteClock, Performer, type Actor } from './performer.ts'
import plugin, { createHeroEmotes, walksInCity } from './register.ts'
import { RING, angleOf, pickAt } from './wheel.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a.toFixed(3)} and ${b.toFixed(3)}`)

// ---- five on every wheel, the last the faction's own, all by names of our own
assert.deepEqual(FACTION_IDS.map((f) => emotesOf(f).length), [5, 5, 5, 5])
assert.equal(new Set(FACTION_IDS.map((f) => emotesOf(f)[4].id)).size, 4)
assert.equal(new Set(ALL_EMOTES.map((e) => e.id)).size, 8)
for (const e of ALL_EMOTES) assert.ok(e.label.length <= 12, e.label)

// ---- the wheel: every place is picked by a slide toward it, none lies on another or on the middle, and it fits a phone
for (let i = 0; i < 5; i++) {
  const a = angleOf(i, 5)
  assert.equal(pickAt(Math.cos(a) * 60, Math.sin(a) * 60, 5), i)
  for (const off of [-0.6, 0.6]) assert.equal(pickAt(Math.cos(a + off) * 60, Math.sin(a + off) * 60, 5), i)
}
assert.equal(pickAt(10, 10, 5), -1)
assert.equal(pickAt(99, 0, 0), -1)
assert.ok(2 * RING.radius * Math.sin(Math.PI / 5) > RING.size + 8 && RING.radius - RING.size / 2 > 24 + 4)
assert.ok(2 * RING.radius + RING.size < 390 - 40)

// ---- the clock
{
  const [bow, , sit] = emotesOf('stone')
  const run = (c: EmoteClock, seconds: number, walking = false): number => {
    let jump = 0
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) {
      const was = c.weight
      c.step(1 / 60, walking)
      jump = Math.max(jump, Math.abs(c.weight - was))
    }
    return jump
  }
  const c = new EmoteClock()
  c.play(bow)
  assert.ok(run(c, bow.seconds / 2) < 0.13 && c.weight === 1)
  assert.ok(run(c, bow.seconds) < 0.13 && !c.active && c.weight === 0, 'it ends by itself')
  c.play(sit)
  run(c, 60)
  assert.ok(c.playing === sit && c.weight === 1, 'whoever sits stays')
  c.play(sit)
  assert.equal(c.playing, null, 'asked for again, they get up')
  run(c, sit.seconds / 2)
  assert.ok(c.t < sit.seconds * 0.6 && c.weight === 1, 'the way they went down')
  run(c, sit.seconds)
  assert.ok(!c.active)
  c.play(sit)
  run(c, 3)
  c.play(bow)
  assert.equal(c.playing, bow)
  assert.equal(c.emote, sit, 'up first')
  run(c, sit.seconds + 0.5)
  assert.equal(c.emote, bow)
  assert.ok(run(c, EMOTE.cut + 0.02, true) < 0.13 && !c.active, 'a step takes it off, quickly and without a jerk')
  c.play(sit)
  run(c, 3)
  c.play(bow)
  run(c, EMOTE.cut + 0.02, true)
  assert.ok(!c.active && c.playing === null, 'and whatever was to follow')
  for (const dt of [0, -1, NaN]) c.step(dt)
}

// ---- the poses, as they go onto the bones
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array } } }).process.getBuiltinModule('node:fs')
const bytes = fs.readFileSync(new URL('../../../public/models/rigged/captain_anims.glb', import.meta.url))
const file = readMotion(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
const lib = buildLibrary(file.rest!, [{ from: 'game', rest: file.rest!, scale: file.scale, clips: file.clips }])
const { rest } = lib
const calm = samplePose(makePose(), lib.named(CALM_CLIP)!.clip, 0)
const j = makeJoints()
const at = (b: number): THREE.Vector3 => new THREE.Vector3().fromArray(j.pos, b * 3)
const bent = (a: number, b: number, c: number): number => at(b).sub(at(a)).angleTo(at(c).sub(at(b))) * 180 / Math.PI
/** The nearest two stretches of bone come to each other. */
const apart = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): number => {
  let best = Infinity
  const [p, q] = [new THREE.Vector3(), new THREE.Vector3()]
  const line = new THREE.Line3(c, d)
  for (let i = 0; i <= 12; i++) best = Math.min(best, line.closestPointToPoint(p.lerpVectors(a, b, i / 12), true, q).distanceTo(p))
  return best
}
const ARMS = [[BONE.armL, BONE.foreL, BONE.handL], [BONE.armR, BONE.foreR, BONE.handR]] as const
/** Forearm and hand against trunk, head, thighs and the other arm. `most`: what is left between their skins at the least. */
function clear(what: string): void {
  const trunk: readonly [number, number, number][] = [[BONE.pelvis, BONE.spine2, 0.13], [BONE.spine2, BONE.spine3, 0.125], [BONE.spine3, BONE.neck, 0.1], [BONE.neck, BONE.head, 0.07], [BONE.thighL, BONE.calfL, 0.07], [BONE.thighR, BONE.calfR, 0.07]]
  for (const [s, [, fore, hand]] of ARMS.entries()) {
    const tip = at(boneIndex(`middle_01_${s ? 'r' : 'l'}`))
    // (from a little below the elbow: the upper arm lies against the chest)
    const elbow = at(fore).lerp(at(hand), 0.25)
    for (const [a, b, r] of trunk) {
      const gap = Math.min(apart(elbow, at(hand), at(a), at(b)) - 0.035, apart(at(hand), tip, at(a), at(b)) - 0.025) - r
      assert.ok(gap > 0, `${what}: the ${s ? 'right' : 'left'} arm is clear of ${a}-${b} (${gap.toFixed(3)})`)
    }
  }
  const [l, r] = ARMS
  assert.ok(apart(at(l[1]), at(l[2]), at(r[1]), at(r[2])) > 0.07, `${what}: the forearms are clear of each other`)
}
for (const e of ALL_EMOTES) {
  const p = makePose()
  const shown = makePose()
  const was = makePose()
  const show = (q: Pose): void => {
    copyPose(shown, q)
    easeArms(shown.rot, rest)
    placeJoints(j, shown, rest)
  }
  show(calm)
  const stood = [at(BONE.footL), at(BONE.footR)]
  const end = e.seconds + (e.stay ? 6 : 0)
  for (let t = 0; t <= end; t += 1 / 60) {
    const w = Math.min(1, t / EMOTE.ease, e.stay ? 1 : (e.seconds - t) / EMOTE.ease)
    poseEmote(p, e, t, calm, rest)
    mixPose(p, calm, p, Math.max(0, w))
    show(p)
    const tag = `${e.id} at ${t.toFixed(2)} s`
    assert.ok(shown.rot.every(Number.isFinite) && shown.hips.every(Number.isFinite), tag)
    clear(tag)
    if (!e.sit) [BONE.footL, BONE.footR].forEach((b, s) => assert.ok(at(b).distanceTo(stood[s]) < 0.012, `${tag}: the boots stay where they stand (${at(b).distanceTo(stood[s]).toFixed(3)})`))
    else for (const b of [BONE.footL, BONE.footR, BONE.calfL, BONE.calfR, BONE.pelvis]) assert.ok(at(b).y > 0.045, `${tag}: nothing goes into the ground (${b}: ${at(b).y.toFixed(3)})`)
    for (const [a, b, c] of ARMS) assert.ok(bent(a, b, c) > 12 && bent(a, b, c) < 150, `${tag}: no elbow is locked or folded shut (${bent(a, b, c).toFixed(0)})`)
    if (t > 0) {
      let [most, which] = [0, 0]
      for (let i = 1; i < FINGER_START; i++) {
        const d = 2 * Math.acos(Math.min(1, Math.abs([0, 1, 2, 3].reduce((n, k) => n + p.rot[i * 4 + k] * was.rot[i * 4 + k], 0))))
        if (d > most) [most, which] = [d, i]
      }
      assert.ok(most < 0.36, `${tag}: it flows (${most.toFixed(2)} rad in a frame, bone ${which})`)
    }
    copyPose(was, p)
    // a wrist gives, it does not break
    for (const s of ['l', 'r'] as const) {
      const [f, h, m] = [boneIndex(`lowerarm_${s}`), boneIndex(`hand_${s}`), boneIndex(`middle_01_${s}`)]
      assert.ok(bent(f, h, m) < 82, `${tag}: the wrist (${bent(f, h, m).toFixed(0)})`)
    }
    // let go here, or in the middle of it: the way back is clear too
    if (Math.round(t * 60) % 12 === 0 && !e.sit) for (const k of [0.75, 0.5, 0.25]) {
      show(mixPose(makePose(), calm, p, k))
      clear(`${tag}, let go (${k})`)
    }
  }
  if (!e.stay) {
    // its last key is the calm stance's own arms: nothing jumps when the body is handed back
    poseEmote(p, e, e.seconds, calm, rest)
    show(p)
    const hands = [at(BONE.handL), at(BONE.handR)]
    show(calm)
    hands.forEach((h, s) => assert.ok(h.distanceTo(at(s ? BONE.handR : BONE.handL)) < 0.12, `${e.id}: ends at ease (${h.distanceTo(at(s ? BONE.handR : BONE.handL)).toFixed(3)})`))
  }
}
// what each is
{
  const [bow, salute, sit, flex] = emotesOf('flame')
  const pose = (e: Emote, t: number): void => {
    const p = poseEmote(makePose(), e, t, calm, rest)
    easeArms(p.rot, rest)
    placeJoints(j, p, rest)
  }
  pose(bow, 1.3)
  const back = at(BONE.neck).sub(at(BONE.pelvis))
  near(Math.atan2(back.z, back.y) * 180 / Math.PI, 38, 9, 'a bow from the hips')
  pose(salute, 1.4)
  // the first knuckles of the fist (they lead once it is closed) are in the hollow of the hand
  const palm = at(boneIndex('middle_01_l')).lerp(at(BONE.handL), 0.35)
  assert.ok(at(boneIndex('middle_01_r')).distanceTo(palm) < 0.065, `fist in palm (${at(boneIndex('middle_01_r')).distanceTo(palm).toFixed(3)})`)
  pose(sit, 4)
  assert.ok(at(BONE.pelvis).y < 0.36 && at(BONE.head).y < 1.0, 'seated')
  pose(flex, 1.7)
  assert.ok(at(BONE.handL).y > at(BONE.neck).y && at(BONE.handL).x > 0.35 && at(BONE.handR).x < -0.35)
}
// fists: every fingertip comes back toward the palm, and the flat hand is the hand as it was made
{
  const { flat, fist } = fingersOf(rest)
  assert.equal(fingersOf(rest).fist, fist, 'measured once')
  const p = copyPose(makePose(), calm)
  const tips = (r: Float32Array): number[] => {
    p.rot.set(r, FINGER_START * 4)
    placeJoints(j, p, rest)
    return ['l', 'r'].flatMap((s) => ['index', 'middle', 'ring', 'pinky'].map((f) => at(boneIndex(`${f}_03_${s}`)).distanceTo(at(boneIndex(`hand_${s}`)))))
  }
  assert.equal(flat.length, (CLOTH_START - FINGER_START) * 4)
  const open = tips(flat)
  tips(fist).forEach((d, i) => assert.ok(d < open[i] - 0.03, `finger ${i}: ${open[i].toFixed(3)} to ${d.toFixed(3)}`))
}

// ---- on a hero: turned to the camera, laid over the pose, and all put back
const written: Pose[] = []
const body = { rest, graph: { pose: calm }, write: (p: Pose) => void written.push(copyPose(makePose(), p)) } as unknown as MotionBody
let own = 0
const actor = (): Actor => ({
  root: new THREE.Group(), captain: { root: new THREE.Group() }, state: { speed: 0, turnRate: 0, lookYaw: 0, height: 0 },
  stance: { update: () => (own++, false) },
})
{
  const hero = actor()
  const before = hero.stance.update
  const p = new Performer(hero)
  const [bow] = emotesOf('gale')
  const frame = (speed = 0): boolean => {
    // (as the city does each frame)
    hero.root.rotation.y = 0.5
    Object.assign(hero.state, { speed, turnRate: 0, lookYaw: 0 })
    p.before(1 / 60)
    return hero.stance.update(1 / 60, body, false)
  }
  assert.equal(frame(), false, 'nothing asked for, nothing touched')
  assert.equal(hero.root.rotation.y, 0.5)
  assert.equal(written.length, 0)
  p.play(bow)
  assert.equal(p.playing, bow)
  let waited = 0
  while (!p.clock.active && waited < 90) {
    frame()
    waited++
  }
  assert.ok(waited / 60 < EMOTE.wait + 0.05)
  for (let i = 0; i < 40; i++) frame()
  near(Math.cos(hero.root.rotation.y - 0.5), -Math.cos(EMOTE.off), 0.01, 'they face whoever looks, a little to one side')
  assert.ok(written.length > 30)
  for (let i = 0; i < 60; i++) frame(3)
  assert.ok(!p.playing && !p.clock.active)
  assert.equal(hero.root.rotation.y, 0.5, 'walking, the walk has them')
  p.play(bow)
  assert.equal(p.playing, null, 'and nobody bows at a run')
  // kneeling, the soles look up: the step that stands a body on them is told so, and only for as long as it asks
  const sit = emotesOf('gale')[2]
  frame()
  p.play(sit)
  for (let i = 0; i < 120; i++) {
    frame()
    if (p.clock.weight > 0) assert.ok(hero.state.height > 0.001)
    p.after()
    assert.equal(hero.state.height, 0)
  }
  frame(3)
  for (let i = 0; i < 60; i++) frame(3)
  p.after()
  // a pose that cannot be had: said once, and the hero stands as they stood
  const warn = console.warn
  let warned = 0
  console.warn = () => void warned++
  frame()
  p.play(bow)
  for (let i = 0; i < 60; i++) {
    frame()
    if (p.clock.active) hero.stance.update(1 / 60, {} as MotionBody, false)
  }
  console.warn = warn
  assert.equal(warned, 1)
  p.dispose()
  hero.stance.update(1 / 60, body, false)
  assert.ok(own > 100, 'the stance underneath was asked every time')
  assert.equal(hero.stance.update, before)
}

// ---- the plugin: the city's hero only, and the class as it was afterwards
{
  assert.equal(plugin.id, 'hero-emotes')
  const page = globalThis as unknown as { addEventListener: unknown; removeEventListener: unknown }
  const keys: string[] = []
  page.addEventListener = (t: string) => void keys.push(`+${t}`)
  page.removeEventListener = (t: string) => void keys.push(`-${t}`)
  const { update, dispose } = BaseHero.prototype
  let posed = 0
  BaseHero.prototype.update = () => void posed++
  BaseHero.prototype.dispose = function (this: BaseHero) { this.root.removeFromParent() }
  const [u, d] = [BaseHero.prototype.update, BaseHero.prototype.dispose]
  const hero = (name: string): BaseHero => {
    const h = Object.assign(Object.create(BaseHero.prototype) as object, actor()) as unknown as BaseHero
    new THREE.Scene().add(h.root, Object.assign(new THREE.Group(), { name }))
    return h
  }
  const ctx = { mode: 'city' } as FeatureContext
  const f = createHeroEmotes()
  const off = f.mount!(ctx) as () => void
  const studio = hero('room')
  assert.equal(walksInCity(studio), false)
  studio.update(0.016)
  assert.equal(f.stage, null, 'the Wardrobe has a hero of its own')
  const walker = hero('outpost')
  walker.update(0.016)
  assert.equal(f.stage?.performer.hero, walker)
  assert.equal(posed, 2)
  walker.dispose()
  assert.equal(f.stage, null)
  const next = hero('city')
  next.update(0.016)
  off()
  assert.equal(f.stage, null)
  assert.ok(BaseHero.prototype.update === u && BaseHero.prototype.dispose === d)
  assert.deepEqual(keys, ['+keydown', '-keydown'])
  Object.assign(BaseHero.prototype, { update, dispose })
}

console.log('hero-emotes: ok')

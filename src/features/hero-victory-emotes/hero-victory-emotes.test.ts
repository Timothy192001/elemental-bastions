// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-victory-emotes/hero-victory-emotes.test.ts
// The figures on the game's own clips, from every way a fight can end: boots that stay, knees and hands on the ground, arms
// clear of the body, no jump from one picture to the next; the camera; when it begins; and that all of it is taken back.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, toElement } from '../../bases/core/index.ts'
import { CityStand } from '../../bases/integration/city-defense/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import { StancePlayer, type FightClock } from '../../character/stances/index.ts'
import { CaptainAnimator } from '../../game/captain.ts'
import { samplePose } from '../../game/motion-clip.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { buildLibrary } from '../../game/motion-library.ts'
import { mergeManifests, parseManifest } from '../../game/motion-manifest.ts'
import { quatApart, wrap } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { idleRole } from '../../game/motion-roles.ts'
import type { FeatureContext } from '../types.ts'
import { AURA, Aura } from './aura.ts'
import { decided, together } from './endings.ts'
import { FIGURES, type Kind } from './figures.ts'
import { Performance } from './pose.ts'
import plugin, { createVictoryEmotes } from './register.ts'
import { SHOT, lookAt, reachOf, shotFor, type Spot } from './shot.ts'
import { at } from './track.ts'

const KINDS: readonly Kind[] = ['victory', 'rise', 'sink']
const flat = (): number => 0

// ---- the tables, and the line through them
for (const kind of KINDS)
  for (const f of FACTION_IDS) {
    const g = FIGURES[kind][f]
    const n = `${kind} ${f}`
    const wide = { hips: 4, trunk: 6, left: 4, right: 4, leftHand: 7, rightHand: 7, fist: 3, breath: 3, aura: 2 } as const
    for (const [key, w] of Object.entries(wide)) {
      const keys = g[key as keyof typeof wide]
      assert.equal(keys[0][0], 0, `${n}: ${key} begins at once`)
      keys.forEach((k, i) => {
        assert.equal(k.length, w, `${n}: ${key} ${i}`)
        assert.ok(k.every(Number.isFinite) && (!i || k[0] > keys[i - 1][0]), `${n}: ${key} in order`)
      })
    }
    // one boot at a time: somebody who moves both hangs in the air
    if (kind !== 'rise') assert.ok(g.steps[0][0].from >= g.steps[1][0].to || g.steps[1][0].from >= g.steps[0][0].to, `${n}: one boot at a time`)
    assert.ok(g.seconds <= 3.5, `${n}: over before the end sheet is read`)
    assert.equal(g.carried, kind === 'victory')
  }
assert.equal(new Set(KINDS.flatMap((k) => FACTION_IDS.map((f) => FIGURES[k][f].name))).size, 8, 'a salute and a recovery of its own for each faction')
{
  const keys = [[0, 0], [1, 2], [2, 2], [3, -1]]
  for (let t = -1; t < 4; t += 0.01) assert.ok(at(keys, t, 1) <= 2 + 1e-9 && at(keys, t, 1) >= -1 - 1e-9)
  for (let t = 1; t <= 2; t += 0.05) assert.ok(Math.abs(at(keys, t, 1) - 2) < 1e-9, 'what is set down stays')
  assert.deepEqual([at(keys, -5, 1), at(keys, 1, 1), at(keys, 9, 1)], [0, 2, -1])
}

// ---- on the game's own bodies
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] } } }).process.getBuiltinModule('node:fs')
const models = new URL('../../../public/models/', import.meta.url)
const open = (path: string) => {
  const b = fs.readFileSync(new URL(path, models))
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
const game = open('rigged/captain_anims.glb')
const packs = fs.readdirSync(new URL('forge/packs/', models)).filter((n) => n.endsWith('.glb')).map((n) => open(`forge/packs/${n}`))
const told = mergeManifests([parseManifest(JSON.parse(new TextDecoder().decode(fs.readFileSync(new URL('forge/animation-manifest.json', models)))))])
const lib = buildLibrary(game.rest!, [...packs.map((f) => ({ from: 'pack' as const, rest: f.rest!, scale: f.scale, clips: f.clips })), { from: 'game', rest: game.rest!, scale: game.scale, clips: game.clips }], told)
const { rest } = lib
const small: RigRest = { ...rest, offset: rest.offset.map((v) => v * 0.8), leg: rest.leg * 0.8, ankle: rest.ankle * 0.8, ball: rest.ball * 0.8 }
const block = lib.get('stone.block').clip
const fist = samplePose(makePose(), block, block.duration * 0.3)
const fall = lib.get('knockdown').clip

const J = makeJoints()
const spot = (b: number): [number, number, number] => [J.pos[b * 3], J.pos[b * 3 + 1], J.pos[b * 3 + 2]]
const apart = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

const begins = (kind: Kind, f: (typeof FACTION_IDS)[number]): Pose[] => {
  const idle = lib.get(idleRole(toElement(f))).clip
  if (kind === 'rise') return [samplePose(makePose(), fall, fall.duration)]
  return [samplePose(makePose(), idle, 0), samplePose(makePose(), idle, idle.duration * 0.6), samplePose(makePose(), lib.get('air.emote').clip, 0.5)]
}

for (const body of [rest, small])
  for (const kind of KINDS)
    for (const f of FACTION_IDS)
      for (const from of begins(kind, f)) {
        const g = FIGURES[kind][f]
        const n = `${kind} ${f}${body === small ? ' (small)' : ''}`
        const k = body.leg / 0.86
        const show = new Performance(g, body, from)
        const o = show.pose(makePose(), fist, flat)
        for (let i = 4; i < FINGER_START * 4; i += 4) assert.ok(quatApart(o.rot, i, from.rot, i) < 0.02, `${n}: begins as the body is`)
        placeJoints(J, o, body, FINGER_START)
        const feet = [spot(LEG_BONES[0].foot), spot(LEG_BONES[1].foot)]
        const was = copyPose(makePose(), o)
        const hipsWas = [...o.hips]
        for (let t = 1 / 60; t < 8; t += 1 / 60) {
          show.step(1 / 60)
          show.pose(o, fist, flat)
          assert.ok([...o.rot, ...o.hips].every(Number.isFinite), `${n}: numbers at ${t}`)
          for (let i = 1; i < FINGER_START; i++) {
            const d = quatApart(o.rot, i * 4, was.rot, i * 4)
            assert.ok(d < 0.42, `${n}: bone ${i} jumps ${d.toFixed(2)} at ${t.toFixed(2)}`)
          }
          assert.ok(Math.hypot(o.hips[0] - hipsWas[0], o.hips[1] - hipsWas[1], o.hips[2] - hipsWas[2]) < 0.045, `${n}: hips jump at ${t.toFixed(2)}`)
          copyPose(was, o)
          hipsWas.splice(0, 3, ...o.hips)

          placeJoints(J, o, body, FINGER_START)
          for (const s of [0, 1] as const) {
            const now = spot(LEG_BONES[s].foot)
            const moving = g.steps[s].some((b) => t > b.from - 0.02 && t < b.to + 0.02)
            if (!moving) assert.ok(apart(now, feet[s]) < 0.012, `${n}: boot ${s} slides ${(apart(now, feet[s]) * 100).toFixed(1)} cm at ${t.toFixed(2)}`)
            feet[s] = now
            assert.ok(now[1] > body.ankle * 0.8, `${n}: boot ${s} in the ground at ${t.toFixed(2)}`)
          }
          if (t < g.ease) continue
          // nothing goes through the ground, and no wrist through the trunk
          for (const b of [BONE.calfL, BONE.calfR, BONE.handL, BONE.handR, BONE.foreL, BONE.foreR, BONE.pelvis, BONE.head]) assert.ok(J.pos[b * 3 + 1] > 0.045 * k, `${n}: bone ${b} at ${J.pos[b * 3 + 1].toFixed(2)} m at ${t.toFixed(2)}`)
          for (const b of [BONE.handL, BONE.handR])
            for (const c of [BONE.spine2, BONE.spine3, BONE.head]) assert.ok(apart(spot(b), spot(c)) > (g.carried ? 0.17 : 0.15) * k, `${n}: hand ${b} in the body at ${t.toFixed(2)} (${apart(spot(b), spot(c)).toFixed(2)})`)
          assert.ok(apart(spot(BONE.handL), spot(BONE.handR)) > 0.07 * k, `${n}: hand in hand at ${t.toFixed(2)}`)
        }
        // how it is held
        const [knee, head, pelvis] = [spot(BONE.calfR), spot(BONE.head), spot(BONE.pelvis)]
        if (kind === 'victory') {
          assert.ok(head[1] > (f === 'stone' ? 1.25 : 1.4) * k && Math.abs(head[2] - pelvis[2]) < 0.2, `${n}: upright, ${head[1].toFixed(2)}`)
          assert.ok(spot(BONE.handR)[2] > 0.2 * k, `${n}: a hand before the chest`)
        } else {
          assert.ok(knee[1] < 0.125 * k, `${n}: on the knee (${knee[1].toFixed(3)})`)
          assert.ok(head[1] > 0.9 * k && head[1] < 1.2 * k, `${n}: gathered again (${head[1].toFixed(2)})`)
        }
      }
// spent, the loser leans on the ground, and lower than they are later
for (const kind of ['rise', 'sink'] as const)
  for (const f of FACTION_IDS) {
    const show = new Performance(FIGURES[kind][f], rest, begins(kind, f)[0])
    const down = kind === 'rise' ? 1.95 : 1.5
    for (let t = 0; t < down; t += 1 / 60) show.step(1 / 60)
    placeJoints(J, show.pose(makePose(), fist, flat), rest, FINGER_START)
    assert.ok(spot(BONE.handR)[1] < 0.19, `${kind} ${f}: a hand on the ground (${spot(BONE.handR)[1].toFixed(2)})`)
    assert.ok(spot(BONE.head)[1] < 0.95, `${kind} ${f}: bowed (${spot(BONE.head)[1].toFixed(2)})`)
  }
// boots find a slope
{
  const show = new Performance(FIGURES.victory.stone, rest, begins('victory', 'stone')[0])
  for (let t = 0; t < 3; t += 1 / 60) show.step(1 / 60)
  placeJoints(J, show.pose(makePose(), fist, (x) => x * 0.2), rest, FINGER_START)
  const [l, r] = [spot(BONE.footL), spot(BONE.footR)]
  assert.ok(Math.abs(l[1] - r[1] - (l[0] - r[0]) * 0.2) < 0.02, 'each boot on its own ground')
}

// ---- the camera
const me = { x: 3, y: 1, z: -4, yaw: 0.7 }
const always = (): boolean => true
for (const kind of KINDS)
  for (const aspect of [844 / 390, 390 / 844, 16 / 9]) {
    const far = reachOf(kind, 55, aspect)
    assert.ok(far >= 2.5 && far <= 6.5)
    for (let a = 0; a < 6.28; a += 0.4) {
      const from = { x: me.x + Math.sin(a) * 6, y: 4, z: me.z + Math.cos(a) * 6 }
      for (let b = -1; b < 6.28; b += 0.5) {
        const other = b < 0 ? null : { x: me.x + Math.sin(b) * 1.6, y: 1, z: me.z + Math.cos(b) * 1.6 }
        const shot = shotFor(kind, me, from, other, 55, aspect, always)
        const off = Math.abs(wrap(shot.azimuth - me.yaw))
        assert.ok(off < (other ? 1.6 : 1.1), `${kind}: sees the face (${off.toFixed(2)})`)
        const eye: Spot = { x: 0, y: 0, z: 0 }
        const aim: Spot = { x: 0, y: 0, z: 0 }
        const was = { eye: from, aim: { x: me.x, y: 2, z: me.z } }
        let last = { ...from }
        for (let t = 0; t < 9; t += 1 / 60) {
          lookAt(shot, me, t, was, false, eye, aim)
          assert.ok(apart([eye.x, eye.y, eye.z], [last.x, last.y, last.z]) < 0.3, `${kind}: no jump at ${t.toFixed(2)}`)
          assert.ok(Math.hypot(eye.x - me.x, eye.z - me.z) > 1.9, 'never through the player')
          if (t > SHOT.glide && other) assert.ok(Math.abs(wrap(Math.atan2(eye.x - me.x, eye.z - me.z) - b)) > SHOT.clear - 0.05, `${kind}: nobody in the way`)
          last = { ...eye }
        }
        // Reduce Motion: there at once, and still
        lookAt(shot, me, 0, was, true, eye, aim)
        const first = { ...eye }
        lookAt(shot, me, 5, was, true, eye, aim)
        assert.deepEqual(eye, first)
      }
    }
  }
{
  // a wall on one side sends it to the other
  const walled = shotFor('victory', me, { x: 3, y: 3, z: 6 }, null, 55, 2, (x, _y, z) => wrap(Math.atan2(x - me.x, z - me.z) - me.yaw) < -0.05)
  assert.ok(wrap(walled.azimuth - me.yaw) < 0)
  const narrow = shotFor('victory', me, { x: 3, y: 3, z: 6 }, null, 55, 2, (x, _y, z) => Math.hypot(x - me.x, z - me.z) < reachOf('victory', 55, 2) * 0.7)
  assert.ok(narrow.distance < reachOf('victory', 55, 2) * 0.7, 'comes nearer where there is no room')
}

// ---- when
const clock = (phase: 'intro' | 'fight' | 'outro' | 'done' | null, over: FightClock['over'] = null): FightClock => ({ count: 0, duel: phase && { phase, phaseT: 0, intro: 1, winner: 'player' }, over })
for (const mode of ['duel', 'trial', 'trial2']) {
  assert.equal(decided(mode, clock('fight'), () => 'won'), null)
  assert.equal(decided(mode, clock('outro'), () => 'playing'), null, 'a round is not the duel')
  assert.equal(decided(mode, clock('outro'), () => 'won'), 'win')
  assert.equal(decided(mode, clock('outro'), () => 'lost'), 'lose')
  assert.equal(decided(mode, clock('done', 'lose'), () => ''), 'lose')
}
{
  // a team fight takes the duel's own foe far off the field
  const [field, me, foe] = [new THREE.Scene(), new THREE.Group(), new THREE.Group()]
  field.add(me)
  assert.equal(together(me, null), false)
  assert.equal(together(me, foe), false, 'taken away')
  field.add(foe)
  foe.position.set(9, 0, 9)
  assert.equal(together(me, foe), true)
  foe.position.set(400, 0, 400)
  assert.equal(together(me, foe), false)
}
for (const mode of ['menu', 'city', 'stand', 'siege', 'conquest']) assert.equal(decided(mode, clock('outro', 'win'), () => 'won'), null)

// ---- the aura
{
  const scene = new THREE.Scene()
  const aura = new Aura(scene)
  assert.equal(aura.mesh.count, 0, 'nothing is drawn until somebody shows it')
  aura.begin()
  aura.add('tide', 1, 2, 3, 1, 0.8, false)
  aura.add('gale', 1, 2, 3, 1, 0.8, true)
  aura.add('gale', 1, 2, 3, 1, 0.8, true)
  aura.end()
  assert.equal(aura.mesh.count, AURA.each * AURA.bodies)
  aura.dispose()
  assert.equal(scene.children.length, 0)
}

// ---- the plugin: goes on to the originals, and takes everything back
{
  assert.equal(plugin.id, 'hero-victory-emotes')
  const seams = () => [CaptainAnimator.prototype.groundBoots, StancePlayer.prototype.update, CharacterFlair.prototype.frame, CityStand.prototype.step]
  const before = seams()
  const stance = StancePlayer.prototype.update
  const calls: string[] = []
  const boots = CaptainAnimator.prototype.groundBoots
  CaptainAnimator.prototype.groundBoots = () => void calls.push('boots')
  const mine = CaptainAnimator.prototype.groundBoots
  const scene = new THREE.Scene()
  let mode = 'duel'
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(), phase: 'play', paused: false, get mode() { return mode },
    hook: (name: string) => (calls.push(name), {}),
  } as unknown as FeatureContext
  const p = createVictoryEmotes()
  const off = p.mount!(ctx) as () => void
  assert.equal(scene.children.length, 1)
  assert.ok(seams().every((f, i) => f !== before[i]))
  const animator = { motion: null } as unknown as CaptainAnimator
  CaptainAnimator.prototype.groundBoots.call(animator, 0.016, {} as never)
  assert.deepEqual(calls, ['boots'], 'a body it has nothing to do with is left alone')
  for (let i = 0; i < 5; i++) p.update!(ctx, 0.016)
  assert.deepEqual(calls, ['boots'], 'asks nothing of the game while a fight goes on')
  mode = 'menu'
  p.update!(ctx, 0.016)
  // somebody else wraps one afterwards: theirs stays
  const theirs = (StancePlayer.prototype.update = function (this: StancePlayer, ...a) { return stance.apply(this, a) })
  off()
  assert.equal(scene.children.length, 0)
  assert.equal(CaptainAnimator.prototype.groundBoots, mine)
  assert.equal(StancePlayer.prototype.update, theirs)
  StancePlayer.prototype.update = stance
  CaptainAnimator.prototype.groundBoots = boots
  assert.deepEqual(seams(), before)
  assert.equal(p.now, null)
}

console.log('hero-victory-emotes: ok')

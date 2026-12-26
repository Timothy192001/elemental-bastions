// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/hero-combat-telegraph-poses/hero-combat-telegraph-poses.test.ts
// The tables, the clock of a blow, and both on the game's own clips and character packs, driven the way a match drives them.
import assert from 'node:assert/strict'
import { STYLES, styleOf } from '../../character/terms.ts'
import { easeArms } from '../../game/arm-bend.ts'
import type { CaptainState } from '../../game/captain.ts'
import { COMBOS } from '../../game/combo.ts'
import type { ElementId } from '../../game/elements.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { makeGraph } from '../../game/motion-graph.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { buildLibrary } from '../../game/motion-library.ts'
import { mergeManifests, parseManifest } from '../../game/motion-manifest.ts'
import { quatApart } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, restPose, type Pose } from '../../game/motion-pose.ts'
import { BONE, BONES, FINGER_START, boneIndex } from '../../game/motion-rig.ts'
import type { MotionEvent, MotionInput, MotionPlace } from '../../game/motion-types.ts'
import type { FeatureContext } from '../types.ts'
import { CHANNELS, FLOURISH, flourishAt, phaseOf } from './flourish.ts'
import { LANE, Telegraph, Telegraphs, blowOf, layFlourish } from './layer.ts'
import plugin, { createTelegraphPoses } from './register.ts'

const RAD = Math.PI / 180
const ELS: readonly ElementId[] = ['fire', 'water', 'earth', 'air']

// ---- the tables: every style begins and ends on guard, coils before the blow, is through at it, and swings past after it
const at = (style: (typeof STYLES)[number], p: number): Record<string, number> => {
  const o = flourishAt(style, p, new Float64Array(CHANNELS.length))
  return Object.fromEntries(CHANNELS.map((c, i) => [c, o[i]]))
}
for (const style of STYLES) {
  const { keys, wind, follow, settle } = FLOURISH[style]
  assert.deepEqual([keys[0][0], keys[keys.length - 1][0]], [0, 3])
  for (const p of [-1, 0, 3, 9]) for (const [c, v] of Object.entries(at(style, p))) assert.ok(Math.abs(v) < 1e-9, `${style} ${c} at ${p}`)
  let coil = 0
  let past = 0
  let was = at(style, 0)
  for (let p = 0; p <= 3; p += 0.01) {
    const now = at(style, p)
    if (p < 1) coil = Math.max(coil, now.coil)
    else past = Math.min(past, now.coil)
    for (const c of CHANNELS) assert.ok(Math.abs(now[c] - was[c]) < 0.06, `${style} ${c} flows (${p.toFixed(2)})`)
    was = now
  }
  assert.ok(coil > 11 * RAD && past < -6 * RAD, `${style}: a clear coil (${(coil / RAD).toFixed(0)}) and a follow-through (${(past / RAD).toFixed(0)})`)
  assert.ok(Math.abs(at(style, 1).coil) < 4 * RAD, `${style}: the blow keeps its line`)
  // the hips go first: they are on their way back while the shoulders are still wound up
  assert.ok(at(style, 0.82).hip < 0.62 * at(style, 0.82).coil, `${style}: hips before shoulders`)
  assert.ok(at(style, 2.5).bow < 0, `${style}: upright again`)
  assert.ok(phaseOf(style, wind, wind) === 0 && phaseOf(style, 0, wind) === 1 && Math.abs(phaseOf(style, -follow, wind) - 2) < 1e-9 && phaseOf(style, -follow - settle - 1, wind) === 3)
}
{
  // ... and each is its own: Flame drives ahead, Tide goes over from one side to the other, Stone sinks and stays, Gale turns
  const most = (c: string, from: number, to: number) => STYLES.map((s) => {
    let m = 0
    for (let p = from; p <= to; p += 0.02) m = Math.max(m, Math.abs(at(s, p)[c]))
    return { s, m }
  }).sort((a, b) => b.m - a.m)[0].s
  assert.equal(most('drive', 0.9, 1.6), 'flame')
  assert.equal(most('shift', 0, 3), 'tide')
  assert.equal(most('sink', 1, 2), 'stone')
  assert.equal(most('coil', 0, 3), 'gale')
  assert.ok(FLOURISH.flame.follow < Math.min(...STYLES.filter((s) => s !== 'flame').map((s) => FLOURISH[s].follow)), 'the thrust is the sharpest')
}

// ---- a library as the game has it, and a body without a picture
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[] } } }).process.getBuiltinModule('node:fs')
const models = new URL('../../../public/models/', import.meta.url)
const open = (path: string) => {
  const b = fs.readFileSync(new URL(path, models))
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
const game = open('rigged/captain_anims.glb')
const packs = fs.readdirSync(new URL('forge/packs/', models)).filter((n) => n.endsWith('.glb')).map((n) => open(`forge/packs/${n}`))
const told = mergeManifests([parseManifest(JSON.parse(new TextDecoder().decode(fs.readFileSync(new URL('forge/animation-manifest.json', models)))))])
const plain = buildLibrary(game.rest!, [{ from: 'game', rest: game.rest!, scale: game.scale, clips: game.clips }])
const full = buildLibrary(game.rest!, [...packs.map((f) => ({ from: 'pack' as const, rest: f.rest!, scale: f.scale, clips: f.clips })), { from: 'game', rest: game.rest!, scale: game.scale, clips: game.clips }], told)
const { rest } = full

/** `makeCaptainState` as captain.ts has it (that file needs a browser). */
const standing = (): CaptainState => ({
  alive: true, speed: 0, grounded: true, vy: 0, dodging: false, dodgeAir: false, dodgeDur: 0.38, dodgeRoll: true, dodgeRolled: false, dodgeX: 0, dodgeZ: 1,
  guardHits: 0, parries: 0, blocking: false, stunned: false, hurt: false, comboStep: -1, comboT: 0, comboDur: 0.5, jumped: false, doubleJumped: false, flipped: false, flipDir: 'front', pounding: false, landed: false,
  heavyLanding: false, crouching: false, landImpact: 0, landKind: 'soft', landFall: 0, dodged: false, charging: false, cast: '', castLead: 0.1, flying: '', lookYaw: 0, foeDist: 5,
  gustX: 0, gustZ: 0, hits: 0, hitSide: 'front', hitWeight: 0.3, downT: -1, recoils: 0, staggers: 0, staggerLen: 0, staggered: false, dashT: -1, dashBack: false, twist: 0, flightT: -1, height: 0,
  turnRate: 0, tumble: -1, backpedal: false, sliding: false, bend: null, groundAt: null, baseY: 0,
})
class Fighter {
  readonly s = standing()
  readonly shown = makePose()
  /** the library's own pose of this tick, before anything is laid on it */
  readonly pose = makePose()
  writes = 0
  readonly drive: MotionDrive
  constructor(el: ElementId, lib = full) {
    const graph = makeGraph(lib, { seed: 3 })
    const body = {
      lib, rest: lib.rest, graph,
      event: (e: MotionEvent) => graph.event(e),
      update: (dt: number, i: MotionInput, p: MotionPlace) => {
        graph.update(dt, i, p)
        copyPose(this.pose, graph.pose)
        body.write(graph.pose)
      },
      write: (p: Pose) => {
        copyPose(this.shown, p)
        this.writes++
      },
    }
    this.drive = new MotionDrive(body as unknown as MotionBody, el)
  }
}
const DT = 1 / 60

// ---- wrists fold toward the palm and roll palm up or down, the same on both sides
{
  const base = restPose(makePose(), rest)
  const j = makeJoints()
  const tip = (lane: 'flexL' | 'flexR' | 'turnL' | 'turnR', b: string): number[] => {
    const lanes = new Float64Array(Object.keys(LANE).length)
    lanes[LANE[lane]] = 0.5
    placeJoints(j, layFlourish(makePose(), base, rest, lanes), rest)
    return [...j.pos.slice(boneIndex(b) * 3, boneIndex(b) * 3 + 3)]
  }
  placeJoints(j, base, rest)
  const x = (b: string): number => j.pos[boneIndex(b) * 3]
  const [l, r] = [x('middle_03_l'), x('middle_03_r')]
  const thumbs = [x('thumb_02_l'), x('thumb_02_r')]
  assert.ok(l > 0 && tip('flexL', 'middle_03_l')[0] < l - 0.03 && tip('flexR', 'middle_03_r')[0] > r + 0.03, 'arms hanging, the palms look at the thighs')
  const [a, b] = [tip('turnL', 'thumb_02_l')[0] - thumbs[0], tip('turnR', 'thumb_02_r')[0] - thumbs[1]]
  assert.ok(Math.abs(a + b) < 0.004 && a < -0.005, `both thumbs turn in alike (${a.toFixed(3)}, ${b.toFixed(3)})`)
}

// ---- on the drive: plays `run` with and without the layer, tick by tick
interface Tick { t: number; base: Pose; pose: Pose; tele: Telegraph | undefined }
function play(el: ElementId, seconds: number, each: (s: CaptainState, t: number) => void, see: (k: Tick) => void, lib = full, dt = DT): Fighter {
  const feature = createTelegraphPoses()
  const stop = feature.mount!({} as FeatureContext) as () => void
  try {
    const f = new Fighter(el, lib)
    for (let t = 0; t < seconds; t += dt) {
      each(f.s, t)
      f.drive.update(dt, f.s)
      f.s.cast = ''
      see({ t, base: f.pose, pose: f.shown, tele: feature.bodies.of(f.drive) })
    }
    return f
  } finally {
    stop()
  }
}
const J = makeJoints()
const K = makeJoints()
const where = (j: typeof J, b: number): [number, number, number] => [j.pos[b * 3], j.pos[b * 3 + 1], j.pos[b * 3 + 2]]
const far = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const between = (a: readonly number[], b: readonly number[], u: number): number[] => a.map((v, i) => v + (b[i] - v) * u)
/** the nearest a forearm or a hand comes to the trunk, the head or the other arm (bone to bone, m) */
function room(p: Pose, j: typeof J): number {
  const q = copyPose(makePose(), p)
  easeArms(q.rot, rest)
  placeJoints(j, q, rest, FINGER_START)
  const line = (a: number, b: number, from = 0): number[][] => [0, 0.25, 0.5, 0.75, 1].map((u) => between(where(j, a), where(j, b), from + (1 - from) * u))
  const arms = [line(BONE.foreL, BONE.handL, 0.3), line(BONE.foreR, BONE.handR, 0.3)]
  const trunk = [...line(BONE.pelvis, BONE.spine3), ...line(BONE.spine3, BONE.head)]
  let least = Infinity
  for (const arm of arms) for (const x of arm) for (const y of trunk) least = Math.min(least, far(x, y))
  for (const x of arms[0]) for (const y of arms[1]) least = Math.min(least, far(x, y))
  return least
}

const worst = { hand: 0, foot: 0, sole: 0, step: 0, tight: 0 }
/** What must hold at every moment of every blow. */
function sound(what: string, k: Tick, was: { pose: Pose; base: Pose; t: number }, dt: number): void {
  const { base, pose } = k
  assert.ok(pose.rot.every(Number.isFinite) && pose.hips.every(Number.isFinite), what)
  placeJoints(J, base, rest, FINGER_START)
  placeJoints(K, pose, rest, FINGER_START)
  for (const { foot } of LEG_BONES) {
    const d = far(where(J, foot), where(K, foot))
    worst.foot = Math.max(worst.foot, d)
    assert.ok(d < 0.012, `${what}: the boots stay where the clip has them (${d.toFixed(3)} m)`)
    const turned = quatApart(J.turn, foot * 4, K.turn, foot * 4)
    worst.sole = Math.max(worst.sole, turned)
    assert.ok(turned < 0.02, `${what}: ... and as it has them (${turned.toFixed(3)})`)
  }
  const [before, now] = [room(base, J), room(pose, K)]
  if (now < before) worst.tight = Math.max(worst.tight, now < 0.13 ? before - now : 0)
  assert.ok(now > 0.1 || now > before - 0.035, `${what}: no arm is led into the body (${before.toFixed(3)} to ${now.toFixed(3)} m)`)
  if (was.t >= 0)
    for (let b = 1; b < FINGER_START; b++) {
      // what the layer adds to a joint's own way in one tick
      const more = quatApart(pose.rot, b * 4, was.pose.rot, b * 4) - quatApart(base.rot, b * 4, was.base.rot, b * 4)
      worst.step = Math.max(worst.step, more)
      assert.ok(more < 0.24 * Math.max(1, dt / DT), `${what}: ${BONES[b]} jumps by ${more.toFixed(2)} rad`)
    }
  copyPose(was.pose, pose)
  copyPose(was.base, base)
  was.t = k.t
}
const memory = () => ({ pose: makePose(), base: makePose(), t: -1 })
const hand = (side: number): number => (side > 0 ? BONE.handL : BONE.handR)

// ---- each element's five blows in a row, then back on guard; on the packs and on the game's own clips, 30 to 120 a second
for (const [lib, dt] of [[full, DT], [full, 1 / 30], [full, 1 / 120], [plain, DT]] as const)
  for (const el of ELS) {
    const blows = COMBOS[el]
    const ends = blows.reduce((n, h) => n + h.dur, 0)
    const was = memory()
    let coiled = 0
    const begun = blows.map(() => 0)
    let past = 0
    let last: Telegraph | undefined
    const f = play(el, 0.5 + ends + 1.2, (s, t) => {
      let u = t - 0.5
      s.comboStep = -1
      for (let i = 0; u >= 0 && i < blows.length; u -= blows[i++].dur) {
        if (u >= blows[i].dur) continue
        Object.assign(s, { comboStep: i, comboT: u, comboDur: blows[i].dur })
        break
      }
    }, (k) => {
      const what = `${el} combo at ${k.t.toFixed(3)} s (${lib === full ? 'packs' : 'own clips'}, ${Math.round(1 / dt)})`
      sound(what, k, was, dt)
      const { tele } = k
      last = tele
      if (!tele) return
      assert.equal(tele.style, styleOf(el))
      if (tele.count > 0) begun[tele.count - 1] = 1
      if (tele.count === 1 && tele.phase < 1) coiled = Math.max(coiled, tele.lanes[LANE.coil] * Math.sign(tele.side))
      if (tele.phase > 1) past = Math.min(past, tele.lanes[LANE.coil] * Math.sign(tele.side))
      // where the blow lands is still where it lands
      if (Math.abs(tele.phase - 1) < 0.06 && tele.count > 0) {
        const d = far(where(J, hand(tele.side)), where(K, hand(tele.side)))
        worst.hand = Math.max(worst.hand, d)
        assert.ok(d < 0.15, `${what}: the striking hand is ${d.toFixed(3)} m off its line`)
      }
    }, lib, dt)
    assert.ok(begun.every((n) => n === 1) && last!.count === 5, `${el}: every blow of the five is told once (${last!.count})`)
    assert.ok(coiled > 7 * RAD, `${el}: even a quick blow coils (${(coiled / RAD).toFixed(1)})`)
    assert.ok(past < -5 * RAD, `${el}: and follows through (${(past / RAD).toFixed(1)})`)
    assert.ok(!last!.live && f.shown.rot.every((v, i) => v === f.pose.rot[i]), `${el}: back on guard, nothing is left of it`)
  }

// ---- casts, each element's own, and an exported move on the game's own clock (its strike far into the clip)
for (const el of ELS)
  for (const [cast, lead] of [['Kata_Palm', 0.2], ['Kata_Cannon', 0.42], ['Kata_GroundWave', 0.5], ['Kata_SpinKick', 0.35], ['Kata_LiftThrow', 0.6], ['Kata_Punch', 0.06]] as const) {
    const was = memory()
    let count = 0
    let phase = 0
    play(el, 3.2, (s, t) => {
      if (Math.abs(t - 0.5) < DT / 2) Object.assign(s, { cast, castLead: lead })
    }, (k) => {
      sound(`${el} ${cast} at ${k.t.toFixed(3)} s`, k, was, DT)
      count = k.tele?.count ?? 0
      // the blow is at phase 1 when the game's lands
      if (Math.abs(k.t - 0.5 - lead) < DT / 2) phase = k.tele!.phase
    })
    assert.equal(count, 1, `${el} ${cast}`)
    assert.ok(Math.abs(phase - 1) < 0.2, `${el} ${cast} lands on time (${phase.toFixed(2)})`)
  }
for (const [el, clip] of [['fire', 'fire.jab.l'], ['water', 'water.jet'], ['earth', 'earth.stomp'], ['air', 'air.push']] as const) {
  const was = memory()
  const c = full.get(clip)
  const { at: strike } = blowOf(c, rest)
  let near = 9
  let last: Telegraph | undefined
  play(el, 0.4 + c.clip.duration + 1, (s, t) => {
    const u = t - 0.4
    s.bend = u >= 0 && u < c.clip.duration ? { clip, t: u, serial: 7, lift: 0 } : null
  }, (k) => {
    sound(`${clip} at ${k.t.toFixed(3)} s`, k, was, DT)
    if (Math.abs(k.t - 0.4 - strike) <= DT / 2 + 1e-9) near = Math.abs(k.tele!.phase - 1)
    last = k.tele
  })
  assert.ok(near < 0.13 && last!.count === 1 && !last!.live, `${clip}: ${near.toFixed(2)}, ${last!.count}`)
}
// ---- on the run the wind-up shows from the waist up: hips and legs are the stride's, to the bit
for (const el of ELS) {
  const feature = new Telegraphs()
  const f = new Fighter(el)
  let coiled = 0
  for (let n = 0; n < 240; n++) {
    const u = n * DT - 2
    Object.assign(f.s, { speed: 6, cast: Math.abs(u) < DT / 2 ? 'Kata_Palm' : '', castLead: 0.3 })
    f.drive.place.vz = 6
    f.drive.place.z += 6 * DT
    f.drive.update(DT, f.s)
    feature.after(f.drive, DT, f.s)
    coiled = Math.max(coiled, Math.abs(feature.of(f.drive)?.lanes[LANE.coil] ?? 0))
    for (const b of [BONE.pelvis, ...LEG_BONES.flatMap((l) => [l.thigh, l.calf, l.foot])])
      for (let i = b * 4; i < b * 4 + 4; i++) assert.equal(f.shown.rot[i], f.pose.rot[i], `${el}: ${BONES[b]} at ${u.toFixed(2)} s`)
    f.shown.hips.forEach((v, i) => assert.equal(v, f.pose.hips[i], `${el}: hips`))
    // (whatever is laid on next starts from this one, and nothing is lost)
    assert.ok(f.shown.rot.every((v, i) => v === f.drive.body.graph.pose.rot[i]))
  }
  assert.ok(coiled > 7 * RAD, `${el}: it still coils on the run (${(coiled / RAD).toFixed(1)})`)
}
// which hand strikes is read off the clip
assert.ok(blowOf(full.get('fire.jab.l'), rest).side > 0 && blowOf(full.get('fire.jab.r'), rest).side < 0)

// ---- broken off: whatever needs the body has it at once, without a jerk, and no blow is followed through that never landed
for (const [why, how] of Object.entries({
  dodge: { dodging: true }, stagger: { staggered: true }, down: { downT: 0.01 }, death: { alive: false }, guard: { blocking: true }, dash: { dashT: 0.01 }, let: {},
} as Record<string, Partial<CaptainState>>)) {
  const t = new Telegraph()
  const s = standing()
  const step = (seconds: number, playing: string, each = (): void => {}): void => {
    for (let n = 0; n < Math.round(seconds / DT); n++) {
      const before = [...t.lanes]
      t.update(DT, s, playing, 'air', full)
      s.cast = ''
      t.lanes.forEach((v, i) => assert.ok(Math.abs(v - before[i]) < 0.13, `${why}: lane ${i}`))
      each()
    }
  }
  Object.assign(s, { cast: 'Kata_Palm', castLead: 0.4 })
  step(0.28, 'air.push')
  const coil = Math.abs(t.lanes[LANE.coil])
  assert.ok(coil > 8 * RAD, `${why}: wound up (${(coil / RAD).toFixed(0)})`)
  Object.assign(s, how)
  step(0.2, '', () => assert.ok(t.lanes[LANE.coil] * t.side > -1e-6, `${why}: no follow-through`))
  assert.ok(!t.live, `${why}: let go`)
  for (const dt of [0, -1, NaN]) t.update(dt, s, '', 'air', full)
}
{
  // a flip turns the body over by itself until it stands again; a mere jump keeps the upper body's share, not the hips' sinking
  const t = new Telegraph()
  const s = Object.assign(standing(), { grounded: false })
  for (let n = 0; n < 30; n++) t.update(DT, s, '', 'earth', full)
  Object.assign(s, { cast: 'Kata_Palm', castLead: 0.2 })
  t.update(DT, s, 'earth.slab', 'earth', full)
  s.cast = ''
  let turned = 0
  for (let n = 0; n < 20; n++) {
    t.update(DT, s, 'earth.slab', 'earth', full)
    turned = Math.max(turned, Math.abs(t.lanes[LANE.coil]))
    assert.ok(Math.abs(t.lanes[LANE.sink]) < 0.001)
  }
  assert.ok(turned > 4 * RAD)
  s.flipped = true
  t.update(DT, s, '', 'earth', full)
  s.flipped = false
  Object.assign(s, { cast: 'Kata_Palm', castLead: 0.2 })
  for (let n = 0; n < 20; n++) t.update(DT, s, 'earth.slab', 'earth', full)
  assert.ok(!t.live, 'in a flip it stays out of the way')
}
{
  // a held stream loops its clip: that is still one blow, and it runs out
  const t = new Telegraph()
  const s = standing()
  for (let n = 0; n < 180; n++) {
    s.bend = { clip: 'fire.ball', t: (n * DT) % 0.8, serial: 1, lift: 0 }
    t.update(DT, s, 'fire.ball', 'fire', full)
  }
  assert.ok(t.count === 1 && !t.live)
}

// ---- the plugin: nothing written while nothing strikes, one body never moves another, and all put back
{
  assert.equal(plugin.id, 'hero-combat-telegraph-poses')
  const proto = MotionDrive.prototype
  const { update } = proto
  const [a, b] = [createTelegraphPoses(), createTelegraphPoses()]
  const offA = a.mount!({} as FeatureContext) as () => void
  assert.notEqual(proto.update, update)
  const [striker, idle] = [new Fighter('fire'), new Fighter('fire')]
  Object.assign(striker.s, { cast: 'Kata_Palm', castLead: 0.3 })
  for (let n = 0; n < 12; n++) {
    striker.drive.update(DT, striker.s)
    striker.s.cast = ''
    idle.drive.update(DT, idle.s)
  }
  assert.ok(striker.writes > 12 && idle.writes === 12 && !a.bodies.of(idle.drive))
  // taken away in the middle of a blow: the next tick is the game's own again
  const offB = b.mount!({} as FeatureContext) as () => void
  offA()
  const { writes } = striker
  striker.drive.update(DT, striker.s)
  assert.ok(striker.writes === writes + 1 && !a.bodies.of(striker.drive), 'one that was wrapped over only passes on')
  offB()
  assert.notEqual(proto.update, update, 'a wrapper is only taken off by whoever is on top')
  striker.drive.update(DT, striker.s)
  assert.equal(striker.writes, writes + 2)
  proto.update = update
  const off = createTelegraphPoses().mount!({} as FeatureContext) as () => void
  off()
  assert.equal(proto.update, update, 'put back')
}

console.log(`hero-combat-telegraph-poses: ok (hand off its line at the blow ${(worst.hand * 100).toFixed(1)} cm, boots ${(worst.foot * 1000).toFixed(1)} mm, soles ${(worst.sole / RAD).toFixed(2)} deg, most added in a tick ${(worst.step / RAD).toFixed(1)} deg, tightest arm ${(worst.tight * 1000).toFixed(0)} mm closer)`)

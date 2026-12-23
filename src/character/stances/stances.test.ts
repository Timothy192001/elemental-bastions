// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/character/stances/stances.test.ts
import assert from 'node:assert/strict'
import { samplePose } from '../../game/motion-clip.ts'
import { readMotion } from '../../game/motion-glb.ts'
import { buildLibrary } from '../../game/motion-library.ts'
import { makeJoints, makePose, placeJoints } from '../../game/motion-pose.ts'
import { BONE, FINGER_START } from '../../game/motion-rig.ts'
import { idleRole } from '../../game/motion-roles.ts'
import type { ElementId } from '../../game/elements.ts'
import { STYLES, STYLE_NAME, styleOf } from '../terms.ts'
import { StanceDirector, untilFight, type FightClock } from './director.ts'
import { EFFECT, ribbonAt, ringAt, shardAt } from './effects.ts'
import { FIGURES, poseFigure } from './figures.ts'
import { STANCE, StanceMachine, type StanceKind, type StancePhase } from './machine.ts'

const ELEMENTS: readonly ElementId[] = ['fire', 'water', 'earth', 'air']
const KINDS: readonly StanceKind[] = ['intro', 'victory']
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`)

// ---- the four styles, by their own names
assert.deepEqual(ELEMENTS.map(styleOf), ['flame', 'tide', 'stone', 'gale'])
assert.deepEqual(STYLES.map((s) => STYLE_NAME[s]), ['Flame', 'Tide', 'Stone', 'Gale'])
{
  const names = STYLES.flatMap((s) => KINDS.map((k) => FIGURES[s][k].name))
  assert.equal(new Set(names).size, 8, 'eight stances, eight names')
}

// ---- every style's intro and victory, at 30 and at 60 frames a second
for (const style of STYLES)
  for (const fps of [30, 60]) {
    const dt = 1 / fps
    const tag = `${style} at ${fps} fps`
    // intro: rest -> gather -> rise -> ready -> release -> rest, let go 1.5 s after it began
    const m = new StanceMachine(style)
    assert.ok(!m.active && m.weight === 0)
    m.intro()
    const seen: StancePhase[] = []
    let gone = 0
    let freed = 0
    let last = 0
    for (let i = 0; i < fps * 3; i++) {
      m.step(dt)
      if (seen[seen.length - 1] !== m.phase) seen.push(m.phase)
      if (m.phase !== 'release' && m.phase !== 'rest') {
        gone += dt
        assert.ok(m.weight >= last - 1e-9, `${tag}: into it and never back`)
      } else if (!freed) freed = gone + dt
      assert.ok(m.weight >= 0 && m.weight <= 1 && m.power >= 0 && m.power <= 1, tag)
      assert.ok(Math.abs(m.weight - last) < 0.2, `${tag}: no jump (${last} to ${m.weight})`)
      if (m.phase === 'ready') assert.ok(m.weight === 1 && m.power > 0.95, `${tag}: ready is wholly ready`)
      last = m.weight
    }
    assert.deepEqual(seen, ['gather', 'rise', 'ready', 'release', 'rest'], tag)
    near(freed, 1.5, dt + 1e-6, `${tag}: a stance of 1.5 s`)
    assert.ok(!m.active && m.weight === 0 && m.power === 0, tag)

    // victory: ... -> hold as long as asked, here for good, until it is taken back
    const v = new StanceMachine(style)
    v.victory(Infinity, 0.5)
    const won: StancePhase[] = []
    for (let i = 0; i < fps * 20; i++) {
      v.step(dt)
      if (won[won.length - 1] !== v.phase) won.push(v.phase)
      if (i * dt < 0.4) assert.equal(v.weight, 0, `${tag}: it waits for the last blow to end`)
    }
    assert.deepEqual(won, ['wait', 'gather', 'rise', 'hold'], tag)
    assert.ok(v.weight === 1 && v.power === 1)
    v.cancel()
    for (let i = 0; i < fps; i++) v.step(dt)
    assert.equal(v.phase, 'rest', tag)
    // between two rounds it ends by itself
    v.victory()
    let held = 0
    while (v.step(dt), v.phase !== 'release') held += dt
    near(held, STANCE.victory, dt * 2, `${tag}: a round's victory`)
  }

// both rates give the same stance at the same moment
for (const kind of KINDS) {
  const at = (fps: number): number[] => {
    const m = new StanceMachine('gale')
    kind === 'intro' ? m.intro() : m.victory(1.6)
    const o: number[] = []
    for (let i = 1; i <= fps * 2; i++) {
      m.step(1 / fps)
      if (i % (fps / 10) === 0) o.push(m.weight, m.power)
    }
    return o
  }
  at(30).forEach((x, i) => near(x, at(60)[i], 0.16, `${kind} at 30 and at 60 fps`))
}

// ---- something else needs the body
{
  const m = new StanceMachine('stone')
  m.intro()
  for (let i = 0; i < 60; i++) m.step(1 / 60)
  m.step(1 / 60, true)
  assert.equal(m.phase, 'release', 'a blow or a step takes it out at once')
  let left = 0
  while (m.active) {
    m.step(1 / 60, true)
    left += 1 / 60
  }
  assert.ok(left <= STANCE.cut + 0.02, `and quickly (${left})`)
  // a winner in the air comes down first; one who never comes to rest strikes no pose
  m.victory(2)
  for (let i = 0; i < 30; i++) m.step(1 / 60, true)
  assert.ok(m.active && m.weight === 0)
  m.step(1 / 60)
  assert.equal(m.phase, 'gather')
  m.cancel(true)
  for (let i = 0; i < 20; i++) m.step(1 / 60)
  m.victory(2)
  for (let i = 0; i < 60 * (STANCE.patience + 0.1); i++) m.step(1 / 60, true)
  assert.equal(m.phase, 'rest')
  // no fight waits for an intro
  m.intro()
  m.step(1 / 60, true)
  assert.equal(m.phase, 'rest')
  // asked twice: it runs on; no time: nothing
  m.intro()
  for (let i = 0; i < 30; i++) m.step(1 / 60)
  const t = m.t
  m.intro()
  for (const dt of [0, -1, NaN]) m.step(dt)
  assert.equal(m.t, t)
  // a match won in a round's victory: the same pose, for good
  m.victory()
  for (let i = 0; i < 60; i++) m.step(1 / 60)
  m.victory(Infinity)
  for (let i = 0; i < 600; i++) m.step(1 / 60)
  assert.equal(m.phase, 'hold')
}

// frames so slow that the match's clock runs behind the pictures': the stance is still there when the word comes
{
  const m = new StanceMachine('tide')
  m.intro()
  let left = 1.5
  while (left > 0) {
    m.until = left
    m.step(0.1)
    left -= 0.05
    assert.ok(m.active && m.phase !== 'release', `still ready, ${left.toFixed(2)} s before the word`)
  }
  m.until = 0
  for (let i = 0; i < 8; i++) m.step(0.1)
  assert.equal(m.phase, 'rest')
}

// ---- when they are struck: read off the match's clocks
{
  const DUEL_INTRO = 2.2
  const clock = (over: Partial<FightClock> = {}): FightClock => ({ count: 0, duel: null, over: null, ...over })
  const duel = (phase: 'intro' | 'fight' | 'outro' | 'done', phaseT: number, winner: 'player' | 'foe' | 'draw' | null = null): FightClock => clock({ duel: { phase, phaseT, intro: DUEL_INTRO, winner } })
  for (const fps of [30, 60]) {
    // a plain match: 3-2-1; the stance ends on the word
    const d = new StanceDirector()
    const m = new StanceMachine('flame')
    let word = -1
    let cues = 0
    for (let t = 0; t < 6; t += 1 / fps) {
      const c = clock({ count: Math.max(0, 3 - t) })
      const cue = d.look(c)
      if (cue) {
        assert.equal(cue.kind, 'intro')
        cues++
        m.intro()
      }
      m.step(1 / fps)
      if (word < 0 && untilFight(c) === 0) word = m.t
    }
    assert.equal(cues, 1, 'once')
    near(word, 1.5, 2.1 / fps, 'the word comes as the stance is whole')

    // a duel: count and the round's own intro together, then the winner, then the next round, then the match
    const e = new StanceDirector()
    const log: string[] = []
    const look = (c: FightClock): void => {
      const cue = e.look(c)
      if (cue) log.push(cue.kind === 'victory' ? `${cue.kind} ${cue.who} ${cue.seconds === Infinity ? 'for good' : 'a while'}` : cue.kind)
    }
    const run = (seconds: number, c: (t: number) => FightClock): void => {
      for (let t = 0; t < seconds; t += 1 / fps) look(c(t))
    }
    run(3, (t) => ({ ...duel('intro', 0), count: 3 - t }))
    assert.deepEqual(log, [], 'not while the count still runs before a round intro')
    run(DUEL_INTRO, (t) => duel('intro', t))
    assert.deepEqual(log, ['intro'])
    run(5, () => duel('fight', 0))
    run(2.5, (t) => duel('outro', t, 'foe'))
    run(DUEL_INTRO, (t) => duel('intro', t))
    run(1, () => duel('fight', 0))
    run(2.5, (t) => duel('outro', t, 'draw'))
    run(DUEL_INTRO, (t) => duel('intro', t))
    run(1, () => duel('fight', 0))
    run(1, (t) => duel('outro', t, 'player'))
    run(1, () => ({ ...duel('outro', 1, 'player'), over: 'win' as const }))
    run(4, (t) => ({ ...duel('intro', 0), count: 3 - t }))
    assert.deepEqual(log, ['intro', 'victory foe a while', 'intro', 'intro', 'victory player a while', 'victory player for good', 'clear'], `${fps} fps`)
  }
  // a lost battle with no single foe: nobody poses; a menu, a skipped count: nothing
  const d = new StanceDirector()
  d.look(clock())
  assert.equal(d.look(clock({ over: 'lose' })), null)
  const skip = new StanceDirector()
  assert.equal(skip.look(clock({ count: 3 })), null)
  assert.equal(skip.look(clock({ count: 0 })), null, 'a count that was skipped')
}

// ---- the figures, on the skeleton the game's clips were made for
{
  const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(p: URL): Uint8Array } } }).process.getBuiltinModule('node:fs')
  const bytes = fs.readFileSync(new URL('../../../public/models/rigged/captain_anims.glb', import.meta.url))
  const file = readMotion(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  const lib = buildLibrary(file.rest!, [{ from: 'game', rest: file.rest!, scale: file.scale, clips: file.clips }])
  const [base, p, was, j] = [makePose(), makePose(), makePose(), makeJoints()]
  const at = (b: number): number[] => [j.pos[b * 3], j.pos[b * 3 + 1], j.pos[b * 3 + 2]]
  const bend = (a: number, b: number, c: number): number => {
    const [x, y, z] = [at(a), at(b), at(c)]
    const u = y.map((v, i) => v - x[i])
    const w = z.map((v, i) => v - y[i])
    return (Math.acos(Math.min(1, u.reduce((s, v, i) => s + v * w[i], 0) / Math.hypot(...u) / Math.hypot(...w))) * 180) / Math.PI
  }
  const ARMS = [[BONE.armL, BONE.foreL, BONE.handL], [BONE.armR, BONE.foreR, BONE.handR]]
  const LEGS = [[BONE.thighL, BONE.calfL, BONE.footL], [BONE.thighR, BONE.calfR, BONE.footR]]
  ELEMENTS.forEach((el) => {
    const style = styleOf(el)
    samplePose(base, lib.get(idleRole(el)).clip, 0)
    placeJoints(j, base, lib.rest, FINGER_START)
    const ankle = Math.min(at(BONE.footL)[1], at(BONE.footR)[1])
    for (const kind of KINDS) {
      const f = FIGURES[style][kind]
      const end = kind === 'intro' ? STANCE.intro : 3
      let feet: number[][] | null = null
      for (let t = 0; t <= end + 1e-6; t += 1 / 60) {
        poseFigure(p, f, t, base, lib.rest)
        assert.ok(p.rot.every(Number.isFinite) && p.hips.every(Number.isFinite), f.name)
        for (let i = 4; i < p.rot.length; i += 4) near(Math.hypot(p.rot[i], p.rot[i + 1], p.rot[i + 2], p.rot[i + 3]), 1, 1e-3, `${f.name}: a turn`)
        placeJoints(j, p, lib.rest, FINGER_START)
        const now = [at(BONE.footL), at(BONE.footR)]
        feet ??= now
        now.forEach((q, s) => {
          near(q[1], ankle, 0.03, `${f.name}: the foot is on the ground, ${t.toFixed(2)} s`)
          assert.ok(Math.hypot(q[0] - feet![s][0], q[2] - feet![s][2]) < 0.015, `${f.name}: and stays where it stands, ${t.toFixed(2)} s`)
        })
        for (const [a, b, c] of LEGS) assert.ok(bend(a, b, c) > 8, `${f.name}: no locked knee, ${t.toFixed(2)} s`)
        if (t > 0) {
          let most = 0
          for (let i = 4; i < p.rot.length; i += 4) most = Math.max(most, 2 * Math.acos(Math.min(1, Math.abs(p.rot[i] * was.rot[i] + p.rot[i + 1] * was.rot[i + 1] + p.rot[i + 2] * was.rot[i + 2] + p.rot[i + 3] * was.rot[i + 3]))))
          assert.ok(most < 0.6, `${f.name}: flows, ${t.toFixed(2)} s (${most.toFixed(2)} rad in a frame)`)
        }
        was.rot.set(p.rot)
        if (t >= STANCE.victoryAt.hold)
          for (const [a, b, c] of ARMS) {
            const e = bend(a, b, c)
            assert.ok(e > 15 && e < 155, `${f.name}: the elbow is bent, neither locked nor folded shut (${e.toFixed(0)})`)
          }
      }
      assert.ok(Math.hypot(feet![0][0] - feet![1][0], feet![0][2] - feet![1][2]) > 0.25, `${f.name}: stands on two feet apart`)
    }
  })
  // Stone sinks the lowest of the four before a fight, and stands up for its victory
  const hips = (el: (typeof ELEMENTS)[number], kind: StanceKind): number => {
    poseFigure(p, FIGURES[styleOf(el)][kind], 1.4, samplePose(base, lib.get(idleRole(el)).clip, 0), lib.rest)
    return placeJoints(j, p, lib.rest, FINGER_START).pos[BONE.pelvis * 3 + 1]
  }
  for (const el of ['fire', 'water', 'air'] as const) assert.ok(hips('earth', 'intro') < hips(el, 'intro'), `lower than ${el}`)
  assert.ok(hips('earth', 'victory') > hips('earth', 'intro') + 0.1)
}

// ---- the elements round them: only numbers, never far from the body, gone when they should be
{
  const o: number[] = []
  const E = EFFECT.stone
  for (let i = 0; i < E.count; i++) {
    shardAt(i, 0, 0, o)
    assert.ok(o[3] === 0 && o[1] < 0, 'before it is called a stone is in the ground')
    let high = -1
    for (let t = 0; t <= 1.5; t += 1 / 60) {
      shardAt(i, t, Math.min(1, t), o)
      assert.ok(o.every(Number.isFinite))
      const r = Math.hypot(o[0], o[2])
      assert.ok(r > 0.6 && r < 1.2, 'round the fighter, not in them')
      assert.ok(Math.abs(o[0]) > 0.3, 'at their sides: the front stays clear')
      high = Math.max(high, o[1])
    }
    assert.ok(high > 0.3 && high < 1.6, `it hangs in the air (${high})`)
  }
  for (let t = 0; t < 3; t += 0.05)
    for (let u = 0; u <= 1; u += 0.1) {
      ribbonAt(u, t, 1, o)
      assert.ok(o[1] > 0.05 && o[1] < 0.15 && o[2] >= 0 && o[2] <= 1, 'the water stays round the forearm')
      ribbonAt(u, t, 0, o)
      assert.equal(o[2], 0)
      EFFECT.gale.rings.forEach((r, i) => {
        ringAt(i, u, t, 1, o)
        assert.ok(Math.hypot(o[0], o[2]) < r.r * 1.1 && Math.abs(o[1] - r.y) < 0.2 && o[3] >= 0 && o[3] <= 1, 'the wind stays round the feet and the shoulders')
        ringAt(i, u, t, 0, o)
        assert.equal(o[3], 0)
      })
    }
  assert.ok(EFFECT.gale.rings.some((r) => r.at === 'feet') && EFFECT.gale.rings.some((r) => r.at === 'shoulders'))
}
console.log('stances: ok')

import assert from 'node:assert/strict'
import { REACT, downTime, type HitSide } from '../../game/react.ts'
import { ACCENT, LIMIT, REACTION, TIME, type Essence, type Tier } from './config.ts'
import { flexOf, limitReach, middle, reachOf } from './limits.ts'
import { ReactionMachine, getUpFor, gettingUpSafely, phaseOf, rollAt, tierOf, type Beat } from './machine.ts'
import { CHANNELS, limitPose, makePose, reactionPose, type ReactionPose } from './pose.ts'

const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)
const TIERS: Tier[] = ['light', 'medium', 'launch', 'down']
const SIDES: HitSide[] = ['front', 'back', 'left', 'right']
const ESSENCES: (Essence | null)[] = [null, 'flame', 'tide', 'stone', 'gale']
const at = (tier: Tier, t: number, side: HitSide = 'front', e: Essence | null = null): ReactionPose => reactionPose(tier, t, side, e, makePose())
/** the most a channel gets to in a reaction */
const most = (tier: Tier, c: (typeof CHANNELS)[number], side: HitSide = 'front', e: Essence | null = null): number => {
  let m = 0
  for (let t = 0; t < TIME[tier]; t += 0.005) m = Math.max(m, Math.abs(at(tier, t, side, e)[c]))
  return m
}

// ---- which tier a blow is, and how long each takes
assert.equal(tierOf(0.3, false, false), 'light')
assert.equal(tierOf(1.1, true, false), 'medium')
assert.equal(tierOf(1.1, false, false), 'medium', 'heavy, but the rules did not let it stagger again so soon')
assert.equal(tierOf(2, true, false), 'launch')
assert.equal(tierOf(2, false, false), 'medium', 'nobody who can still act flies through the air')
assert.equal(tierOf(0.2, false, true), 'down')
near(TIME.light, 0.18, 1e-9, 'light')
near(TIME.medium, 0.35, 1e-9, 'medium')
near(TIME.launch, 0.75, 1e-9, 'launch')
assert.equal(TIME.down, downTime(), 'a knockdown keeps the game clock')

// ---- every reaction runs through its phases and its beats once, whatever the frame rate, and lets go by itself
const PHASES: Record<Tier, string[]> = {
  light: ['recoil', 'recover'],
  medium: ['recoil', 'skid', 'recover'],
  launch: ['air', 'bounce', 'skid'],
  down: ['air', 'bounce', 'lie', 'rise'],
}
const BEATS: Record<Tier, Beat[]> = {
  light: ['strike', 'ready'],
  medium: ['strike', 'skid', 'ready'],
  launch: ['strike', 'impact', 'skid', 'ready'],
  down: ['strike', 'impact', 'up', 'ready'],
}
for (const fps of [30, 60, 144]) {
  for (const tier of TIERS) {
    const m = new ReactionMachine()
    assert.ok(m.hit({ tier, side: 'front', essence: null }))
    const beats = [...m.beats]
    const phases: string[] = [m.phase]
    let t = 0
    while (m.blow && t < 5) {
      m.step(1 / fps)
      t += 1 / fps
      beats.push(...m.beats)
      if (m.blow && phases[phases.length - 1] !== m.phase) phases.push(m.phase)
    }
    near(t, TIME[tier], 1 / fps + 1e-6, `${tier} at ${fps} fps`)
    assert.deepEqual(phases, PHASES[tier], `${tier} phases at ${fps} fps`)
    assert.deepEqual(beats, BEATS[tier], `${tier} beats at ${fps} fps`)
    assert.equal(m.phase, 'ready')
    assert.ok(!m.active)
    assert.ok(CHANNELS.every((c) => m.pose(makePose())[c] === 0), 'nothing is left of it')
  }
}
{
  // one long frame skips nothing
  const m = new ReactionMachine()
  m.hit({ tier: 'launch', side: 'front', essence: null })
  const beats = [...m.beats]
  m.step(2)
  assert.deepEqual([...beats, ...m.beats], BEATS.launch)
}
assert.equal(phaseOf('light', -1), 'ready')

// ---- a knockdown goes by the game's clock, not by its own
{
  const m = new ReactionMachine()
  m.hit({ tier: 'down', side: 'front', essence: null })
  m.step(0.5, false, 0.1)
  near(m.t, 0.1, 1e-9, 'the clock of the game')
  m.step(0.016, false, REACTION.rise.from + 0.1)
  assert.equal(m.phase, 'rise')
  assert.ok(m.invulnerable)
  m.step(0.016, false, -1)
  assert.equal(m.phase, 'ready', 'the game says they stand')
}

// ---- the get-up: cannot be hit for a moment only, and never while lying there
{
  const from = REACT.down.fall + REACT.down.lie
  for (const t of [-1, 0, 0.3, from - 0.01, from + REACTION.rise.safe, downTime() - 0.01]) assert.ok(!gettingUpSafely(t), `${t} can be hit`)
  for (const t of [from, from + 0.2, from + REACTION.rise.safe - 0.01]) assert.ok(gettingUpSafely(t), `${t} cannot`)
  assert.ok(REACTION.rise.safe < REACT.down.rise, 'it ends before they stand')
}
assert.equal(getUpFor('stone', 0), 'roll')
assert.equal(getUpFor('gale', 1), 'kipup')
{
  const m = new ReactionMachine()
  const ups = [0, 1, 2, 3].map(() => {
    m.hit({ tier: 'down', side: 'front', essence: 'flame' })
    const u = m.getUp
    m.step(9)
    return u
  })
  assert.deepEqual(ups, ['kipup', 'roll', 'kipup', 'roll'], 'they take turns')
}
{
  // the roll starts on the shoulders, never runs backward or jumps, and ends standing
  near(rollAt(REACTION.rise.from), REACTION.roll.from, 1e-9, 'start')
  near(rollAt(TIME.down), REACTION.roll.to, 1e-9, 'end')
  near(rollAt(99), REACTION.roll.to, 1e-9, 'and stays there')
  for (let t = REACTION.rise.from; t < TIME.down; t += 1 / 60) {
    const d = rollAt(t + 1 / 60) - rollAt(t)
    assert.ok(d >= 0 && d < 0.05, `the roll at ${t}: ${d}`)
  }
}

// ---- one blow after another
{
  const m = new ReactionMachine()
  m.hit({ tier: 'launch', side: 'front', essence: null })
  m.step(0.1)
  assert.ok(!m.hit({ tier: 'light', side: 'left', essence: null }), 'a jab does not stop a throw')
  const before = { ...m.pose(makePose()) }
  assert.ok(m.hit({ tier: 'down', side: 'front', essence: null }), 'a harder blow does')
  const after = m.pose(makePose())
  for (const c of CHANNELS) near(after[c], before[c], 1e-6, `${c} does not jump as it takes over`)
  m.step(0.2)
  assert.ok(!m.hit({ tier: 'launch', side: 'front', essence: null }), 'nobody is launched off their back')
}
{
  // half way through a Gale turn it goes on the short way
  const m = new ReactionMachine()
  m.hit({ tier: 'launch', side: 'front', essence: 'gale' })
  m.step(0.32)
  assert.ok(m.pose(makePose()).spin > Math.PI)
  m.hit({ tier: 'down', side: 'front', essence: null })
  assert.ok(Math.abs(m.pose(makePose()).spin) <= Math.PI)
}
{
  // somebody who moves again is let go of quickly; a flinch stays, smaller, under the move
  const m = new ReactionMachine()
  m.hit({ tier: 'launch', side: 'front', essence: null })
  m.step(0.1)
  for (let i = 0; i < 20; i++) m.step(1 / 60, true)
  assert.ok(!m.blow)
  m.hit({ tier: 'light', side: 'front', essence: null })
  for (let i = 0; i < 3; i++) m.step(1 / 60, true)
  const k = m.pose(makePose()).pitch / at('light', 0.05).pitch
  assert.ok(k > 0.35 && k < 0.9, `under a move: ${k}`)
}

// ---- the poses: at rest at both ends, no jumps, within what a body can do
for (const tier of TIERS) for (const side of SIDES) for (const e of ESSENCES) {
  const dt = 1 / 240
  let was = at(tier, 0, side, e)
  for (let t = dt; t <= TIME[tier] + dt; t += dt) {
    const p = at(tier, t, side, e)
    for (const c of CHANNELS) {
      assert.ok(Number.isFinite(p[c]))
      const full = c === 'spin' && t >= TIME[tier]
      const step = full ? Math.sin(p[c] - was[c]) : p[c] - was[c]
      assert.ok(Math.abs(step) < (c === 'spin' ? 0.12 : 0.06), `${tier} ${side} ${e} ${c} at ${t.toFixed(3)} jumps ${step}`)
    }
    for (const [c, r] of [['pitch', LIMIT.spine], ['roll', LIMIT.side], ['twist', LIMIT.twist], ['headPitch', LIMIT.neck], ['headRoll', LIMIT.neck], ['armOutL', LIMIT.shoulder], ['armOutR', LIMIT.shoulder], ['armFwdR', LIMIT.shoulder]] as const)
      assert.ok(p[c] >= r[0] - 1e-9 && p[c] <= r[1] + 1e-9, `${c} within its limits`)
    assert.ok(p.elbow >= 0 && p.tuck >= 0, 'joints only ever bend further')
    assert.ok(p.lift >= 0, 'nobody goes into the ground')
    was = p
  }
}
{
  const p = makePose()
  p.pitch = 9
  p.headRoll = -9
  limitPose(p)
  assert.equal(p.pitch, LIMIT.spine[1])
  assert.equal(p.headRoll, LIMIT.neck[0])
}

// a blow pushes away from where it came
assert.ok(at('light', 0.045).pitch < 0 && at('light', 0.045, 'back').pitch > 0)
assert.ok(at('light', 0.045, 'left').roll > 0 && at('light', 0.045, 'right').roll < 0)
assert.ok(at('medium', 0.14).hipZ < 0 && at('medium', 0.17).footZ < 0, 'the hips go back and a foot after them')
// the head comes after the chest
assert.ok(at('light', 0.015).pitch < 0 && at('light', 0.015).headPitch === 0)
// harder is further down the body: a flinch leaves the feet alone, only a throw leaves the ground
assert.equal(most('light', 'footZ'), 0)
assert.equal(most('light', 'drop'), 0)
assert.ok(most('medium', 'footZ') > 0.1 && most('medium', 'lift') === 0)
assert.ok(most('launch', 'lift') > 0.3 && most('launch', 'lift') > most('down', 'lift'))
{
  // down, a smaller hop, and down for good
  const L = REACTION.launch
  near(at('launch', L.air).lift, 0, 1e-6, 'on the ground')
  const hop = at('launch', L.air + L.bounce / 2).lift
  assert.ok(hop > 0.03 && hop < most('launch', 'lift') / 3, `a bounce: ${hop}`)
  assert.equal(at('launch', L.air + L.bounce + 0.05).lift, 0)
}

// ---- the elements
{
  const mid = REACTION.launch.air + REACTION.launch.bounce / 2
  assert.ok(at('launch', mid, 'front', 'stone').lift > at('launch', mid).lift * 2, 'Stone: the ground throws them back')
  assert.ok(most('launch', 'lift', 'front', 'stone') < most('launch', 'lift'))
  assert.ok(most('medium', 'footZ', 'front', 'tide') > most('medium', 'footZ') * 1.5, 'Tide: a long slide')
  assert.ok(most('medium', 'elbow', 'front', 'flame') > 0.3 && most('medium', 'elbow') === 0, 'Flame: the arms come in over the burn')
  assert.ok(most('launch', 'lift', 'front', 'gale') > most('launch', 'lift') * 1.3, 'Gale: carried high')
  near(at('launch', REACTION.launch.air, 'front', 'gale').spin, Math.PI * 2, 1e-6, 'Gale: once round')
  for (const e of ESSENCES) if (e !== 'gale') assert.equal(most('launch', 'spin', 'front', e), 0)
  assert.deepEqual(Object.keys(ACCENT).sort(), ['flame', 'gale', 'plain', 'stone', 'tide'])
}

// ---- elbows and knees: never locked, never folded flat, the bones as long as they were
for (const [a, b] of [[0.28, 0.25], [0.44, 0.42]]) {
  near(flexOf(a, b, a + b), 0, 1e-6, 'straight')
  near(flexOf(a, b, Math.hypot(a, b)), Math.PI / 2, 1e-6, 'square')
  for (const range of [LIMIT.elbow, LIMIT.knee]) {
    for (let d = 0; d < 1.2; d += 0.01) {
      const to = limitReach(a, b, d, range)
      const flex = flexOf(a, b, to)
      assert.ok(flex >= range[0] - 1e-6 && flex <= range[1] + 1e-6, `${d}: ${flex}`)
      const [x, y] = middle(a, b, to)
      near(Math.hypot(x, y), a, 1e-9, 'the first bone')
      near(Math.hypot(to - x, y), b, 1e-9, 'the second')
    }
    // keeping a straight limb off its lock moves the hand or foot by next to nothing
    assert.ok(a + b - reachOf(a, b, range[0]) < 0.003)
  }
}

console.log('hit-reactions: ok')

import assert from 'node:assert/strict'
import { FLIP, FLIP_TURN, flipSpin } from '../../../game/flip-arc.ts'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { CHAIN, CHAINS, FINISHERS, FLIP_CANCEL, finisherFront, finisherHalf, finisherHits, strikeHits } from './comboChains.ts'
import { ComboChain, flipOfMove, type FlipView } from './comboStateMachine.ts'

// ---- the numbers hang together
const names = new Set<string>()
for (const f of FACTION_IDS) {
  assert.equal(CHAINS[f].length, CHAIN.length)
  CHAINS[f].forEach((s, i) => {
    names.add(s.name)
    assert.ok(s.hitAt > 0.1 && s.hitAt < s.dur, `${s.name} lands inside itself`)
    if (i === CHAIN.length - 1) return
    assert.ok(s.linkFrom > s.hitAt, `${s.name}: nothing takes over before it lands`)
    assert.ok(s.linkFrom < s.dur && s.linkTo > s.dur, `${s.name}: the window opens in the recovery and outlasts it`)
  })
  const end = CHAINS[f][2]
  assert.ok(end.damage > CHAINS[f][1].damage * 1.4, 'the finisher is worth going for')
}
assert.equal(names.size, 12, 'every strike has a name of its own')

/** Plays presses (seconds) and a flip against a chain; what happened, with its time. */
function play(f: FactionId, fps: number, seconds: number, presses: number[], flip: { at: number; time: number; dir: FlipView['dir'] } | null = null): { log: string[]; at: number[]; chain: ComboChain } {
  const chain = new ComboChain(f)
  const log: string[] = [], at: number[] = []
  const left = [...presses]
  let gone = false
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    const t = i / fps
    while (left.length && left[0] <= t + 1e-9) {
      left.shift()
      chain.press()
    }
    const u = flip && !gone ? (t - flip.at) / flip.time : -1
    for (const e of chain.step(1 / fps, u >= 0 && u < 1 ? { dir: flip!.dir, turned: flipSpin(u, flip!.dir) } : null)) {
      if (e.kind === 'flip-cancel') gone = true
      log.push(e.kind === 'flip-cancel' ? `cancel ${e.dir}` : `${e.kind} ${e.index}`)
      at.push(e.kind === 'hit' ? t + 1 / fps - e.late : t)
    }
  }
  return { log, at, chain }
}
const FULL = ['strike 0', 'hit 0', 'strike 1', 'hit 1', 'strike 2', 'hit 2', 'end 2']

// ---- pressed in time: three strikes, at the same moments on every screen
for (const f of FACTION_IDS) {
  const [a, b] = CHAINS[f]
  const presses = [0, a.linkFrom - 0.05, a.linkFrom + b.linkFrom - 0.05]
  const slow = play(f, 30, 3, presses), fast = play(f, 144, 3, presses)
  assert.deepEqual(slow.log, FULL, `${f}: the whole chain`)
  assert.deepEqual(fast.log, FULL)
  const hits = (r: typeof slow): number[] => r.at.filter((_, i) => r.log[i].startsWith('hit'))
  const should = [a.hitAt, a.linkFrom + b.hitAt, a.linkFrom + b.linkFrom + CHAINS[f][2].hitAt]
  hits(fast).forEach((t, i) => assert.ok(Math.abs(t - should[i]) < 0.02, `${f} blow ${i} at ${t}, not ${should[i]}`))
  hits(slow).forEach((t, i) => assert.ok(Math.abs(t - should[i]) < 0.05, `${f} blow ${i} at 30 fps`))
  assert.equal(slow.chain.phase, 'ready')
}

// one press is one strike; a press long before the window is forgotten; a late one still goes on; a very late one begins again
{
  const [a] = CHAINS.stone
  assert.deepEqual(play('stone', 60, 2, [0]).log, ['strike 0', 'hit 0', 'end 0'])
  assert.deepEqual(play('stone', 60, 2, [0, 0.02]).log, ['strike 0', 'hit 0', 'end 0'])
  assert.deepEqual(play('stone', 60, 2, [0, a.dur + 0.2]).log.slice(0, 4), ['strike 0', 'hit 0', 'end 0', 'strike 1'])
  assert.deepEqual(play('stone', 60, 2, [0, a.linkTo + 0.05]).log.slice(0, 4), ['strike 0', 'hit 0', 'end 0', 'strike 0'])
}
// nothing follows a finisher until it has been got up from, however hard the button is hammered
for (const f of FACTION_IDS) {
  const mash = play(f, 60, 4, Array.from({ length: 60 }, (_, i) => i / 15))
  assert.deepEqual(mash.log.slice(0, 8), [...FULL, 'strike 0'], `${f}: hammered`)
  const gap = mash.at[7] - mash.at[4]
  assert.ok(gap >= CHAINS[f][2].dur + CHAIN.rest - 0.02, `${f}: rest`)
}
// one long tick does it all, in order
{
  const c = new ComboChain('gale')
  c.press()
  const e = c.step(0.5).map((x) => x.kind)
  assert.deepEqual(e, ['strike', 'hit', 'end'])
}

// ---- out of a flip
for (const dir of ['back', 'left', 'right', 'front'] as const) {
  for (const press of [0.1, 0.4, 0.7]) {
    const r = play('flame', 60, 2, [press], { at: 0, time: FLIP.time, dir })
    assert.deepEqual(r.log.slice(0, 3), [`cancel ${dir}`, `strike ${FLIP_CANCEL.enter}`, `hit ${FLIP_CANCEL.enter}`], `${dir} pressed at ${press}`)
    assert.ok(flipSpin(r.at[0] / FLIP.time, dir) >= FLIP_CANCEL.turned - 0.001, 'never while upside down')
    assert.ok(r.at[0] < FLIP.time - 0.05 || press > 0.65, 'and before the flip has run out')
  }
  assert.ok(FLIP_TURN[dir].spot < 1)
}
// and on into the finisher
{
  const enter = 0.62
  const r = play('tide', 60, 3, [0.3, enter + CHAINS.tide[1].linkFrom], { at: 0, time: FLIP.time, dir: 'back' })
  assert.deepEqual(r.log, ['cancel back', 'strike 1', 'hit 1', 'strike 2', 'hit 2', 'end 2'])
}
// a strike that landed is remembered through the flip; one that had not is lost
{
  const [a, b] = CHAINS.gale
  const second = a.linkFrom + b.hitAt + 0.05
  const r = play('gale', 60, 3, [0, a.linkFrom, second + 0.3], { at: second, time: FLIP.time, dir: 'left' })
  assert.deepEqual(r.log.slice(0, 8), ['strike 0', 'hit 0', 'strike 1', 'hit 1', 'end 1', 'cancel left', 'strike 2', 'hit 2'])
  const lost = play('gale', 60, 3, [0, 0.5], { at: 0.05, time: FLIP.time, dir: 'left' })
  assert.deepEqual(lost.log.slice(0, 4), ['strike 0', 'end 0', 'cancel left', 'strike 1'])
}
// a flip nobody presses in changes nothing; one just over still counts; later it is an ordinary first strike
assert.deepEqual(play('stone', 60, 2, [], { at: 0, time: 0.7, dir: 'back' }).log, [])
assert.equal(play('stone', 60, 2, [0.8], { at: 0, time: 0.7, dir: 'back' }).log[0], 'strike 1')
assert.equal(play('stone', 60, 2, [1.1], { at: 0, time: 0.7, dir: 'back' }).log[0], 'strike 0')
// a host that goes on reporting the flip it was told to let go of does not start another
{
  const c = new ComboChain('flame')
  c.press()
  const flip: FlipView = { dir: 'back', turned: 1 }
  let strikes = 0
  for (let i = 0; i < 60; i++) strikes += c.step(1 / 60, flip).filter((e) => e.kind === 'strike').length
  assert.equal(strikes, 1)
}
// the game's own flip, read
assert.equal(flipOfMove({ flipT: -1, flipDir: 'back' }), null)
assert.equal(flipOfMove({ flipT: FLIP.time, flipDir: 'left' })!.turned, 1)

// broken off, and another element
{
  const c = new ComboChain('flame')
  c.press()
  c.step(0.1)
  assert.equal(c.phase, 'windup')
  assert.equal(c.canFlip, false)
  c.interrupt()
  assert.equal(c.phase, 'ready')
  assert.deepEqual(c.step(1).map((e) => e.kind), [], 'the blow never lands')
  c.press()
  c.step(0.1)
  c.attune('gale')
  assert.equal(c.phase, 'ready')
}

// ---- where the finishers hit
for (const f of FACTION_IDS) {
  const F = FINISHERS[f]
  assert.equal(finisherFront(f, 0), 0)
  assert.equal(finisherFront(f, F.run), F.reach)
  assert.equal(finisherFront(f, F.life), F.reach)
  for (const yaw of [0, 1.1, -2.5]) {
    const at = (ahead: number, left: number): [number, number] => [Math.sin(yaw) * ahead + Math.cos(yaw) * left, Math.cos(yaw) * ahead - Math.sin(yaw) * left]
    const times = (dx: number, dz: number, dt: number): number => {
      let n = 0
      for (let was = -1, age = 0; age < F.life; was = age, age += dt) if (finisherHits(f, yaw, dx, dz, was, age)) n++
      return n
    }
    for (const dt of [1 / 30, 1 / 120]) {
      for (const ahead of [0.2, 1, 3, F.reach]) assert.equal(times(...at(ahead, 0), dt), 1, `${f}: once at ${ahead} m`)
      assert.equal(times(...at(3, finisherHalf(f, 3) + 0.2), dt), 1, `${f}: its edge`)
      assert.equal(times(...at(3, finisherHalf(f, 3) + 0.6), dt), 0, `${f}: beside it`)
      assert.equal(times(...at(-1, 0), dt), 0, `${f}: behind`)
      assert.equal(times(...at(F.reach + 0.6, 0), dt), 0, `${f}: past its end`)
    }
  }
}
assert.ok(strikeHits(CHAINS.flame[0], 0, 0, 2))
assert.ok(!strikeHits(CHAINS.flame[0], 0, 0, -2))
assert.ok(!strikeHits(CHAINS.flame[0], 0, 0, 3))

console.log('elemental combo chains: ok')

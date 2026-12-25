// Four elements that are fair to each other, a foe who takes turns, and a win or a loss that is told once and cleanly.
import assert from 'node:assert/strict'
import { newBendFighter, carryFighter, newCarry, stepFighter } from '../../game/bending-fight.ts'
import { BEND_KITS, WALL_MOVES, type BendMoveId } from '../../game/bending-moves.ts'
import { newBendWorld, stepBendWorld } from '../../game/bending-world.ts'
import { press } from '../../game/bending.ts'
import type { Difficulty } from '../../game/bot-skill.ts'
import {
  DUEL_ELEMENT, DUEL_PACE, attackBegan, blowLead, duelHealth, mayAttack, newFoePace, openRound, showElement, stepFoePace, type AttackKind,
} from '../../game/duel-pace.ts'
import { DUEL, newDuel, stepDuel } from '../../game/duel.ts'
import { MIGHT } from '../../game/element-might.ts'
import { ELEMENTS, type ElementId } from '../../game/elements.ts'
import { resist, strikeFor } from '../../game/sim.ts'
import { BALANCE, OPENING_PACE, applyBalance } from './balance.ts'
import { OPENING, Opening, Scorer, newTally, tipFor, verdict, wordsFor, type DuelNow } from './rules.ts'

const DT = 1 / 60
const ELS: ElementId[] = ['earth', 'fire', 'water', 'air']
const SKILLS: Difficulty[] = ['recruit', 'samurai', 'shogun', 'master']
const rng = (n: number) => () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
const spread = (a: readonly number[]): number => Math.max(...a) / Math.min(...a)
const mean = (a: readonly number[]): number => a.reduce((n, v) => n + v, 0) / a.length

// ---- the numbers are laid on, and come off again -------------------------------------------------------------------
const before = JSON.stringify([DUEL_ELEMENT, DUEL_PACE])
applyBalance()()
assert.equal(JSON.stringify([DUEL_ELEMENT, DUEL_PACE]), before, 'nothing of it is left once the feature is gone')
const restore = applyBalance()
for (const el of ELS) assert.equal(DUEL_ELEMENT[el].power, BALANCE[el].power)

// ---- the four elements: what every move of theirs takes off every foe ------------------------------------------------

/** One move at a foe `d` m away who stands still: the health it takes in a Duel, its burn included. */
function takes(me: ElementId, id: BendMoveId, foe: ElementId, d: number): number {
  const w = newBendWorld(3)
  w.open = { mark: 2, solid: () => false, wide: DUEL_ELEMENT[me].reach }
  const a = newBendFighter(1, 0)
  a.body.el = me
  const it = newBendFighter(2, 1).body
  it.z = d
  const c = newCarry()
  let lost = 0
  let burning = 0
  let dps = 0
  press(a.state, id)
  for (let t = 0; t < 4; t += DT) {
    stepFighter(w, a, DT, { grounded: true, stun: 0, live: true }, Math.atan2(it.x - a.body.x, it.z - a.body.z), [a.body, it])
    carryFighter(w, a, DT, 0, 0, it, c)
    a.body.x += c.vx * DT
    a.body.z += c.vz * DT
    a.body.y = Math.max(0, c.y) + a.air
    stepBendWorld(w, DT, [a.body, it])
    for (const h of w.hits) {
      const s = resist(foe, strikeFor(me, h.damage * DUEL_ELEMENT[me].power, false))
      lost += s.damage * MIGHT.damage.captain
      if (s.burn > burning) {
        burning = s.burn
        dps = s.burnDps
      }
    }
    if (burning > 0) {
      lost += dps * DT
      burning -= DT
    }
    w.hits.length = w.fx.length = 0
  }
  return lost
}

{
  const REACH = [1.6, 3.2, 5.5]
  const kits = ELS.map((me) => {
    // (a wall is a shelter first: it strikes when it is sent off)
    const moves = BEND_KITS[me].order.filter((id) => id !== 'dodge' && !WALL_MOVES.includes(id))
    return moves.map((id) => {
      const most = Math.max(...REACH.map((d) => takes(me, id, me === 'air' ? 'water' : 'air', d)))
      assert.ok(most >= 8, `${me}: ${id} takes health: ${most.toFixed(1)}`)
      assert.ok(most < 126, `${me}: ${id} alone does not end a round: ${most.toFixed(1)}`)
      return most
    })
  })
  const kit = kits.map(mean)
  assert.ok(spread(kit) < 1.35, `a move takes, on average: ${ELS.map((e, i) => `${e} ${kit[i].toFixed(1)}`).join(', ')}`)

  // how many of its own average moves each needs for each foe: nobody is out of anybody's reach
  for (const foe of ELS) {
    const hp = duelHealth(foe, ELEMENTS[foe].playerHp, ELEMENTS[foe].playerHp)
    const need = ELS.filter((e) => e !== foe).map((me) => hp / (kit[ELS.indexOf(me)] * resist(foe, strikeFor(me, 1, false)).damage))
    assert.ok(spread(need) < 1.4, `${foe} is felled by ${need.map((n) => n.toFixed(1)).join(' / ')} moves`)
    assert.ok(Math.min(...need) > 1.8 && Math.max(...need) < 5, `${foe}: ${need.map((n) => n.toFixed(1)).join(' / ')}`)
  }
  // what a blow has to get through: Stone's skin counts as health
  assert.ok(spread(ELS.map((e) => BALANCE[e].health / resist(e, strikeFor('water', 1, false)).damage)) < 1.25)
}

// ---- the foe: turns, not a stream ------------------------------------------------------------------------------------

/** A foe who does whatever it may the moment it may, big things first, for `sec` seconds. */
function greedy(el: ElementId, skill: Difficulty, sec: number): { t: number; kind: AttackKind }[] {
  const p = newFoePace(el, skill)
  const rnd = rng(11)
  const out: { t: number; kind: AttackKind }[] = []
  let busy = 0
  for (let t = 0; t < sec; t += DT) {
    busy -= DT
    stepFoePace(p, DT, { held: false, busy: busy > 0, stunned: false }, rnd())
    if (p.tell === 0) {
      attackBegan(p, 'element')
      out.push({ t, kind: 'element' })
      continue
    }
    for (const kind of ['heavy', 'charge', 'element', 'chain'] as const) {
      if (!mayAttack(p, kind)) continue
      if (kind === 'element') showElement(p)
      else {
        attackBegan(p, kind)
        out.push({ t, kind })
        busy = 0.8
      }
      break
    }
  }
  return out
}

for (const skill of SKILLS) {
  const count: Partial<Record<ElementId, number>> = {}
  for (const el of ELS) {
    const went = greedy(el, skill, 120)
    count[el] = went.length
    assert.ok(went[0].t >= OPENING_PACE.grace - DT * 1.5, `${el} ${skill} leaves the opening alone: ${went[0].t.toFixed(2)}`)
    assert.ok(!went.some((w) => w.kind === 'heavy' && w.t < DUEL_PACE.first.heavy - DT * 2), 'nothing heavy straight away')
    // the only attacks a guard cannot stop (a full charge, a red-ring attack, the Surge's) are all of this kind
    const heavy = went.filter((w) => w.kind === 'heavy').map((w) => w.t)
    assert.ok(heavy.length > 5, `${el} ${skill} still has them`)
    for (let i = 1; i < heavy.length; i++) assert.ok(heavy[i] - heavy[i - 1] >= 3.2, `${el} ${skill}: two unblockable attacks ${(heavy[i] - heavy[i - 1]).toFixed(2)} s apart`)
    assert.ok(heavy.length / went.length < 0.5, `${el} ${skill}: ${heavy.length} of ${went.length} are heavy`)
    for (let i = 1; i < went.length; i++) assert.ok(went[i].t - went[i - 1].t >= 0.4, `${el} ${skill} rests between any two`)
    const q = newFoePace(el, skill)
    assert.ok(blowLead(q, 0.1, true) >= 0.27 && showElement(q) >= 0.3, 'and each is shown first')
  }
  for (const el of ELS) if (el !== 'earth') assert.ok(count.earth! < count[el]!, `${skill}: Stone comes least often (${JSON.stringify(count)})`)
  assert.ok(spread(ELS.map((e) => count[e]!)) < 1.6)
}
{
  // Stone on Medium: one attack every two seconds at most, one that no guard stops every seven
  const went = greedy('earth', 'samurai', 120)
  assert.ok(went.length <= 60, `${went.length} in two minutes`)
  assert.ok(went.filter((w) => w.kind === 'heavy').length <= 17)
  // each round opens anew
  const p = newFoePace('earth', 'master')
  attackBegan(p, 'heavy')
  openRound(p)
  assert.ok(p.grace === OPENING_PACE.grace && p.live === null && (['chain', 'heavy', 'element', 'charge'] as const).every((k) => !mayAttack(p, k)))
}
restore()

// ---- winning and losing ------------------------------------------------------------------------------------------------

/** A whole match by the Duel's own rules, seen as a frame sees it; `plan`: who takes each round. */
function play(plan: ('me' | 'foe' | 'both')[], rounds: 1 | 3 | 5, match = 7) {
  const s = newDuel(rounds)
  const score = new Scorer()
  const shown: string[] = []
  const hp = [120, 112]
  let phase = 'play'
  let began = 0
  const see = (): DuelNow => ({
    active: true, phase: s.phase, round: s.round, wins: [...s.wins], status: s.status,
    player: { id: match, x: 0, z: 0, hp: hp[0], alive: hp[0] > 0 }, foe: { id: match + 1, x: 2, z: 0, hp: hp[1], maxHp: 112, alive: hp[1] > 0 },
  })
  for (let t = 0; t < 400 && phase !== 'ended'; t += DT) {
    if (s.phase === 'fight' && s.phaseT < 99) {
      const who = plan[s.round - 1]
      // (a blow every half second, 30 each)
      if (Math.floor(s.t / 0.5) > Math.floor((s.t - DT) / 0.5)) {
        if (who !== 'foe') hp[1] -= 30
        if (who !== 'me') hp[0] -= who === 'both' ? 32.2 : 30
      }
    }
    const ev = stepDuel(s, DT, Math.max(0, hp[0]) / 120, Math.max(0, hp[1]) / 112)
    if (ev === 'next') [hp[0], hp[1]] = [120, 112]
    if (s.phase === 'done') phase = 'ended'
    if (score.step(see())) began++
    const v = verdict(phase, see())
    if (v) shown.push(v)
  }
  assert.equal(began, 1, 'one match, one tally')
  return { s, tally: score.tally, shown, score, see }
}

{
  const won = play(['me', 'foe', 'me'], 3)
  assert.deepEqual(won.shown, ['win'], 'told when the match is over, and not before')
  assert.deepEqual(won.tally.rounds, ['won', 'lost', 'won'])
  // the health of a new round is no healing and no harm; what is over the end of a bar was not dealt
  assert.equal(won.tally.dealt, 224)
  assert.equal(won.tally.taken, 120)
  assert.equal(won.tally.landed, 8)
  assert.equal(won.tally.struck, 4)
  assert.equal(won.tally.best, 30)

  // a round in which no frame was drawn (a phone that stood still) is in the score all the same
  const slow = new Scorer()
  const at = (round: number, phase: DuelNow['phase'], wins: [number, number]): DuelNow => ({ ...won.see(), round, phase, wins, status: 'play' })
  slow.step(at(1, 'fight', [0, 0]))
  slow.step(at(1, 'outro', [1, 0]))
  slow.step(at(2, 'intro', [1, 0]))
  slow.step(at(2, 'outro', [2, 0]))
  slow.step(at(2, 'done', [2, 0]))
  assert.deepEqual(slow.tally.rounds, ['won', 'won'])

  const lost = play(['foe', 'foe'], 3)
  assert.deepEqual(lost.shown, ['loss'])
  assert.deepEqual(lost.tally.rounds, ['lost', 'lost'])
  assert.equal(lost.tally.dealt, 0)
  assert.deepEqual(play(['me'], 1).shown, ['win'])
  assert.deepEqual(play(['both', 'me', 'foe', 'foe'], 5).tally.rounds.slice(0, 2), ['draw', 'won'])

  // a rematch is a new fighter: nothing of the last match is in it
  const again: DuelNow = { ...won.see(), phase: 'intro', round: 1, wins: [0, 0], status: 'play', player: { ...won.see().player!, id: 40, hp: 120 } }
  assert.ok(won.score.step(again))
  assert.deepEqual(won.score.tally, newTally(40))
  assert.equal(verdict('intro', again), null, 'and the card goes')
  // practice, a team fight, or a match somebody left: nobody has won
  assert.equal(verdict('ended', { ...again, phase: 'fight' }), null)
  assert.equal(verdict('ended', { active: false }), null)
  assert.equal(verdict('ending', won.see()), null, 'the last blow is watched first')
  assert.ok(DUEL.outro > 0)
}
{
  // a burn is damage, but no blow
  const s = new Scorer()
  const d = (hp: number): DuelNow => ({ active: true, phase: 'fight', round: 1, wins: [0, 0], status: 'play', player: { id: 1, x: 0, z: 0, hp, alive: true }, foe: { id: 2, x: 0, z: 0, hp: 100, maxHp: 100, alive: true } })
  for (const hp of [100, 99.5, 99, 98.5, 80]) s.step(d(hp))
  assert.ok(s.tally.taken === 20 && s.tally.struck === 1)
}
{
  const t = { ...newTally(1), rounds: ['lost', 'won', 'lost'] as ('won' | 'lost')[] }
  assert.deepEqual(wordsFor('win', 'water', 'earth', { ...t, rounds: ['won', 'won'] }), { title: 'Victory', line: 'You beat the Stone fighter, rounds two to none.', tip: '' })
  const l = wordsFor('loss', 'air', 'rival-fire', t)
  assert.equal(l.title, 'Defeat')
  assert.equal(l.line, 'You lost to the Flame rival, rounds one to two.')
  assert.ok(l.tip.length > 10)
  const tips = [{ landed: 2, struck: 9 }, { landed: 9, struck: 9, dealt: 200, taken: 210 }, { landed: 9, struck: 9, dealt: 90, taken: 240 }].map((o) => tipFor({ ...t, ...o }))
  assert.equal(new Set(tips).size, 3)
  assert.ok(tips.every((s) => s.length < 90), 'one line or two on a phone')
}

// ---- the foe's opening ---------------------------------------------------------------------------------------------------
{
  const o = new Opening()
  assert.equal(o.step(0.1, true), 0, 'a flinch is none')
  assert.equal(o.step(0.8, true), 1)
  assert.ok(Math.abs(o.step(0.4, true) - 0.5) < 1e-9, 'it runs out')
  assert.equal(o.step(0.9, true), 1, 'staggered again')
  let was = 1
  for (let s = 0.9; s > 0; s -= DT) {
    const k = o.step(s, true)
    assert.ok(k <= was + 1e-9)
    was = k
  }
  assert.equal(o.step(0, true), 0)
  assert.equal(o.step(1, false), 0, 'never between rounds')
  assert.ok(OPENING.least > 0.1, 'nor for the hold the Duel keeps both in before a round')
}

console.log('duel balance: four fair elements, a foe who takes turns, and one clean Victory or Defeat')

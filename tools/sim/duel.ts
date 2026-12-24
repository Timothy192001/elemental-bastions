// One duel between two computer fighters, without a picture: the game's own light chains (`combo.ts`), heavies and
// enders (`heavy.ts`), guard and parry windows (`guard.ts`), staggers and knockdowns (`hurt.ts`, `react.ts`), element
// strikes (`sim.ts`) and, over them, the tactical rules (`combat/tactical-combat.ts`), wired as `game.ts` wires them.
//
// Both sides obey the tactical rules here (in the game only the player does), or the two ways to play could not be
// compared. Left out, since neither needs them: bending casts, Surge, Balance, auras, ripostes, Shed Step.
// The two stand on a line and always face each other.
// (its pure file: the folder's index brings Three code that plain node cannot strip)
import { gettingUpSafely } from '../../src/combat/hit-reactions/machine.ts'
import {
  blowResult, canDodge, canStart, guardTriangle, makeTactical, noteAction, onDeflect, onGuardBreak, perfectDeflect, stepTactical, type TacticalState,
} from '../../src/game/combat/tactical-combat.ts'
import { COMBOS, COMBO_LAST, cancelCombo, comboActive, comboConnected, cutBlow, makeCombo, stepCombo } from '../../src/game/combo.ts'
import { DUEL } from '../../src/game/duel.ts'
import { ELEMENTS, STAT, type ElementId } from '../../src/game/elements.ts'
import { GUARD, dropGuard, makeGuard, resolveGuard, stepGuard, wasPerfect } from '../../src/game/guard.ts'
import { armourTakes, cancelHeavy, enderFor, heavyBusy, heavyHit, heavyMove, lightsDone, makeHeavy, startHeavy, stepHeavy } from '../../src/game/heavy.ts'
import { hitWeight, staggerTime, staggers } from '../../src/game/hurt.ts'
import { MOVE } from '../../src/game/move.ts'
import { downTime, knocksDown } from '../../src/game/react.ts'
import { resist, strikeFor } from '../../src/game/sim.ts'

/** `flow`: reads the foe, parries, dodges heavies, chains and rests. The others press buttons without looking. */
export type SpamStyle = 'spam-light' | 'spam-heavy' | 'spam-mixed'
export const SPAM_STYLES: readonly SpamStyle[] = ['spam-light', 'spam-heavy', 'spam-mixed']
export type Style = 'flow' | SpamStyle

export interface Tally {
  damage: number
  flows: number
  spams: number
  parries: number
  dodged: number
  guardBreaks: number
  winded: number
}

export interface DuelResult {
  /** 0, 1, or -1 for a draw. */
  winner: number
  seconds: number
  timeout: boolean
  /** Health left, 0-1. */
  left: [number, number]
  tally: [Tally, Tally]
}

const DT = 1 / 60
/** A person's hands and eyes: seconds to answer what is seen, and how far off a timed press lands (one sigma). */
const HUMAN = { react: 0.24, spread: 0.05, timing: 0.055 } as const
/** The careful player steps out for breath under `from` stamina, and comes back at `to`. */
const REST = { from: 30, to: 75 }
/** How near two bodies come (m), and what a knock of 1 m/s fades by each second (game.ts). */
const NEAR = 1.1
const DRAG = 3.2
/** game.ts `GUARD_SKID`: a blocked hit pushes at least this much. */
const SKID = 2.2

interface Buttons { light: boolean; heavy: boolean; block: boolean; dodge: boolean; walk: -1 | 0 | 1 }

const NOTHING: Buttons = { light: false, heavy: false, block: false, dodge: false, walk: 0 }

interface Fighter {
  el: ElementId
  style: Style
  x: number
  /** knock, m/s */
  k: number
  hp: number
  max: number
  tac: TacticalState
  combo: ReturnType<typeof makeCombo>
  heavy: ReturnType<typeof makeHeavy>
  guard: ReturnType<typeof makeGuard>
  stun: number
  sinceStagger: number
  downT: number
  sinceDown: number
  dodgeT: number
  dodgeCd: number
  burn: number
  burnDps: number
  slow: number
  /** the blow being thrown: when it began and when it lands (match time) */
  began: number
  lands: number
  blow: 'light' | 'heavy' | null
  tally: Tally
  mind: Mind
}

interface Mind {
  /** the foe's blow last read, when it was understood, and the press planned for it */
  read: number
  press: number
  until: number
  answer: 'parry' | 'dodge' | null
  /** open to strike until; resting for breath; heavy held until */
  opening: number
  resting: boolean
  /** fights on without stepping out for breath */
  tireless: boolean
  next: number
  pick: 'light' | 'heavy' | 'dodge'
}

function make(el: ElementId, style: Style, x: number): Fighter {
  const def = ELEMENTS[el]
  return {
    el, style, x, k: 0, hp: def.playerHp, max: def.playerHp, tac: makeTactical(), combo: makeCombo(), heavy: makeHeavy(el), guard: makeGuard(),
    stun: 0, sinceStagger: 99, downT: -1, sinceDown: 99, dodgeT: -1, dodgeCd: 0, burn: 0, burnDps: 0, slow: 0, began: -1, lands: -1, blow: null,
    tally: { damage: 0, flows: 0, spams: 0, parries: 0, dodged: 0, guardBreaks: 0, winded: 0 },
    mind: { read: -1, press: -1, until: -1, answer: null, opening: -1, resting: false, tireless: false, next: 0, pick: 'light' },
  }
}

export function runDuel(a: { el: ElementId; style: Style }, b: { el: ElementId; style: Style }, rnd: () => number): DuelResult {
  const f: [Fighter, Fighter] = [make(a.el, a.style, -DUEL.apart / 2), make(b.el, b.style, DUEL.apart / 2)]
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
  const late = [rnd() * HUMAN.react, rnd() * HUMAN.react]
  let t = 0
  while (t < DUEL.roundTime && f[0].hp > 0 && f[1].hp > 0) {
    t += DT
    // (both decide on the same moment; who acts first is drawn each tick, and nobody starts on the very same one)
    const press = f.map((me, i) => (t < late[i] ? NOTHING : decide(me, f[1 - i], t, rnd, gauss)))
    const first = rnd() < 0.5 ? 0 : 1
    for (const i of [first, 1 - first]) act(f[i], f[1 - i], press[i], t)
    settle(f[0], f[1])
  }
  const left: [number, number] = [Math.max(0, f[0].hp / f[0].max), Math.max(0, f[1].hp / f[1].max)]
  return {
    winner: left[0] === left[1] ? -1 : left[0] > left[1] ? 0 : 1, seconds: t, timeout: left[0] > 0 && left[1] > 0, left, tally: [f[0].tally, f[1].tally],
  }
}

/**
 * Damage a second on somebody who only stands there: what the rules alone pay for a way of playing, with nothing to
 * read, parry or dodge, and no need to step back for breath.
 */
export function runDummy(el: ElementId, style: Style, rnd: () => number, seconds = 20): number {
  const me = make(el, style, 0)
  const post = make(el, 'flow', NEAR)
  me.mind.tireless = true
  post.hp = Infinity
  for (let t = DT; t < seconds; t += DT) {
    act(me, post, decide(me, post, t, rnd, () => 0), t)
    // (it is stood up again at once, and a held foe would be hit in another way)
    Object.assign(post, { x: me.x + NEAR, k: 0, stun: 0, downT: -1 })
    act(post, me, NOTHING, t)
  }
  return me.tally.damage / seconds
}

// ---- the players ------------------------------------------------------------------------------------------------------

const REACH = (el: ElementId): number => STAT.attackReach + COMBOS[el][0].reach
const idle = (f: Fighter): boolean => f.stun <= 0 && f.dodgeT < 0 && !heavyBusy(f.heavy)

function decide(me: Fighter, foe: Fighter, t: number, rnd: () => number, gauss: () => number): Buttons {
  return me.style === 'flow' ? flow(me, foe, t, gauss) : spam(me, foe, t, rnd)
}

function spam(me: Fighter, foe: Fighter, t: number, rnd: () => number): Buttons {
  const m = me.mind
  const d = Math.abs(foe.x - me.x)
  const out: Buttons = { light: false, heavy: false, block: false, dodge: false, walk: d > NEAR + 0.3 ? 1 : 0 }
  if (d > REACH(me.el)) return out
  if (me.style === 'spam-light') out.light = true
  // (tapped again and again: never held to charge)
  else if (me.style === 'spam-heavy') out.heavy = Math.floor(t / DT) % 4 === 0
  else {
    if (t >= m.next) {
      const r = rnd()
      m.pick = r < 0.6 ? 'light' : r < 0.9 ? 'heavy' : 'dodge'
      m.next = t + 0.15 + rnd() * 0.35
    }
    out[m.pick] = m.pick !== 'heavy' || Math.floor(t / DT) % 4 === 0
  }
  return out
}

function flow(me: Fighter, foe: Fighter, t: number, gauss: () => number): Buttons {
  const m = me.mind
  const d = Math.abs(foe.x - me.x)
  const out: Buttons = { light: false, heavy: false, block: false, dodge: false, walk: 0 }
  const near = d < REACH(foe.el) + 1

  // reads each of the foe's blows once, after it has been in view for as long as an eye needs
  if (foe.blow && foe.began !== m.read && near && t >= foe.began + HUMAN.react + gaussHold(foe.began) * HUMAN.spread) {
    m.read = foe.began
    let at = foe.lands
    let answer: Mind['answer'] = foe.blow === 'heavy' ? 'dodge' : 'parry'
    if (foe.blow === 'light' && at < t + 0.06) {
      // too late for this one: the chain's next is on its way, and its beat is known
      const step = foe.combo.step
      const chain = COMBOS[foe.el]
      if (step >= 0 && step < COMBO_LAST) at = foe.began + chain[step].dur + chain[step + 1].hitAt
      else answer = null
    }
    if (answer === 'dodge' && me.dodgeCd > 0) answer = 'parry'
    m.answer = answer
    // aimed at the middle of the window
    m.press = at - (answer === 'dodge' ? MOVE.dodgeITo / 2 : GUARD.parryWindow / 2) + gauss() * HUMAN.timing
    m.until = at + 0.12
  }
  if (m.answer && t > m.until) m.answer = null
  if (m.answer && t >= m.press) {
    if (m.answer === 'dodge') {
      out.dodge = true
      m.opening = t + 1.1
    } else out.block = true
    return out
  }

  // breath: steps out before it runs dry, comes back when there is enough for a whole chain
  const { stamina } = me.tac
  if (stamina < REST.from && !m.tireless) m.resting = true
  else if (stamina > REST.to) m.resting = false
  const punish = foe.stun > 0.15 || t < m.opening
  if (m.answer) return out
  if (m.resting && !punish) {
    out.walk = d < REACH(foe.el) + 1.2 ? -1 : 0
    return out
  }
  if (d > REACH(me.el) - 0.2) {
    out.walk = 1
    return out
  }
  // Light, Light, Heavy; a heavy at once on a foe who is held
  const done = lightsDone(me.combo.step, me.combo.t, me.combo.step >= 0 ? COMBOS[me.el][me.combo.step].hitAt : 0, me.combo.graceT, me.combo.last)
  const held = foe.stun > heavyMove(me.el, 'neutral').startup + 0.05
  // (a chain that was broken off counts too: a third light would be mashing)
  if (done >= 2 || (me.tac.repeat >= 2 && me.tac.lastButton === 'light' && !comboActive(me.combo)) || (held && done === 0 && me.tac.seq.at(-1) === 'parry')) out.heavy = true
  else out.light = true
  return out
}

/** The same small error for one blow however often it is asked about. */
function gaussHold(seed: number): number {
  const s = Math.sin(seed * 12.9898) * 43758.5453
  return (s - Math.floor(s)) * 2 - 1
}

// ---- the rules ------------------------------------------------------------------------------------------------------

function act(me: Fighter, foe: Fighter, press: Buttons, t: number): void {
  const { tac, combo, heavy, guard } = me
  const hits = COMBOS[me.el]
  const way = Math.sign(foe.x - me.x) || 1
  const free = me.stun <= 0
  me.stun = Math.max(0, me.stun - DT)
  me.sinceStagger += DT
  me.sinceDown += DT
  me.slow = Math.max(0, me.slow - DT)
  me.dodgeCd = Math.max(0, me.dodgeCd - DT)
  if (me.downT >= 0 && (me.downT += DT) > downTime()) me.downT = -1
  if (me.burn > 0) {
    me.burn -= DT
    me.hp -= me.burnDps * DT
    foe.tally.damage += me.burnDps * DT
  }
  stepTactical(tac, DT, true, press.walk !== 0 && free)
  if (me.dodgeT >= 0 && (me.dodgeT += DT) >= MOVE.dodgeTime) {
    me.dodgeT = -1
    me.dodgeCd = MOVE.dodgeCooldown
  }
  if (press.dodge && free && me.dodgeT < 0 && me.dodgeCd <= 0 && !heavyBusy(heavy) && canDodge(tac)) {
    noteAction(tac, 'dodge')
    tired(me)
    cancelCombo(combo)
    dropGuard(guard)
    me.dodgeT = 0
  }

  // Block takes the body out of a blow (game.ts `cutPunch`); no guard while rolling, stunned or in a heavy
  const guards = press.block && idle(me)
  if (guards && comboActive(combo)) cutBlow(combo, hits)
  stepGuard(guard, guards, DT)

  // a heavy: an ender after lights, committed once begun
  if (press.heavy && idle(me) && !guard.holding && canStart(tac, 'heavy')) {
    const done = lightsDone(combo.step, combo.t, combo.step >= 0 ? hits[combo.step].hitAt : 0, combo.graceT, combo.last)
    cancelCombo(combo)
    startHeavy(heavy, me.el, enderFor(done))
    noteAction(tac, 'heavy')
    tired(me)
    me.began = t
    me.lands = t + heavyMove(me.el, heavy.kind).startup + (heavy.kind === 'neutral' ? DT : 0)
    me.blow = 'heavy'
  }
  if (heavyBusy(heavy)) {
    if (me.stun > 0) cancelHeavy(heavy)
    else stepHeavy(heavy, false, DT)
    if (heavy.connected) {
      const h = heavyHit(heavy)
      strike(me, foe, { damage: h.damage, knock: h.move.knock / 6, burn: h.move.burn > 0 ? 1.5 : 1, slow: 1, reach: (h.move.reach - 1) * STAT.attackReach + 0.3, finisher: false, heavy: true, unblockable: h.unblockable })
    }
    if (!heavyBusy(heavy)) me.blow = null
  }

  const light = press.light && idle(me) && !guard.holding && (comboActive(combo) || canStart(tac, 'light'))
  if (me.stun > 0) cancelCombo(combo)
  else {
    stepCombo(combo, hits, light, DT)
    if (combo.started >= 0) {
      noteAction(tac, 'light')
      tired(me)
      me.k += way * hits[combo.started].lunge * DRAG
      me.began = t
      me.lands = t + hits[combo.started].hitAt
      me.blow = 'light'
    }
    if (combo.connected >= 0) strike(me, foe, { ...hits[combo.connected], finisher: combo.connected === COMBO_LAST, heavy: false, unblockable: false })
  }
  if (me.blow === 'light' && !comboActive(combo)) me.blow = null

  // feet
  if (me.stun <= 0) {
    const busy = heavyBusy(heavy) ? 0.3 : comboActive(combo) ? hits[combo.step].move : guard.holding ? GUARD.blockMoveSlow : 1
    // (a heavy and an ender step in to their mark, a dodge goes round it)
    const step = me.dodgeT >= 0 ? 0 : heavyBusy(heavy) && !comboConnected(combo, hits) ? 1 : press.walk
    me.x += way * step * ELEMENTS[me.el].playerSpeed * busy * (me.slow > 0 ? 0.58 : 1) * DT
  }
  me.x += me.k * DT
  me.k *= Math.exp(-DRAG * DT)
}

function tired(f: Fighter): void {
  if (f.tac.event === 'winded') f.tally.winded++
}

interface Blow { damage: number; knock: number; burn: number; slow: number; reach: number; finisher: boolean; heavy: boolean; unblockable: boolean }

/** game.ts `connectSwing` and `hurtFighter`, as far as two duellists need them. */
function strike(by: Fighter, v: Fighter, b: Blow): void {
  const r = blowResult(by.tac)
  if (r.flow) by.tally.flows++
  else if (r.spam) by.tally.spams++
  if (Math.abs(v.x - by.x) > STAT.attackReach + b.reach) return
  if (v.dodgeT >= MOVE.dodgeIFrom && v.dodgeT < MOVE.dodgeITo && guardTriangle(b.heavy ? 'heavy' : 'light', 'dodge') === 'evaded') {
    v.tally.dodged++
    return
  }
  if (gettingUpSafely(v.downT)) return
  const way = Math.sign(v.x - by.x) || 1
  const raw = resist(v.el, strikeFor(by.el, ELEMENTS[by.el].playerDamage * b.damage * r.k, false))
  let knock = raw.knock * b.knock
  const armoured = heavyBusy(v.heavy) && armourTakes(v.heavy)
  if (armoured) knock = 0
  const met = b.unblockable ? 'hit' : resolveGuard(v.guard, -way, 0, -way, 0)
  if (met === 'parried') {
    if (perfectDeflect(v.guard.sincePress, true)) onDeflect(v.tac)
    v.tally.parries++
    v.combo.recoverT = 0
    by.stun = Math.max(by.stun, wasPerfect(v.guard) ? GUARD.perfectStagger : GUARD.parryStagger)
    cancelCombo(by.combo)
    dropGuard(by.guard)
    by.blow = null
    by.k -= way * 5
    return
  }
  const blocked = met === 'blocked'
  if (blocked && b.heavy && guardTriangle('heavy', 'guard') === 'guardBreak') {
    v.stun = Math.max(v.stun, onGuardBreak(v.tac))
    v.sinceStagger = 0
    v.tally.guardBreaks++
    dropGuard(v.guard)
  }
  const damage = raw.damage * (blocked ? GUARD.blockDamage : 1)
  if (blocked) knock = Math.max(knock * GUARD.blockKnock, SKID)
  v.hp -= damage
  by.tally.damage += damage
  v.k += way * knock
  if (blocked) return
  if (raw.burn * b.burn > v.burn) {
    v.burn = raw.burn * b.burn
    v.burnDps = raw.burnDps
  }
  v.slow = Math.max(v.slow, raw.slow * b.slow)
  if (armoured) return
  // a clean hit stops a heavy that is being wound up
  if (v.heavy.phase === 'charge' || v.heavy.phase === 'startup') {
    cancelHeavy(v.heavy)
    v.blow = null
  }
  const floored = knocksDown(knock, false, v.sinceDown)
  if (floored) {
    v.downT = 0
    v.sinceDown = 0
    v.stun = Math.max(v.stun, downTime())
  }
  const weight = hitWeight(damage, v.max, knock, b.finisher)
  if (!staggers(weight, v.sinceStagger, floored || v.downT >= 0)) return
  v.sinceStagger = 0
  v.stun = Math.max(v.stun, staggerTime(weight))
  cancelCombo(v.combo)
  dropGuard(v.guard)
  v.blow = null
}

/** Nobody stands in anybody, and the ring's edge pushes back. */
function settle(a: Fighter, b: Fighter): void {
  const gap = Math.abs(b.x - a.x)
  if (gap < NEAR) {
    const way = Math.sign(b.x - a.x) || 1
    a.x -= (way * (NEAR - gap)) / 2
    b.x += (way * (NEAR - gap)) / 2
  }
  for (const f of [a, b]) f.x = Math.max(-DUEL.ring, Math.min(DUEL.ring, f.x))
}

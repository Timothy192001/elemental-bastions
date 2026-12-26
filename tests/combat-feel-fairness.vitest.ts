// The six combat plugins together: whoever asks, the world is never held for long; nobody is held helpless; in a team fight
// foes take turns; and a thumb's Block and dodge count when they should. Also runs each folder's own node test, so that
// `npm test` has them without a line in package.json (AGENTS.md).
import { execFile } from 'node:child_process'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MERCY, attackBegan, mayAttack, newFoePace, newMercy, openRound, stepFoePace, stepMercy } from '../src/game/duel-pace.ts'
import { GameFeel } from '../src/game/feel.ts'
import { GUARD, makeGuard, resolveGuard, stepGuard } from '../src/game/guard.ts'
import { STUN_CAP, makeStunCap, stepStunCap } from '../src/game/stun-cap.ts'
import { KitRunner, type KitHost } from '../src/game/kit-run.ts'
import { Foes, type Body } from '../src/features/arena-combat-balance/foes.ts'
import { MIND } from '../src/features/arena-combat-balance/rules.ts'
import { TIMING, TimedDodge } from '../src/features/combat-dodge-counter/rules.ts'
import { METER, holds } from '../src/features/combat-feel-hitstop/meter.ts'
import hitstop from '../src/features/combat-feel-hitstop/register.ts'
import { FIGHT, Touches } from '../src/features/mobile-combat-touch-polish/touches.ts'
import { OPENING_PACE, applyBalance } from '../src/features/duel-balance-win-loss/balance.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDERS = ['arena-combat-balance', 'duel-balance-win-loss', 'combat-combos-parry', 'combat-feel-hitstop', 'mobile-combat-touch-polish'] // (combat-dodge-counter has a file of its own)

describe('each folder on its own', () => {
  it.concurrent.each(FOLDERS)('%s', async (f) => {
    await new Promise<void>((done, fail) =>
      execFile(process.execPath, ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', `src/features/${f}/${f}.test.ts`], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done())))
  }, 120_000)
})

// ---- the world held ----------------------------------------------------------------------------------------------------
/** As much of an element as the overlay touches. */
class El {
  children: El[] = []
  parentElement: El | null = null
  dataset = {}
  style = { setProperty() {} }
  setAttribute(): void {}
  append(...list: El[]): void {
    for (const e of list) (e.parentElement = this).children.push(e)
  }
  remove(): void {
    this.parentElement?.children.splice(this.parentElement.children.indexOf(this), 1)
    this.parentElement = null
  }
  animate = () => ({ currentTime: 0, finish() {}, cancel() {}, play() {}, effect: { setKeyframes() {}, updateTiming() {} } })
}

/** A match with the feature mounted. `ask` is what the fight does in each of its own steps. */
function match(plugin: boolean, hz: number, ask: (feel: GameFeel, tick: number) => void) {
  let frozen = false
  let struck = 0
  const page = { createElement: () => new El(), createTextNode: () => new El(), body: new El(), head: new El(), querySelector: () => null }
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', { __bastions: { freezeSim: (on: boolean) => void (frozen = on) } })
  vi.stubGlobal('innerWidth', 844)
  vi.stubGlobal('innerHeight', 390)
  const at = { mode: 'duel', phase: 'play' }
  const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 100)
  const feel = new GameFeel(camera)
  const ctx = {
    camera, element: 'water', paused: false, get mode() { return at.mode }, get phase() { return at.phase },
    player: () => ({ x: 0, y: 0, z: 0, yaw: 0, hp: 200, maxHp: 200 }),
    hook: (name: string) => ({
      duelInfo: { active: true, player: { id: 1, x: 0, z: 0, hp: 200, alive: true }, foe: { id: 2, x: 0, z: 2, hp: 200, maxHp: 200, alive: true } },
      fighterSpots: [{ id: 2, f: 'fire' }], guardInfo: { made: { struck } }, mixInfo: { sounds: { 'hit:parried/me': struck } },
      fightInfo: { last: [] }, punchInfo: { feel: { stop: 0 } }, awakenInfo: { awakened: false }, unit: { stunT: 0 }, snapshot: { player: { blocking: false } },
    } as Record<string, unknown>)[name],
  } as unknown as FeatureContext
  const off = plugin ? hitstop.mount?.(ctx) : undefined
  const out = { longest: 0, held: 0, seconds: 0, get frozen() { return frozen } }
  let run = 0
  let tick = 0
  return {
    at, out,
    play(seconds: number): void {
      const dt = 1 / hz
      for (let t = 0; t < seconds; t += dt) {
        if (plugin) hitstop.update?.(ctx, dt)
        const still = frozen || feel.timeScale() < 1
        if (!frozen) {
          ask(feel, tick++)
          if (tick % 3 === 0) struck++ // (a parry every third step: a hold and a flash of the feature's own)
        }
        feel.apply(dt)
        feel.remove()
        run = still ? run + dt : 0
        out.longest = Math.max(out.longest, run)
        out.held += still ? dt : 0
        out.seconds += dt
      }
    },
    end: (): void => void (typeof off === 'function' && off()),
  }
}

/** Blows from every side in every step, each with the longest hold there is. */
const greedy = (feel: GameFeel): void => {
  for (let i = 0; i < 6; i++) feel.hitStop(0.15)
}

describe('the world held by blows', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('would stand still for good if nobody counted', () => {
    const m = match(false, 60, greedy)
    m.play(5)
    expect(m.out.longest).toBeGreaterThan(4)
  })

  it.each([30, 60, 120])('never stands for longer than one big hold, however many ask (%i Hz)', (hz) => {
    const m = match(true, hz, greedy)
    m.play(10)
    m.end()
    expect(m.out.longest).toBeGreaterThan(0.05)
    expect(m.out.longest).toBeLessThan(METER.most + 2.5 / hz)
    expect(m.out.held / m.out.seconds).toBeLessThan(0.4)
  })

  it('one blow alone is held as long as it always was', () => {
    const one = (plugin: boolean): number => {
      const m = match(plugin, 120, (feel, tick) => void (tick === 0 && feel.hitStop(0.1)))
      m.play(0.02)
      m.at.phase = 'play'
      m.play(0.6)
      m.end()
      return m.out.longest
    }
    expect(one(true)).toBeGreaterThanOrEqual(one(false) - 1e-6)
  })

  it('is let go when the fight is left in the middle of a hold, and nothing of the game stays changed', () => {
    const own = [GameFeel.prototype.hitStop, GameFeel.prototype.apply]
    const m = match(true, 60, () => {})
    for (let i = 0; i < 200 && !m.out.frozen; i++) m.play(1 / 60)
    expect(m.out.frozen).toBe(true)
    m.at.mode = 'menu'
    m.at.phase = 'menu'
    m.play(1 / 60)
    expect(m.out.frozen).toBe(false)
    expect(holds.on).toBe(false)
    m.end()
    expect([GameFeel.prototype.hitStop, GameFeel.prototype.apply]).toEqual(own)
  })
})

// ---- fair foes ---------------------------------------------------------------------------------------------------------
const DT = 1 / 60

describe('nobody is held helpless', () => {
  it('the player, stunned anew in every step, is on their feet again within a second and then left alone', () => {
    const m = newMercy()
    let stun = 0
    let safe = 0
    let run = 0
    let longest = 0
    let free = 0
    for (let t = 0; t < 20; t += DT) {
      if (safe <= 0) stun = Math.max(stun, 0.6)
      const now = stepMercy(m, stun, false, DT)
      stun = now.stun
      safe = Math.max(now.safe, safe - DT)
      run = stun > 0 ? run + DT : 0
      longest = Math.max(longest, run)
      free += stun > 0 ? 0 : DT
    }
    expect(longest).toBeLessThanOrEqual(MERCY.most + DT)
    expect(free).toBeGreaterThan(10)
  })

  it('anybody at all gets away before three seconds are over', () => {
    const c = makeStunCap()
    let run = 0
    let longest = 0
    for (let t = 0; t < 20; t += DT) {
      run = stepStunCap(c, true, DT) ? 0 : run + DT
      longest = Math.max(longest, run)
    }
    expect(longest).toBeLessThanOrEqual(STUN_CAP.max + DT)
  })
})

type Waits = Body & { moveCd: number; moveThinkT: number }
const fighter = (id: number, faction: Body['faction'], role = 'defend'): Waits => ({
  id, faction, role, x: id, z: 0, yaw: 0, alive: true, hp: 200, maxHp: 200, damage: 10, swing: -1, cooldown: 0, stunT: 0, downT: -1,
  cast: '', castFaceT: 0, kitCd: 0, techCd: 0, chargeCd: 0, mv: { y: 0, grounded: true }, moveCd: 0, moveThinkT: 0.3,
})

describe('foes attack in turn', () => {
  it.each(['recruit', 'samurai', 'shogun', 'master'] as const)('one on one, %s: no attack in the opening grace, and a rest after each', (skill) => {
    const back = applyBalance()
    const p = newFoePace('fire', skill)
    openRound(p)
    const began: number[] = []
    for (let t = 0; t < 30; t += DT) {
      stepFoePace(p, DT, { held: false, busy: false, stunned: false }, 0.5)
      if (!mayAttack(p, 'chain')) continue
      began.push(t)
      attackBegan(p, 'chain')
    }
    back()
    expect(began[0]).toBeGreaterThanOrEqual(OPENING_PACE.grace - 2 * DT)
    expect(began.length).toBeGreaterThan(3)
    for (let i = 1; i < began.length; i++) expect(began[i] - began[i - 1]).toBeGreaterThan(0.5)
  })

  it.each([2, 3])('%i a side: nothing in the opening grace, then one glint at a time', (n) => {
    const told: { t: number; id: number }[] = []
    let t = 0
    const foes = new Foes({ tell: (b) => void told.push({ t, id: b.id }), winded() {} })
    const units: Waits[] = [fighter(1, 'air', 'player')]
    for (let i = 1; i < n; i++) units.push(fighter(1 + i, 'air'))
    for (let i = 0; i < n; i++) units.push(fighter(10 + i, 'earth'))
    const host = { units: () => units, foe: (a: string, b: string) => a !== b, hit() {} } as unknown as KitHost
    ;(foes as unknown as { meet(k: KitRunner): void }).meet(Object.assign(Object.create(KitRunner.prototype) as KitRunner, { host }))
    foes.on = true
    foes.ready()
    for (; t < 60; t += DT) {
      foes.step(DT)
      for (const u of units) {
        if (u.role === 'player') continue
        if (t < MIND.grace - 0.05) expect(u.cooldown > 0 && u.moveCd > 0 && u.chargeCd > 0 && u.kitCd > 0, `${u.id} at ${t.toFixed(2)} s`).toBe(true)
        for (const w of ['cooldown', 'moveCd', 'kitCd', 'techCd', 'chargeCd'] as const) u[w] = Math.max(0, u[w] - DT)
      }
    }
    foes.dispose()
    const theirs = told.filter((e) => e.id >= 10)
    expect(theirs[0].t).toBeGreaterThanOrEqual(MIND.grace - 0.05)
    for (let i = 1; i < theirs.length; i++) expect(theirs[i].t - theirs[i - 1].t).toBeGreaterThanOrEqual(MIND.turn - 2 * DT)
    // (and nobody is kept from it for good)
    for (let i = 0; i < n; i++) expect(theirs.filter((e) => e.id === 10 + i).length, `${10 + i} of ${theirs.length}`).toBeGreaterThan(theirs.length / n / 2)
  })
})

// ---- the thumbs --------------------------------------------------------------------------------------------------------
class Win {
  readonly on = new Map<string, Set<(e: unknown) => void>>()
  addEventListener(t: string, f: (e: unknown) => void): void {
    this.on.set(t, (this.on.get(t) ?? new Set()).add(f))
  }
  removeEventListener(t: string, f: (e: unknown) => void): void {
    this.on.get(t)?.delete(f)
  }
  get size(): number {
    return [...this.on.values()].reduce((n, s) => n + s.size, 0)
  }
}

/** Block under a thumb, read once a step by the game's own guard. `still`: a blow holds the world. */
function blocking() {
  const win = new Win()
  const touches = new Touches(win as unknown as EventTarget)
  touches.watch(FIGHT)
  let held = false
  const block = Object.assign(new EventTarget(), {
    classList: { add() {}, remove() {} }, setPointerCapture() {}, contains: () => true,
    closest: (q: string) => (q === FIGHT.guard ? block : null),
  }) as unknown as Element
  block.addEventListener('pointerdown', () => (held = true))
  for (const t of ['pointerup', 'pointercancel']) block.addEventListener(t, () => (held = false))
  const g = makeGuard()
  let id = 0
  const send = (type: string, timeStamp: number): void => {
    let stopped = false
    const e = { type, target: block, pointerId: id, pointerType: 'touch', isPrimary: false, button: 0, clientX: 0, clientY: 0, timeStamp, preventDefault() {}, stopImmediatePropagation: () => void (stopped = true) }
    for (const f of win.on.get(type) ?? []) f(e)
    if (!stopped) block.dispatchEvent(new Event(type))
  }
  return {
    win, touches, g,
    get held() { return held },
    tap(at: number): void {
      id++
      send('pointerdown', at)
      send('pointerup', at + 30)
    },
    frame(still = false, dt = DT): void {
      touches.frame(dt, still)
      if (!still) stepGuard(g, held, dt)
    },
    /** What becomes of a blow from straight ahead. */
    blow: () => resolveGuard(g, 0, 1, 0, 1),
  }
}

describe('a thumb on Block', () => {
  it.each([30, 60, 120])('a short tap parries for the whole window, and is over with it (%i Hz)', (hz) => {
    const p = blocking()
    p.tap(1000)
    let parried = 0
    for (let t = 0; t < 0.5; t += 1 / hz) {
      p.frame(false, 1 / hz)
      if (p.blow() === 'parried') parried += 1 / hz
    }
    expect(parried).toBeGreaterThan(GUARD.parryWindow - 1.5 / hz)
    expect(p.held).toBe(false)
  })

  it('tapped while a blow holds the world, it parries as soon as that moves again', () => {
    const p = blocking()
    p.tap(1000)
    for (let i = 0; i < 9; i++) p.frame(true)
    p.frame()
    expect(p.blow()).toBe('parried')
  })

  it('tapped again at once, it is a press of its own', () => {
    const p = blocking()
    p.tap(1000)
    for (let i = 0; i < 6; i++) p.frame()
    p.tap(1200)
    p.frame()
    expect(p.g.holding).toBe(false)
    p.frame()
    p.frame()
    expect(p.g.holding).toBe(true)
    for (let i = 0; i < 30; i++) p.frame()
    expect(p.held).toBe(false)
  })

  it('no listener is left when the fight is over', () => {
    const p = blocking()
    p.touches.watch(FIGHT)
    const n = p.win.size
    expect(n).toBeGreaterThan(0)
    p.touches.watch(null)
    expect(p.win.size).toBe(0)
    p.touches.watch(FIGHT)
    expect(p.win.size).toBe(n)
  })
})

describe('a dodge', () => {
  it('that came too late is not mashing: the next one counts', () => {
    const d = new TimedDodge()
    d.press()
    d.step(0.05)
    d.struck()
    expect(d.slipped()).toBe(false)
    d.step(0.5)
    d.press()
    d.step(0.1)
    expect(d.slipped()).toBe(true)
  })

  it('pressed over and over is never a timed one after the first', () => {
    const d = new TimedDodge()
    d.press()
    for (let i = 0; i < 10; i++) {
      d.step(TIMING.window + 0.2)
      d.struck()
      d.press()
      expect(d.reading).toBe(false)
    }
  })
})

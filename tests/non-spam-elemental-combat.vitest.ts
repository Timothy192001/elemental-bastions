// Timed strikes, charged strikes and the guard-break triangle: the rules by themselves, and at work beside a match's runner.
import { readdirSync, readFileSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { COMBOS, makeCombo, stepCombo } from '../src/game/combo.ts'
import { TACTICAL } from '../src/game/combat/tactical-combat.ts'
import type { ElementId } from '../src/game/elements.ts'
import { makeGuard, stepGuard } from '../src/game/guard.ts'
import { chargeNow, type ChargeElement } from '../src/game/hold-charge.ts'
import { Input } from '../src/game/input.ts'
import { MoveRunner, makeField, type Body } from '../src/features/charged-techniques/seam.ts'
import { Fight, type Drive, type Fighter } from '../src/features/non-spam-elemental-combat/fight.ts'
import plugin, { MODES, createNonSpamCombat } from '../src/features/non-spam-elemental-combat/register.ts'
import { FlowRing, PULSES } from '../src/features/non-spam-elemental-combat/ring.ts'
import { FLOW, Flow, HELD, HeldStrike, MASH, PARRIES, STRIKES, TRIANGLE, beats, heldBack, strikeDamage } from '../src/features/non-spam-elemental-combat/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = new URL('../src/features/non-spam-elemental-combat/', import.meta.url)
const DT = 1 / 60
const ELS: readonly (readonly [ChargeElement, ElementId])[] = [['stone', 'earth'], ['flame', 'fire'], ['tide', 'water'], ['gale', 'air']]
const flat = (): number => 0

/** A chain of `el` with a press whenever `when` says so; the flow judges it. Returns each blow's share of harm and its tick. */
function chain(el: ElementId, ticks: number, when: (i: number, step: number, t: number) => boolean) {
  const c = makeCombo()
  const flow = new Flow()
  const blows: { k: number; at: number; level: number }[] = []
  let after = 9
  let buffer = 0
  let was = false
  for (let i = 0; i < ticks; i++) {
    const h = c.step >= 0 ? COMBOS[el][c.step] : null
    after = h ? 0 : after + DT
    flow.step(DT)
    const down = when(i, c.step, c.t)
    if (down && !was) {
      flow.press(h ? c.t : -1, h?.hitAt ?? 0, h?.dur ?? 0, after)
      buffer = 0.36
    }
    was = down
    if (h) c.t = heldBack(c.t, h.hitAt, DT, flow.speed)
    const k = flow.damage
    stepCombo(c, COMBOS[el], buffer > 0, DT)
    buffer -= DT
    if (c.started >= 0 || c.queued) buffer = 0
    if (c.connected >= 0) blows.push({ k, at: i, level: flow.level })
    if (c.started >= 0) flow.strike()
  }
  return { flow, blows }
}
/** one press a blow, as it lands */
const inTime = (el: ElementId) => {
  let last = -1
  return (i: number, step: number, t: number): boolean => {
    if (step < 0) {
      last = -1
      return i % 2 === 0 // (the first of a chain: as soon as it may)
    }
    if (step === last || t < COMBOS[el][step].hitAt + 0.03) return false
    last = step
    return true
  }
}

describe('the flow', () => {
  it.each(ELS)('%s: presses in time climb 1, 2, 3, and the third blow is worth more', (_f, el) => {
    const { blows } = chain(el, 150, inTime(el))
    expect(blows.slice(0, 3).map((b) => b.level)).toEqual([1, 2, 3])
    expect(blows.slice(0, 3).map((b) => b.k)).toEqual([FLOW.damage[1], FLOW.damage[2], FLOW.damage[3]])
  })

  it.each(ELS)('%s: hammering is slower and weaker, and never reaches the third', (_f, el) => {
    for (const every of [4, 6, 7]) {
      const mash = chain(el, 300, (i) => i % every < 2)
      const good = chain(el, 300, inTime(el))
      const per = (r: typeof mash): number => r.blows.reduce((a, b) => a + b.k, 0) / 300
      expect(mash.blows.some((b) => b.level === FLOW.full), `every ${every} ticks`).toBe(false)
      expect(mash.blows.length).toBeLessThan(good.blows.length)
      expect(per(mash), 'harm by the second').toBeLessThan(per(good) * 0.75)
    }
  })

  it('hot hands cool off by themselves', () => {
    const f = new Flow()
    for (let i = 0; i < 9; i++) f.press(0.01, 0.2, 0.5, 0)
    expect(f.heat).toBe(MASH.most)
    expect([f.speed, f.damage]).toEqual([MASH.speed[3], MASH.damage[3]])
    for (let t = 0; t < MASH.most / MASH.cool + 0.1; t += DT) f.step(DT)
    expect([f.hot, f.speed, f.damage]).toEqual([0, 1, 1])
  })

  it('the same button for ever does less even in time; any other attack makes it whole again', () => {
    const f = new Flow()
    const strikes = (n: number): void => {
      for (let i = 0; i < n; i++) {
        f.press(0.3, 0.2, 0.5, 0)
        f.strike()
      }
    }
    strikes(MASH.same)
    const whole = f.damage
    expect(whole).toBe(FLOW.damage[FLOW.full])
    strikes(3)
    expect(f.damage).toBeCloseTo(whole * (1 - 3 * MASH.dull))
    strikes(30)
    expect(f.damage).toBeCloseTo(whole * MASH.dullest)
    f.other()
    f.strike()
    expect(f.damage).toBe(FLOW.damage[2])
  })

  it('a move carries it on, a miss or a guard ends it, and so does waiting', () => {
    const f = new Flow()
    f.strike()
    f.other()
    f.strike()
    expect(f.level).toBe(3)
    f.broken()
    expect(f.level).toBe(0)
    f.strike()
    f.step(FLOW.gap + 0.01)
    expect(f.level).toBe(0)
    f.parried()
    expect(f.level).toBe(1)
  })

  it('a slow blow lands once', () => {
    expect(heldBack(0.2, 0.2, DT, 0.5), 'it has landed').toBe(0.2)
    expect(heldBack(0.1, 0.2, DT, 1)).toBe(0.1)
    expect(heldBack(0.1, 0.2, DT, 0.5)).toBeCloseTo(0.1 - DT / 2)
    expect(heldBack(0, 0.2, DT, 0.5)).toBe(0)
  })
})

describe('Punch held down', () => {
  const ask = { down: true, free: true, busy: false, stamina: 100, quick: 1 }
  const run = (h: HeldStrike, el: ChargeElement, s: number, over: Partial<typeof ask> = {}): string[] => {
    const seen: string[] = []
    const i = { ...ask, ...over }
    for (let t = 0; t < s - 1e-6; t += DT) {
      const e = h.step(DT, el, i)
      i.stamina -= h.drink
      if (e) seen.push(e)
    }
    return seen
  }

  it.each(ELS)('%s: stance, wind-up, blow, recovery', (el) => {
    const h = new HeldStrike()
    expect(run(h, el, HELD.tap - 0.03)).toEqual([])
    expect(run(h, el, HELD.full + 0.1)).toEqual(['begin'])
    expect(h.level).toBeCloseTo(1)
    expect(run(h, el, STRIKES[el].wind - 0.03, { down: false })).toEqual(['loose'])
    expect(run(h, el, 0.06, { down: false })).toEqual(['blow'])
    expect(h.holds).toBe(true)
    expect(run(h, el, STRIKES[el].rest + 0.03, { down: false })).toEqual(['over'])
    expect(h.holds).toBe(false)
    expect(strikeDamage(el, 1)).toBeGreaterThan(strikeDamage(el, 0) * 2)
  })

  it('drinks stamina as it climbs, and climbs no further without', () => {
    const h = new HeldStrike()
    let drunk = 0
    for (let i = 0; i < 200; i++) {
      h.step(DT, 'tide', { ...ask, stamina: 12 - drunk })
      drunk += h.drink
    }
    expect(drunk).toBeCloseTo(12)
    expect(h.level).toBeCloseTo(12 / HELD.cost)
    expect(run(new HeldStrike(), 'tide', 1, { stamina: HELD.need - 1 }), 'too little to begin').toEqual(['dry'])
  })

  it('let go at once it is a feint; knocked out of their hands it wants a new press', () => {
    const h = new HeldStrike()
    run(h, 'gale', HELD.tap + 0.08)
    expect(run(h, 'gale', 0.4, { down: false })).toEqual(['feint', 'over'])
    run(h, 'gale', 0.8)
    expect(h.lose()).toBe(true)
    expect(run(h, 'gale', 1)).toEqual([])
    run(h, 'gale', DT, { down: false })
    expect(run(h, 'gale', 1)).toEqual(['begin'])
  })
})

it('each of the three beats one and loses to one', () => {
  const all = ['strike', 'break', 'guard'] as const
  for (const a of all) {
    expect(all.map((b) => beats(a, b)).sort()).toEqual([-1, 0, 1])
    for (const b of all) expect(beats(a, b) + beats(b, a)).toBe(0)
  }
  expect([beats('strike', 'break'), beats('break', 'guard'), beats('guard', 'strike')]).toEqual([1, 1, 1])
})

// ---- beside a match's runner -------------------------------------------------------------------------------------------

function fighter(id: number, faction: ElementId, z: number, yaw: number) {
  return {
    id, role: id === 1 ? 'player' : 'bot', alive: true, faction, cls: 'samurai' as const, x: 0, z, yaw, damage: 10, combo: makeCombo(), parries: 0, guardHits: 0, hitsN: 0,
    staggersN: 0, staggerLen: 0, sinceStagger: 9, stunT: 0, swing: -1, kx: 0, kz: 0, cast: '', castLead: 0, castFaceT: 0, grd: makeGuard(), mv: { y: 0, grounded: true },
  }
}
/** A match in the open: one foe two metres ahead, the game's own chain and guard, a runner that only answers. */
function match(el: ElementId = 'fire', pair = false) {
  const me = fighter(1, el, 0, 0)
  const foe = fighter(2, el === 'earth' ? 'fire' : 'earth', 2, Math.PI)
  const body = (f: typeof me): Body => ({ id: f.id, side: f.id, x: f.x, z: f.z, y: 0, r: 0.45, tall: 1.8, yaw: f.yaw, alive: true, el: f.faction, immune: false, frozen: false })
  const world = makeField()
  if (!pair) world.open = { mark: 2, solid: () => false }
  const bodies = [body(me), body(foe)]
  const state = { id: null as string | null, stamina: 100, rest: 0, guard: -1, crisp: false }
  const theirs = { ...state }
  const sides = [{ f: { body: bodies[0], state } }, { f: { body: bodies[1], state: theirs } }].slice(0, pair ? 2 : 1)
  const runner = { world, bodies, sides } as unknown as MoveRunner
  const ring = new FlowRing(new THREE.Scene(), flat)
  const fight = new Fight(ring, () => null)
  fight.on = true
  fight.host = { units: () => [me, foe] as unknown as Fighter[], foe: (a, b) => a !== b }
  const input = { attack: false, heavy: false } as unknown as Input
  const d: Drive = { free: true, x: 0, z: 0, sprint: false, jump: false, punch: false, vx: 0, vz: 0, y: -1, yaw: null, guard: false, ride: true, started: null }
  const feel = { hitStop: () => undefined, buzz: () => undefined, addTrauma: () => undefined, onClash: () => undefined } as never
  let was = false
  let buffer = 0
  const dealt: number[] = []
  /** a tick; `over`: what the runner would have said */
  const tick = (down: boolean, over: Partial<Drive> = {}, live = true): void => {
    input.attack = down
    fight.sampled(input)
    Object.assign(d, { free: me.stunT <= 0, ride: true, jump: false, punch: false, guard: false, yaw: null, started: null }, over)
    chargeNow.match.on = false
    fight.drive(runner, me as unknown as Fighter, false, live, DT, d)
    const now = input.attack && live
    if (now && !was) buffer = 0.36
    was = now
    const c = me.combo
    stepCombo(c, COMBOS[el], (buffer > 0 || now) && d.free && live, DT)
    buffer -= DT
    if (c.started >= 0 || c.queued) buffer = 0
    if (c.connected >= 0) {
      dealt.push(me.damage)
      if (foe.grd.holding) foe.guardHits++
      fight.holds(feel)
    }
    fight.step(runner)
    me.stunT = Math.max(0, me.stunT - DT)
    foe.stunT = Math.max(0, foe.stunT - DT)
  }
  const run = (s: number, down: boolean): void => {
    for (let t = 0; t < s - 1e-6; t += DT) tick(down)
  }
  return { me, foe, state, theirs, world, ring, fight, input, d, tick, run, dealt }
}

describe('in a match', () => {
  afterEach(() => {
    chargeNow.match.on = false
  })

  it.each(ELS)('%s: held, the first blow comes at once, then the charge everybody sees; let go, it goes off with its element', (el, id) => {
    const m = match(id)
    const v = chargeNow.match
    const [throws, blows] = [v.throws, v.blows]
    m.tick(true)
    expect(m.me.combo.step, 'no waiting for the first').toBe(0)
    m.run(HELD.tap + 0.5, true)
    expect(m.dealt.length, 'one blow, not a string of them').toBe(1)
    expect([v.on, v.el, m.d.free, m.input.attack]).toEqual([true, el, false, true])
    const half = v.level
    expect(m.state.stamina).toBeCloseTo(100 - HELD.cost * half)
    m.run(HELD.full, true)
    expect(v.level).toBeGreaterThan(half)
    expect(m.state.stamina).toBeCloseTo(100 - HELD.cost)
    m.tick(false)
    expect([v.on, v.throws - throws, v.thrownEl]).toEqual([false, 1, el])
    expect(m.me.cast).not.toBe('')
    expect(m.world.hits.length, 'the wind-up is seen first').toBe(0)
    m.run(STRIKES[el].wind + DT, false)
    expect(v.blows - blows).toBe(1)
    expect(m.world.hits.length).toBe(1)
    expect(m.world.hits[0]).toMatchObject({ to: 2, by: 1, heavy: true })
    expect(m.world.hits[0].damage).toBeCloseTo((strikeDamage(el, 1) * m.me.damage) / HELD.unit * FLOW.damage[2])
    expect(m.d.free, 'and they stand after it').toBe(false)
    m.run(STRIKES[el].rest + DT, false)
    expect(m.d.free).toBe(true)
  })

  it('strike, strike, charged strike is a flow of three, however long it is held', () => {
    const m = match('water')
    m.tick(true)
    m.run(0.22, false)
    m.tick(true)
    m.run(2.4, true)
    expect(m.dealt.length).toBe(2)
    m.run(STRIKES.tide.wind + 2 * DT, false)
    expect([m.fight.flow.level, m.fight.made.full, m.ring.made.full]).toEqual([3, 1, 1])
    expect(m.world.hits[0].damage).toBeCloseTo(((strikeDamage('tide', 1) * m.me.damage) / HELD.unit) * FLOW.damage[3])
  })

  it('a guard-break beats a guard, in the open and one on one', () => {
    for (const pair of [false, true]) {
      const m = match('earth', pair)
      stepGuard(m.foe.grd, true, DT)
      m.theirs.guard = 0.05
      m.theirs.crisp = true
      m.run(1, true)
      m.run(STRIKES.stone.wind + 2 * DT, false)
      expect(m.fight.made.broken).toBe(1)
      expect(m.ring.made.break).toBe(1)
      if (pair) expect(m.theirs).toMatchObject({ stamina: 0, crisp: false })
      else {
        expect(m.foe.grd.holding).toBe(false)
        expect(m.foe.stunT).toBeGreaterThan(0.7)
      }
    }
  })

  it('a guard beats a strike: the flow is over', () => {
    const m = match()
    stepGuard(m.foe.grd, true, DT)
    m.tick(true)
    m.run(0.3, false)
    expect(m.fight.flow.level).toBe(0)
  })

  it('a strike beats a guard-break: theirs, once in a while, and the player\u2019s own', () => {
    const m = match()
    const strike = (): void => {
      m.tick(true)
      m.run(1, false)
    }
    m.tick(false)
    m.fight.told(2, 'heavy', 0.6)
    m.tick(true)
    m.run(0.25, false)
    expect(m.fight.made.stopped).toBe(1)
    expect(m.foe.stunT).toBeGreaterThan(TRIANGLE.held - 0.2)
    m.run(1, false)
    m.fight.told(2, 'unblockable', 0.6)
    strike()
    expect(m.fight.made.stopped, 'not twice running').toBe(1)
    m.fight.told(2, 'light', 0.6)
    m.run(TRIANGLE.again, false)
    strike()
    expect(m.fight.made.stopped, 'a light blow is no guard-break').toBe(1)

    m.run(0.8, true)
    expect(chargeNow.match.on).toBe(true)
    m.me.hitsN++
    m.tick(true)
    expect([chargeNow.match.on, m.fight.made.lost, m.ring.made.stop]).toEqual([false, 1, 2])
    m.run(1, true)
    expect(chargeNow.match.on, 'it wants a new press').toBe(false)
  })

  it('a jump, a guard, a move or a stun takes the charge away and goes through', () => {
    for (const over of [{ jump: true }, { guard: true }, { started: 'whip' }]) {
      const m = match()
      m.run(0.8, true)
      m.tick(true, over)
      expect(chargeNow.match.on, JSON.stringify(over)).toBe(false)
      expect(m.d).toMatchObject(over)
      expect(m.world.hits.length).toBe(0)
    }
    const m = match()
    m.run(0.8, true)
    m.me.stunT = 0.5
    m.tick(true)
    expect(m.fight.held.holds).toBe(false)
  })

  it.each(ELS)('%s: a parry gives breath back, opens the foe and quickens the next charge', (el, id) => {
    const m = match(id)
    m.tick(false)
    m.state.stamina = 40
    m.me.parries++
    m.tick(false)
    expect(m.state.stamina).toBe(40 + PARRIES[el].back)
    expect(m.foe.stunT).toBeCloseTo(PARRIES[el].stun - DT)
    expect(Math.sign(m.foe.kz)).toBe(Math.sign(PARRIES[el].push))
    expect([m.fight.flow.level, m.ring.made.parry]).toEqual([1, 1])
    const plain = match(id)
    m.run(0.7, true)
    const quick = chargeNow.match.level
    plain.run(0.7, true)
    expect(quick).toBeGreaterThan(chargeNow.match.level * 1.4)
  })

  it('the harm lent to a blow is given back in the same tick', () => {
    const m = match()
    for (let i = 0; i < 400; i++) {
      m.tick(i % 6 < 3)
      expect(m.me.damage).toBe(10)
    }
    expect(Math.min(...m.dealt)).toBeLessThan(7)
  })

  it('a charged move of another button costs stamina too', () => {
    const m = match()
    m.tick(false)
    chargeNow.match.throws++
    chargeNow.match.thrown = 1
    m.tick(false)
    expect(m.state.stamina).toBe(100 - HELD.move)
  })

  it('leaves the button alone while the round is not on (a standoff holds it)', () => {
    const m = match()
    for (let i = 0; i < 90; i++) {
      m.tick(true, {}, false)
      expect(m.input.attack).toBe(true)
    }
    expect(chargeNow.match.on).toBe(false)
  })
})

// ---- the plugin ---------------------------------------------------------------------------------------------------------

function context(mode: string) {
  const scene = new THREE.Scene()
  const it = { mode, phase: 'play', paused: false }
  const ctx = { scene, get mode() { return it.mode }, get phase() { return it.phase }, get paused() { return it.paused }, hook: () => null, player: () => null } as unknown as FeatureContext
  return { ctx, scene, it }
}

describe('the plugin', () => {
  it('puts everything back when it goes, and marks a clean third blow as spam only where it is off', () => {
    const before = [MoveRunner.prototype.drive, MoveRunner.prototype.step, MoveRunner.prototype.punch, Input.prototype.sample]
    const spam = TACTICAL.flow.spamFrom
    const p = createNonSpamCombat()
    const { ctx, scene, it: at } = context('menu')
    const off = p.mount!(ctx) as () => void
    expect(scene.children.length).toBe(1)
    p.update!(ctx, DT)
    expect(TACTICAL.flow.spamFrom).toBe(spam)
    for (const mode of MODES) {
      at.mode = mode
      p.update!(ctx, DT)
      expect(TACTICAL.flow.spamFrom, mode).toBeGreaterThan(50)
      p.onModeChange!(ctx, 'menu')
      expect(TACTICAL.flow.spamFrom).toBe(spam)
    }
    p.update!(ctx, DT)
    off()
    expect(TACTICAL.flow.spamFrom).toBe(spam)
    expect(scene.children.length).toBe(0)
    expect([MoveRunner.prototype.drive, MoveRunner.prototype.step, MoveRunner.prototype.punch, Input.prototype.sample]).toEqual(before)
    expect(p.now).toBeNull()
  })

  it('a mistake of its own switches it off and never stops the game', () => {
    const say = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const drive = vi.spyOn(MoveRunner.prototype, 'drive').mockImplementation(() => ({ free: true }) as never)
    const p = createNonSpamCombat()
    const { ctx } = context('duel')
    const off = p.mount!(ctx) as () => void
    p.update!(ctx, DT)
    expect(MoveRunner.prototype.drive.call({} as never, {} as never, {} as never, true, DT)).toEqual({ free: true })
    p.update!(ctx, DT)
    expect(p.now!.fight.on).toBe(false)
    expect(say).toHaveBeenCalledOnce()
    off()
    drive.mockRestore()
    say.mockRestore()
  })

  it('has no words of anybody else\u2019s, no light, no page and no sound of its own', () => {
    expect(plugin.id).toBe('non-spam-elemental-combat')
    const files = readdirSync(FOLDER, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`)
    expect(files.length).toBeGreaterThan(4)
    for (const f of files) {
      const text = readFileSync(f, 'utf8')
      expect(text.match(BANNED)?.[0], f).toBeUndefined()
      expect(text, f).not.toMatch(/PointLight|SpotLight|new AudioContext|Math\.random|Math\.hypot/)
      if (f.endsWith('.ts')) expect(text, f).not.toMatch(/createElement|innerHTML|\.hud\b/)
    }
  })
})

describe('the ring', () => {
  it('one mesh, one draw, flat numbers only, and nothing drawn at rest', () => {
    const scene = new THREE.Scene()
    const ring = new FlowRing(scene, (x, z) => x * 0.2 - z * 0.1)
    expect([scene.children.length, ring.mesh.visible]).toEqual([1, false])
    for (let i = 0; i < PULSES + 3; i++) ring.pulse('break', 'stone', i, 0)
    expect(ring.running).toBe(PULSES)
    ring.update(DT, 'stone', 1, 2, true, 2, 1, true, false)
    expect(ring.mesh.visible).toBe(true)
    expect([...ring.mesh.instanceMatrix.array].every(Number.isFinite)).toBe(true)
    for (let i = 0; i < 120; i++) ring.update(DT, 'stone', 1, 2, false, 0, 0, false, true)
    expect([ring.running, ring.mesh.visible]).toEqual([0, false])
    ring.dispose()
    expect(scene.children.length).toBe(0)
  })

  it('lies on the slope under it', () => {
    const ring = new FlowRing(new THREE.Scene(), (x, z) => x * 0.2 - z * 0.1)
    for (let i = 0; i < 20; i++) ring.update(DT, 'tide', 3, 4, true, 1, 0, false, false)
    const m = new THREE.Matrix4()
    ring.mesh.getMatrixAt(0, m)
    for (const [x, y] of [[1, 0], [0, 1], [-0.7, 0.7]]) {
      const p = new THREE.Vector3(x, y, 0).applyMatrix4(m)
      expect(p.y - (p.x * 0.2 - p.z * 0.1)).toBeCloseTo(0.05)
    }
  })
})

it('a busy fight costs well under 6,000 bytes a tick', () => {
  const m = match()
  let n = 0
  const run = (): void => {
    for (let i = 0; i < 600; i++, n++) {
      // hammering, charging, parrying and guards broken, over and over
      const k = n % 240
      m.tick(k < 60 ? k % 7 < 3 : k < 150)
      if (k === 200) m.me.parries++
      if (k === 100) stepGuard(m.foe.grd, true, DT)
      if (m.world.hits.length) m.world.hits.length = 0
      m.world.fx.length = 0
      m.state.stamina = 100
      m.fight.draw(DT, false)
    }
  }
  for (let i = 0; i < 10; i++) run()
  const kept: number[] = []
  for (let i = 0; i < 15; i++) {
    const heap = process.memoryUsage().heapUsed
    run()
    kept.push((process.memoryUsage().heapUsed - heap) / 600)
  }
  const bytes = kept.sort((a, b) => a - b)[7]
  console.log(`non-spam-elemental-combat: ${bytes.toFixed(0)} bytes a tick`)
  expect(m.fight.made.broken).toBeGreaterThan(10)
  expect(m.fight.made.mashed).toBeGreaterThan(10)
  expect(bytes).toBeLessThan(6000)
})

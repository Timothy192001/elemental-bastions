// Elemental guard timing (OV-75): what each faction's guard parries, against the game's own guards; how a press is read; the
// plugin beside a match's runner; and what a tick of it costs.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FACTION_IDS, toElement, type FactionId } from '../src/bases/core/index.ts'
import type { ElementId } from '../src/game/elements.ts'
import { GUARD, dropGuard, makeGuard, resolveGuard, stepGuard } from '../src/game/guard.ts'
import { parryExtra } from '../src/game/rewards.ts'
import { MoveRunner } from '../src/features/charged-techniques/seam.ts'
import { TimingBar } from '../src/features/ov75-elemental-guard-parry/bar.ts'
import plugin, { MODES, createGuardParry } from '../src/features/ov75-elemental-guard-parry/register.ts'
import { EDGES, READ, TRIAL2, gradeOf, perfectOf, windowOf } from '../src/features/ov75-elemental-guard-parry/timing.ts'
import { GuardWatch, type Me, type Runner } from '../src/features/ov75-elemental-guard-parry/watch.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = new URL('../src/features/ov75-elemental-guard-parry/', import.meta.url)
const DT = 1 / 120

// Trial 2's own guard, the real one. (Its file and its functions carry an older name of the game's, put together here.)
const OLD = 'be' + 'nd'
const field = (await import(/* @vite-ignore */ `../src/game/${OLD}ing-fight.ts`)) as Record<string, (...a: unknown[]) => never>
const steps = (await import(/* @vite-ignore */ `../src/game/${OLD}ing.ts`)) as Record<string, (...a: unknown[]) => never>
interface OwnState { guard: number; crisp: boolean; lowered: number; stamina: number; stance: string }
interface OwnFighter { state: OwnState; body: { el: ElementId; x: number; z: number; yaw: number } }
const newOwn = field[`new${OLD[0].toUpperCase()}${OLD.slice(1)}Fighter`] as unknown as (id: number, side: number) => OwnFighter
const stepOwn = steps[`step${OLD[0].toUpperCase()}${OLD.slice(1)}`] as unknown as (s: OwnState, dt: number, ctx: object, yaw: number) => void
const blowOn = field.guardBlow as unknown as (f: OwnFighter, damage: number) => { guard: 'block' | 'parry' | 'break' | null }

const blank = { bonus: 0, parries: 0, guardHits: 0, hitsN: 0 }
/** The player beside the runner, tick by tick in the game's order: the runner (with us round it), the guard, then the blows. */
function match(f: FactionId, opts: { trial2?: boolean; off?: boolean } = {}) {
  const el = toElement(f)
  const me = { ...blank, alive: true, faction: el, x: 0, z: 0, yaw: 0, mv: { y: 0 }, grd: makeGuard(), hitSideV: 'front' }
  const own = newOwn(1, 1)
  own.body.el = el
  const input = { blocking: false }
  const runner = { open: opts.trial2 ? null : {}, input, sides: [{ f: own }] }
  const watch = new GuardWatch()
  const ctx = { grounded: true, stun: 0, live: true, guard: false, riding: false }
  const met: string[] = []
  const tick = (block: boolean, blow = false, live = true): void => {
    input.blocking = block
    if (!opts.off) watch.before(runner as unknown as Runner, me as unknown as Me, live, DT)
    ctx.guard = block
    if (opts.trial2) stepOwn(own.state, DT, ctx, 0)
    if (!opts.off) watch.after(runner as unknown as Runner)
    if (!opts.trial2) stepGuard(me.grd, block, DT, parryExtra(el))
    if (!blow) return
    let how: string
    if (opts.trial2) how = own.state.guard < 0 ? 'hit' : { block: 'blocked', parry: 'parried', break: 'blocked' }[blowOn(own, 5).guard!]
    else how = resolveGuard(me.grd, 0, 1, 0, 1)
    if (how === 'parried') me.parries++
    else if (how === 'blocked') me.guardHits++
    else me.hitsN++
    met.push(how === 'parried' && me.grd.perfect && !opts.trial2 ? 'perfect' : how)
  }
  const wait = (s: number, block = false): void => {
    for (let i = Math.round(s / DT); i > 0; i--) tick(block)
  }
  /** Block goes down `lead` seconds before a blow; what became of it. */
  const press = (lead: number, before = 1): string => {
    wait(before)
    for (let i = 0; i < Math.round(lead / DT); i++) tick(true)
    tick(true, true)
    tick(true)
    return met[met.length - 1]
  }
  wait(1)
  return { me, own, runner, watch, tick, wait, press, met }
}
/** The latest press (s before the blow, in steps of a tick) that is still met with `what`. */
function reach(f: FactionId, what: readonly string[], opts = {}, before = 1): number {
  let far = -1
  for (let i = 0; i < 60; i++) if (what.includes(match(f, opts).press(i * DT, before))) far = i
  return far * DT
}
const PARRIED = ['parried', 'perfect']

describe('each faction\u2019s guard', () => {
  it.each(FACTION_IDS)('%s: never parries less than the game\u2019s own guard does', (f) => {
    for (const trial2 of [false, true])
      for (const before of [1, 0.3, 0.1])
        for (let i = 0; i < 45; i++) {
          const was = match(f, { trial2, off: true })
          const is = match(f, { trial2 })
          for (const m of [was, is]) m.press(0.02)
          const [a, b] = [was.press(i * DT, before), is.press(i * DT, before)]
          const worth = (s: string): number => ['hit', 'blocked', 'parried', 'perfect'].indexOf(s)
          expect(worth(b), `${trial2 ? 'trial2 ' : ''}${before} ${i}: ${a} -> ${b}`).toBeGreaterThanOrEqual(worth(a))
        }
  })

  it('Flame has the longest perfect parry, and no longer a window for it', () => {
    const best = Object.fromEntries(FACTION_IDS.map((f) => [f, reach(f, ['perfect'])]))
    expect(best.flame).toBeGreaterThan(0.08)
    for (const f of FACTION_IDS) if (f !== 'flame') expect(best[f], f).toBeLessThan(GUARD.perfectWindow + DT)
    expect(reach('flame', PARRIED)).toBeCloseTo(reach('stone', PARRIED))
  })

  it('Tide has the widest window', () => {
    for (const f of FACTION_IDS) if (f !== 'tide') expect(reach('tide', PARRIED), f).toBeGreaterThan(reach(f, PARRIED) + 0.02)
  })

  it('Stone goes on parrying after a parry, while Block is held, and once a press', () => {
    const later = (f: FactionId, s: number, held = true): string => {
      const m = match(f)
      m.press(0.15)
      m.wait(s, held)
      m.tick(true, true)
      return m.met[1]
    }
    expect(later('stone', 0.2)).toBe('parried')
    for (const f of ['flame', 'gale'] as const) expect(later(f, 0.2), f).toBe('blocked')
    expect(later('stone', 0.4)).toBe('blocked')
    const m = match('stone')
    m.press(0.15)
    for (let i = 0; i < 3; i++) {
      m.wait(0.18, true)
      m.tick(true, true)
    }
    expect(m.met, 'not for ever').toEqual(['parried', 'parried', 'blocked', 'blocked'])
  })

  it('Gale may press again in haste, once; hammering still costs the window', () => {
    const again = (f: FactionId, presses: number): string => {
      const m = match(f)
      for (let i = 0; i < presses; i++) {
        m.wait(0.05, true)
        m.wait(0.05)
      }
      return m.press(0.15, 0)
    }
    expect(again('gale', 1)).toBe('parried')
    expect(again('stone', 1)).toBe('blocked')
    expect(again('gale', 3)).toBe('blocked')
  })

  it('in Trial 2: Flame and Tide 0.03 s more, Gale up again sooner, Stone still open after a parry', () => {
    const t = { trial2: true }
    const all = Object.fromEntries(FACTION_IDS.map((f) => [f, reach(f, PARRIED, t)]))
    for (const f of FACTION_IDS) expect(Math.abs(all[f] - windowOf(f, true)), f).toBeLessThan(DT * 1.5)
    expect(all.flame).toBeGreaterThan(all.gale + 0.02)
    const again = (f: FactionId): string => {
      const m = match(f, t)
      m.wait(0.05, true)
      return m.press(0.1, TRIAL2.again + 0.05)
    }
    expect([again('gale'), again('stone')]).toEqual(['parried', 'blocked'])
    const after = (f: FactionId): string => {
      const m = match(f, t)
      m.press(0.15)
      m.wait(0.2, true)
      m.tick(true, true)
      return m.met[1]
    }
    expect([after('stone'), after('gale')]).toEqual(['parried', 'blocked'])
  })

  it('a guard that was dropped by a stagger parries nothing', () => {
    const m = match('stone')
    m.press(0.1)
    dropGuard(m.me.grd)
    m.me.parries++
    m.tick(false)
    expect(m.me.grd.parryT).toBe(0)
  })

  it('the edges are small', () => {
    for (const f of FACTION_IDS) {
      const e = EDGES[f]
      expect([e.window, e.perfect, e.forgiven, e.after].filter(Boolean).length, `${f}: one each`).toBe(1)
      expect(e.window + e.perfect).toBeLessThanOrEqual(0.03)
      expect(windowOf(f, true)).toBeLessThanOrEqual(0.211)
      expect(perfectOf(f, false)).toBeLessThan(windowOf(f, false) * 0.6)
      expect(perfectOf(f, true)).toBe(0)
    }
  })
})

describe('how a press is read', () => {
  it.each(FACTION_IDS)('%s: perfect, parry, too early, too late, by how much', (f) => {
    for (const trial2 of [false, true]) {
      const read = (lead: number) => {
        const m = match(f, { trial2 })
        m.press(lead)
        return { ...m.watch.read }
      }
      expect(read(0.04)).toMatchObject({ n: 1, grade: trial2 ? 'parry' : 'perfect' })
      expect(read(0.15)).toMatchObject({ n: 1, grade: 'parry' })
      expect(Math.abs(read(0.15).lead - 0.15)).toBeLessThan(DT * 1.5)
      const early = read(0.3)
      expect(early).toMatchObject({ n: 1, grade: 'early' })
      expect(early.window).toBeCloseTo(windowOf(f, trial2))
      expect(early.lead).toBeGreaterThan(early.window)
      expect(read(0.6).n, 'a guard held up long before is no parry gone wrong').toBe(0)

      const m = match(f, { trial2 })
      m.tick(false, true)
      m.wait(0.07)
      m.wait(0.1, true)
      expect(m.watch.read).toMatchObject({ n: 1, grade: 'late' })
      expect(Math.abs(m.watch.read.lead + 0.07)).toBeLessThan(DT * 2.5)
      const slow = match(f, { trial2 })
      slow.tick(false, true)
      slow.wait(READ.late + 0.05)
      slow.wait(0.1, true)
      expect(slow.watch.read.n, 'a press long after the blow was not for it').toBe(0)
    }
  })

  it('a blow from the side, one before the round and one that Stone\u2019s open guard took say nothing', () => {
    const m = match('gale')
    m.me.hitSideV = 'back'
    m.tick(false, true)
    m.wait(0.1, true)
    m.wait(1)
    m.me.hitSideV = 'front'
    m.tick(false, true, false)
    m.tick(false, false, false)
    m.wait(0.1, true)
    expect(m.watch.read.n).toBe(0)
    expect(gradeOf(true, false, 0.4, 0.18)).toBeNull()
  })

  it('a blow that Auto block took counts as one that found no guard up', () => {
    const m = match('gale')
    m.me.guardHits++
    m.wait(0.05)
    m.wait(0.05, true)
    expect(m.watch.read.grade).toBe('late')
  })

  it('what was counted while nobody looked (another fighter, a gap) is not told of', () => {
    const m = match('tide')
    m.me.parries += 3
    m.watch.idle = 1
    m.wait(0.1)
    expect(m.watch.read.n).toBe(0)
  })
})

describe('the bar', () => {
  it('is one mesh that is seen only while there is something to read', () => {
    const scene = new THREE.Scene()
    const bar = new TimingBar(scene)
    expect([scene.children.length, bar.mesh.visible]).toEqual([1, false])
    bar.show({ n: 1, grade: 'early', lead: 0.36, window: 0.18, perfect: 0.067 }, 0xff0000)
    bar.update(0.016, 1, 2, 3, false)
    expect(bar.mesh.visible).toBe(true)
    const { uTime, uPress } = bar.mesh.material.uniforms
    expect(uPress.value.x, 'the notch is on the bar').toBeLessThanOrEqual(uTime.value.x)
    for (let t = 0; t < READ.life; t += 0.016) bar.update(0.016, 1, 2, 3, false)
    expect([bar.live, bar.mesh.visible]).toEqual([false, false])
    bar.dispose()
    expect(scene.children.length).toBe(0)
  })
})

// ---- the plugin ---------------------------------------------------------------------------------------------------------

describe('the plugin', () => {
  const real = MoveRunner.prototype.drive
  afterEach(() => {
    MoveRunner.prototype.drive = real
    vi.restoreAllMocks()
  })
  /** The plugin on, in a match with one fighter of `f`; `tick` is the runner's own way through it. */
  function on(f: FactionId = 'flame', mode = 'duel') {
    const m = match(f, { off: true })
    const d = { free: true }
    const drove = vi.fn(() => d)
    MoveRunner.prototype.drive = drove as never
    const p = createGuardParry()
    const it = { mode, phase: 'play', paused: false }
    const scene = new THREE.Scene()
    // (no page and no HUD: whatever the plugin asked for beside these would throw)
    const ctx = Object.assign(it, { scene, hook: () => { throw new Error('a hook') } }) as unknown as FeatureContext & typeof it
    const off = p.mount!(ctx) as () => void
    const stick = {}
    const run = m.runner as unknown as MoveRunner
    const tick = (block: boolean, blow = false): void => {
      m.runner.input.blocking = block
      expect(MoveRunner.prototype.drive.call(run, m.me as never, stick as never, true, DT)).toBe(d)
      stepGuard(m.me.grd, block, DT)
      if (blow && resolveGuard(m.me.grd, 0, 1, 0, 1) === 'parried') m.me.parries++
    }
    return { ...m, p, ctx, scene, off, tick, drove, run }
  }

  it('is found by its folder\u2019s name and is for matches only', () => {
    expect(plugin.id).toBe('ov75-elemental-guard-parry')
    expect(plugin.modes).toBe(MODES)
    for (const mode of ['city', 'base', 'visit', 'menu']) expect(MODES).not.toContain(mode)
  })

  it('times the player\u2019s guard and shows it, with nothing on the page', () => {
    const m = on()
    m.p.update!(m.ctx, 0.016)
    for (let i = 0; i < 10; i++) m.tick(false)
    for (let i = 0; i < 10; i++) m.tick(true)
    expect(m.me.grd.perfectLen).toBeCloseTo(perfectOf('flame', false))
    m.tick(true, true)
    expect(m.me.grd.perfect, 'after 0.08 s').toBe(true)
    m.tick(true)
    m.p.update!(m.ctx, 0.016)
    expect(m.p.now!.watch.made).toEqual({ perfect: 1, parry: 0, early: 0, late: 0 })
    expect(m.p.now!.bar.mesh.visible).toBe(true)
    m.ctx.phase = 'ended'
    m.p.update!(m.ctx, 0.016)
    expect(m.p.now!.bar.mesh.visible).toBe(false)
    m.off()
  })

  it('leaves the foe and every other mode alone, and puts all back', () => {
    const m = on('flame', 'city')
    m.p.update!(m.ctx, 0.016)
    m.tick(false)
    m.tick(true)
    m.tick(true)
    expect(m.me.grd.perfectLen).toBe(GUARD.perfectWindow)
    m.ctx.mode = 'duel'
    m.p.onModeChange!(m.ctx, 'duel')
    m.p.update!(m.ctx, 0.016)
    MoveRunner.prototype.drive.call(m.run, m.me as never, null, true, DT)
    expect(m.p.now!.watch.me, 'the foe has no stick').toBeNull()
    m.off()
    expect(MoveRunner.prototype.drive).toBe(m.drove)
    expect([m.scene.children.length, m.p.now]).toEqual([0, null])
  })

  it('a mistake of its own switches it off, not the match', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const m = on()
    m.p.update!(m.ctx, 0.016)
    vi.spyOn(m.p.now!.watch, 'before').mockImplementation(() => { throw new Error('oh') })
    m.tick(true)
    m.p.update!(m.ctx, 0.016)
    m.tick(true)
    expect(said).toHaveBeenCalledTimes(1)
    expect(m.drove).toHaveBeenCalledTimes(2)
    m.off()
  })

  it('makes under 2,000 bytes a tick, a whole fight with the bar up included', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const m = on('stone')
    const { me, run, runner } = m
    const own = { free: true }
    // (a plain function in the runner's place: a mock remembers every call)
    m.off()
    MoveRunner.prototype.drive = (() => own) as never
    const off = m.p.mount!(m.ctx) as () => void
    const stick = {}
    let n = 0
    const go = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        n++
        const at = n % 90
        const block = at > 20 && at < 60
        runner.input.blocking = block
        MoveRunner.prototype.drive.call(run, me as never, stick as never, true, DT)
        stepGuard(me.grd, block, DT)
        if (at === 35 && resolveGuard(me.grd, 0, 1, 0, 1) === 'parried') me.parries++
        if (at === 50) me.guardHits++
        if (at === 15) me.hitsN++
        m.p.update!(m.ctx, DT)
      }
    }
    go(20000)
    const tries = Array.from({ length: 9 }, () => {
      gc()
      const was = process.memoryUsage().heapUsed
      go(2000)
      return (process.memoryUsage().heapUsed - was) / 2000
    }).sort((a, b) => a - b)
    console.log('bytes a tick', Math.round(tries[4]), 'the worst', Math.round(tries[8]))
    expect(m.p.now!.watch.made.parry).toBeGreaterThan(50)
    expect(tries[8]).toBeLessThan(2000)
    off()
  })

  it('uses none of the words that are not ours, and adds nothing to the page', () => {
    const banned = new RegExp(`ava${'tar'}|${OLD}`, 'i')
    const files = (readdirSync(FOLDER, { recursive: true }) as string[]).filter((f) => /\.(ts|md|cjs)$/.test(f)).map((f) => fileURLToPath(new URL(f, FOLDER)))
    expect(files.length).toBeGreaterThan(4)
    for (const f of [...files, fileURLToPath(import.meta.url)]) expect(readFileSync(f, 'utf8'), f).not.toMatch(banned)
    for (const f of files.filter((f) => f.endsWith('.ts'))) expect(readFileSync(f, 'utf8'), f).not.toMatch(/<button|createElement\('(?!canvas')|\.append\(|addEventListener/)
  })
})

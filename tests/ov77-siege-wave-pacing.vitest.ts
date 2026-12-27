// OV-77: between two waves of the raid the count stands while something is still being put right, for a while and no longer;
// the player's call goes before it, the horns come once and after it, and a frame of it makes next to no garbage.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RAID, Raid, type RaidHost } from '../src/bases/integration/city-defense/raid.ts'
import plugin, { createWaveDirector } from '../src/features/ov77-siege-wave-pacing/register.ts'
import { LINES, RecoveryDirector, WINDOW, reasonOf, type Condition } from '../src/features/ov77-siege-wave-pacing/rules.ts'
import { PACE, WavePacer } from '../src/features/siege-wave-pacing/pacer.ts'
import { STANDS } from '../src/features/siege-wave-pacing/banner.ts'
import type { FeatureContext } from '../src/features/types.ts'

const HERE = 'src/features/ov77-siege-wave-pacing'
const DT = 1 / 30
const host: RaidHost = { onGate: () => undefined, onPot: () => undefined, targets: () => [], field: () => [], onMan: () => undefined }
const well: Condition = { gate: 1, hero: 1, fires: 0 }
const hurt: Condition = { gate: 0.4, hero: 1, fires: 0 }

/** A real raid whose first wave has just been beaten. */
function resting(left: number = RAID.rest): Raid {
  const raid = new Raid(host, 3)
  raid.wave = 1
  raid.phase = 'rest'
  raid.left = left
  return raid
}

/** Seconds until the next wave sets out, and what was told on the way, in the game's order: the features, then the raid. */
function rest(raid: Raid, c: Condition | ((t: number) => Condition), each?: (t: number, d: RecoveryDirector) => void) {
  const d = new RecoveryDirector(raid)
  const told: string[] = []
  let t = 0
  for (; raid.phase === 'rest' && t < 200; t += DT) {
    const e = d.step(typeof c === 'function' ? c(t) : c)
    if (e) told.push(e)
    each?.(t, d)
    raid.update(DT)
  }
  const e = d.step(well)
  if (e) told.push(e)
  return { t, told, d }
}

afterEach(() => vi.restoreAllMocks())

describe('the recovery window', () => {
  it('leaves the rest of a city that is well as it is', () => {
    const r = rest(resting(), well)
    expect(r.t).toBeCloseTo(RAID.rest, 0)
    expect(r.told).toEqual([])
  })

  it('holds the count for a burning house, a broken gate or a hurt hero, and says which', () => {
    expect([well, hurt, { ...hurt, fires: 2 }, { ...well, hero: 0.2 }].map(reasonOf)).toEqual([null, 'gate', 'fires', 'hero'])
    for (const c of [hurt, { ...well, fires: 1 }, { ...well, hero: 0.2 }]) {
      const r = rest(resting(), c)
      expect(r.t).toBeCloseTo(RAID.rest + WINDOW.most, 0)
      expect(r.told).toEqual(['hold', 'go'])
    }
  })

  it('goes on as soon as all is well again', () => {
    const from = RAID.rest - WINDOW.hold
    const r = rest(resting(), (t) => (t < from + 4 ? hurt : well))
    expect(r.t).toBeCloseTo(RAID.rest + 4, 0)
    expect(r.told).toEqual(['hold', 'go'])
    // and does not stop a second time in the same rest
    expect(rest(resting(), (t) => (t > from + 4 && t < from + 4.5 ? well : hurt)).told).toEqual(['hold', 'go'])
  })

  it('never makes a rest longer than its limit, and one that is over it already not at all', () => {
    expect(rest(resting(45), hurt).t).toBeCloseTo(WINDOW.longest, 0)
    expect(rest(resting(60), hurt).t).toBeCloseTo(60, 0)
  })

  it('stands back when the player calls the wave', () => {
    let called = 0
    const raid = resting()
    const r = rest(raid, hurt, (t, d) => {
      if (called || d.held < 2) return
      called = t
      raid.sound()
    })
    expect(called).toBeGreaterThan(0)
    expect(r.t - called).toBeLessThan(0.2)
    expect([raid.phase, raid.wave]).toEqual(['wave', 2])
    // called long before the hold: there is none
    const early = resting()
    expect(rest(early, hurt, (t) => void (t > 3 && t < 3 + DT && early.sound())).told).toEqual([])
  })

  it('counts no second while the raid is paused, and holds each rest anew', () => {
    const raid = resting()
    const d = new RecoveryDirector(raid)
    const step = (n: number): void => {
      for (let i = 0; i < n; i++) {
        d.step(hurt)
        raid.update(DT)
      }
    }
    step(Math.ceil((RAID.rest - WINDOW.hold + 2) / DT))
    const { held } = d
    expect(held).toBeGreaterThan(1)
    for (let i = 0; i < 900; i++) d.step(hurt)
    expect(d.held - held).toBeLessThanOrEqual(DT + 1e-9)
    expect(d.reason).toBe('gate')
    raid.phase = 'wave'
    expect(d.step(hurt)).toBe('go')
    raid.phase = 'rest'
    raid.wave = 2
    raid.left = WINDOW.hold - 0.05
    expect(d.step(hurt)).toBe('hold')
  })

  it('touches neither the muster nor a wave', () => {
    const raid = new Raid(host, 3)
    const d = new RecoveryDirector(raid)
    for (let t = 0; t < RAID.muster + 20; t += DT) {
      const { left } = raid
      expect(d.step(hurt)).toBe(null)
      expect(raid.left).toBe(left)
      raid.update(DT)
    }
    expect(raid.phase).toBe('wave')
  })
})

describe('beside siege-wave-pacing', () => {
  it('lets it set the rest, and lets the horns blow once, after the hold', () => {
    expect(WINDOW.horns).toBe(PACE.warn)
    expect(WINDOW.hold).toBeGreaterThan(PACE.warn)
    const raid = new Raid(host, 5)
    const pacer = new WavePacer(raid, 5)
    const d = new RecoveryDirector(raid)
    const city = { gate: 0.4, men: 0.6, near: 0 }
    raid.sound()
    const log: string[] = []
    let t = 0
    let from = 0
    for (; t < 400 && raid.wave < 2; t += DT) {
      const e = d.step(hurt)
      if (e) log.push(e)
      for (const p of pacer.update(DT, city)) {
        if (p.type === 'rest') from = t + p.seconds
        if (p.type !== 'squad') log.push(p.type)
      }
      raid.update(DT)
      for (const r of raid.raiders) if (r.z < 90) r.hp = 0
    }
    expect(log).toEqual(['wave', 'rest', 'hold', 'go', 'warning'])
    expect(t - from).toBeGreaterThan(5)
    expect(t - from).toBeLessThan(WINDOW.most + 0.5)
  })
})

// ---- the plugin on a raid ----

function city(raid: Raid) {
  const gate = { id: 'war-gate', hp: 1, maxHp: 1 }
  const states = Array.from({ length: 6 }, () => ({ fire: 0 }))
  const root = { closest: () => ({}) }
  const defense = { raid, health: 100, report: () => ({ player: 1 }), city: { walls: { parts: [{ id: 'front-1', hp: 1, maxHp: 1 }, gate] }, fire: { states } }, walls: { hud: { root } } }
  return { defense, gate, states }
}

function played(raid: Raid | null = resting()) {
  const cue = { show: vi.fn(() => true), update: vi.fn(), end: vi.fn(), dispose: vi.fn() }
  const p = createWaveDirector(() => Promise.resolve(cue))
  const at = raid && city(raid)
  const ctx = { mode: 'city', hook: vi.fn(() => at?.defense ?? null) }
  const off = p.mount!(ctx as unknown as FeatureContext) as () => void
  const run = (s: number): void => {
    for (let t = 0; t < s; t += DT) {
      p.update!(ctx as unknown as FeatureContext, DT)
      raid?.update(DT)
    }
  }
  return { cue, at: at!, ctx, off, run }
}

describe('the plugin', () => {
  it('says why the count stands, once, and takes the line back when it goes on', async () => {
    const { cue, at, off, run } = played()
    at.gate.hp = 0.3
    run(0.1)
    await Promise.resolve()
    run(RAID.rest - WINDOW.hold + 2)
    expect(cue.show.mock.calls).toEqual([[{ kind: 'rest', ...LINES.gate }]])
    expect(cue.end).not.toHaveBeenCalled()
    at.gate.hp = 0.7
    run(0.1)
    expect(cue.end).toHaveBeenCalledTimes(1)
    off()
    expect(cue.dispose).toHaveBeenCalledTimes(1)
  })

  it('sees fires and the hero too, and works without a page', () => {
    for (const harm of ['fire', 'hero'] as const) {
      const raid = resting()
      const { at, run } = played(raid)
      run(0.1)
      if (harm === 'fire') at.states[4].fire = 0.5
      else at.defense.health = 30
      run(RAID.rest + 2)
      expect(raid.phase, harm).toBe('rest')
    }
  })

  it('lets go of a raid that has ended, also while its cue is on the way', async () => {
    const { cue, ctx, run } = played()
    run(0.1)
    ctx.mode = 'menu'
    ctx.hook.mockClear()
    run(0.1)
    expect(ctx.hook).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(cue.dispose).toHaveBeenCalledTimes(1)
  })

  it('makes under 2,000 bytes a tick, holding, resting and in a wave', () => {
    const cue = { show: () => true, update: () => undefined, end: () => undefined, dispose: () => undefined }
    // (a raid whose clock is moved by hand, so that only the feature's own garbage is measured)
    const raid = { phase: 'rest', wave: 1, left: 15 } as unknown as Raid
    const { defense, gate } = city(raid)
    const p = createWaveDirector(() => Promise.resolve(cue))
    const ctx = { mode: 'city', hook: () => defense } as unknown as FeatureContext
    let holding = 0
    const go = (n: number): void => {
      for (let i = 0; i < n; i++) {
        const was = raid.left
        p.update!(ctx, DT)
        if (raid.left > was) holding++
        if ((raid.left -= DT) > 0) continue
        raid.wave++
        raid.left = 15
        raid.phase = raid.phase === 'rest' ? 'wave' : 'rest'
      }
    }
    gate.hp = 0.3
    go(6000)
    holding = 0
    const bytes = Array.from({ length: 31 }, () => {
      const was = process.memoryUsage().heapUsed
      go(1000)
      return (process.memoryUsage().heapUsed - was) / 1000
    }).sort((a, b) => a - b)
    console.log('bytes a tick', Math.round(bytes[15]), 'the worst', Math.round(bytes[30]))
    expect(holding).toBeGreaterThan(5000)
    expect(bytes[15]).toBeLessThan(2000)
    expect(bytes[30]).toBeLessThan(2000)
  })

  it('is found by its folder, runs in the base only, and puts no button on the page', () => {
    expect([plugin.id, plugin.modes]).toEqual(['ov77-siege-wave-pacing', ['city', 'base']])
    const code = readFileSync(join(HERE, 'register.ts'), 'utf8') + readFileSync(join(HERE, 'rules.ts'), 'utf8')
    expect(code).not.toMatch(/createElement|innerHTML|<button|addEventListener/)
    for (const { title, text } of Object.values(LINES)) {
      expect(title.length).toBeLessThanOrEqual(36)
      expect(text.length).toBeLessThanOrEqual(90)
    }
    // (the line is gone before the horns' own takes its place)
    expect(STANDS.rest).toBeLessThan(WINDOW.most)
  })

  it('uses none of the words that are not ours', () => {
    const words = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
    const files = [...readdirSync(HERE, { recursive: true }).map((f) => join(HERE, String(f))).filter((f) => /\.(ts|md|cjs)$/.test(f)), 'tests/ov77-siege-wave-pacing.vitest.ts']
    expect(files.length).toBeGreaterThan(4)
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(words)
  })
})

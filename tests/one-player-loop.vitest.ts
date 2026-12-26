// The one-player loop, end to end and without a picture: base, Arena (1v1 / 2v2 / 3v3), War Gate (Attack, Defend), stone,
// barracks wings, and the base again, won, lost or left; the page thrown away between any two steps; a phone that is
// locked or takes the base's picture. In the built game: src/features/loop-qa-polish/lab/check.cjs.
import { execFile } from 'node:child_process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { arenaConfig, type ArenaModeId } from '../src/bases/arena-gate/index.ts'
import { BUILDING_IDS } from '../src/bases/economy/upgrades/index.ts'
import { FACTION_IDS, makeRng, type FactionId } from '../src/bases/core/index.ts'
import { chooseFaction } from '../src/bases/factions/save/index.ts'
import type { CityDefense } from '../src/bases/integration/city-defense/index.ts'
import { arenaFight, endArena, endSiege, siegeFight, type BaseFight, type FightEnd } from '../src/bases/integration/stage2/fights.ts'
import { HOUSING, PROFILE_KEY, loadProfile, saveProfile, type Profile } from '../src/bases/integration/stage2/profile.ts'
import { openRanks, settleTime, upgrade } from '../src/bases/integration/stage2/rules.ts'
import { tierOf } from '../src/features/base-tier-upgrades/rules.ts'
import { Recovery, watchPage, type Page } from '../src/features/combat-hit-feel-audio-polish/recovery.ts'
import { REOPEN, Reopen } from '../src/features/loop-qa-polish/reopen.ts'
import { Loop, type Stage } from '../src/features/one-player-loop-rewards/loop.ts'
import { STONE, buildWing, payRaid, wingCost } from '../src/features/one-player-loop-rewards/rules.ts'
import { changeProfile } from '../src/features/one-player-loop-rewards/save.ts'

const disk = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => disk.get(k) ?? null,
  setItem: (k: string, v: string) => void disk.set(k, v),
  removeItem: (k: string) => void disk.delete(k),
})
const now = (): number => Date.now()
/** Read anew from what is stored, as after a reload. */
const load = (): Profile => settleTime(loadProfile(now()), now())
const purse = { shards: () => 0, change: () => true }
const capOf = (f: FactionId): number => openRanks(load(), f).capacity

/** Every path at which `v` holds a number that is none. */
function unsound(v: unknown, at = 'profile'): string[] {
  if (typeof v === 'number') return Number.isFinite(v) ? [] : [at]
  return v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => unsound(x, `${at}.${k}`)) : []
}

type Set = '1v1' | '2v2' | '3v3' | 'attack' | 'defend'
const FIGHTS: readonly Set[] = ['1v1', '2v2', '3v3', 'attack', 'defend']
const FOE = { rating: 1000, seed: 7, faction: 'flame', name: 'Ashgate', skill: 'samurai' }
const fightOf = (what: Set, f: FactionId): BaseFight =>
  what === 'attack' || what === 'defend'
    ? siegeFight(load(), f, what === 'attack' ? 'attacker' : 'defender', FOE as unknown as Parameters<typeof siegeFight>[3])
    : arenaFight(arenaConfig(what as ArenaModeId, 'samurai', f), makeRng(3))

/** The base as the game's own `stage2` keeps it, with the loop's rewards round it. */
function game(cityOpens = true) {
  let fight: { state: string; what: BaseFight } | null = null
  let screen = 'menu'
  const pay = (e: FightEnd): void => {
    if (fight?.state !== 'running') return
    fight.state = 'over'
    const { what } = fight
    saveProfile((what.kind === 'arena' ? endArena(load(), what, e, now(), purse) : endSiege(load(), what, e, now(), purse, makeRng(5))).profile)
  }
  const show = (to: string): void => void (screen = to)
  /** (features hear of the screen once a frame, not of what is passed through within one) */
  const go = (to: string): void => {
    show(to)
    loop.at.moved(to)
  }
  const stage: Stage = {
    info: () => ({ fight }),
    load,
    finish: (_end, e) => pay(e),
    home(left) {
      if (!fight) return false
      pay(left)
      fight = null
      show('base')
      return true
    },
    open: () => (show('base'), true),
    close: () => show('menu'),
  }
  const loop: Loop = new Loop(stage, { toCity: () => (cityOpens && show('city'), cityOpens) })
  const page = { querySelector: () => null } as unknown as HTMLElement
  return {
    go,
    get screen() { return screen },
    get busy() { return fight !== null },
    raid: (d: CityDefense) => loop.raid(d, () => 'stone'),
    /** Plays one fight to its end, and taps "Back to base" twice. */
    play(what: Set, f: FactionId, outcome: FightEnd['outcome'], how: Partial<FightEnd> = {}): void {
      const e: FightEnd = { outcome, damage: 300, destroyed: outcome === 'win' ? 1 : 0.4, ...how }
      fight = { state: 'running', what: fightOf(what, f) }
      go(fight.what.kind === 'arena' ? 'duel' : 'siege')
      if (outcome !== 'left') {
        stage.finish(page, e)
        stage.finish(page, e)
      }
      stage.home(e)
      stage.home(e)
      go(screen)
    },
  }
}

beforeEach(() => {
  disk.clear()
  chooseFaction('stone')
})

describe('there and back', () => {
  for (const from of ['city', 'base'] as const)
    for (const what of FIGHTS)
      it.each(['win', 'loss', 'draw', 'left'] as const)(`${from}, ${what}, %s: back where it was set out from, paid once`, (outcome) => {
        const g = game()
        g.go(from)
        const was = load()
        g.play(what, 'stone', outcome)
        expect(g.screen).toBe(from)
        expect(g.busy).toBe(false)
        const p = load()
        expect(unsound(p)).toEqual([])
        if (outcome === 'left') expect(p.stone).toBe(was.stone)
        else expect(p.stone).toBeGreaterThan(was.stone)
        const beds = outcome === 'win' && (what === 'attack' || what === 'defend') ? 1 : 0
        expect(p.housing.beds).toBe(beds)
        expect(capOf('stone')).toBe(openRanks(was, 'stone').capacity + beds)
      })

  it('a base that cannot be drawn gives its screen instead, never the main menu', () => {
    const g = game(false)
    g.go('city')
    g.play('attack', 'stone', 'win')
    expect(g.screen).toBe('base')
  })

  it.each(FACTION_IDS)('%s: every fight one after the other, the page thrown away between any two', (f) => {
    disk.clear()
    chooseFaction(f)
    let stone = 0
    for (const what of [...FIGHTS, ...FIGHTS]) {
      const g = game()
      g.go('city')
      g.play(what, f, 'win')
      expect(g.screen).toBe('city')
      expect(load().stone).toBeGreaterThan(stone)
      stone = load().stone
    }
    expect(capOf(f)).toBe(20 + 4)
    expect(unsound(load())).toEqual([])
  })

  it.each([NaN, Infinity, -Infinity, -1, undefined])('a fight that ends with %s in its numbers leaves the save sound', (n) => {
    for (const what of FIGHTS)
      for (const outcome of ['win', 'loss'] as const) {
        const g = game()
        g.go('base')
        g.play(what, 'stone', outcome, { damage: n as number, destroyed: n as number })
        expect(unsound(load()), `${what} ${outcome}`).toEqual([])
        expect(load().stone).toBeGreaterThanOrEqual(0)
      }
  })

  it('a raid on the walls pays once, however long its end stays on the screen', () => {
    const once = payRaid(load(), 'stone', { held: true, waves: 1, gate: 0.5 }, now()).stone
    const g = game()
    g.go('city')
    const d = { raid: { over: true, phase: 'held', wave: 5 }, city: { walls: { parts: [{ kind: 'gate', hp: 5, maxHp: 10 }] } } } as unknown as CityDefense
    for (let i = 0; i < 5; i++) g.raid(d)
    expect(load().stone).toBe(once)
    expect(load().housing.beds).toBe(1)
  })
})

describe('stone', () => {
  it('builds wings that are kept with their price over a reload, and hold more soldiers', () => {
    for (let wings = 0; wings < HOUSING.mostWings; wings++) {
      const cost = wingCost(load())!
      expect(cost).toBe(STONE.wing * STONE.wingGrowth ** wings)
      changeProfile((p) => ({ ...p, stone: cost + 7 }))
      const cap = capOf('stone')
      expect(changeProfile(buildWing)).toBe(true)
      expect(changeProfile(buildWing), 'a second tap has nothing to pay with').toBe(false)
      expect([load().stone, load().housing.wings, capOf('stone')]).toEqual([7, wings + 1, cap + HOUSING.perWing])
    }
    expect(wingCost(load())).toBeNull()
  })

  it.each(['NaN', '-5', '"many"', 'null', '1e999'])('stored as %s it is read as a number', (bad) => {
    saveProfile(load())
    disk.set(PROFILE_KEY, disk.get(PROFILE_KEY)!.replace(/"stone":\d+/, () => `"stone":${bad}`))
    expect(unsound(load())).toEqual([])
    expect(load().stone).toBeGreaterThanOrEqual(0)
  })

  it('the Citadel takes the yard through its three tiers, kept over a reload', () => {
    const tiers = new Set<number>()
    for (let i = 0; i < 12; i++) {
      tiers.add(tierOf(load().levels['citadel-vault']))
      for (const id of BUILDING_IDS) changeProfile((p) => upgrade({ ...p, wallet: { ...p.wallet, gold: 1e6, essence: 1e6 } }, id))
    }
    expect([...tiers]).toEqual([1, 2, 3])
  })
})

describe('a locked phone', () => {
  it('the match is paused and every thumb let go of; coming back wakes the sound and leaves the pause to the player', () => {
    const doc = Object.assign(new EventTarget(), { hidden: false })
    const win = new EventTarget()
    const did: string[] = []
    const sound = { state: 'running', currentTime: 1, suspend: async () => void (sound.state = 'suspended'), resume: async () => void (sound.state = 'running') }
    const r = new Recovery({ letGo: () => void did.push('let go'), pause: () => void did.push('pause'), settle: () => {}, sound: () => sound })
    const stop = watchPage({ doc, win } as unknown as Page, r)
    for (let i = 0; i < 3; i++) {
      did.length = 0
      doc.hidden = true
      doc.dispatchEvent(new Event('visibilitychange'))
      win.dispatchEvent(new Event('pagehide'))
      expect(did).toEqual(['let go', 'pause'])
      expect(sound.state).toBe('suspended')
      doc.hidden = false
      doc.dispatchEvent(new Event('visibilitychange'))
      win.dispatchEvent(new Event('pageshow'))
      expect(did).toEqual(['let go', 'pause', 'let go'])
      for (let t = 0; t < 60; t++) r.step((sound.currentTime += 1 / 60) && 1 / 60)
      expect(sound.state).toBe('running')
    }
    stop()
  })
})

describe('a base whose picture is taken', () => {
  const DT = 1 / 60
  const seen = (over: Partial<{ hidden: boolean; phase: string; mode: string }> = {}) => ({ hidden: false, phase: 'menu', mode: 'menu', ...over })
  const run = (r: Reopen<FactionId>, s: ReturnType<typeof seen>, seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) r.step(s, DT)
  }

  it('is opened again, for the same faction, once the phone is unlocked', () => {
    const open = vi.fn(() => true)
    const r = new Reopen<FactionId>(open)
    run(r, seen(), 5)
    expect(open).not.toHaveBeenCalled()
    r.lost('tide')
    run(r, seen({ hidden: true }), 120)
    expect(open).not.toHaveBeenCalled()
    run(r, seen(), 5)
    expect(open.mock.calls).toEqual([['tide']])
  })

  it('waits for the base\u2019s own screen over it to be closed', () => {
    const open = vi.fn(() => true)
    const r = new Reopen<FactionId>(open)
    r.lost('gale')
    run(r, seen({ mode: 'base' }), 30)
    expect(open).not.toHaveBeenCalled()
    r.step(seen(), DT)
    expect(open, 'the other features get a frame to tidy up').not.toHaveBeenCalled()
    r.step(seen(), DT)
    expect(open).toHaveBeenCalledTimes(1)
  })

  it.each([seen({ phase: 'intro', mode: 'siege' }), seen({ phase: 'play', mode: 'duel' }), seen({ mode: 'visit' }), seen({ mode: 'city' })])('never takes the player away from $mode', (s) => {
    const open = vi.fn(() => true)
    const r = new Reopen<FactionId>(open)
    r.lost('stone')
    r.step(s, DT)
    run(r, seen(), 10)
    expect(open).not.toHaveBeenCalled()
  })

  it('is tried a few times when the phone refuses, and no more', () => {
    const open = vi.fn(() => false)
    const r = new Reopen<FactionId>(open)
    r.lost('flame')
    run(r, seen(), 60)
    expect(open).toHaveBeenCalledTimes(REOPEN.tries.length)
    expect(r.waiting).toBe(false)
  })

  it('is given up on a phone that keeps taking it, for a while', () => {
    const open = vi.fn(() => true)
    const r = new Reopen<FactionId>(open)
    for (let i = 0; i < 10; i++) {
      r.lost('flame')
      run(r, seen(), 2)
    }
    expect(open).toHaveBeenCalledTimes(REOPEN.most)
    run(r, seen(), REOPEN.span)
    r.lost('flame')
    run(r, seen(), 1)
    expect(open).toHaveBeenCalledTimes(REOPEN.most + 1)
  })
})

// Plain node tests of the loop's features. `npm test` ran none of them: two had been failing unseen.
describe('the loop\u2019s own features', () => {
  const FILES = [
    'mobile-playtest-smoke/mobile-playtest-smoke', 'arena-team-modes/arena-team-modes', 'duel-balance-win-loss/duel-balance-win-loss',
    'campaign-flow/campaign-flow', 'campaign-progression-flow/campaign-progression-flow', 'city-stations/city-stations',
    'base-tier-upgrades/base-tier-upgrades', 'base-growth-and-army-camp/base-growth-and-army-camp',
    'combat-hit-feel-audio-polish/combat-hit-feel-audio-polish', 'mobile-first-run-polish/mobile-first-run-polish',
    'siege-campaign-progress/siege-campaign-progress',
  ]
  it.concurrent.each(FILES)('%s', async (file) => {
    await new Promise<void>((done, fail) =>
      execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', `src/features/${file}.test.ts`], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done())))
  }, 120_000)
})

// The siege for one player, from the first wave to the champion: no wave throws everything at the gate at once, none leaves
// the road empty, what the horns and the scouts say is what comes, a raid held counts on the Bounty Board, and none of it
// makes rubbish in a frame, writes to the page for nothing or puts another button there.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { RAID, Raid, type RaidHost, type Raider } from '../src/bases/integration/city-defense/raid.ts'
import { openPage } from '../src/features/city-stations/test-page.ts'
import { STATIONS, eyesAt, stationsAt } from '../src/features/city-stations/rules.ts'
import { SiegeWatch, type WatchedSiege } from '../src/features/city-stations/siege-watch.ts'
import { CityHud } from '../src/features/city-stations/ui.ts'
import { advise, coming, forecast } from '../src/features/defense-wave-preview/forecast.ts'
import { siblings } from '../src/features/defense-wave-preview/siblings.ts'
import { TILES, raidOrder } from '../src/features/orders-drawer/rules.ts'
import { rankOf } from '../src/features/siege-champion-bosses/rules.ts'
import { raidTrebuchets } from '../src/features/siege-ram-catapult/raid.ts'
import { waveDone, wavesDone } from '../src/features/siege-tactics-cannon-flow/rules.ts'
import { FORMATIONS, formationOf, type FormationId } from '../src/features/siege-wave-pacing/formations.ts'
import { PACE, WavePacer, type PaceEvent } from '../src/features/siege-wave-pacing/pacer.ts'
import { cueOf } from '../src/features/siege-wave-pacing/show.ts'
import type { CityState } from '../src/features/siege-wave-pacing/tension.ts'
import { layWaves } from '../src/features/war-gate-tactics/raid.ts'

const FOLDERS = ['siege-wave-pacing', 'defense-wave-preview', 'gate-defense-traps', 'siege-gate-breach', 'siege-tactics-cannon-flow', 'city-stations']
const sources = import.meta.glob<string>('../src/features/*/*.ts', { query: '?raw', import: 'default', eager: true })
const own = Object.entries(sources).filter(([p]) => FOLDERS.includes(p.split('/')[3]) && !/\.test\.ts$|test-page/.test(p))
const DT = 1 / 30
const calm: CityState = { gate: 1, men: 1, near: 0 }
const host: RaidHost = { onGate: () => undefined, onPot: () => undefined, targets: () => [], field: () => [], onMan: () => undefined }
type Heavy = 'champion' | 'trebuchet'

let undo: (() => void)[] = []
/** The raid as it is played: three waves (`war-gate-tactics` lays them over the raid's five). */
const three = (): void => void undo.push(layWaves())
afterEach(() => {
  for (const u of undo) u()
  undo = []
  vi.restoreAllMocks()
})

/** The last wave by the raid's own rules. Its men fall after `life` seconds, its rams after `ram`. */
function lastWave(o: { life: number; ram: number; with?: Heavy; stands?: number }) {
  const raid = new Raid(host, 5)
  const pacer = new WavePacer(raid, 5)
  raid.wave = RAID.waves - 1
  raid.phase = 'rest'
  raid.update(DT)
  pacer.update(DT, calm)
  raid.sound()
  const born = new Map<Raider, number>()
  const rams: { at: number; others: number }[] = []
  const events: PaceEvent[] = []
  let boss: Raider | null = null
  let t = 0
  let empty = 0
  let longest = 0
  for (; t < 400 && !raid.over; t += DT) {
    raid.update(DT)
    if (o.with && !boss && t > 3) raid.raiders.push((boss = { ...raid.raiders[0], id: 900001, kind: 'ram', hp: 1e6, most: 1e6, x: o.with === 'champion' ? 0 : 17, z: 80, stun: 1e9 }))
    if (boss && t > (o.stands ?? 1e9)) boss.hp = 0
    for (const r of raid.raiders) {
      if (!born.has(r)) {
        born.set(r, t)
        if (r.kind === 'ram' && r !== boss) rams.push({ at: t, others: raid.raiders.filter((q) => q !== r && q.kind === 'ram' && q.hp > 0 && Math.abs(q.x) < PACE.middle).length })
      }
      if (r !== boss && r.hp > 0 && t - born.get(r)! > (r.kind === 'ram' ? o.ram : o.life)) r.hp = 0
    }
    events.push(...pacer.update(DT, calm))
    empty = raid.phase === 'wave' && !raid.raiders.some((r) => r.hp > 0) ? empty + DT : 0
    longest = Math.max(longest, empty)
  }
  return { raid, rams, events, t, longest, came: born.size - (boss ? 1 : 0) }
}

describe('a wave is a climb, not a wall', () => {
  it('sends its rams one after another, and nobody is left out', () => {
    three()
    const { raid, rams, came } = lastWave({ life: 20, ram: 18 })
    expect(raid.phase).toBe('held')
    expect(came, 'the men and the two rams the raid has always sent').toBe(RAID.men + 2 * RAID.more + 2)
    expect(rams).toHaveLength(2)
    expect(rams.every((r) => r.others === 0), 'no ram while another one is up').toBe(true)
  })

  it('holds a ram back for a champion, not for an engine beside the road, and never for good', () => {
    three()
    const led = lastWave({ life: 20, ram: 18, with: 'champion', stands: 15 })
    expect(led.rams[0].at).toBeGreaterThan(14.9)
    expect(lastWave({ life: 20, ram: 18, with: 'trebuchet', stands: 60 }).rams[0].at).toBeLessThan(12)
    // a champion nobody fells, and rams nobody stops: they come all the same
    const hard = lastWave({ life: 30, ram: 200, with: 'champion', stands: 120 })
    expect(hard.rams).toHaveLength(2)
    expect(hard.rams[0].at).toBeLessThan(PACE.engine + PACE.longest)
    expect(hard.rams[1].at - hard.rams[0].at).toBeGreaterThanOrEqual(PACE.engine)
    expect(hard.rams[1].at).toBeLessThan(2 * (PACE.engine + PACE.longest))
  })

  it('leaves no empty road, however fast they fall', () => {
    three()
    for (const life of [0.5, 3, 10]) expect(lastWave({ life, ram: life }).longest, `felled after ${life} s`).toBeLessThan(5)
  })

  it('holds in whole raids: fair to a city that is defended, lost by one that is not', async () => {
    const script = 'src/features/siege-wave-pacing/live.test.ts'
    const all = await Promise.all(FACTION_IDS.map((f) => promisify(execFile)(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', script, f])))
    for (const { stdout } of all) expect(stdout).toContain('live raids ok')
  }, 240_000)
})

describe('what is said is what comes', () => {
  it('names the rams, in a raid of three waves and of five', () => {
    expect([1, 2, 3, 4, 5].map((w) => formationOf(w, 5, [0, 1, 1, 2, 3][w - 1]))).toEqual(['skirmishers', 'shield-wall', 'siege-push', 'siege-push', 'champion-assault'])
    three()
    expect([1, 2, 3].map((w) => formationOf(w, RAID.waves, RAID.rams[w - 1]))).toEqual(['skirmishers', 'siege-push', 'champion-assault'])
    const warning = cueOf({ type: 'warning', formation: 'champion-assault', wave: 3, rams: 2 })!.cue
    expect(warning.text).toMatch(/champion first, then 2 rams/)
    const { events } = lastWave({ life: 20, ram: 18 })
    expect(events.find((e) => e.type === 'wave')).toMatchObject({ rams: 2 })
    expect(events.filter((e) => e.type === 'squad' && e.rams).map((e) => cueOf(e)!.cue.title)).toEqual(['A ram sets out', 'A ram sets out'])
  })

  it('keeps each line short enough for an upright phone', () => {
    for (const formation of Object.keys(FORMATIONS) as FormationId[]) for (const type of ['warning', 'wave', 'squad'] as const) for (const rams of [0, 1, 2]) {
      const { cue } = cueOf({ type, formation, wave: 3, rams })!
      expect(cue.title.length, cue.title).toBeLessThanOrEqual(36)
      expect(cue.text.length, cue.text).toBeLessThanOrEqual(90)
    }
  })

  it('tells of the champions and the trebuchets in the scouts\' report', async () => {
    three()
    const all = await siblings()
    const waves = forecast(all)
    expect(waves).toHaveLength(3)
    expect(waves.map((w) => w.champion), 'the last is led by the greatest').toEqual([1, 2, 3].map((w) => (w === 3 || rankOf(w) ? 1 : 0)))
    expect(waves.map((w) => w.champion)).toEqual([0, 1, 1])
    expect(waves.map((w) => w.trebuchet)).toEqual([1, 2, 3].map((w) => raidTrebuchets(w)))
    expect(waves.map((w) => w.ram)).toEqual([...RAID.rams])
    expect(coming(waves).map((f) => f.kind)).toEqual(['blade', 'torch', 'champion', 'ram', 'trebuchet', 'ladder', 'rope'])
    const tip = advise(waves, all)
    expect(tip.why).toMatch(/before the rams of wave 2/)
    // the order it names is one the player can see, under the key that gives it
    expect(TILES.raid[tip.key - 1].name).toBe(tip.name)
    expect(raidOrder(TILES.raid[tip.key - 1].id, null)).toBe(tip.order)
  })

  it('counts a raid that was held on the Bounty Board, and tells once that a plan is at work', () => {
    const raid = { raid: { phase: 'wave', raiders: [{ kind: 'ram', x: 0, most: 1e6 }] }, walls: { faction: 'gale' as const } }
    const got: string[] = []
    const said: string[] = []
    let siege: WatchedSiege | null = null
    const w = new SiegeWatch({
      siege: () => siege, siegeBounties: () => ({ hear: () => [], finish: () => [] }), counts: () => null, matchBounties: () => ({ step: () => [] }),
      raid: () => raid, foeOf: () => 'stone', report: (r) => (got.push(...r.map((x) => x.metric)), []), say: (t) => void said.push(t),
    })
    w.update(0.1)
    raid.raid.phase = 'held'
    for (let i = 0; i < 5; i++) w.update(0.1)
    expect(got).toEqual(['sieges-won', 'sieges-held', 'champions-felled'])
    const attackers: never[] = []
    class Match { o = { attackers, attacker: 'flame', defender: 'tide', player: 'attacker' }; result = null; stage = 'outer'; scene = { squads: [] }; inner = null; events = []; step(): void {} command() { return { ok: true, squads: [] } } }
    siege = new Match() as unknown as WatchedSiege
    w.expect({ attackers, orders: () => ({ outside: () => undefined, inside: () => undefined, takeOver: () => undefined }), settle: () => '' })
    w.update(0.1)
    for (let i = 0; i < 40; i++) siege.step(0.1)
    expect(said).toHaveLength(1)
    expect(said[0]).toMatch(/plan is under way/)
    w.dispose()
  })
})

describe('a frame of it costs nothing it need not', () => {
  it('paces a wave without a list, a closure or a hypotenuse between two events', () => {
    three()
    const raid = new Raid(host, 5)
    const pacer = new WavePacer(raid, 5)
    raid.sound()
    for (let i = 0; i < 60; i++) {
      raid.update(DT)
      pacer.update(DT, calm)
    }
    const spies = [
      ...(['filter', 'map', 'reduce', 'some', 'find', 'forEach', 'slice', 'every', 'splice', 'sort'] as const).map((m) => vi.spyOn(Array.prototype, m)),
      vi.spyOn(Math, 'hypot'),
    ]
    let quiet = 0
    let used = 0
    let same = true
    const list = pacer.update(DT, calm)
    for (let i = 0; i < 300; i++) {
      raid.update(DT)
      const { squads } = pacer
      const out = raid.raiders.length
      for (const s of spies) s.mockClear()
      const got = pacer.update(DT, calm)
      same &&= got === list
      let n = 0
      for (const s of spies) n += s.mock.calls.length
      if (got.length || squads !== pacer.squads || out !== raid.raiders.length || raid.raiders.some((r) => r.z > RAID.from - 0.5)) continue
      quiet++
      used += n
    }
    vi.restoreAllMocks()
    expect(same, 'the same list of events each frame').toBe(true)
    expect(quiet).toBeGreaterThan(100)
    expect(used).toBe(0)
  })

  it('has no Math.hypot left, and asks for no fresh list of the living in a frame', () => {
    expect(own.length).toBeGreaterThan(35)
    const code = (s: string): string => s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    expect(own.filter(([, s]) => code(s).includes('Math.hypot(')).map(([p]) => p)).toEqual([])
    const text = (end: string): string => code(own.find(([p]) => p.endsWith(end))![1])
    expect(text('siege-wave-pacing/show.ts')).not.toMatch(/\.living|\.find\(/)
    // (once, as a wave begins)
    expect(text('siege-wave-pacing/pacer.ts').match(/\.remaining/g)).toHaveLength(1)
    expect(text('defense-wave-preview/register.ts').match(/cityOf\(/g), 'the page is searched once a raid').toHaveLength(1)
  })

  it('writes to the city\'s page only when something is different', () => {
    const page = openPage()
    undo.push(() => {
      Reflect.deleteProperty(globalThis, 'window')
      Reflect.deleteProperty(globalThis, 'document')
    })
    const root = page.document.createElement('div')
    const hud = new CityHud(root as unknown as HTMLElement, () => undefined, () => undefined)
    const [opener, near] = root.children
    let writes = 0
    let hidden = opener.hidden as boolean
    Object.defineProperty(opener, 'hidden', { get: () => hidden, set: (v: boolean) => { hidden = v; writes++ } })
    const lay = vi.spyOn(near, 'replaceChildren')
    for (let i = 0; i < 50; i++) hud.show(true, stationsAt('war-gate'))
    expect([writes, lay.mock.calls.length]).toEqual([0, 1])
    for (let i = 0; i < 50; i++) hud.show(false, stationsAt('war-gate'))
    expect([writes, lay.mock.calls.length, hidden]).toEqual([1, 2, true])
    hud.dispose()
    expect(stationsAt('citadel')).toBe(stationsAt('citadel'))
    const eyes = eyesAt(0)
    expect(eyesAt(1, eyes)).toBe(eyes)
    expect(eyes).toEqual(eyesAt(1))
  })

  it('shows each wave\'s bar as before', () => {
    for (const [wave, on, left, most] of [[0, false, 0, 0], [1, true, 12, 12], [2, true, 5, 20], [3, false, 0, 34]] as const) {
      expect([1, 2, 3].map((n) => waveDone(n, wave, on, left, most))).toEqual(wavesDone(3, wave, on, left, most))
    }
  })
})

describe('the page stays as it is', () => {
  it('has no new button, and no word that is not ours', () => {
    const buttons = own.flatMap(([p, s]) => (/<button|createElement\('button'\)|make\('button'/.test(s) ? [p.split('/').slice(3).join('/')] : []))
    // the report's way on, the traps in the Orders drawer, the city's stations: all three were there
    expect(buttons.sort()).toEqual(['city-stations/ui.ts', 'defense-wave-preview/report.ts', 'gate-defense-traps/row.ts'])
    expect(own.find(([p]) => p.endsWith('defense-wave-preview/report.ts'))![1].match(/<button/g)).toHaveLength(1)
    expect(STATIONS).toHaveLength(11)
    // (spelled in two halves, so that this file has none of them either)
    const not = new RegExp(['ava' + 'tar', '\\bben' + 'd(er)?s?\\b'].join('|'), 'i')
    expect(own.filter(([, s]) => not.test(s)).map(([p]) => p)).toEqual([])
  })
})

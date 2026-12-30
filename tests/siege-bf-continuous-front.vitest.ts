// One continuous front in the player's attack at the War Gate (src/features/siege-bf-continuous-front): reserves and relief
// come in a stream instead of batches, no wave is counted or said, the champion is one of the garrison from the start at a
// man's height, the front is there to be read, and Defend (and the city's raids) are as they were.
import { afterAll, describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { SIEGE_BOSSES } from '../src/bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { HudView } from '../src/bases/integration/stage3/hud-view.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { INNER } from '../src/bases/siege/inner/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { Encounter } from '../src/features/siege-champions/encounter.ts'
import { bare } from '../src/features/siege-champions/lab/play.ts'
import { CHAMPIONS, SIEGE_CHAMPION } from '../src/features/siege-champions/rules.ts'
import { SiegePace } from '../src/features/siege-pacing-summary/pace.ts'
import { WaveStory } from '../src/features/siege-pacing-summary/rules.ts'
import { TRAIL } from '../src/features/siege-supply-wagons/siege.ts'
import { TRAIN } from '../src/features/siege-ram-catapult/siege.ts'
import { SiegeTactic } from '../src/features/war-gate-tactics/siege.ts'
import { Words } from '../src/features/war-gate-tactics/words.ts'
import { Continuity, ContinuousFront } from '../src/features/siege-bf-continuous-front/continuous.ts'
import { FLOW, SAID, attackVerdict, counts, groundTaken, takenTitle } from '../src/features/siege-bf-continuous-front/flow.ts'
import { FRONT, FrontLine, HOLD, LANES, xAt } from '../src/features/siege-bf-continuous-front/front.ts'
import { play } from '../src/features/siege-bf-continuous-front/lab/balance.ts'
import plugin, { currentFront } from '../src/features/siege-bf-continuous-front/register.ts'
import { siblings } from '../src/features/siege-bf-continuous-front/siblings.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
const siege = (player: 'attacker' | 'defender' | null = 'attacker', o: Partial<SiegeMatch['o']> = {}): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(men), defenders: ['h', 'i', 'j'].map(men),
  wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
})
type Private = { t: number; go(p: string): void }
/** The wall falls (as a breach would make it), and the siege goes on until it is fought inside. */
function breach(m: SiegeMatch, steps: (dt: number) => void = () => {}): number {
  m.begin()
  m.step(DT)
  m.opening = { id: 'gate', x: 0, z: FACE, width: 8 } as unknown as SiegeMatch['opening']
  ;(m as unknown as Private).go('breach_transition')
  let held = 0
  for (let i = 0; i < 400 && m.phase === 'breach_transition'; i++) {
    m.step(DT)
    steps(DT)
    m.events.length = 0
    held += DT
  }
  return held
}
const words = () => {
  const said: string[] = []
  const w = Object.create(Words.prototype) as Words & { show(word: string, small: string, big: string): void }
  w.show = (word, small, big) => void said.push(`${word}|${small}|${big}`)
  return { w, said }
}

const flow = new Continuity()
afterAll(() => flow.dispose())

describe('the feature', () => {
  it('is a plugin of the siege alone, and finds every feature that paced the attack in waves', () => {
    expect(plugin.id).toBe('siege-bf-continuous-front')
    expect(plugin.modes).toEqual(['siege'])
    expect(currentFront()).toBeNull()
    const kin = siblings()
    for (const k of ['story', 'pace', 'page', 'words', 'tactic', 'champions', 'champion', 'encounter', 'wagons', 'engines'] as const) expect(kin[k], k).toBeTruthy()
    // (a feature that is gone is left out: nothing found, nothing laid over)
    expect(siblings({})).toEqual({ wagons: undefined, engines: undefined })
  })

  it('names the furthest objective in one short word on portrait phones', () => {
    expect(groundTaken(false, false, false).value).toBe('Field')
    expect(groundTaken(false, true, false).value).toBe('Wall')
    expect(groundTaken(false, true, true).value).toBe('Plaza')
    expect(groundTaken(true, true, true)).toEqual({ label: 'Ground taken', value: 'Base' })
  })

  it('says nothing that counts waves', () => {
    for (const t of [...Object.values(SAID), takenTitle(1), takenTitle(2), takenTitle(3), attackVerdict(true, true, true), attackVerdict(false, false, false), attackVerdict(false, true, false), attackVerdict(false, true, true), groundTaken(false, true, false).label, groundTaken(true, true, true).value]) {
      expect(counts(t), t).toBe(false)
    }
    expect(counts('Wave 2 of 3')).toBe(true)
    expect(counts('All 3 waves won')).toBe(true)
  })
})

describe('the front', () => {
  const roads = { left: { line: [{ x: 20, z: -100 }, { x: 30, z: 0 }] }, center: { line: [{ x: 0, z: -100 }, { x: 0, z: 0 }] }, right: { line: [{ x: -20, z: -100 }, { x: -30, z: 0 }] } }

  it('knows the road a man is on and the stretch', () => {
    const f = new FrontLine(roads, -100, 0)
    expect(xAt(roads.left.line, -50)).toBeCloseTo(25)
    expect(LANES[f.laneOf(24, -50)]).toBe('left')
    expect(LANES[f.laneOf(-2, -10)]).toBe('center')
    expect(LANES[f.laneOf(-40, -90)]).toBe('right')
    expect(f.stretchOf(-100)).toBe(0)
    expect(f.stretchOf(0)).toBe(FRONT.stretches - 1)
    expect(f.stretchOf(999)).toBe(FRONT.stretches - 1)
  })

  it('lies where the armies meet, and says who holds each stretch', () => {
    const f = new FrontLine(roads, -100, 0)
    f.begin()
    for (let i = 0; i < 6; i++) f.add(true, 0, -60 - i)
    for (let i = 0; i < 6; i++) f.add(false, 0, -40 + i)
    f.add(true, -25, -80)
    f.end(0.25, 'outer')
    const c = f.lanes[1]
    expect(c.attacker).toBe(-60)
    expect(c.defender).toBe(-40)
    expect(c.front).toBeCloseTo(-50)
    expect(c.attackers).toBe(6)
    expect(c.defenders).toBe(6)
    expect(c.held[0]).toBe(HOLD.attacker)
    expect(c.held[f.stretchOf(-62)]).toBe(HOLD.attacker)
    expect(c.held[f.stretchOf(-38)]).toBe(HOLD.defender)
    expect(c.held[FRONT.stretches - 1]).toBe(HOLD.defender)
    expect(f.lanes[2].front).toBeCloseTo(-80) // (nobody in its way: the foremost man)
    expect(f.lanes[0].front).toBe(-100) // (nobody: at the camp)
    // a man running ahead does not move it all at once; both on one stretch is a fight for it
    f.begin()
    for (let i = 0; i < 6; i++) f.add(true, 0, -41)
    for (let i = 0; i < 6; i++) f.add(false, 0, -40)
    f.end(0.25, 'outer')
    expect(c.front).toBeGreaterThan(-50)
    expect(c.front).toBeLessThan(-41)
    expect(c.held[f.stretchOf(-41)]).toBe(HOLD.contested)
    // through the wall the whole road is the attackers'
    f.begin()
    f.end(0.25, 'inner')
    expect(c.front).toBe(0)
    expect([...c.held].every((h) => h === HOLD.attacker)).toBe(true)
  })
})

describe('an attack', () => {
  it('is taken by the feature, a defense and a siege nobody leads are not', () => {
    expect(flow.take(siege('defender'))).toBeNull()
    expect(flow.take(siege(null))).toBeNull()
    const m = siege()
    const f = flow.take(m)!
    expect(f).toBeInstanceOf(ContinuousFront)
    expect(flow.front).toBe(f.front.view)
    expect(Object.isFrozen(flow.front)).toBe(true)
    expect(Object.isFrozen(flow.front!.lanes[1])).toBe(true)
    expect(Object.isFrozen(flow.front!.lanes[1].held)).toBe(true)
    expect(flow.isFront(m)).toBe(true)
    flow.close(m)
    expect(flow.isFront(m)).toBe(false)
  })

  it('is read along all three roads while it is fought', () => {
    const m = siege()
    const f = flow.take(m)!
    m.hero = { x: 0, z: m.ground.field.camp.maxZ + 6, yaw: 0, up: true }
    m.begin()
    for (let t = 0; t < 20; t += DT) {
      m.step(DT)
      f.step(DT)
      m.events.length = 0
    }
    const v = flow.front!
    expect(v.stage).toBe('outer')
    expect(v.lanes.map((l) => l.id)).toEqual(['left', 'center', 'right'])
    expect(v.lanes.reduce((n, l) => n + l.attackers, 0)).toBeGreaterThan(20)
    expect(v.lanes.reduce((n, l) => n + l.defenders, 0)).toBeGreaterThan(0)
    for (const l of v.lanes) {
      expect(l.front).toBeGreaterThanOrEqual(v.from)
      expect(l.front).toBeLessThanOrEqual(v.to)
      expect(l.held.length).toBe(FRONT.stretches)
      expect(l.held[0]).not.toBe(HOLD.defender) // (the camp is theirs)
    }
    expect(JSON.stringify(f.info())).toContain('siege-bf-continuous-front')
    flow.close(m)
  })

  it('goes on inside after 2 s of the wall falling; a defense waits the 4 it always did', () => {
    const m = siege()
    flow.take(m)
    expect(breach(m)).toBeCloseTo(FLOW.breach, 0)
    expect(m.stage).toBe('inner')
    flow.close(m)
    const d = siege('defender')
    flow.take(d)
    expect(breach(d)).toBeCloseTo(4, 0)
  })

  it('staggered losses at camp release one column at a time without dropping queued soldiers', () => {
    const m = siege()
    flow.take(m)
    m.begin()
    const at = m as unknown as { muster(): void }
    const before = m.waiting.slice()
    for (const id of ['a1', 'a2']) m.bands.get(id)!.q.members.length = 0
    at.muster()
    at.muster()
    expect(m.waiting).toEqual(before.slice(1))
    const men = m.bands.get(before[0].id)!.q.members
    expect(men[0].z).toBeGreaterThan(m.ground.field.camp.maxZ)
    for (let i = 1; i < men.length; i++) expect(men[i - 1].z - men[i].z).toBeCloseTo(FLOW.walkIn.rank)
    m.stage1Time += FLOW.walkIn.gap
    at.muster()
    expect(m.waiting).toEqual(before.slice(2))
    flow.close(m)
  })

  it('brings both the reserve and the garrison relief one by one, the same men a second, and no countdown', () => {
    const m = siege()
    const f = flow.take(m)!
    breach(m, (dt) => f.step(dt))
    const s = m.inner!
    const start = new Set(s.units.map((u) => u.id))
    const hud = new HudView(m)
    let reserve = 0
    let relief = 0
    let first = -1
    const sizes: number[] = []
    for (let t = 0; t < 60 && !m.result; t += DT) {
      // (the attackers fall where they stand: the reserve comes to fill their places)
      if (Math.round(t / DT) % 20 === 0) for (const u of s.units) if (u.side === 'attacker' && u.soldiers > 1 && !u.id.startsWith('reserve-')) u.hp = Math.max(1, u.hp - u.each)
      m.step(DT)
      f.step(DT)
      m.events.length = 0
      for (const u of s.units) if (!start.has(u.id)) {
        start.add(u.id)
        sizes.push(u.soldiers)
        if (u.side === 'attacker') {
          reserve += u.soldiers
          if (first < 0) first = t
        } else relief += u.soldiers
      }
      expect(hud.update(m).timer?.label).not.toBe('Reserves')
      // (outside the match's step the siege's own numbers are as they were)
      expect(INNER.reserve.wave).toBe(4)
      expect(INNER.relief.wave).toBe(2)
    }
    expect(reserve).toBeGreaterThanOrEqual(4)
    expect(relief).toBeGreaterThanOrEqual(3)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(FLOW.reserve.each)
    expect(first).toBeLessThan(6)
    expect(f.walkedIn.size).toBeGreaterThan(0)
    flow.close(m)
  })

  it('leaves a defense its reserve and relief as they came', () => {
    const d = siege('defender')
    flow.take(d)
    breach(d)
    const s = d.inner!
    const start = new Set(s.units.map((u) => u.id))
    const sizes: number[] = []
    for (let t = 0; t < 40 && !d.result; t += DT) {
      d.step(DT)
      d.events.length = 0
      for (const u of s.units) if (!start.has(u.id)) {
        start.add(u.id)
        sizes.push(u.soldiers)
      }
    }
    expect(sizes).toContain(INNER.relief.wave)
  })
})

describe('the other features in an attack', () => {
  it('pacing summary: no "Wave n of 3", what was cleared says what was taken; a defense keeps its waves', () => {
    const m = siege()
    flow.take(m)
    const story = new WaveStory('attack')
    const told: string[] = []
    m.begin()
    m.step(DT)
    const cue = (dt: number) => {
      const c = story.look(m, dt)
      if (c) told.push(`${c.title} ${c.text}`)
    }
    cue(DT)
    breach(m, cue)
    for (let i = 0; i < 80; i++) cue(DT)
    expect(told.some((t) => t.startsWith('The wall is broken'))).toBe(true)
    for (const t of told) expect(counts(t), t).toBe(false)
    flow.close(m)
    const d = siege('defender')
    flow.take(d)
    d.begin()
    d.step(DT)
    expect(new WaveStory('defend').look(d, DT)?.title).toBe('Wave 1 of 3')
  })

  it('pacing summary: the garrison is not hurried in at the start of each part of the fight', () => {
    const m = siege()
    const f = flow.take(m)!
    const pace = new SiegePace(m)
    breach(m, (dt) => f.step(dt))
    const was = m.inner!.reliefWait
    pace.step(DT)
    expect(m.inner!.reliefWait).toBe(was)
    pace.dispose()
    flow.close(m)
  })

  it('war gate tactics: no wave word, a last word of ground taken; a defense keeps its own', () => {
    const m = siege()
    flow.take(m)
    const { w, said } = words()
    w.wave(1, 'attack')
    w.over('victory', 'attack', 3)
    w.over('defeat', 'attack', 1)
    expect(said).toEqual(['victory|The base is taken|Victory', 'defeat|Stopped before the wall|Defeat'])
    for (const s of said) expect(counts(s)).toBe(false)
    const t = new SiegeTactic(m, 'charge', w)
    m.begin()
    t.step(1)
    expect(t.wave).toBe(0)
    breach(m)
    const before = m.inner!.relief
    t.step(1)
    t.step(1)
    expect(m.inner!.relief).toBe(before + 6)
    expect(t.wave).toBe(0)
    expect(said).toHaveLength(2)
    flow.close(m)
    const d = words()
    d.w.wave(2, 'defend')
    d.w.over('defeat', 'defend', 2)
    expect(d.said[0]).toContain('Wave 2 of 3')
    expect(d.said[1]).toContain('Lost in wave 2 of 3')
  })

  it('the champion is one of the garrison from the first moment, as tall as a man, and nothing of it stays changed', () => {
    const giant = { ...CHAMPIONS.stone }
    const drop = SIEGE_CHAMPION.drop
    const trail = TRAIL.waves.map((w) => w.lost)
    const train = TRAIN.waves.map((w) => w.lost)
    const m = siege()
    flow.take(m)
    expect(TRAIL.waves.every((w) => w.lost === 0)).toBe(true)
    expect(TRAIN.waves.every((w) => w.lost === 0)).toBe(true)
    const e = new Encounter(m, 'attacker', bare())
    m.hero = { x: 0, z: m.ground.field.camp.maxZ + 6, yaw: 0, up: true }
    m.begin()
    m.step(DT)
    m.events.length = 0
    e.step(DT)
    expect(e.wave).toBe(1)
    expect(e.actor).not.toBeNull()
    const fight = e.actor!.fight
    expect(fight.y).toBe(0)
    expect(SIEGE_BOSSES.stone.height * CHAMPIONS.stone.scale).toBeCloseTo(FLOW.champion.tall, 2)
    expect(fight.radius).toBeLessThan(0.9)
    expect(fight.z).toBeLessThan(FACE)
    expect(fight.z).toBeGreaterThan(FACE - 20)
    expect(m.events.length).toBe(0) // (it does not come down out of the sky)
    expect(e.foe?.name).toBe('Stone elemental fighter')
    expect(e.stands).toBe(true)
    flow.close(m)
    e.dispose()
    expect(CHAMPIONS.stone).toEqual(giant)
    expect(SIEGE_CHAMPION.drop).toBe(drop)
    expect(TRAIL.waves.map((w) => w.lost)).toEqual(trail)
    expect(TRAIN.waves.map((w) => w.lost)).toEqual(train)
    // a defense's champion still comes when it always did
    const d = siege('defender')
    flow.take(d)
    const de = new Encounter(d, 'defender', bare())
    d.begin()
    for (let i = 0; i < 20; i++) {
      d.step(DT)
      de.step(DT)
    }
    expect(de.actor).toBeNull()
    de.dispose()
  })
})

describe('what it costs and what it comes to', () => {
  it('allocates next to nothing a tick', () => {
    const m = siege()
    const f = flow.take(m)!
    m.begin()
    for (let i = 0; i < 100; i++) {
      m.step(DT)
      f.step(DT)
      m.events.length = 0
    }
    const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
    const run = (n: number) => {
      for (let i = 0; i < n; i++) f.step(DT)
    }
    // Warm up both the cheap step and the less frequent full road scan.
    run(60000)
    const windows: number[] = []
    for (let i = 0; i < 7; i++) {
      gc?.()
      const before = node!.memoryUsage().heapUsed
      run(4000)
      const diff = node!.memoryUsage().heapUsed - before
      if (diff >= 0) windows.push(diff / 4000)
    }
    windows.sort((a, b) => a - b)
    const bytes = windows[windows.length >> 1] ?? Infinity
    console.log(`siege-bf-continuous-front: ${bytes.toFixed(0)} bytes a tick${gc ? '' : ' (no gc: rough)'}`)
    if (gc) expect(bytes).toBeLessThan(200)
    flow.close(m)
  })

  it('whole attacks are fought without a let-up and can be won', () => {
    let won = 0
    let lull = 0
    for (const [a, d, seed] of [['flame', 'stone', 11], ['tide', 'gale', 24]] as const) {
      const r = play(a, d, seed, flow)
      if (r.win) won++
      lull = Math.max(lull, r.lull)
      expect(r.champion).not.toBe('never')
      expect(r.biggest).toBeLessThanOrEqual(FLOW.reserve.each)
    }
    expect(won).toBeGreaterThan(0)
    expect(lull).toBeLessThan(25)
  }, 120_000)
})

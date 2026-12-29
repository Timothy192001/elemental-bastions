// The base's army outside its walls (src/features/siege-field-army): where it stands, whole sieges with it, and what it must
// leave as it was: the garrison's own orders, whose loss counts, the defender's side of the game.
import { describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { FACE, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SIEGE_LIMITS } from '../src/bases/perf/tiers.ts'
import { isOpen } from '../src/bases/siege/field/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { ARMY } from '../src/features/large-attack-armies/formation.ts'
import { FIELD_ARMY, acrossAt, givesGround, placeOf, postsFor, roadAt } from '../src/features/siege-field-army/rules.ts'
import { FieldArmy, LINES, PREFIX, RELIEF } from '../src/features/siege-field-army/siege.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
const siege = (o: Partial<SiegeMatch['o']> = {}): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g', 'h'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
})
const run = (m: SiegeMatch, f: FieldArmy | null, seconds: number, each: (t: number) => boolean | void = () => {}): void => {
  for (let t = 0; t < seconds && !m.result; t += DT) {
    m.step(DT)
    f?.step(DT)
    m.events.length = 0
    if (each(t)) return
  }
}
const theirs = (m: SiegeMatch) => [...m.bands.values()].filter((b) => b.id.startsWith(PREFIX))
const fell = (m: SiegeMatch, id: string): void => {
  const b = m.bands.get(id)!
  for (const s of [...b.q.members]) for (let i = 0; i < 40 && s.alive; i++) {
    m.strikeAt('attacker', s.id, 1e4, 0, s.x, s.z - 1)
    m.army.step(DT)
  }
}

describe('where they stand', () => {
  it('grows with the base, from two lines to two full lines', () => {
    const n = Array.from({ length: 10 }, (_, i) => postsFor(i + 1).length)
    expect(n[0]).toBe(FIELD_ARMY.squads.least)
    expect(n[9]).toBe(FIELD_ARMY.squads.most)
    n.forEach((v, i) => expect(v).toBeGreaterThanOrEqual(n[i - 1] ?? 0))
    for (const bad of [0, -3, NaN, 99]) expect(postsFor(bad).length).toBeGreaterThanOrEqual(FIELD_ARMY.squads.least)
    expect(new Set(postsFor(1).map((p) => p.line)).size).toBe(2)
  })

  it('is open ground outside the wall, the first line past the reach of the turrets', () => {
    for (const faction of FACTION_IDS) for (let seed = 1; seed <= 12; seed++) {
      const { field } = siegeGround(faction, seed)
      for (const post of postsFor(10)) {
        const p = placeOf(post, field.lanes, FACE)
        expect(isOpen(field, p.x, p.z, 0.5), `${faction} ${seed} ${post.road} ${post.line}`).toBe(true)
        expect(FACE - p.z).toBeGreaterThanOrEqual(FIELD_ARMY.foot)
        if (post.line === 'first') for (const t of field.turrets) expect(Math.hypot(t.x - p.x, t.z - p.z)).toBeGreaterThan(45)
        expect(roadAt(p.x, p.z, field.lanes)).toBe(post.road)
        expect(acrossAt(field.lanes[post.road].line, p.z)).toBeCloseTo(p.x, 5)
      }
    }
  })

  it('gives ground when thinned out or passed', () => {
    expect(givesGround(6, 6, -120, -93)).toBe(false)
    expect(givesGround(3, 6, -120, -93)).toBe(true)
    expect(givesGround(6, 6, -80, -93)).toBe(true)
  })
})

describe('in a siege', () => {
  it('stands there from the walk-up on, and the player has squads in reserve for it', () => {
    const plain = siege()
    const m = siege()
    const f = new FieldArmy(m)
    const n = postsFor(2).length * FIELD_ARMY.size
    expect(f.left).toBe(n)
    expect(m.own('defender')).toEqual({ left: plain.own('defender').left + n, total: plain.own('defender').total + n })
    const relief = m.waiting.filter((c) => c.id.startsWith(RELIEF))
    expect(relief.length).toBe(Math.round(postsFor(2).length * FIELD_ARMY.relief))
    expect(m.own('attacker').total).toBe(plain.own('attacker').total + relief.length * FIELD_ARMY.size)
    expect(theirs(m).every((b) => b.q.members.every((s) => s.z < FACE - 5))).toBe(true)
    // drawn once each, by the match itself
    const keys = m.figures().map((q) => q.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(f.figures).toHaveLength(0)
  })

  it('keeps its place with nobody near, and the largest siege stays within the lowest tier', () => {
    const m = siege({ wallLevel: 10, turretLevel: 10 })
    const f = new FieldArmy(m)
    m.begin()
    const from = f.units.map((u) => ({ ...u.at }))
    run(m, f, 15)
    f.units.forEach((u, i) => expect(Math.hypot(u.band.proxy.x - from[i].x, u.band.proxy.z - from[i].z), u.band.id).toBeLessThan(2))
    expect(m.figures().length + ARMY.most).toBeLessThan(SIEGE_LIMITS.low.soldiers)
  })

  it('meets the attackers, gives ground to the second line, and is beaten there', () => {
    const m = siege()
    const f = new FieldArmy(m)
    const said: string[] = []
    f.say = (t) => said.push(t)
    m.begin()
    m.command({ command: 'attack-wall', target: 'gate' })
    let met = 0
    run(m, f, 60, () => {
      met = Math.max(met, ...theirs(m).flatMap((b) => b.q.members.map((s) => (s.hitT < 1 ? 1 : 0))), 0)
      for (const b of theirs(m)) for (const s of b.q.members) {
        expect(Number.isFinite(s.x + s.z)).toBe(true)
        expect(s.z, `${b.id} is outside`).toBeLessThan(FACE)
      }
      return met > 0
    })
    expect(met, 'the squads strike them on the road').toBe(1)
    const first = f.units.filter((u) => u.post.line === 'first')
    for (const u of first) while (u.band.q.members.length > 3) m.army.hit(u.band.q.members.at(-1)!.id, { damage: 1e4, knock: 0, fromX: 0, fromZ: -200, faction: 'flame' })
    run(m, f, 1)
    expect(first.every((u) => u.fallenBack || !u.band.q.members.length)).toBe(true)
    for (const b of theirs(m)) if (b.q.members.length) fell(m, b.id)
    run(m, f, 1)
    expect(f.left).toBe(0)
    expect(said).toContain(LINES.met)
    expect(said.at(-1)).toBe(LINES.won)
    expect(new Set(said).size).toBe(said.length)
  })

  it("can be struck by the hero, and counts among the foes felled", () => {
    const m = siege()
    const f = new FieldArmy(m)
    m.begin()
    const s = f.units[0].band.q.members[2]
    expect(m.heroTargets('attacker').some((t) => t.id === s.id)).toBe(true)
    const before = m.own('defender').left
    expect(m.strikeAt('attacker', s.id, 1e4, 4, s.x, s.z - 1)).toBe(true)
    expect(m.own('defender').left).toBe(before - 1)
  })

  it('is no loss of either side when the siege is counted up', () => {
    const m = siege()
    const plain = siege()
    new FieldArmy(m)
    for (const q of [m, plain]) {
      q.begin()
      q.step(DT)
      q.retreat()
    }
    expect(m.result!.deployed).toEqual(plain.result!.deployed)
    for (const b of theirs(m)) expect([...b.bodies.values()].every((k) => k.levy)).toBe(true)
  })

  it("stays out of the base commander's reckoning, who goes on with his own squads", () => {
    const m = siege()
    const plain = siege()
    new FieldArmy(m)
    expect(m.view().guards.map((g) => g.id)).toEqual(plain.view().guards.map((g) => g.id))
  })

  it('goes on through the breach to an end, the same for the same seed', () => {
    const play = (attacker: FactionId, defender: FactionId) => {
      const m = siege({ attacker, defender })
      const f = new FieldArmy(m)
      m.begin()
      m.command({ command: 'attack-wall' })
      run(m, f, 600, (t) => {
        // (the player breaks the wall by hand once the squads are there)
        if (t > 45 && Math.round(t / DT) % 10 === 0) for (const q of m.heroTargets('attacker').filter((x) => m.stage === 'inner' || x.thing).slice(0, 2)) m.strikeAt('attacker', q.id, 60, 4, q.x, q.z - 2)
      })
      return m.result
    }
    for (const [a, d] of [['tide', 'flame'], ['stone', 'gale']] as const) {
      const r = play(a, d)
      expect(r, `${a} v ${d}`).toBeTruthy()
      expect(r!.stage2Time, `${a} v ${d} got in`).toBeGreaterThan(0)
      expect(r!.survivors.attacker).toBeLessThanOrEqual(r!.deployed.attacker)
      expect(r!.survivors.defender).toBeGreaterThanOrEqual(0)
    }
    expect(play('tide', 'flame')).toEqual(play('tide', 'flame'))
  }, 60_000)

  it('costs next to nothing a tick', () => {
    const m = siege({ wallLevel: 10, turretLevel: 10 })
    const f = new FieldArmy(m)
    m.begin()
    m.step(DT)
    const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
    const ticks = (n: number): void => {
      for (let i = 0; i < n; i++) f.step(1 / 60)
    }
    ticks(6000)
    // the middle of many short runs: some have a collection in them
    const runs: number[] = []
    for (let k = 0; k < 41; k++) {
      const h = node.memoryUsage().heapUsed
      ticks(240)
      runs.push((node.memoryUsage().heapUsed - h) / 240)
    }
    const whole = runs.filter((b) => b >= 0).sort((a, b) => a - b)
    console.log(`siege-field-army: ${whole[whole.length >> 1].toFixed(0)} bytes a tick`)
    expect(whole[whole.length >> 1]).toBeLessThan(1000)
  })
})

describe('the plugin', () => {
  it('sends them out for the player who attacks only', async () => {
    const { muster } = await import('../src/features/siege-field-army/register.ts')
    expect(muster(siege())).toBeInstanceOf(FieldArmy)
    for (const player of ['defender', null] as const) {
      const m = siege({ player })
      const n = m.bands.size
      expect(muster(m)).toBeNull()
      expect(m.bands.size).toBe(n)
    }
  })
})

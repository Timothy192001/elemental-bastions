// The player's own army before the walls of a base they defend (src/features/siege-home-army): its three orders, whole sieges
// with it, and what it must leave as it was: the garrison, whose loss counts, the player's own attack.
import { describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SIEGE_LIMITS } from '../src/bases/perf/tiers.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { FIELD_ARMY, placeOf, postsFor } from '../src/features/siege-field-army/rules.ts'
import { HOME, LINES, ORDERS } from '../src/features/siege-home-army/rules.ts'
import { HomeArmy, PREFIX, RELIEF } from '../src/features/siege-home-army/siege.ts'
import { SiegeTactic } from '../src/features/war-gate-tactics/siege.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
const siege = (o: Partial<SiegeMatch['o']> = {}): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g', 'h'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'defender', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
})
const started = (o: Partial<SiegeMatch['o']> = {}): { m: SiegeMatch; a: HomeArmy } => {
  const m = siege(o)
  const a = new HomeArmy(m)
  m.begin()
  a.step(DT)
  return { m, a }
}
const run = (m: SiegeMatch, a: HomeArmy | null, seconds: number, each: (t: number) => boolean | void = () => {}): void => {
  for (let t = 0; t < seconds && !m.result; t += DT) {
    m.step(DT)
    a?.step(DT)
    m.events.length = 0
    if (each(t)) return
  }
}
const bands = (m: SiegeMatch, side: 'attack' | 'defend') => [...m.bands.values()].filter((b) => b.q.side === side && b.q.members.length)
const foremost = (m: SiegeMatch): number => Math.max(...bands(m, 'attack').map((b) => b.proxy.z))
/** The attackers stand still where they are, so that only the army moves. */
const freeze = (m: SiegeMatch): void => {
  ;(m as unknown as { ai: { attack: unknown } }).ai.attack = null
  m.champions.length = 0
}

describe('how it stands', () => {
  it('marches out with the first step: before that nobody is there for others to draw up', () => {
    const m = siege()
    const a = new HomeArmy(m)
    expect(a.units).toHaveLength(0)
    const garrison = bands(m, 'defend').length
    a.step(DT)
    const n = postsFor(2).length
    expect(a.left).toBe(n * FIELD_ARMY.size)
    expect(bands(m, 'defend')).toHaveLength(garrison + n)
    a.units.forEach((u) => expect(u.at).toEqual(placeOf(u.post, m.ground.field.lanes, FACE)))
    for (const b of bands(m, 'defend')) if (b.id.startsWith(PREFIX)) for (const s of b.q.members) expect(s.z).toBeLessThan(FACE - 5)
    // drawn once each, by the match itself
    const keys = m.figures().map((q) => q.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it("is not put behind the gate by the War Gate's tactics", () => {
    const m = siege()
    const a = new HomeArmy(m)
    const t = new SiegeTactic(m, 'flank')
    m.begin()
    a.step(DT)
    t.step(DT)
    freeze(m)
    run(m, a, 6)
    for (const u of a.units) expect(Math.hypot(u.band.proxy.x - u.at.x, u.band.proxy.z - u.at.z), u.band.id).toBeLessThan(2.5)
  })

  it('makes the attackers more as well, and the largest siege stays within the lowest tier', () => {
    const plain = siege()
    const { m, a } = started()
    const relief = Math.round(a.units.length * HOME.relief)
    expect(m.waiting.filter((c) => c.id.startsWith(RELIEF))).toHaveLength(relief)
    expect(m.own('attacker').total).toBe(plain.own('attacker').total + relief * FIELD_ARMY.size)
    const big = started({ wallLevel: 10, turretLevel: 10 })
    expect(big.m.figures().length).toBeLessThan(SIEGE_LIMITS.low.soldiers)
  })

  it('is no loss of either side when the siege is counted up', () => {
    const { m } = started()
    const plain = siege()
    plain.begin()
    for (const q of [m, plain]) {
      q.step(DT)
      q.retreat()
    }
    expect(m.result!.deployed).toEqual(plain.result!.deployed)
  })
})

describe('its orders', () => {
  it('have keys that neither the tray nor the repair crew has', () => {
    expect(ORDERS.map((o) => o.key)).toEqual(['Digit7', 'Digit8', 'Digit9'])
    for (const o of ORDERS) expect(o.word.length).toBeLessThan(48)
  })

  it('Under Guns brings everybody before the wall, Field Line up again', () => {
    const { m, a } = started()
    freeze(m)
    expect(a.give('line')).toMatch(/already/)
    expect(a.give('back')).toBeNull()
    run(m, a, 25)
    const second = placeOf({ road: 'center', line: 'second' }, m.ground.field.lanes, FACE).z
    for (const u of a.units) {
      expect(u.band.proxy.z, u.band.id).toBeGreaterThan(second - 6)
      expect(u.band.proxy.z, u.band.id).toBeLessThan(FACE)
    }
    expect(a.give('line')).toBeNull()
    run(m, a, 25)
    for (const u of a.units) expect(Math.hypot(u.band.proxy.x - u.at.x, u.band.proxy.z - u.at.z), u.band.id).toBeLessThan(3)
    expect(a.units.filter((u) => u.band.proxy.z < second - 15)).toHaveLength(3)
  })

  it('striking back goes for one squad, ends by itself, and has to rest before the next', () => {
    const { m, a } = started()
    a.give('back')
    run(m, a, 60, () => foremost(m) > FACE - 45)
    expect(a.give('strike')).toBeNull()
    a.step(DT)
    const live = a.units.filter((u) => u.band.q.members.length)
    const foe = bands(m, 'attack').reduce((x, y) => (y.proxy.z > x.proxy.z ? y : x)).proxy
    for (const u of live) expect(Math.abs(u.to.x - foe.x)).toBeLessThanOrEqual(HOME.abreast * live.length)
    expect(new Set(live.map((u) => u.to.z)).size).toBe(1)
    run(m, a, HOME.strike.lasts + 1)
    expect(a.order, 'what stood before stands again').toBe('back')
    expect(a.give('strike')).toMatch(/breath: \d+ s/)
  })

  it('never leads anybody into their camp or through the wall', () => {
    const { m, a } = started()
    const camp = m.ground.field.camp.maxZ
    a.give('strike')
    run(m, a, 40, () => {
      for (const u of a.units) {
        expect(u.to.z).toBeGreaterThan(camp + 5)
        expect(u.to.z).toBeLessThan(FACE)
      }
    })
  })

  it('a Sally out of the gate takes them along; the garrison goes on as it was told', () => {
    const { m, a } = started()
    run(m, a, 20)
    const no = m.setStance('sally')
    expect(no).toBeNull()
    expect(a.order).toBe('strike')
    expect(m.stances.stance).toBe('sally')
  })

  it("the squad cards' roads and recall reach them, and the garrison's still reach the garrison", () => {
    const { m, a } = started()
    const u = a.units[3]
    expect(m.send(u.band.id, 'left')).toBeNull()
    expect(u.post).toEqual({ road: 'left', line: 'first' })
    m.recall(u.band.id)
    expect(u.post.line).toBe('second')
    const own = m.lanes.squads[0].id
    expect(m.send(own, 'left')).toBeNull()
    expect(m.lanes.squads[0].post?.lane).toBe('left')
    expect(m.send('nobody', 'left')).toBeTruthy()
  })

  it('says why, once nobody is left or the fight is inside', () => {
    const { m, a } = started()
    const said: string[] = []
    a.say = (t) => said.push(t)
    for (const u of a.units) for (const s of [...u.band.q.members]) for (let i = 0; i < 40 && s.alive; i++) {
      m.army.hit(s.id, { damage: 1e4, knock: 0, fromX: 0, fromZ: -200, faction: 'flame' })
      m.army.step(DT)
    }
    a.step(1)
    expect(a.left).toBe(0)
    expect(a.give('back')).toMatch(/Nobody/)
    expect(said).toEqual([LINES.lost])
  })
})

describe('in a siege', () => {
  it('meets the attackers before the wall, gives ground, and goes on to an end, the same for the same seed', () => {
    const play = () => {
      const { m, a } = started({ attacker: 'tide', defender: 'gale' })
      let met = Infinity
      run(m, a, 600, () => {
        for (const u of a.units) for (const s of u.band.q.members) {
          if (!Number.isFinite(s.x + s.z)) throw new Error('lost')
          if (s.hitT < 0.2 && met === Infinity) met = s.z
        }
      })
      expect(met, 'the first blow falls out on the field').toBeLessThan(FACE - 15)
      expect(a.said[0]).toBe('met')
      expect(new Set(a.said).size).toBe(a.said.length)
      return m.result
    }
    const r = play()
    expect(r).toBeTruthy()
    expect(play()).toEqual(r)
  }, 60_000)

  it("shows the enemy's commander whom it has before it", () => {
    const { m, a } = started()
    const seen = m.view().guards.filter((g) => g.id.startsWith(PREFIX))
    expect(seen).toHaveLength(a.units.length)
    expect(new Set(seen.map((g) => g.post))).toEqual(new Set(['left', 'center', 'right']))
    expect(seen.every((g) => g.out)).toBe(true)
  })

  it('costs next to nothing a tick', () => {
    const { m, a } = started({ wallLevel: 10, turretLevel: 10 })
    m.step(DT)
    const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
    const ticks = (n: number): void => {
      for (let i = 0; i < n; i++) a.step(1 / 60)
    }
    ticks(6000)
    // the middle of many short runs: some have a collection in them
    const runs: number[] = []
    for (let k = 0; k < 41; k++) {
      const h = node.memoryUsage().heapUsed
      ticks(240)
      runs.push((node.memoryUsage().heapUsed - h) / 240)
    }
    const whole = runs.filter((b) => b >= 0).sort((x, y) => x - y)
    console.log(`siege-home-army: ${whole[whole.length >> 1].toFixed(0)} bytes a tick`)
    expect(whole[whole.length >> 1]).toBeLessThan(1000)
  })
})

describe('the plugin', () => {
  it("tells the squads' row where they stand, and gives it back as it was", async () => {
    const { default: plugin, muster } = await import('../src/features/siege-home-army/register.ts')
    const { SiegeReader } = await import('../src/features/siege-minimap-orders/rules.ts')
    const own = SiegeReader.prototype.read
    const g = globalThis as unknown as Record<string, unknown>
    const before = { document: g.document, window: g.window }
    const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {} }, setAttribute() {}, append() {}, remove() {}, addEventListener() {} })
    g.document = { createElement: el, head: el() }
    g.window = { addEventListener() {}, removeEventListener() {} }
    try {
      const off = plugin.mount!({} as never) as () => void
      const m = siege()
      const a = muster(m) as HomeArmy
      m.begin()
      a.step(DT)
      m.step(DT)
      const seen = new SiegeReader(m).read()
      const ours = seen.squads.filter((s) => s.id.startsWith(PREFIX)).map((s) => s.place)
      expect(ours).toEqual(['Center road', 'Left road', 'Right road', 'Under guns'])
      expect(seen.squads.filter((s) => !s.id.startsWith(PREFIX)).every((s) => !/road|guns/.test(s.place))).toBe(true)
      expect(seen.goals.filter((q) => q.z < FACE)).toHaveLength(4)
      off()
      expect(SiegeReader.prototype.read).toBe(own)
    } finally {
      Object.assign(g, before)
    }
  })

  it('is there for a base the player defends only', async () => {
    const { muster } = await import('../src/features/siege-home-army/register.ts')
    expect(muster(siege())).toBeInstanceOf(HomeArmy)
    for (const player of ['attacker', null] as const) expect(muster(siege({ player }))).toBeNull()
  })
})

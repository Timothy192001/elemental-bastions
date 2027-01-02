import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'
import { Lines, type Orders } from '../src/features/siege-bf-battle-line-ai/lines.ts'
import { inside, type Bay } from '../src/features/siege-bf-battle-line-ai/ground.ts'
import plugin from '../src/features/siege-bf-battle-line-ai/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const match = (player: 'attacker' | 'defender' = 'attacker') => new SiegeMatch({
  seed: 11, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
  player, trophies: { attack: 800, defend: 800 }, wallLevel: 4, turretLevel: 4,
})
const bay: Bay = { kind: 'bay', line: 1, ax: 4, az: -121, bx: 11, bz: -119 }

function setup(cuts: Bay[] = [], orders?: Orders) {
  const m = match()
  extend(m)
  const army = new Army(m, 'medium')
  const watch = new Outwatch(m)
  const field = new FieldArmy(m)
  const lead = m['lead'], guide = m['guide'], hit = m.army.hit, advance = army['advance']
  const lines = new Lines(m, [army, watch, field], cuts, 'high', orders)
  m.hero = { x: 0, z: -162, yaw: 0, up: true }
  m.begin()
  const run = (seconds: number) => {
    for (let k = 0; k < seconds * 20 && !m.result; k++) {
      m.step(0.05)
      army.step(0.05)
      watch.step(0.05)
      field.step(0.05)
      lines.step(0.05)
      m.events.length = 0
    }
  }
  return { m, lines, army, watch, field, run, lead, guide, hit, advance }
}

describe('War Gate battle lines', () => {
  it('mounts only for attack and releases the stage and world', () => {
    expect(plugin.modes).toEqual(['siege'])
    const init = Stage3.prototype.init, dispose = SiegeWorld.prototype.dispose, update = SiegeWorld.prototype.update
    const off = plugin.mount!({ mode: 'siege' } as FeatureContext) as () => void
    try {
      const m = match('defender')
      const hit = m.army.hit
      expect(followersOf(m)).toHaveLength(0)
      expect(m.army.hit).toBe(hit)
      expect(Stage3.prototype.init).not.toBe(init)
    } finally { off() }
    expect(Stage3.prototype.init).toBe(init)
    expect(SiegeWorld.prototype.dispose).toBe(dispose)
    expect(SiegeWorld.prototype.update).toBe(update)
  })

  it('uses the real garrison stands, leaves the wall crew alone and gives every method back', () => {
    const { m, lines, army, watch, field, run, lead, guide, hit, advance } = setup()
    for (const u of field.units) {
      expect(lines.lanes.flatMap(l => l.posts).some(p => p.x === u.at.x && p.z === u.at.z)).toBe(true)
    }
    run(4)
    expect(m.bands.get('field-1')?.q.shape).toBe('line')
    expect(lines.figures.every(f => f.scale <= 1 && f.side === 'defender')).toBe(true)
    lines.dispose()
    expect(m['lead']).toBe(lead)
    expect(m['guide']).toBe(guide)
    expect(m.army.hit).toBe(hit)
    expect(army['advance']).toBe(advance)
    expect(watch.step).toBe(Outwatch.prototype.step)
    expect(field.step).toBe(FieldArmy.prototype.step)
  })

  it('fills a sloping bay, shields against incoming fire and restores the damage packet', () => {
    const { m, lines, run } = setup([bay, { ...bay, kind: 'link', ax: -4, bx: -3 }])
    const post = lines.lanes[0].posts.find(p => p.bay)!
    expect(post.x).toBe(7.5)
    m.command({ command: 'regroup' })
    run(10)
    const soldiers = [...m.bands.values()].filter(b => b.q.side === 'defend').flatMap(b => b.q.members)
      .filter(s => inside(post, s.x, s.z))
    expect(soldiers.length).toBeGreaterThanOrEqual(2)
    const s = soldiers[0], hp = s.hp
    const blow = { damage: 10, knock: 0, fromZ: s.z - 9, fromX: s.x }
    m.army.hit(s.id, blow)
    expect(hp - s.hp).toBeCloseTo(7.2)
    expect(blow.damage).toBe(10)
    lines.dispose()
  })

  it('lets one lane hold while another advances, then regroups around the hero', () => {
    const { m, lines, run } = setup()
    expect(m.command({ command: 'regroup', squads: ['a4'] }).ok).toBe(true)
    run(12)
    expect(lines.lanes[2].front - lines.lanes[1].front).toBeGreaterThan(10)
    expect(m.command({ command: 'follow-hero' }).ok).toBe(true)
    run(16)
    expect(m.bands.get('a2')!.proxy.z).toBeLessThan(-149)
    lines.dispose()
  })

  it('keeps the front with the fighting squad and never credits a rout as a capture', () => {
    const { m, lines, run } = setup()
    run(0.2)
    const center = lines.lanes[0], post = center.posts[1]
    const first = m.bands.get('a2')!, second = m.bands.get('a3')!
    first.proxy.x = second.proxy.x = post.x
    first.proxy.z = post.z
    second.proxy.z = post.z - 7
    first.q.broken = true
    for (const b of m.bands.values()) {
      if (b.q.side === 'defend') b.proxy.z = post.z + 12
    }
    m.hero = { x: post.x, z: post.z, yaw: 0, up: true }
    lines.step(0.2)
    expect(center.front).toBe(second.proxy.z)
    expect(center.held).toBe(0)
    second.q.broken = true
    lines.step(0.2)
    expect(center.attack).toBeGreaterThan(0) // hero still in support
    expect(center.held).toBe(0)
    first.q.broken = false
    lines.step(0.2)
    expect(center.held).toBe(1)
    lines.dispose()
  })

  it('takes and loses ground by road, with a real rout destination and a counterattack', () => {
    const { m, lines, run } = setup()
    run(0.2)
    const left = lines.lanes[1]
    const attack = m.bands.get('a4')!, guard = m.bands.get('outwatch-pass1')!
    attack.proxy.x = 39
    attack.proxy.z = -122
    guard.proxy.z = -108
    lines.step(0.2)
    expect(left.held).toBe(1)
    expect(attack.q.home.z).toBeLessThan(-140)
    attack.q.broken = true
    attack.proxy.z = -131
    guard.proxy.z = -123
    for (let i = 0; i < 20; i++) lines.step(0.2)
    expect(left.lost).toBe(1)
    expect(guard.q.route[0].z).toBeLessThan(-126)
    expect(lines.lanes[2].lost).toBe(0)
    lines.dispose()
  })

  it('only calls ground secured once a defender has held it', () => {
    const own: Bay = { kind: 'bay', line: 0, ax: 16, az: -155, bx: 24, bz: -155 }
    const { m, lines, run } = setup([own])
    const said: string[] = []
    lines.say = text => said.push(text)
    const left = lines.lanes[1]
    expect(left.posts[1].z).toBe(-155)
    expect(m.command({ command: 'flank-left' }).ok).toBe(true)
    // The squad files through the trench in front of its own camp.
    for (let i = 0; i < 60 && !left.held; i++) run(0.5)
    expect(left.held).toBe(1)
    expect(left.foe).toBeGreaterThan(-130)
    expect(said).toEqual([])

    // The next line has a garrison, and taking it is still announced.
    for (let i = 0; i < 120 && left.held < 2; i++) run(0.5)
    expect(left.held).toBe(2)
    expect(said).toEqual(['Left secured'])
    lines.dispose()
  })

  it('calls its own trench secured when it is won back from a counterattack', () => {
    const own: Bay = { kind: 'bay', line: 0, ax: 16, az: -155, bx: 24, bz: -155 }
    const { m, lines, run } = setup([own])
    run(0.2)
    const said: string[] = []
    lines.say = text => said.push(text)
    const left = lines.lanes[1], post = left.posts[1]
    const attack = m.bands.get('a4')!, guard = m.bands.get('outwatch-pass1')!
    const step = (a: number, d: number) => {
      attack.proxy.x = post.x
      attack.proxy.z = a
      guard.proxy.x = post.x
      guard.proxy.z = d
      for (let i = 0; i < 50; i++) lines.step(0.2)
    }
    step(post.z, -124)
    expect(left.held).toBe(1)
    step(post.z - 8, post.z)
    expect(left.held).toBe(0)
    expect(said).not.toContain('Left secured')
    step(post.z, post.z + 12)
    expect(left.held).toBe(1)
    expect(said).toContain('Left secured')
    lines.dispose()
  })

  it('honours a center assignment carried as a regroup, until a new request replaces it', () => {
    const request = { command: 'regroup' as const, squads: ['a4'] }
    const party = { lane: 'center', action: 'center', request }
    const { m, lines, run } = setup([], { find: id => id === 'a4' ? party : undefined })
    m.commander.ground.rally = ['center-2']
    expect(m.command(request).ok).toBe(true)
    run(1)
    expect(lines.lanes[1].lead).toBeNull()
    expect(m.commander.plans.get('a4')!.end.z).toBe(m.ground.field.lanes.center.line[2].z)
    expect(m.bands.get('a4')!.q.route[0].z).toBe(m.commander.orders.get('a4')!.z)
    expect(m.command({ command: 'flank-left', squads: ['a4'] }).ok).toBe(true)
    run(1)
    expect(lines['byId'].get('a4')!.lane).toBe(1)
    lines.dispose()
  })

  it('advances into contact and hands the wall assault and inner battle back to the siege', () => {
    const { m, lines, run, field } = setup()
    const first = field.left
    for (let i = 0; i < 30 && !m.result; i++) {
      m.command({ command: 'attack-wall' })
      run(20)
    }
    expect(field.left).toBeLessThan(first)
    expect(lines.lanes.some(l => l.captured >= 2)).toBe(true)
    expect(m.result).toBeTruthy()
    expect(lines.figures).toHaveLength(0)
    lines.dispose()
  }, 20000)

  it('keeps the same squad and rank buffers under load', () => {
    const { lines, m, run } = setup([bay])
    m.command({ command: 'scatter' })
    run(10)
    const gc = (() => {
      setFlagsFromString('--expose-gc')
      return runInNewContext('gc') as () => void
    })()
    const runLines = (n: number) => {
      for (let i = 0; i < n; i++) {
        lines.step(1 / 60)
        for (let j = 0; j < lines['units'].length; j++) {
          const b = lines['units'][j].band
          if (b.q.side === 'attack') m['lead'](b)
          else m['guide'](b)
        }
      }
    }
    runLines(3500)
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const start = process.memoryUsage().heapUsed
      runLines(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - start) / 400)
    }
    console.info('Battle lines', least.toFixed(0), 'bytes per tick')
    expect(least).toBeLessThan(6000)
    lines.dispose()
  })
})

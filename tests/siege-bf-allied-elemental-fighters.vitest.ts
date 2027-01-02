import { expect, it } from 'vitest'
import { runInNewContext } from 'node:vm'
import { setFlagsFromString } from 'node:v8'
import { PerspectiveCamera, Scene } from 'three'
import { Stage3, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { Company } from '../src/features/siege-bf-allied-elemental-fighters/company.ts'
import { Looks } from '../src/features/siege-bf-allied-elemental-fighters/looks.ts'
import plugin from '../src/features/siege-bf-allied-elemental-fighters/register.ts'

function match(player: 'attacker' | 'defender' = 'attacker') {
  const m = new SiegeMatch({ player, attacker: 'flame', defender: 'stone', seed: 7, attackers: [], defenders: [],
    wallLevel: 2, turretLevel: 2, trophies: { attack: 700, defend: 700 } })
  m.hero = { x: 0, z: m.ground.field.camp.maxZ + 6, up: true, yaw: 0 }
  m.begin()
  m.step(1 / 30)
  return m
}
function run(c: Company, n: number) {
  for (let i = 0; i < n; i++) c.step(1 / 60)
}

it('only joins War Gate attacks and restores all hooks', () => {
  const ctx = { mode: 'city' } as FeatureContext
  const m = match(), hit = m.army.hit
  const { init, draw, strike } = Stage3.prototype
  const dispose = SiegeWorld.prototype.dispose
  const leave = plugin.mount!(ctx)
  try {
    expect(plugin.modes).toEqual(['siege'])
    expect(followersOf(m)).toHaveLength(0)
    Object.assign(ctx, { mode: 'siege' })
    expect(followersOf(match('defender'))).toHaveLength(0)
    expect(followersOf(m)[0]).toBeInstanceOf(Company)
  } finally { leave?.() }
  expect(m.army.hit).toBe(hit)
  expect(followersOf(m)).toHaveLength(0)
  expect(Stage3.prototype.init).toBe(init)
  expect(Stage3.prototype.draw).toBe(draw)
  expect(Stage3.prototype.strike).toBe(strike)
  expect(SiegeWorld.prototype.dispose).toBe(dispose)
})

it.each(['left', 'right'] as const)('advances the selected %s column, then holds ground', side => {
  const m = match(), c = new Company(m)
  expect(c.team.map(f => f.scale)).toEqual([1, 1, 1, 1])
  const start = c.team[0].z
  expect(m.command({ command: 'flank-' + side as 'flank-left' | 'flank-right' }).ok).toBe(true)
  run(c, 420)
  expect(c.order).toBe(side)
  expect(c.team[0].z).toBeGreaterThan(start + 10)
  expect(c.team[side === 'left' ? 2 : 3].z).toBeGreaterThan(c.team[side === 'left' ? 3 : 2].z + 3)
  expect(m.command({ command: 'regroup' }).ok).toBe(true)
  const before = c.team.map(f => [f.x, f.z])
  run(c, 120)
  expect(c.team.map(f => [f.x, f.z])).toEqual(before)
  expect(c.team.every(f => !f.pace)).toBe(true)
})

it('responds to a nearby hit, launches after wind-up and hits the marked guard', () => {
  const m = match(), c = new Company(m), f = c.team[0]
  const target = m.army.squads.find(q => q.side === 'defend')!.members[0]
  const hp = target.hp
  target.x = f.x
  target.z = f.z + 6
  c.ranks = { order: 'hold', figures: [], step() {} }
  c.beside(target.id)
  expect(f.link).toBe(3)
  expect(c.team[3].link).toBe(0)
  run(c, 15)
  expect(f.target).toBe(target)
  expect(target.hp).toBe(hp)
  run(c, 60)
  expect(c.hits).toBeGreaterThan(0)
  expect(target.hp).toBeLessThan(hp)
  expect(target.alive).toBe(true)
})

it('suppresses a manned trench once, leaving friendly bays untouched', () => {
  const m = match(), c = new Company(m), f = c.team[0]
  c.ranks = { order: 'hold', figures: [], step() {} }
  const bay = { ax: f.x - 1, bx: f.x + 1, az: f.z + 6, bz: f.z + 6, kind: 'bay' }
  c.trenches([{ ...bay, side: 'attacker' }, { ...bay, side: 'defender' }])
  const guard = m.army.squads.find(q => q.side === 'defend')!.members[0]
  guard.x = f.x
  guard.z = f.z + 8
  run(c, 95)
  expect(guard.stunT).toBeGreaterThan(0)
  run(c, 320)
  expect(c.suppressed).toBe(1)
})

it('absorbs a share of one nearby hit and restores its input packet', () => {
  const m = match(), c = new Company(m)
  const s = m.army.squads.find(q => q.side === 'attack')!.members[0]
  const f = c.team[0]
  Object.assign(s, { x: f.x, z: f.z })
  const hp = s.hp
  const blow = { damage: 10, knock: 1, fromX: f.x, fromZ: f.z + 2 }
  m.army.hit(s.id, blow)
  expect(c.wards).toBe(1)
  expect(hp - s.hp).toBeCloseTo(8.4)
  expect(blow).toMatchObject({ damage: 10, knock: 1 })
  expect(f.saved).toBe(s)
  c.dispose()
  m.army.hit(s.id, blow)
  expect(c.wards).toBe(1)
})

it('chips the gate and outer walls but cannot finish the breach or start a burn', () => {
  const m = match(), c = new Company(m)
  for (const s of m.army.soldiers) s.z = m.ground.field.wall.faceZ + 10
  expect(m.command({ command: 'attack-wall', target: 'gate' }).ok).toBe(true)
  run(c, 60 * 180)
  expect(c.order).toBe('gate')
  expect(c.wallDamage).toBeGreaterThan(0)
  expect(m.sectionShare('gate')).toBeLessThan(1)
  expect(Math.min(m.sectionShare('weak-left'), m.sectionShare('weak-right'))).toBeLessThan(1)
  for (const p of m.walls.parts) {
    expect(p.hp / p.maxHp).toBeGreaterThanOrEqual(.92 - 1e-8)
    expect(p.burnLeft).toBe(0)
  }
  expect(m.opening).toBeFalsy()
})

it('reuses the robe and spell pools during active combat within the allocation budget', () => {
  const m = match(), c = new Company(m)
  c.ranks = { order: 'hold', figures: [], step() {} }
  const scene = new Scene(), camera = new PerspectiveCamera()
  camera.position.z = c.team[0].z
  const band = { count: 0, anim: { array: new Float32Array(16) }, matrix: { array: new Float32Array(64) } }
  const b = { bands: [band, { count: 0 }], grips: new Float32Array(48) }
  const dur = { punch: .6, idle: 1, walk: 1, run: 1, sprint: 1 }
  const host = { scene, reduceMotion: () => false, tier: () => 'high', heightAt: () => 0,
    crowd: { els: { get: () => b }, clipLengths: () => dur, add: () => { band.count++ } } } as unknown as Stage3Host
  const looks = new Looks(c, host)
  const shadow = () => {}
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) {
      band.count = 0
      for (let j = 0; j < 4; j++) {
        const f = c.team[j]
        f.age = .4 + (i % 50) * .01
        f.flight = .65
        f.ox = f.tx = f.x
        f.oz = f.z
        f.tz = f.z + 14
      }
      c.step(1 / 60)
      looks.draw(1 / 60, camera, shadow)
    }
  }
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc')
  frames(3000)
  let least = Infinity
  for (let j = 0; j < 4; j++) {
    gc()
    const before = process.memoryUsage().heapUsed
    frames(400)
    least = Math.min(least, (process.memoryUsage().heapUsed - before) / 400)
  }
  expect(looks.drawn).toBe(4)
  expect(looks.group.children).toHaveLength(2)
  looks.dispose()
  expect(scene.children).toHaveLength(0)
  console.info('Allied elemental fighters', least.toFixed(0), 'bytes/tick')
  expect(least).toBeLessThan(6000)
})

import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import * as T from 'three'
import { FACTION_COLORS, FACTION_IDS } from '../src/bases/core/index.ts'
import { Stage3, madeUp, type Figure, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Crowd, GRIPS } from '../src/game/crowd.ts'
import { Ranks } from '../src/features/siege-bf-crowd-soldiers/ranks.ts'
import { CLOTH } from '../src/features/siege-living-ranks/cloth.ts'
import { Living, type Stage } from '../src/features/siege-living-ranks/living.ts'
import plugin, { enliven } from '../src/features/siege-living-ranks/register.ts'
import { BOUT, GONE, HERO, KEY, LIVING, bout, chance, met, roleOf } from '../src/features/siege-living-ranks/rules.ts'

const cleanup: (() => void)[] = []
afterEach(() => { while (cleanup.length) cleanup.pop()!() })

/** A siege with its ranks, and a `figure` that writes down whom it was given. */
function field() {
  const scene = new T.Scene()
  const crowd = new Crowd(scene)
  const geo = new T.BoxGeometry()
  geo.setAttribute('aVid', new T.BufferAttribute(new Float32Array(24), 1))
  const mat = new T.MeshStandardMaterial()
  mat.userData.vat = {}
  const span = { start: 0, frames: 10, loop: true }
  const baked = {
    bands: [{}, { meshes: [new T.InstancedMesh(geo, mat, 1)] }], grips: new Float32Array(GRIPS * 160),
    spans: { idle: span, punch: span, walk: span }, dur: { idle: 1.5, walk: 1.8 },
  }
  const { els } = crowd as unknown as { els: Map<string, unknown> }
  els.set('earth', baked)
  els.set('fire', baked)
  const host = { scene, crowd, surfaceAt: () => 0, heightAt: () => 0, reduceMotion: () => false, tier: () => 'medium' } as unknown as Stage3Host
  const m = new SiegeMatch(madeUp('attacker', 'flame', 'stone').options)
  m.begin()
  const ranks = new Ranks(m, host, { army: false })
  const camera = new T.PerspectiveCamera(70, 2.16, 0.1, 300)
  const look = (x: number, z: number, ahead = 1) => {
    camera.position.set(x, 2.2, z)
    camera.lookAt(x, 1, z + ahead * 10)
    camera.updateMatrixWorld()
  }
  return { host, crowd, m, ranks, camera, look }
}
/** The same with the rules alone. */
function rig() {
  const f = field()
  const seen: Figure[] = []
  const hero = { x: 999, z: 999, up: true }
  const stage: Stage = { h: { crowd: f.crowd }, match: { hero }, figure: (g) => void seen.push(g) }
  const living = new Living(f.ranks.posts)
  let time = 0
  const step = (dt = 1 / 60, tier: 'low' | 'medium' | 'high' = 'medium', still = false) => {
    seen.length = 0
    if (!still) time += dt
    f.ranks.contact.count = 0
    living.draw(stage, time, dt, f.camera, tier, still)
  }
  return { ...f, seen, hero, stage, living, step }
}
const wall = -43

describe('who is a real soldier', () => {
  it('everybody within reach is, and nobody is drawn twice', () => {
    const r = rig()
    r.look(15, wall - 18)
    for (let i = 0; i < 200; i++) { r.step(); r.living.done(r.ranks.contact) }
    r.step()
    expect(r.seen.length).toBeGreaterThan(15)
    expect(r.seen.length).toBeLessThanOrEqual(LIVING.most.medium + LIVING.over)
    expect(new Set(r.seen.map((f) => f.key)).size).toBe(r.seen.length)
    // the ranks' own drawing leaves out just those
    r.ranks.update(0, r.camera, 'medium', true)
    const { close, middle } = r.ranks.sides[1]
    const dolls = [close!, middle].flatMap((mesh) => Array.from({ length: mesh.count }, (_, i) => `${mesh.instanceMatrix.array[i * 16 + 12].toFixed(2)} ${mesh.instanceMatrix.array[i * 16 + 14].toFixed(2)}`))
    for (const f of r.seen) expect(dolls).not.toContain(`${f.x.toFixed(2)} ${f.z.toFixed(2)}`)
    expect(close!.count).toBe(0)
    // and each of them has a shadow under their boots
    const { contact } = r.ranks
    const others = contact.count
    r.living.done(contact)
    expect(contact.count).toBe(others + r.seen.length)
    const m = contact.instanceMatrix.array
    r.seen.forEach((f, i) => {
      expect(m[(others + i) * 16 + 12]).toBeCloseTo(f.x, 4)
      expect(m[(others + i) * 16 + 14]).toBeCloseTo(f.z, 4)
    })
    r.ranks.dispose()
  })

  it('gives every rank its own number back', () => {
    const r = rig()
    const own = r.ranks.posts.map((p) => p.density)
    for (const z of [wall - 18, wall - 60, wall - 100]) for (const tier of ['low', 'medium', 'high'] as const) {
      r.look(15, z)
      r.step(1 / 60, tier)
      r.living.done(r.ranks.contact)
      expect(r.ranks.posts.map((p) => p.density)).toEqual(own)
    }
    r.ranks.dispose()
  })

  it('brings the reach in where they stand close, and never flickers', () => {
    const r = rig()
    r.look(14, wall - 95)
    let changes = 0
    let was = ''
    for (let i = 0; i < 900; i++) {
      r.step()
      r.living.done(r.ranks.contact)
      const now = r.seen.map((f) => f.key).join()
      if (i > 600 && now !== was) changes++
      was = now
    }
    expect(r.seen.length).toBeLessThanOrEqual(LIVING.most.medium)
    expect(r.living.reach).toBeGreaterThanOrEqual(LIVING.least)
    // (300 pictures of a still camera; ranks that march by may still come and go)
    expect(changes).toBeLessThan(12)
    r.ranks.dispose()
  })

  it('leaves the crowd its own distance', () => {
    const r = rig()
    r.crowd.farFrom = 20
    let during = 0
    const { figure } = r.stage
    r.stage.figure = (f, dt) => { during = r.crowd.farFrom; figure(f, dt) }
    r.look(15, wall - 18)
    r.step()
    expect(during).toBe(LIVING.detail)
    expect(r.crowd.farFrom).toBe(20)
    r.ranks.dispose()
  })
})

describe('what they do', () => {
  it('stand by their side, armed, with keys of their own', () => {
    const r = rig()
    r.look(15, wall - 18)
    r.step()
    for (const f of r.seen) {
      expect(f.key).toBeGreaterThanOrEqual(KEY)
      expect(f.yaw).toBeCloseTo(f.side === 'attacker' ? 0 : Math.PI, 5)
      expect(['vanguard', 'shieldbearer', 'ranged', 'breacher']).toContain(f.role)
    }
    r.ranks.dispose()
  })

  it('make room for the hero, and the enemy turns to them', () => {
    const r = rig()
    r.look(15, wall - 18)
    r.step()
    const f = r.seen.find((g) => g.side === 'defender' && !r.ranks.posts[g.key - KEY].fight)!
    Object.assign(r.hero, { x: f.x + 0.2, z: f.z - 0.2 })
    for (let i = 0; i < 90; i++) { r.step(); r.living.done(r.ranks.contact) }
    expect(Math.hypot(f.x - r.hero.x, f.z - r.hero.z)).toBeGreaterThan(HERO.room - 0.05)
    // six metres to the side of them
    Object.assign(r.hero, { x: f.x + 6, z: f.z })
    for (let i = 0; i < 120; i++) { r.step(); r.living.done(r.ranks.contact) }
    const to = Math.atan2(r.hero.x - f.x, r.hero.z - f.z)
    expect(Math.cos(f.yaw - to)).toBeGreaterThan(0.98)
    r.ranks.dispose()
  })

  it('go down to the hero\'s blow and are gone, and never one of the hero\'s own', () => {
    const r = rig()
    r.look(15, wall - 18)
    r.step()
    const f = r.seen.find((g) => g.side === 'defender')!
    // (behind the hero: out of the blow)
    expect(r.living.struck(f.x, f.z - 1, Math.PI, 1.5, 0.5, 1)).toBe(0)
    expect(r.living.struck(f.x, f.z - 1, 0, 1.5, 0.5, 1)).toBe(1)
    r.step()
    const down = r.seen.filter((g) => !g.alive)
    expect(down).toHaveLength(1)
    const { key } = down[0]
    for (let t = 0; t < GONE + 0.1; t += 1 / 30) { r.step(1 / 30); r.living.done(r.ranks.contact) }
    expect(r.seen.some((g) => g.key === key)).toBe(false)
    expect(r.ranks.posts[key - KEY].density).toBeGreaterThan(5)
    r.look(-13, wall - 95)
    r.step()
    for (const own of r.seen.filter((g) => g.side === 'attacker')) r.living.struck(own.x, own.z, 0, 0.1, -1, 99)
    r.step()
    expect(r.seen.filter((g) => !g.alive && g.side === 'attacker')).toHaveLength(0)
    r.ranks.dispose()
  })

  it('stand still with motion reduced', () => {
    const r = rig()
    r.look(15, wall - 30)
    r.step(1 / 60, 'medium', true)
    for (const f of r.seen) expect([f.swing, f.pace]).toEqual([-1, 0])
    r.ranks.dispose()
  })
})

describe('the rules', () => {
  it('two who fight never strike at once, and a blow that gets through was struck', () => {
    const a = new Float64Array(4)
    const b = new Float64Array(4)
    let struck = 0
    let through = 0
    for (let p = 0; p < 40; p++) for (let t = 0; t < 60; t += 0.05) {
      const pair = chance(p, 3)
      a[2] = b[2] = t
      a[3] = b[3] = pair
      bout(a, false)
      bout(b, true)
      expect(a[0] >= 0 && b[0] >= 0).toBe(false)
      if (b[1] < BOUT.time - BOUT.meets - 0.01) { through++; expect(a[0]).toBeGreaterThanOrEqual(BOUT.meets - 1e-6) }
      if (a[0] >= 0) struck++
    }
    expect(struck).toBeGreaterThan(5000)
    expect(through).toBeGreaterThan(500)
  })

  it('bows stand behind the breastworks and never in a fight', () => {
    const at = (fight: boolean, trench: boolean) => Array.from({ length: 300 }, (_, i) => roleOf(i, fight, trench))
    expect(at(true, false)).not.toContain('ranged')
    expect(at(false, true).filter((r) => r === 'ranged').length).toBeGreaterThan(100)
    expect(new Set(at(false, false)).size).toBe(4)
  })

  it('a blow meets what is before the hero', () => {
    expect(met(0, 1.2, 0, 1.5, 0.5)).toBe(true)
    expect(met(0, -1.2, 0, 1.5, 0.5)).toBe(false)
    expect(met(0, 3, 0, 1.5, 0.5)).toBe(false)
  })
})

describe('in the siege', () => {
  /** Puts `draw` of a siege into its bare bones: its ranks, between the crowd's two calls. */
  function staged() {
    const proto = Stage3.prototype
    const was = { init: proto.init, draw: proto.draw, blow: proto.blow, dispose: proto.dispose }
    const f = field()
    proto.init = () => {}
    proto.dispose = () => {}
    proto.blow = () => 0
    proto.draw = (dt) => f.ranks.update(dt, f.camera, 'medium', false)
    cleanup.push(() => void Object.assign(proto, was))
    const drawn: Figure[] = []
    const siege = Object.assign(Object.create(proto), { h: f.host, match: f.m, side: 'attacker', figure: (g: Figure) => void drawn.push(g) }) as Stage3
    return { ...f, siege, drawn }
  }

  it('takes the near ones over, dresses the far ones, and lets everything go', async () => {
    const s = staged()
    const update = Ranks.prototype.update
    const { draw } = Stage3.prototype
    const e = enliven()
    s.siege.init()
    await e.ready
    expect(Ranks.prototype.update).not.toBe(update)
    s.look(15, wall - 18)
    s.siege.draw(1 / 60, s.camera, true, () => {})
    expect(s.drawn.length).toBeGreaterThan(15)
    expect(s.ranks.sides[1].close!.count).toBe(0)
    for (const [k, faction] of [[0, 'flame'], [1, 'stone']] as const) {
      const rgb = s.ranks.sides[k].middle.geometry.getAttribute('color')
      const banner = new T.Color(FACTION_COLORS[faction].main)
      const cloth = new T.Color(CLOTH[faction])
      let worn = 0
      for (let i = 0; i < rgb.count; i++) {
        expect(Math.abs(rgb.getX(i) - banner.r) + Math.abs(rgb.getY(i) - banner.g) + Math.abs(rgb.getZ(i) - banner.b)).toBeGreaterThan(1e-4)
        if (Math.abs(rgb.getX(i) - cloth.r) + Math.abs(rgb.getY(i) - cloth.g) < 1e-4) worn++
      }
      expect(worn).toBeGreaterThan(20)
    }
    const f = s.drawn.find((g) => g.side === 'defender')!
    // (the hero's count of blows is the siege's own)
    expect(s.siege.blow(f.x, f.z - 1, 0, 1.5, 0.5, 10, 1, 2)).toBe(0)
    expect(e.living()!.info().down).toBeGreaterThan(0)
    s.siege.dispose()
    expect(e.living()).toBeNull()
    e.undo()
    expect(Ranks.prototype.update).toBe(update)
    expect(Stage3.prototype.draw).toBe(draw)
    s.ranks.dispose()
  })

  it('leaves them as they were until the soldiers are baked', async () => {
    const s = staged()
    const e = enliven()
    cleanup.push(e.undo)
    await e.load()
    ;(s.crowd as unknown as { els: Map<string, unknown> }).els.delete('earth')
    s.look(15, wall - 18)
    s.siege.draw(1 / 60, s.camera, true, () => {})
    expect(s.drawn).toHaveLength(0)
    expect(s.ranks.sides[1].close!.count).toBeGreaterThan(0)
    s.ranks.dispose()
  })

  it('every army has cloth of its own, and the plugin its name', () => {
    expect(new Set(FACTION_IDS.map((f) => CLOTH[f])).size).toBe(4)
    expect(plugin.id).toBe('siege-living-ranks')
    expect(plugin.modes).toEqual(['siege'])
  })
})

it('makes next to no garbage', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const r = rig()
  r.stage.figure = () => {}
  r.look(15, wall - 30)
  let time = 0
  const run = (n: number) => { for (let i = 0; i < n; i++) { time += 0.01; r.ranks.contact.count = 0; r.living.draw(r.stage, time, 0.01, r.camera, 'medium', false); r.living.done(r.ranks.contact) } }
  run(4000)
  let least = Infinity
  for (let k = 0; k < 5; k++) {
    gc()
    const before = process.memoryUsage().heapUsed
    run(400)
    least = Math.min(least, (process.memoryUsage().heapUsed - before) / 400)
  }
  console.info(`living ranks: ${least.toFixed(0)} bytes a tick, ${r.living.drawn} soldiers`)
  expect(least).toBeLessThan(1500)
  r.ranks.dispose()
})

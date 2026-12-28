// The shots of a base siege that nobody could see (src/features/siege-visible-shots): every one is found where it is dealt, the
// siege goes exactly as without it, and in the picture each is drawn along its way and bursts where it lands.
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { TROOPS } from '../src/bases/integration/stage3/troops.ts'
import type { SiegeSide } from '../src/bases/integration/stage3/types.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import plugin from '../src/features/siege-visible-shots/register.ts'
import { LOOKS, SHOTS, alongWall, timeOf } from '../src/features/siege-visible-shots/rules.ts'
import { P, Thrown, burst, draw, land, wayOf } from '../src/features/siege-visible-shots/show.ts'
import { watchShots, type Shot } from '../src/features/siege-visible-shots/watch.ts'
import type { FxBus } from '../src/game/fx.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DT = 1 / 20
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 3 }, { role: 'ranged' as const, tier: 1 as const, count: 3 }] })
const siege = (player: SiegeSide, seed = 7): SiegeMatch => new SiegeMatch({
  seed, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g', 'h'].map(men),
  wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})

interface Seen { hits: number; far: number; thrown: number; state: string }
/** A siege as far as the wall, the hero standing in the way of it. */
function play(player: SiegeSide, seed: number, seconds = 100): Seen {
  const m = siege(player, seed)
  const hero = (m.hero = { x: 0, z: player === 'attacker' ? FACE - 9 : FACE - 12, yaw: 0, up: true })
  m.begin()
  if (player === 'attacker') m.command({ command: 'attack-wall' })
  const out: Seen = { hits: 0, far: 0, thrown: 0, state: '' }
  const states: string[] = []
  m.onHero = (_, x, z, knock) => {
    out.hits++
    // (a soldier's blow shoves with 2; turrets, lava and champions strike as well, and are seen to)
    if (knock === 2 && Math.hypot(x - hero.x, z - hero.z) > TROOPS.reach + 0.5) out.far++
  }
  for (let t = 0; t < seconds && !m.result && m.stage !== 'inner'; t += DT) {
    m.step(DT)
    for (const h of m.events) if (h.from === 'siege' && h.e.type === 'thrown') out.thrown++
    m.events.length = 0
    if (Math.round(t / DT) % 100 === 0) states.push(m.figures().map((f) => `${f.key}:${f.x.toFixed(4)},${f.z.toFixed(4)},${f.alive}`).join(';'))
  }
  out.state = states.join('|') + JSON.stringify(m.walls.parts.map((p) => p.hp))
  return out
}

let off: (() => void) | void
afterEach(() => { off?.(); off = undefined })

describe('finding them', () => {
  it('finds a shot for every blow from afar on the hero, and leaves the siege step for step as it was', () => {
    for (const player of ['attacker', 'defender'] as const) for (const seed of [3, 8]) {
      const plain = play(player, seed)
      const shots: Shot[] = []
      off = watchShots((_, s) => shots.push(s))
      const watched = play(player, seed)
      off()
      off = undefined
      expect(watched).toEqual(plain)
      const mine = shots.filter((s) => s.aim === 'hero')
      expect(mine.length, `${player} ${seed}`).toBeGreaterThan(0)
      expect(mine.length, `${player} ${seed}: every blow from afar`).toBe(plain.far)
      for (const s of shots) {
        expect(Object.values(s).every((v) => typeof v === 'string' || Number.isFinite(v))).toBe(true)
        expect(s.aim === 'wall' || s.aim === 'turret' || Math.hypot(s.bx - s.ax, s.bz - s.az) <= TROOPS.range + 0.4, s.aim).toBe(true)
      }
      // (the foe's element flies at the hero, not their own)
      expect(new Set(mine.map((s) => s.faction))).toEqual(new Set([player === 'attacker' ? 'stone' : 'flame']))
    }
  }, 60_000)

  it('sends no event of its own: other features fight with what is thrown', () => {
    const events = (): number => play('defender', 5, 60).thrown
    const before = events()
    off = plugin.mount!({} as FeatureContext)
    expect(events()).toBe(before)
  }, 60_000)

  it('strikes a wall where the thrower stands, never past its end', () => {
    expect(alongWall(3, -10, 10)).toBe(3)
    expect(alongWall(30, -10, 10)).toBeCloseTo(9.6)
    expect(alongWall(-30, -10, 10)).toBeCloseTo(-9.6)
    expect(timeOf(0)).toBe(SHOTS.least)
    expect(timeOf(TROOPS.range)).toBeLessThan(0.25)
  })
})

/** A siege's world as far as its shots go. */
function world(shots: { count: number; left: number; faction: FactionId }[] = []) {
  const calls: string[] = []
  const fx = new Proxy({}, { get: (_, name) => (...a: number[]) => { calls.push(String(name)); expect(a.filter((v) => typeof v === 'number').every(Number.isFinite), String(name)).toBe(true) } }) as FxBus
  const bolts = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 4, 3), new THREE.MeshBasicMaterial(), 144)
  bolts.setColorAt(0, new THREE.Color(1, 1, 1))
  const w = Object.assign(Object.create(SiegeWorld.prototype) as object, {
    d: { fx, smoke: fx, heightAt: () => 2 }, flying: [], bolts, match: { counter: { shots } },
    q: new THREE.Quaternion(), m: new THREE.Matrix4(), v: new THREE.Vector3(), s: new THREE.Vector3(), col: new THREE.Color(),
  }) as unknown as SiegeWorld
  return { w, calls, bolts }
}
const shot = (o: Partial<Shot> = {}): Shot => ({ aim: 'hero', faction: 'flame', ax: 0, ay: 1.4, az: 0, bx: 0, by: 1.15, bz: 12, ...o })
const volleys = (w: SiegeWorld, dt: number): void => (w as unknown as { volleys(dt: number): void }).volleys(dt)

describe('showing them', () => {
  it('flies from the hand to the body over the ground, a turret’s height as it is', () => {
    const { w } = world()
    const t = new Thrown()
    t.add(shot())
    t.add(shot({ aim: 'turret', by: 9 }))
    t.fly(w)
    expect(t.size).toBe(0)
    const [a, b] = w['flying']
    expect([a.ay, a.by, b.by]).toEqual([3.4, 3.15, 9])
    expect(a.time).toBeCloseTo(timeOf(12), 2)
    const at = (u: number): number[] => (P[0] = u, wayOf(a), [...P])
    expect(at(0).slice(0, 3)).toEqual([0, 3.4, 0])
    expect(at(1)[1]).toBeCloseTo(3.15)
    expect(at(0)[4]).toBeGreaterThan(at(1)[4])
    expect(Math.hypot(...at(0.3).slice(3))).toBeCloseTo(1)
  })

  it('always shows one at the hero, however many are in the air', () => {
    const { w } = world()
    const t = new Thrown()
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < 20; i++) t.add(shot({ aim: 'champion', bx: i }))
      t.fly(w)
    }
    const most = w['flying'].length
    expect(most).toBe(48)
    t.add(shot({ bx: 777 }))
    t.fly(w)
    expect(w['flying'].length).toBe(most)
    expect(w['flying'].at(-1)!.bx).toBe(777)
    for (let i = 0; i < 100; i++) t.add(shot())
    expect(t.size).toBe(SHOTS.kept)
  })

  it('draws every shot out along its way with a tail behind it, the hero’s larger, and leaves the turrets’ alone', () => {
    const { w, bolts } = world([{ count: 2, left: 0.5, faction: 'stone' }])
    // (counter-fire.ts reads where its own shots are)
    Object.assign(w['match'].counter.shots[0], { fromX: 1, fromY: 1, fromZ: 1, toX: 5, toY: 5, toZ: 5, time: 1 })
    const t = new Thrown()
    t.add(shot({ aim: 'wall', bx: 12, bz: 0 }))
    t.add(shot())
    t.fly(w)
    land(w, 0.05)
    volleys(w, 0.05)
    expect(bolts.count).toBe(4)
    const own = new THREE.Matrix4()
    bolts.getMatrixAt(0, own)
    expect(draw(w)).toBe(2)
    const m = new THREE.Matrix4()
    bolts.getMatrixAt(0, m)
    expect(m.equals(own)).toBe(true)
    // square and right-handed, so that nothing is drawn inside out
    bolts.getMatrixAt(2, m)
    const [x, y, z] = [0, 1, 2].map((i) => new THREE.Vector3().setFromMatrixColumn(m, i).normalize())
    expect(x.clone().cross(y).distanceTo(z)).toBeLessThan(1e-5)
    const axis = (i: number): THREE.Vector3 => (bolts.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixColumn(m, 2))
    // last thrown first: the hero's, going +z, then the wall's, going +x
    expect(axis(2).length()).toBeCloseTo(LOOKS.flame.long * SHOTS.hero, 4)
    expect(axis(2).clone().normalize().z).toBeGreaterThan(0.95)
    expect(axis(3).length()).toBeCloseTo(LOOKS.flame.long, 4)
    expect(axis(3).clone().normalize().x).toBeGreaterThan(0.95)
    // a tail each, behind its head and dimmer
    expect(bolts.count).toBe(6)
    const place = (i: number): THREE.Vector3 => (bolts.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixPosition(m))
    const light = (i: number): number => { const c = new THREE.Color(); bolts.getColorAt(i, c); return c.r + c.g + c.b }
    expect(place(4).z).toBeLessThan(place(2).z)
    expect(place(5).x).toBeLessThan(place(3).x)
    expect(light(4)).toBeLessThan(light(2) / 2)
  })

  it('bursts once where it lands, in every element, and is gone', () => {
    for (const faction of FACTION_IDS) {
      const { w, calls } = world()
      const t = new Thrown()
      t.add(shot({ aim: 'champion', faction }))
      t.fly(w)
      let after = 0
      for (let i = 0; i < 40; i++) {
        land(w, 1 / 60)
        volleys(w, 1 / 60)
        if (!w['flying'].length) after++
      }
      expect(calls.length, faction).toBe(LOOKS[faction].bits)
      expect(after).toBeGreaterThan(10)
    }
  })

  it('bursts no more than a few in one picture, but always the hero’s', () => {
    const { w, calls } = world()
    const t = new Thrown()
    for (let i = 0; i < 12; i++) t.add(shot({ aim: 'champion' }))
    t.add(shot())
    t.fly(w)
    for (const b of w['flying']) b.t = b.time
    land(w, 0.01)
    expect(calls.length).toBe((SHOTS.bursts + 1) * LOOKS.flame.bits)
    burst(w['d'].fx, w['d'].smoke, 'tide', 0, 0, 0, 0, 1, 0)
  })

  it('leaves next to nothing behind each picture', () => {
    const { w } = world()
    ;(w['d'] as { fx: unknown; smoke: unknown }).fx = (w['d'] as { smoke: unknown }).smoke = new Proxy({}, { get: () => () => {} })
    const t = new Thrown()
    for (let i = 0; i < 30; i++) t.add(shot({ bx: i, aim: i % 2 ? 'hero' : 'wall' }))
    t.fly(w)
    const picture = (): void => {
      for (const b of w['flying']) b.t = 0.05
      t.fly(w)
      land(w, 1 / 60)
      w['bolts'].count = 30
      draw(w)
    }
    for (let i = 0; i < 4000; i++) picture()
    const cost: number[] = []
    for (let n = 0; n < 41; n++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 200; i++) picture()
      const used = (process.memoryUsage().heapUsed - from) / 200
      if (used >= 0) cost.push(used)
    }
    cost.sort((a, b) => a - b)
    console.log(`visible shots: ${cost[cost.length >> 1].toFixed(0)} bytes a picture with 30 in the air`)
    expect(cost[cost.length >> 1]).toBeLessThan(2000)
  })
})

describe('the plugin', () => {
  it('finds what it needs, tells what it showed of the siege on the screen only, and puts everything back', () => {
    const match = SiegeMatch.prototype as unknown as Record<string, unknown>
    const scene = SiegeWorld.prototype as unknown as Record<string, unknown>
    const names = ['blows', 'swing', 'hitLeader', 'strikeWall', 'hurtTurret']
    const was = [...names.map((n) => match[n]), scene.volleys, Stage3.prototype.dispose]
    expect(was.every((f) => typeof f === 'function')).toBe(true)
    off = plugin.mount!({} as FeatureContext)
    const now = () => [...names.map((n) => match[n]), scene.volleys, Stage3.prototype.dispose]
    now().forEach((f, i) => expect(f).not.toBe(was[i]))
    const m = siege('defender', 3)
    m.hero = { x: 0, z: FACE - 12, yaw: 0, up: true }
    const [mine] = followersOf(m)
    expect(mine.figures).toEqual([])
    m.begin()
    for (let t = 0; t < 100 && m.stage !== 'inner'; t += DT) {
      m.step(DT)
      m.events.length = 0
    }
    expect(mine.info!()).toMatchObject({ id: 'siege-visible-shots' })
    expect(mine.info!().hero).toBeGreaterThan(0)
    const told = mine.info!().hero
    const other = siege('defender', 9)
    other.hero = { x: 0, z: FACE - 12, yaw: 0, up: true }
    other.begin()
    for (let t = 0; t < 40; t += DT) other.step(DT)
    expect(mine.info!().hero).toBe(told)
    off!()
    off = undefined
    expect(now()).toEqual(was)
  }, 60_000)
})

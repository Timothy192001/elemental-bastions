// The dust and smoke of battered walls (src/features/siege-wall-smoke): that the cards stand clear of the wall, that a device's
// share is kept whatever happens to the walls, that the older rules are not noticed, and that everything is given back.
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { makeSiegeWalls } from '../src/bases/siege/walls/index.ts'
import { PLUMES, type Plumes } from '../src/game/plume-visuals.ts'
import { setPlumes } from '../src/game/plumes.ts'
import { SiegeWallDamageVisuals } from '../src/features/siege-wall-damage/visuals.ts'
import { overWalls } from '../src/features/siege-wall-smoke/register.ts'
import { Meter, SMOKE, STONE, chipped, nearestPart, type Tier } from '../src/features/siege-wall-smoke/rules.ts'
import { WallSmoke, blockColor, blockGeometry } from '../src/features/siege-wall-smoke/smoke.ts'

type Card = Parameters<Plumes['smoke']>
const DT = 1 / 60
const TIERS: readonly Tier[] = ['low', 'medium', 'high']
let cards: Card[] = []
const made: { dispose(): void }[] = []
const keep = <T extends { dispose(): void }>(o: T): T => (made.push(o), o)

beforeEach(() => {
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture() as THREE.Texture<HTMLImageElement>)
  cards = []
  setPlumes({ smoke: (...c: Card) => void cards.push(c) } as unknown as Plumes)
})
afterEach(() => {
  made.splice(0).reverse().forEach((o) => o.dispose())
  setPlumes(null)
  vi.restoreAllMocks()
})

function siege(tier: Tier = 'high', on = true) {
  const { parts } = makeSiegeWalls('stone')
  const parent = new THREE.Group()
  const walls = keep(new SiegeWallDamageVisuals({ parent, parts, wallHeight: 7, seed: 7, groundAt: () => 0, isRepairLull: () => false }))
  const smoke = on ? keep(new WallSmoke(walls, { faction: 'stone', tier, parts, ground: () => 0 })) : null
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) {
      smoke?.step(DT)
      walls.update(DT)
    }
  }
  return { parts, walls, smoke, run }
}
const stones = (w: SiegeWallDamageVisuals): THREE.InstancedMesh[] => w.group.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)

describe('siege wall smoke', () => {
  it('sends a blow and a wall that is nearly through into the soft cards, never into the old balls', () => {
    const { parts, walls, smoke, run } = siege()
    run(0.1)
    expect(cards.length).toBe(0)
    parts[0].hp *= 0.6
    run(0.2)
    expect(cards.length).toBeGreaterThan(1)
    expect(new Set(cards.map((c) => c[9]))).toEqual(new Set([STONE.stone.dust]))
    parts[0].hp = parts[0].maxHp * 0.1
    run(6)
    const dark = cards.filter((c) => (SMOKE.column.hexes as readonly number[]).includes(c[9]!))
    expect(dark.length).toBeGreaterThan(5)
    expect(walls.sim.dust.active.some((a) => a)).toBe(false)
    expect(smoke!.made).toBe(cards.length)
  })

  it('keeps every card clear of the wall it comes from, on all four sides', () => {
    const { parts, run } = siege()
    run(0.1)
    for (let i = 0; i < parts.length * 2; i++) {
      parts[i % parts.length].hp -= parts[0].maxHp * 0.35
      run(0.6)
    }
    const sides = new Set<string>()
    for (const [x, , z, , , , , size] of cards) {
      const p = parts[nearestPart(parts, x, z)]
      const off = p.outX ? (p.outX > 0 ? x - p.box.maxX : p.box.minX - x) : p.outZ > 0 ? z - p.box.maxZ : p.box.minZ - z
      expect(off).toBeGreaterThan(size * SMOKE.clear - 1e-4)
      sides.add(`${p.outX},${p.outZ}`)
    }
    expect(sides.size).toBe(4)
  })

  it('takes no more of the pool than its share, with every wall falling at once', () => {
    for (const tier of TIERS) {
      cards = []
      const { parts, run } = siege(tier)
      run(0.1)
      const seconds = 12
      for (let t = 0; t < seconds; t += 0.25) {
        for (const p of parts) p.hp = Math.max(1, p.hp - p.maxHp * 0.09)
        run(0.25)
      }
      expect(cards.length).toBeGreaterThan(SMOKE.most[tier])
      expect(cards.length).toBeLessThanOrEqual(SMOKE.most[tier] + SMOKE.rate[tier] * (seconds + 3))
      // alive at the worst: well under half of the fight's pool
      expect(SMOKE.most[tier] + SMOKE.rate[tier] * 4).toBeLessThan(PLUMES.most[tier] * 0.5)
    }
  })

  it('lets smoke wait for the dust of a blow', () => {
    const m = new Meter('low')
    while (m.take(SMOKE.spare));
    expect(m.left).toBeGreaterThanOrEqual(SMOKE.most.low * SMOKE.spare)
    expect(m.take()).toBe(true)
    m.step(100)
    expect(m.left).toBe(SMOKE.most.low)
  })

  it('leaves what the damage reckons with as it was', () => {
    const a = siege('high', false), b = siege('high')
    for (const s of [a, b]) {
      s.run(0.1)
      for (let i = 0; i < 20; i++) {
        s.parts[i % 5].hp *= 0.8
        s.run(0.3)
      }
    }
    for (const k of ['debris', 'embers'] as const) {
      expect(b.walls.sim[k].x).toEqual(a.walls.sim[k].x)
      expect(b.walls.sim[k].active).toEqual(a.walls.sim[k].active)
    }
    expect(b.walls.sim.tier).toEqual(a.walls.sim.tier)
    expect(b.parts.map((p) => p.hp)).toEqual(a.parts.map((p) => p.hp))
  })

  it('makes closed blocks no larger than the stones they stand for, with every number the rock is drawn with', () => {
    const g = keep(blockGeometry())
    const p = g.getAttribute('position')
    const at = new Map<string, number>()
    for (let i = 0; i < p.count; i++) {
      expect(Math.max(Math.abs(p.getX(i)), Math.abs(p.getY(i)), Math.abs(p.getZ(i)))).toBeLessThan(0.54)
      const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(5)).join()
      at.set(k, (at.get(k) ?? 0) + 1)
    }
    // the 26 corners of a box cut in two each way, each shared by its faces
    expect(at.size).toBe(26)
    expect(g.getAttribute('aRock').count).toBe(p.count)
    const twice = [0, 0, 0, 0, 0, 0]
    chipped(0.5, 0.5, -0.5, twice, 0)
    chipped(0.5, 0.5, -0.5, twice, 3)
    expect(twice.slice(0, 3)).toEqual(twice.slice(3))
  })

  it('keeps soot darker than stone and timber redder than either, for every base', () => {
    const [stone, soot, timber] = [0x888176, 0x3a312c, 0x7c5736].map((h) => new THREE.Color(h))
    for (const f of FACTION_IDS) {
      const w = new THREE.Color(STONE[f].block), tone = new THREE.Color(w.r / stone.r, w.g / stone.g, w.b / stone.b)
      const [a, b, c] = [stone, soot, timber].map((q) => blockColor(q, 0, tone, new THREE.Color()).multiply(tone))
      expect(b.g).toBeLessThan(a.g * 0.6)
      expect(b.g).toBeGreaterThan(a.g * 0.2)
      expect(c.r / c.b).toBeGreaterThan(3)
    }
  })

  it('does as before without a pool of cards', () => {
    const { parts, walls, run } = siege()
    setPlumes(null)
    run(0.1)
    parts[0].hp *= 0.6
    run(0.1)
    expect(walls.sim.dust.active.some((a) => a)).toBe(true)
  })

  it('gives everything back: spawn, shapes, materials, colours and the methods it lies over', () => {
    const { walls, smoke, parts } = siege('high', false)
    expect(smoke).toBe(null)
    const { update, dispose } = SiegeWallDamageVisuals.prototype
    const { spawn } = walls.sim.dust
    const before = stones(walls).map((m) => [m.geometry, m.material])
    const laid = overWalls(SiegeWallDamageVisuals.prototype, (on) => new WallSmoke(on, { faction: 'tide', tier: 'low', parts, ground: () => 0 }))
    walls.update(DT)
    expect(laid.all.get(walls)).toBeInstanceOf(WallSmoke)
    expect(stones(walls).filter((m, i) => m.geometry !== before[i][0]).length).toBe(2)
    laid.undo()
    expect(SiegeWallDamageVisuals.prototype.update).toBe(update)
    expect(SiegeWallDamageVisuals.prototype.dispose).toBe(dispose)
    expect(walls.sim.dust.spawn).toBe(spawn)
    expect(stones(walls).map((m) => [m.geometry, m.material])).toEqual(before)
    expect(stones(walls).every((m) => !Object.hasOwn(m, 'setColorAt'))).toBe(true)
  })

  it('looks as it did when something in here throws', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { walls } = siege('high', false)
    let asked = 0
    const laid = overWalls(SiegeWallDamageVisuals.prototype, () => {
      asked++
      throw new Error('no')
    })
    walls.update(DT)
    walls.update(DT)
    expect(asked).toBe(1)
    expect(walls.sim.time).toBeCloseTo(DT * 2, 5)
    laid.undo()
  })
})

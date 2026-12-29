// The Citadel of a base siege (src/features/siege-citadel): its shape on the hut's own ground, what it leaves alone of the siege, its
// banners, and what of the siege's private parts the feature reads.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { buildingBoxes, fixedCircles, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { INNER_ZONE_IDS } from '../src/bases/siege/inner/index.ts'
import { drawBanner, drawKeep } from '../src/features/siege-citadel/keep.ts'
import * as looks from '../src/features/siege-citadel/looks.ts'
import { COLOURS, KEEP, STYLES, cornerCircles, hoist, modelAt } from '../src/features/siege-citadel/plan.ts'
import plugin, { settle } from '../src/features/siege-citadel/register.ts'

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })
const siege = (o: Partial<SiegeMatch['o']> = {}): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 }, ...o,
})
const LEVELS = [0, 1, 2] as const
const TONE = { wall: 0x888888, cap: 0x666666, roof: 0x444444, wood: 0x554433, plaster: 0xcccccc, cloth: 0x338833, glow: 0xffffff }

/** What siege-world.ts's constructor has made when it comes to the town, without a page. */
type World = { root: THREE.Group; buildTown(t: object): void; setTier(t: string): void; update(dt: number, c: THREE.Camera, s: boolean): void; dispose(): void }
function world(m: SiegeMatch): World {
  const w = Object.create(SiegeWorld.prototype) as World
  const scene = new THREE.Scene()
  Object.assign(w, { root: new THREE.Group(), own: [], match: m, stoneMat: new THREE.MeshStandardMaterial(), woodMat: new THREE.MeshStandardMaterial(), d: { scene, heightAt: () => 0.2, surfaceAt: () => 0.2, tier: 'medium' } })
  scene.add(w.root)
  return w
}
/** The siege's own meshes: how many triangles, and how many of them reach above the wall where the hut stood. */
function count(w: World): { all: number; hut: number } {
  let all = 0
  let hut = 0
  for (const o of w.root.children) {
    if (!(o instanceof THREE.Mesh)) continue
    const p = o.geometry.getAttribute('position')
    const n = (o.geometry.index ?? p).count
    all += n / 3
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 7 && p.getZ(i) > 28.2 && p.getZ(i) < 39 && p.getY(i) > 1) hut++
  }
  return { all, hut }
}

const own = (['buildTown', 'setTier', 'update', 'dispose'] as const).map((k) => [k, (SiegeWorld.prototype as unknown as World)[k]] as const)
afterEach(() => vi.restoreAllMocks())

describe('the keep', () => {
  it('stands on the ground of the base\'s own keep, front to the gate', () => {
    for (const f of FACTION_IDS) {
      const b = buildingBoxes(siegeGround(f, 7).layout).find((s) => s.id === 'keep')!
      expect([b.minX, b.maxX, b.minZ, b.maxZ]).toEqual([KEEP.x - KEEP.halfX, KEEP.x + KEEP.halfX, KEEP.z - KEEP.halfZ, KEEP.z + KEEP.halfZ])
    }
  })

  for (const f of FACTION_IDS) it(`of ${f}: nothing in anybody's way, the core hangs free, no corner without a facing`, () => {
    const c = KEEP.core
    for (const level of LEVELS) {
      const { parts, triangles, top } = drawKeep(f, looks.themeOf(f), level)
      expect(triangles).toBeLessThan([50000, 22000, 6000][level])
      expect(top).toBeGreaterThan(14)
      let foot = 0
      for (const [name, g] of parts) {
        const p = g.getAttribute('position')
        const n = g.getAttribute('normal')
        for (let i = 0; i < p.count; i++) {
          const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
          // (one of these, lit, and the glow turns the whole page black)
          const facing = n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2
          if (!(Number.isFinite(x + y + z) && facing > 0.5)) throw new Error(`${name} ${level}: corner ${i} at ${x} ${y} ${z} faces nowhere`)
          // up to over a tall man's head it keeps to the solid ground plan
          if (y < 2.6) foot = Math.max(foot, Math.abs(x) - KEEP.halfX, Math.abs(z) - KEEP.halfZ)
          if (Math.abs(x) > KEEP.reach) throw new Error(`${name} ${level}: ${x} m to the side`)
          // (the core is a crystal: a double pyramid that turns, and it is some of its own size again to the nearest thing)
          if (Math.hypot(x, z - c.z) / c.wide + Math.abs(y - c.y) / c.high < 1 + c.clear) throw new Error(`${name} ${level}: ${x} ${y} ${z} is in the core`)
        }
      }
      expect(foot).toBeLessThan(0.25)
      for (const g of parts.values()) g.dispose()
    }
  })

  it('shows its standard over the wall and the gantry of its gate for the first half of the way', () => {
    const { field } = siegeGround('stone', 7)
    const { camp, wall } = field
    // (a camera at 2.6 m on the middle road; the gantry's roof is under 12.5 m)
    const high = 12.5
    const lowest = KEEP.mast.top - 0.4 - COLOURS.h * COLOURS.standard * 0.5
    for (const way of [0, 0.25, 0.5]) {
      const from = camp.maxZ + (wall.faceZ - camp.maxZ) * way
      expect(2.6 + ((high - 2.6) * (KEEP.z - from)) / (wall.faceZ - from), `${way}`).toBeLessThan(lowest)
    }
  })

  it('has no corner a hero could stand in', () => {
    const all = [...fixedCircles(siegeGround('stone', 7)), ...cornerCircles()]
    const open = (circles: typeof all, x: number, z: number): boolean => circles.every((c) => Math.hypot(c.x - x, c.z - z) > c.r)
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const [x, z] = [KEEP.x + a * (KEEP.halfX - 0.5), KEEP.z + b * (KEEP.halfZ - 0.5)]
      expect(open(all, x, z)).toBe(false)
    }
    for (const c of cornerCircles()) {
      expect(Math.abs(c.x - KEEP.x) + c.r).toBeLessThanOrEqual(KEEP.halfX + 1e-9)
      expect(Math.abs(c.z - KEEP.z) + c.r).toBeLessThanOrEqual(KEEP.halfZ + 1e-9)
    }
  })

  it('looks another in every faction', () => {
    const shape = (f: (typeof FACTION_IDS)[number]): string => JSON.stringify([STYLES[f].tiers.map((q) => q.wall), STYLES[f].roof, STYLES[f].turrets, STYLES[f].gable])
    expect(new Set(FACTION_IDS.map(shape)).size).toBe(4)
  })

  it('changes to a plainer model far off, and not to and fro', () => {
    const r = KEEP.ranges.medium
    expect(modelAt(10, 0, r)).toBe(0)
    expect(modelAt(r[0] + 1, 0, r)).toBe(1)
    expect(modelAt(r[1] + 1, 1, r)).toBe(2)
    expect(modelAt(r[1] - 1, 2, r)).toBe(2)
    expect(modelAt(r[1] - KEEP.back - 1, 2, r)).toBe(1)
    expect(modelAt(5, 2, KEEP.ranges.low)).toBe(1)
  })
})

describe('the banners', () => {
  const run = (h: { own: number; foe: number }, progress: number, fallen: boolean, s: number): void => { for (let t = 0; t < s; t += 1 / 60) hoist(h, progress, fallen, 1 / 60) }

  it('roll up as the Citadel is taken and come down again when it is won back', () => {
    const h = { own: 1, foe: 0 }
    run(h, 0.5, false, 3)
    expect(h.own).toBeCloseTo(0.6, 2)
    run(h, 0, false, 3)
    expect(h).toEqual({ own: 1, foe: 0 })
  })

  it('give way to the winner\'s once it has fallen, never both at once', () => {
    const h = { own: 1, foe: 0 }
    for (let t = 0; t < 4; t += 1 / 60) {
      hoist(h, 1, true, 1 / 60)
      expect(h.foe === 0 || h.own <= COLOURS.rolled).toBe(true)
    }
    expect(h).toEqual({ own: 0, foe: 1 })
  })

  it('hang clear of the gate and of the corner turrets', () => {
    expect(COLOURS.x - COLOURS.w / 2).toBeGreaterThan(2.6)
    const { cloth, bar } = drawBanner('tide', looks.themeOf('tide'))
    cloth.computeBoundingBox()
    expect(COLOURS.y + cloth.boundingBox!.min.y).toBeGreaterThan(2)
    expect(cloth.boundingBox!.max.y).toBeLessThan(0.05)
    expect(bar.size).toBeGreaterThan(0)
  })
})

describe('in a siege', () => {
  it('takes the place of the hut and of nothing else, and leaves the plan alone', () => {
    const m = siege()
    const before = world(m)
    before.buildTown(TONE)
    const was = count(before)
    expect(was.hut).toBeGreaterThan(50)
    const { layout } = m.ground
    const solids = layout.solids
    const stops = JSON.stringify(fixedCircles(m.ground))
    const ready = vi.fn()
    const on = settle(ready)
    try {
      const w = world(m)
      w.buildTown(TONE)
      const c = on.of(w)!
      expect(c.root.parent).toBe(w.root)
      expect(c.root.position.toArray()).toEqual([KEEP.x, 0.2, KEEP.z])
      expect(ready).toHaveBeenCalledWith(c)
      expect(c.pictures().size).toBeGreaterThan(10)
      const now = count(w)
      expect(now.hut).toBe(0)
      expect(now.all).toBeGreaterThan(was.all * 0.5)
      expect(layout.solids).toBe(solids)
      expect(JSON.stringify(fixedCircles(m.ground))).toBe(stops)
    } finally {
      on.undo()
    }
  })

  it('keeps the hut if the keep cannot be built', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const m = siege()
    const solids = m.ground.layout.solids
    const on = settle(() => { throw new Error('no picture') })
    try {
      const w = world(m)
      w.buildTown(TONE)
      expect(on.of(w)).toBeUndefined()
      expect(count(w).hut).toBeGreaterThan(50)
      expect(w.root.getObjectByName('siege-citadel')).toBeUndefined()
      expect(m.ground.layout.solids).toBe(solids)
    } finally {
      on.undo()
    }
  })

  it('follows the match, and is gone with it', () => {
    // (the siege's own frame needs a picture; what is looked at here is what comes after it)
    const update = vi.fn()
    const proto = SiegeWorld.prototype as unknown as World
    const kept = [proto.update, proto.dispose, proto.setTier] as const
    Object.assign(proto, { update, dispose: () => {}, setTier: () => {} })
    const on = settle()
    try {
      const m = siege()
      const w = world(m)
      w.buildTown(TONE)
      const c = on.of(w)!
      const eye = new THREE.PerspectiveCamera()
      const step = (s: number): void => { for (let t = 0; t < s; t += 1 / 30) w.update(1 / 30, eye, false) }
      eye.position.set(0, 2, -90)
      step(0.2)
      expect(c.models.map((g) => g.visible)).toEqual([false, false, true])
      expect(c.state).toEqual({ own: 1, foe: 0 })
      eye.position.set(0, 2, 16)
      const zones = INNER_ZONE_IDS.map((id) => ({ id, progress: id === 'citadel' ? 0.5 : 0 }))
      Object.assign(m, { inner: { zones } })
      step(2)
      expect(c.models.map((g) => g.visible)).toEqual([true, false, false])
      expect(c.state.own).toBeCloseTo(0.6, 2)
      expect(c.own.every((b) => b.visible) && c.foe.every((b) => !b.visible)).toBe(true)
      Object.assign(m, { result: { winner: 'attacker' } })
      step(3)
      expect(c.own.every((b) => !b.visible) && c.foe.every((b) => b.visible && b.scale.y === b.scale.x)).toBe(true)
      expect(update).toHaveBeenCalled()
      w.dispose()
      expect(on.of(w)).toBeUndefined()
      expect(c.root.parent).toBeNull()
    } finally {
      on.undo()
      Object.assign(proto, { update: kept[0], dispose: kept[1], setTier: kept[2] })
    }
  })

  it('leaves nothing behind in a frame', () => {
    const c = new looks.Citadel('gale', 'flame', 0)
    const eye = { x: 0, z: -40 }
    const spent = (n: number): number => {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < n; i++) {
        eye.z = -60 + (i % 90)
        c.look(eye, 'medium')
        c.lights(0)
        c.step((i % 300) / 300, false, 1 / 60, 1)
      }
      return (process.memoryUsage().heapUsed - from) / n
    }
    spent(20000)
    // (a sweep in between makes a window negative: the middle one of five is neither)
    expect(Array.from({ length: 5 }, () => spent(20000)).sort((a, b) => a - b)[2]).toBeLessThan(120)
    c.dispose()
  })

  it('shuts the corners in its own sieges only', () => {
    const circles = Stage3.prototype.circles
    vi.spyOn(Stage3.prototype, 'circles').mockReturnValue([{ x: 1, z: 2, r: 3 }])
    const on = settle()
    try {
      const w = world(siege())
      expect(Stage3.prototype.circles.call({ world: w } as never)).toHaveLength(1)
      w.buildTown(TONE)
      expect(Stage3.prototype.circles.call({ world: w } as never)).toHaveLength(5)
    } finally {
      on.undo()
      vi.restoreAllMocks()
    }
    expect(Stage3.prototype.circles).toBe(circles)
  })

  it('mounts, and gives the siege its own back', () => {
    const undo = plugin.mount!({ renderer: { initTexture: () => {} } } as never) as () => void
    expect((SiegeWorld.prototype as unknown as World).buildTown).not.toBe(own[0][1])
    undo()
    for (const [k, f] of own) expect((SiegeWorld.prototype as unknown as World)[k]).toBe(f)
  })
})

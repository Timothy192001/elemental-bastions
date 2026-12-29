// The boulders on the field of a base siege (src/features/siege-field-boulders): that they are as wide and as high as the
// siege's own rocks, that the old ones are gone and come back, and what of the siege's private parts the feature reads.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { rockGeometry, rockMaterial } from '../src/game/earth-visuals.ts'
import { lay, oldRocks, settle } from '../src/features/siege-field-boulders/register.ts'
import { OLD, PLACE, stonesFor } from '../src/features/siege-field-boulders/rules.ts'
import { BOULDER, boulder, outline } from '../src/features/siege-field-boulders/shapes.ts'

// (the game paints some of its ground's pictures on a page's canvas; there is no page here)
vi.mock('../src/game/nature.ts', async (own) => ({ ...(await own<object>()), rockDetail: () => ({ tRock: { value: null }, tPatch: { value: null } }) }))

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 6 }] })
const siege = (o: Partial<SiegeMatch['o']> = {}): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 }, ...o,
})
const TONE = { wall: 0x888888, cap: 0x666666, roof: 0x444444, wood: 0x554433, plaster: 0xcccccc, cloth: 0x338833, glow: 0xffffff }
const HILL = (x: number, z: number): number => 0.4 + 0.01 * x - 0.004 * z

/** A real siege's field, without a page: pictures are not loaded, and nothing is drawn. */
function field(m: SiegeMatch) {
  const scene = new THREE.Scene()
  const w = Object.create(SiegeWorld.prototype) as Record<string, unknown> & { root: THREE.Group }
  Object.assign(w, { root: new THREE.Group(), flags: [], own: [], front: new Map(), match: m, d: { heightAt: HILL, surfaceAt: HILL }, up: new THREE.Vector3(0, 1, 0), q: new THREE.Quaternion(), m: new THREE.Matrix4(), v: new THREE.Vector3(), s: new THREE.Vector3() })
  scene.add(w.root)
  ;(w.buildWalls as (t: object) => void)(TONE)
  ;(w.buildField as (t: object) => void)(TONE)
  return { h: { scene, heightAt: HILL, tier: () => 'medium' } as never, world: w, match: m, scene }
}

vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture())
const undo: (() => void)[] = []
afterEach(() => undo.splice(0).forEach((f) => f()))

describe('a boulder', () => {
  const big = [1, 2, 3].map((s) => boulder(s))
  const all = [...big, ...[40].map((s) => boulder(s, BOULDER.small))]

  it('is as wide as its circle where a body walks into it, and 1 m high', () => {
    for (const g of big) {
      g.computeBoundingBox()
      expect(g.boundingBox!.max.y).toBeCloseTo(1, 5)
      // it goes on into the ground, which slopes
      expect(g.boundingBox!.min.y).toBeCloseTo(-BOULDER.sunk, 5)
      const side = outline(g.getAttribute('position') as THREE.BufferAttribute, 0, BOULDER.waist)
      expect(Math.min(...side)).toBeGreaterThan(0.84)
      expect(Math.max(...side)).toBeLessThan(1.2)
      expect(side.reduce((a, b) => a + b, 0) / side.length).toBeGreaterThan(0.93)
      expect(side.reduce((a, b) => a + b, 0) / side.length).toBeLessThan(1.07)
    }
  })

  it('keeps its loose stones whole: none is drawn out into a splinter', () => {
    for (const seed of [40, 41, 42]) {
      const g = boulder(seed, BOULDER.small)
      g.computeBoundingBox()
      const b = g.boundingBox!
      for (const v of [-b.min.x, b.max.x, -b.min.z, b.max.z]) {
        expect(v).toBeGreaterThan(0.6)
        expect(v).toBeLessThan(1.7)
      }
    }
  })

  it('is sound: no holes in its numbers, no triangle without area, every one facing out', () => {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3()
    for (const g of all) {
      for (const k of ['position', 'normal', 'aHollow']) expect([...g.getAttribute(k).array].every(Number.isFinite), k).toBe(true)
      const p = g.getAttribute('position'), nor = g.getAttribute('normal'), at = g.index!
      let turned = 0
      for (let t = 0; t < at.count; t += 3) {
        a.fromBufferAttribute(p, at.getX(t)); b.fromBufferAttribute(p, at.getX(t + 1)); c.fromBufferAttribute(p, at.getX(t + 2))
        b.sub(a).cross(c.sub(a))
        expect(b.length()).toBeGreaterThan(1e-7)
        // (a face and the light on it agree: soldiers once had black patches for want of it)
        n.set(0, 0, 0)
        for (let k = 0; k < 3; k++) n.add(c.fromBufferAttribute(nor, at.getX(t + k)))
        if (b.dot(n) <= 0) turned++
      }
      expect(turned).toBe(0)
    }
  })

  it('has rims and joints, is the same each time, and no two are alike', () => {
    for (const g of big) {
      const h = [...g.getAttribute('aHollow').array].sort((x, y) => x - y)
      expect(h[Math.floor(h.length * 0.05)]).toBeLessThan(0.3)
      expect(h[h.length >> 1]).toBeGreaterThan(0.3)
      expect(h[h.length >> 1]).toBeLessThan(0.6)
      expect(h[Math.floor(h.length * 0.95)]).toBeGreaterThan(0.6)
      expect(g.index!.count / 3).toBeLessThan(1300)
    }
    expect([...boulder(2).getAttribute('position').array]).toEqual([...big[1].getAttribute('position').array])
    expect([...big[0].getAttribute('position').array]).not.toEqual([...big[2].getAttribute('position').array])
  })
})

describe('a siege’s field', () => {
  it('has a boulder at every rock, as wide, as high and on the same ground', () => {
    for (const defender of FACTION_IDS) for (const seed of [1, 23]) {
      const m = siege({ defender, attacker: defender === 'flame' ? 'tide' : 'flame', seed })
      const f = lay(field(m))!
      const rocks = m.ground.field.obstacles.filter((o) => o.kind === 'rock')
      expect(rocks.length).toBeGreaterThan(12)
      for (const o of rocks) {
        const q = f.rocks.find((r) => Math.hypot(r.x - o.a.x, r.z - o.a.z) < 0.01)!
        expect(q.r).toBeCloseTo(o.radius, 3)
        expect(q.h / o.height).toBeGreaterThan(0.8)
        expect(q.h / o.height).toBeLessThan(1.15)
        expect(q.y).toBeCloseTo(HILL(o.a.x, o.a.z), 3)
      }
      // a ridge is closed: from one end to the other its rocks lie in one another
      for (const o of m.ground.field.obstacles.filter((q) => q.kind === 'ridge')) for (let u = 0; u <= 1; u += 0.05) {
        const x = o.a.x + (o.b.x - o.a.x) * u, z = o.a.z + (o.b.z - o.a.z) * u
        expect(f.rocks.some((r) => Math.hypot(r.x - x, r.z - z) < r.r * 0.6)).toBe(true)
      }
      f.looks.dispose()
    }
  })

  it('has loose stones at their feet, small and out of the other rocks, the same ones each time', () => {
    const m = siege()
    const { rocks, looks } = lay(field(m))!
    const stones = stonesFor(rocks, 7, HILL)
    expect(stones).toEqual(stonesFor(rocks, 7, HILL))
    expect(looks.stones).toBe(stones.length)
    const small = stones.filter((s) => s.small)
    expect(stones.length - small.length).toBe(rocks.length)
    expect(small.length).toBeGreaterThan(rocks.length)
    for (const s of small) {
      expect(s.r).toBeLessThanOrEqual(PLACE.size[1])
      expect(s.y).toBeCloseTo(HILL(s.x, s.z), 6)
      expect(rocks.some((r) => Math.hypot(r.x - s.x, r.z - s.z) < r.r + 1.1)).toBe(true)
    }
    looks.dispose()
  })

  it('draws them with one material, in strips that can be out of view, and lets go of all but the game’s pictures', () => {
    const s = field(siege())
    const f = lay(s)!
    const meshes = f.looks.group.children as THREE.InstancedMesh[]
    const mats = new Set(meshes.map((m) => m.material as THREE.MeshStandardMaterial))
    expect(mats.size).toBe(1)
    expect(meshes.length).toBeLessThanOrEqual(16)
    for (const m of meshes) expect(m.frustumCulled && m.boundingSphere!.radius < 80).toBe(true)
    const [mat] = mats
    expect(mat).not.toBe(rockMaterial())
    expect(mat.map).toBe(rockMaterial().map)
    const map = vi.spyOn(mat.map!, 'dispose')
    const own = vi.spyOn(mat, 'dispose')
    f.looks.dispose()
    expect(own).toHaveBeenCalledOnce()
    expect(map).not.toHaveBeenCalled()
    expect(s.scene.getObjectByName('siege-field-boulders')).toBeUndefined()
  })

  it('finds the rocks and nothing that comes and goes in the fight', () => {
    const s = field(siege())
    const old = oldRocks(s.world.root)
    expect(old.length).toBe(2)
    const wall = new THREE.InstancedMesh(rockGeometry(1, 11, 2), rockMaterial(), 5)
    wall.frustumCulled = false
    s.world.root.add(wall)
    expect(oldRocks(s.world.root)).toEqual(old)
    expect(OLD.wide).toBeGreaterThan(1)
  })
})

describe('in the game', () => {
  it('lays them with the siege and takes them away with it, and gives the siege back as it was', () => {
    const P = Stage3.prototype as unknown as Record<'init' | 'dispose', () => void>
    const was = { init: P.init, dispose: P.dispose }
    const s = Object.assign(Object.create(Stage3.prototype), field(siege())) as Stage3 & ReturnType<typeof field>
    P.init = () => {}
    P.dispose = () => {}
    const bare = { init: P.init, dispose: P.dispose }
    undo.push(() => Object.assign(P, was))
    const on = settle()
    s.init()
    const f = on.of(s)!
    expect(s.scene.getObjectByName('siege-field-boulders')).toBe(f.looks.group)
    expect(f.old.every((m) => !m.visible)).toBe(true)
    s.dispose()
    expect(on.of(s)).toBeUndefined()
    expect(f.old.every((m) => m.visible)).toBe(true)
    // switched off in the middle of a siege, the old rocks are back
    s.init()
    on.undo()
    expect(s.scene.getObjectByName('siege-field-boulders')).toBeUndefined()
    expect(oldRocks(s.world.root).every((m) => m.visible)).toBe(true)
    expect(P.init).toBe(bare.init)
    expect(P.dispose).toBe(bare.dispose)
  })

  it('leaves a siege it does not know as it is, and says so', () => {
    const said = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(lay({ ...field(siege()), world: { root: new THREE.Group() } })).toBeNull()
    expect(said).toHaveBeenCalledOnce()
    said.mockRestore()
  })
})

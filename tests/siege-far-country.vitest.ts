// The country round a base siege's field (src/features/siege-far-country): that it leaves alone whatever anybody can reach, hides
// the dike the field ends in, puts everything back when it goes, and what of the siege's private parts the feature reads.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { fixedCircles, siegeGround, siegeMap } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { buildGroundChunks } from '../src/game/ground-chunks.ts'
import { getMap, registerMap, useMap } from '../src/game/maps.ts'
import { heightAt } from '../src/game/terrain.ts'
import { FarCountry, foldUv, landGeometry, treeShapes, woodsGeometry } from '../src/features/siege-far-country/looks.ts'
import { COUNTRY, HELD, SHARE, TREES, WOODS, landHeight, outside, plantWoods, rimPoint, sectorOf, standsAt, sunk } from '../src/features/siege-far-country/plan.ts'
import plugin, { fieldParts, settle } from '../src/features/siege-far-country/register.ts'

vi.mock('../src/game/nature.ts', async (own) => ({ ...(await own<object>()), rockDetail: () => ({ tRock: { value: null }, tPatch: { value: null } }) }))

const map = siegeMap('stone', 'fire', getMap('ruined-plain'))
beforeAll(() => {
  registerMap(map)
  useMap(map.id)
})
const land = (x: number, z: number): number => landHeight(x, z, heightAt(x, z))

/** The field's scene as `world.ts` leaves it: its ground, a tree's crown on the dike and one on the floor, the rings of hills. */
function field(): { scene: THREE.Scene; ground: THREE.MeshStandardMaterial; crowns: THREE.InstancedMesh; rings: THREE.Mesh[]; chunks: THREE.BufferGeometry[] } {
  const scene = new THREE.Scene()
  const ground = new THREE.MeshStandardMaterial({ map: new THREE.Texture() })
  ground.customProgramCacheKey = () => 'eb-ground-court'
  const g = buildGroundChunks(map.worldHalf, ground, heightAt)
  scene.add(g.group)
  const leaf = new THREE.PlaneGeometry(1, 1)
  leaf.setAttribute('aBroad', new THREE.InstancedBufferAttribute(new Float32Array([1, 0]), 1))
  const crowns = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ alphaTest: 0.4 }), 2)
  crowns.castShadow = true
  crowns.userData.onTerrain = true
  const m = new THREE.Matrix4()
  crowns.setMatrixAt(0, m.makeTranslation(188, heightAt(188, 20) + 4, 20))
  crowns.setMatrixAt(1, m.makeTranslation(50, heightAt(50, -90) + 4, -90))
  scene.add(crowns)
  const rings = [460, 330, 620].map((r) => {
    const mat = new THREE.MeshBasicMaterial()
    mat.customProgramCacheKey = () => 'eb-far-surface'
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 6, 4), mat)
    scene.add(mesh)
    return mesh
  })
  return { scene, ground, crowns, rings, chunks: g.group.children.map((c) => (c as THREE.Mesh).geometry) }
}

const undo: (() => void)[] = []
afterEach(() => undo.splice(0).forEach((f) => f()))

describe('the lie of the land', () => {
  it('leaves alone the ground anybody can stand on', () => {
    for (let x = -HELD.x; x <= HELD.x; x += 1.5) for (let z = HELD.minZ; z <= HELD.maxZ; z += 1.5) {
      const g = heightAt(x, z)
      expect(sunk(x, z, g)).toBeNull()
      expect(landHeight(x, z, g)).toBeLessThan(g - 0.2)
      expect(standsAt(x, z, heightAt)).toBe(g)
    }
  })

  it('lies clear of everything the siege has standing', () => {
    for (const c of fixedCircles(siegeGround('stone', 7))) expect(outside(c.x, c.z).e, `${c.x} ${c.z}`).toBeLessThan(COUNTRY.tuck.over)
  })

  it('covers the drawn ground of the field from where it has come out, dike and all', () => {
    let covered = 0
    for (let x = -190; x <= 190; x += 2) for (let z = -190; z <= 190; z += 2) {
      const g = heightAt(x, z)
      const to = sunk(x, z, g)
      if (to === null) {
        expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThanOrEqual(COUNTRY.dike)
        // what is left of the field is as low as ever: no dike
        expect(g).toBeLessThan(0.6)
        continue
      }
      covered++
      const { e } = outside(x, z)
      if (e > COUNTRY.tuck.over + 1.5) expect(to).toBeLessThan(land(x, z) - 2)
      else expect(Math.abs(to - land(x, z))).toBeLessThan(0.1)
    }
    expect(covered).toBeGreaterThan(5000)
  })

  it('has no cliffs and no steps', () => {
    let steepest = 0
    for (let u = 0; u < 1; u += 1 / 160) for (let e = 0; e < COUNTRY.hills.end - 2; e += 2) {
      const [x, z] = rimPoint(u, e)
      if (Math.abs(Math.max(Math.abs(x), Math.abs(z)) - COUNTRY.dike) < 2) continue
      for (const [dx, dz] of [[1, 0], [0, 1]]) steepest = Math.max(steepest, Math.abs(land(x + dx, z + dz) - land(x, z)))
    }
    expect(steepest).toBeLessThan(0.9)
  })

  it('rises to hills all round', () => {
    for (let u = 0; u < 1; u += 1 / 48) {
      const top = land(...rimPoint(u, COUNTRY.hills.crest))
      expect(top).toBeGreaterThan(25)
      expect(top).toBeLessThan(85)
    }
  })

  it('is walked upon where it is seen, by the last ranks of the walk-up too', () => {
    for (let z = -174.5; z > -184; z -= 0.5) expect(Math.abs(standsAt(6, z, heightAt) - land(6, z))).toBeLessThan(1e-9)
    // (the dike they would have come down from)
    expect(heightAt(6, -180) - standsAt(6, -180, heightAt)).toBeGreaterThan(4)
  })
})

describe('the woods', () => {
  for (const f of FACTION_IDS) it(`of ${f}: the same every time, all round, clear of the field and of the hero's camera`, () => {
    const trees = plantWoods(f)
    expect(plantWoods(f)).toEqual(trees)
    expect(trees.length).toBeGreaterThan(3000)
    expect(trees.length).toBeLessThanOrEqual(WOODS.most)
    const bySector = new Array<number>(COUNTRY.sectors).fill(0)
    for (const t of trees) {
      bySector[sectorOf(t.x, t.z)]++
      expect(outside(t.x, t.z).e).toBeGreaterThanOrEqual(WOODS.from)
      // the camera is 6.7 m behind the hero, who can stand at the edge
      const dx = Math.max(0, Math.abs(t.x) - HELD.x)
      const dz = Math.max(0, HELD.minZ - t.z, t.z - HELD.maxZ)
      expect(Math.hypot(dx, dz) - t.wide * 1.2).toBeGreaterThan(6.7)
    }
    expect(Math.min(...bySector)).toBeGreaterThan(100)
    const pointed = trees.filter((t) => t.pointed).length / trees.length
    expect(Math.abs(pointed - TREES[f].pointed)).toBeLessThan(0.25)
  })
})

describe('what is drawn', () => {
  it('meets from sector to sector, faces up and has no broken corner', () => {
    const all = Array.from({ length: COUNTRY.sectors }, (_, s) => landGeometry(s, 'gale', heightAt))
    const n = COUNTRY.around + 1
    all.forEach((g, s) => {
      const p = g.getAttribute('position')
      const nor = g.getAttribute('normal')
      const next = all[(s + 1) % all.length]
      for (let r = 0; r < COUNTRY.rings.length; r++) for (const k of ['position', 'normal', 'color'] as const) for (let c = 0; c < 3; c++) {
        expect(g.getAttribute(k).getComponent(r * n + COUNTRY.around, c)).toBeCloseTo(next.getAttribute(k).getComponent(r * n, c), 3)
      }
      for (let i = 0; i < p.count; i++) expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeCloseTo(1, 4)
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
      const at = g.index!
      for (let i = 0; i < at.count; i += 3) {
        a.fromBufferAttribute(p, at.getX(i))
        b.fromBufferAttribute(p, at.getX(i + 1)).sub(a)
        c.fromBufferAttribute(p, at.getX(i + 2)).sub(a)
        expect(b.cross(c).y).toBeGreaterThan(0)
      }
    })
  })

  it('goes on with the field\'s own painting past its edge, without a jump', () => {
    expect(foldUv(-190)).toBeCloseTo(0, 9)
    expect(foldUv(0)).toBeCloseTo(0.5, 9)
    expect(foldUv(190)).toBeCloseTo(1, 9)
    for (let v = -600; v < 600; v++) {
      expect(Math.abs(foldUv(v + 1) - foldUv(v))).toBeLessThan(1 / 379)
      expect(foldUv(v)).toBeGreaterThanOrEqual(0)
      expect(foldUv(v)).toBeLessThanOrEqual(1)
    }
  })

  it('has sound trees, which can be left out one by one', () => {
    const trees = plantWoods('flame').slice(0, 300)
    const { g, ends } = woodsGeometry(trees, treeShapes(), 'flame', heightAt)
    expect(ends).toHaveLength(300)
    expect(ends[299]).toBe(g.index!.count)
    expect([...g.getAttribute('position').array].every(Number.isFinite)).toBe(true)
    const nor = g.getAttribute('normal')
    for (let i = 0; i < nor.count; i++) expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeGreaterThan(0.5)
    expect(Math.max(...g.index!.array)).toBe(nor.count - 1)
    // seen from far off they are cheap
    expect(g.index!.count / 3 / 300).toBeLessThan(45)
  })
})

describe('in a siege', () => {
  const P = Stage3.prototype as unknown as { init(): void; dispose(): void }
  const { init, dispose } = P
  afterEach(() => Object.assign(P, { init, dispose }))

  it('comes with it, and leaves the field exactly as it was', () => {
    const f = field()
    const was = {
      pos: f.chunks.map((g) => g.getAttribute('position').array.slice()), nor: f.chunks.map((g) => g.getAttribute('normal').array.slice()),
      crowns: f.crowns.instanceMatrix.array.slice(), leaf: f.crowns.material, n: f.scene.children.length,
    }
    let walked = heightAt
    P.init = function (this: { h: { surfaceAt: typeof heightAt } }) { walked = this.h.surfaceAt } as never
    P.dispose = () => {}
    const s = settle()
    undo.push(s.undo)
    const world = Object.create(SiegeWorld.prototype) as { setTier(t: string): void }
    Object.assign(world, { d: {}, turrets: { setQuality() {}, setTier() {} } })
    const siege = Object.assign(Object.create(Stage3.prototype), { h: { scene: f.scene, heightAt, surfaceAt: heightAt, tier: () => 'medium' }, world, match: { o: { defender: 'stone' } } }) as { init(): void; dispose(): void }
    siege.init()
    const { country } = s.of(siege)!
    expect(country.group.parent).toBe(f.scene)
    // the cut-out wood is gone, the hills behind it are for others to deal with
    expect(f.rings.map((r) => r.visible)).toEqual([true, false, true])
    // the tree on the dike stands on the slope now, the one on the floor where it was
    const y = (i: number): number => f.crowns.instanceMatrix.array[i * 16 + 13]
    expect(y(0)).toBeCloseTo(land(188, 20) + 4, 3)
    expect(y(1)).toBeCloseTo(heightAt(50, -90) + 4, 3)
    expect(f.crowns.material).toBe(country.leaf)
    expect(walked(6, -180)).toBeCloseTo(land(6, -180), 6)
    // the field paints itself finer later on: the country goes with it
    const finer = (f.ground.map = new THREE.Texture())
    country.land[0].onBeforeRender(null as never, f.scene, null as never, null as never, null as never, null as never)
    expect((country.land[0].material as THREE.MeshStandardMaterial).map).toBe(finer)

    siege.dispose()
    expect(s.of(siege)).toBeUndefined()
    expect(f.scene.children.length).toBe(was.n)
    expect(f.rings.every((r) => r.visible)).toBe(true)
    expect(f.crowns.material).toBe(was.leaf)
    expect(f.crowns.instanceMatrix.array).toEqual(was.crowns)
    f.chunks.forEach((g, i) => {
      expect(g.getAttribute('position').array).toEqual(was.pos[i])
      expect(g.getAttribute('normal').array).toEqual(was.nor[i])
    })
    expect(walked(6, -180)).toBe(heightAt(6, -180))
  })

  it('draws fewer of the far trees on a slower device', () => {
    const f = field()
    const c = new FarCountry(fieldParts(f.scene)!, 'tide', heightAt, { tRock: { value: null as never }, tPatch: { value: null as never } })
    const drawn = (['low', 'medium', 'high'] as const).map((t) => {
      c.setTier(t)
      return c.woods.reduce((n, w) => n + w.mesh.geometry.drawRange.count, 0)
    })
    expect(drawn[0] / drawn[2]).toBeCloseTo(SHARE.low, 1)
    expect(drawn[1] / drawn[2]).toBeCloseTo(SHARE.medium, 1)
    c.dispose()
    expect(c.group.parent).toBeNull()
  })

  it('keeps the field as it is when the ground cannot be found', () => {
    const say = vi.spyOn(console, 'warn').mockImplementation(() => {})
    P.init = () => {}
    const s = settle()
    undo.push(s.undo)
    const siege = Object.assign(Object.create(Stage3.prototype), { h: { scene: new THREE.Scene(), heightAt, surfaceAt: heightAt, tier: () => 'low' }, world: {}, match: { o: { defender: 'stone' } } }) as { init(): void; h: { surfaceAt: typeof heightAt } }
    siege.init()
    expect(s.of(siege)).toBeUndefined()
    expect(siege.h.surfaceAt(6, -180)).toBe(heightAt(6, -180))
    expect(say).toHaveBeenCalledOnce()
    say.mockRestore()
  })

  it('gives back what it wrapped', () => {
    const W = SiegeWorld.prototype as unknown as { setTier: unknown }
    const before = [P.init, P.dispose, W.setTier]
    const off = plugin.mount!({} as never) as () => void
    expect([P.init, P.dispose, W.setTier]).not.toEqual(before)
    off()
    expect([P.init, P.dispose, W.setTier]).toEqual(before)
  })
})

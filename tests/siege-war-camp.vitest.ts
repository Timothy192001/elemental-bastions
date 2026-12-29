// The attackers' camp of a base siege (src/features/siege-war-camp): what stands where, that the army has its ways out free,
// that the old cones are gone and nothing else with them, and what of the siege's private parts the feature reads.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { takeCones } from '../src/features/siege-war-camp/cones.ts'
import { walked } from '../src/features/siege-war-camp/lab/walked.ts'
import { planFor, settle } from '../src/features/siege-war-camp/register.ts'
import { CAMP, FOOT, POLES, campCircles, campPlan, corners, reach, type Pitch } from '../src/features/siege-war-camp/rules.ts'
import { DYES, build, join } from '../src/features/siege-war-camp/shapes.ts'

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 6 }] })
const siege = (o: Partial<SiegeMatch['o']> = {}): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 }, ...o,
})
const triangles = (g: THREE.BufferGeometry): number => (g.index ?? g.getAttribute('position')).count / 3
const TONE = { wall: 0x888888, cap: 0x666666, roof: 0x444444, wood: 0x554433, plaster: 0xcccccc, cloth: 0x338833, glow: 0xffffff }

/** A real siege's walls, camp and boards, without a page: pictures are not loaded, and nothing is drawn. */
function world(m: SiegeMatch) {
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  const scene = new THREE.Scene()
  const w = Object.create(SiegeWorld.prototype) as Record<string, unknown> & { root: THREE.Group; flags: { x: number; m: THREE.Mesh }[] }
  Object.assign(w, { root: new THREE.Group(), flags: [], own: [], front: new Map(), match: m, d: { heightAt: () => 0, surfaceAt: () => 0 }, up: new THREE.Vector3(0, 1, 0), q: new THREE.Quaternion(), m: new THREE.Matrix4(), v: new THREE.Vector3(), s: new THREE.Vector3() })
  scene.add(w.root)
  ;(w.buildWalls as (t: object) => void)(TONE)
  ;(w.buildField as (t: object) => void)(TONE)
  const dyed = w.flags[0].m.material
  const camp = w.root.children.find((o) => (o as THREE.Mesh).material === dyed && !w.flags.some((f) => f.m === o)) as THREE.Mesh
  return { scene, w, camp }
}

afterEach(() => void vi.restoreAllMocks())

describe('where it stands', () => {
  const plans = FACTION_IDS.flatMap((defender) => [1, 7, 23, 99, 412].map((seed) => {
    const m = siege({ defender, attacker: defender === 'flame' ? 'tide' : 'flame', seed })
    return { m, plan: planFor(m), name: `${defender} ${seed}` }
  }))
  const count = (plan: readonly Pitch[], ...kinds: string[]): number => plan.filter((p) => kinds.includes(p.kind)).length

  it('is a whole camp in every siege, the same one each time', () => {
    for (const { m, plan, name } of plans) {
      expect(count(plan, 'command'), name).toBe(1)
      expect(count(plan, 'round', 'ridge'), name).toBeGreaterThanOrEqual(9)
      expect(count(plan, 'fire'), name).toBeGreaterThanOrEqual(3)
      expect(count(plan, 'drum', 'rack', 'stores'), name).toBeGreaterThanOrEqual(4)
      expect(planFor(m)).toEqual(plan)
    }
  })

  it('has nothing in anything else’s way: not one another, the poles, the soldiers or the lane they march down', () => {
    for (const { m, plan, name } of plans) {
      const { minZ, maxZ } = m.ground.field.camp
      const men = [...m.bands.values()].filter((b) => b.q.side === 'attack').flatMap((b) => b.q.members)
      expect(men.length).toBeGreaterThan(12)
      for (const p of plan) {
        const at = `${name}: ${p.kind} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`
        for (const q of plan) if (q !== p) for (const c of corners(q)) expect(reach(p, c.x, c.z), at).toBeGreaterThan(0)
        for (const s of men) expect(reach(p, s.x, s.z), at).toBeGreaterThanOrEqual(CAMP.soldier)
        expect(p.z, at).toBeLessThan(maxZ)
        if (p.kind === 'command' || p.kind === 'stakes') continue
        expect(Math.abs(p.x) - FOOT[p.kind].x, at).toBeGreaterThanOrEqual(CAMP.lane)
        for (const x of POLES.at) for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) expect(reach(p, x + u * POLES.x, minZ + POLES.back + v * POLES.z), `${at}, pole ${x}`).toBeGreaterThan(0)
      }
    }
  })

  it('makes room where others already stand', () => {
    const { field } = siegeGround('stone', 7)
    const free = campPlan({ field, seed: 7, soldiers: [], taken: [] })
    const t = free.find((p) => p.kind === 'round')!
    const less = campPlan({ field, seed: 7, soldiers: [{ x: t.x + 1, z: t.z }], taken: [] })
    expect(less.some((p) => p.x === t.x && p.z === t.z)).toBe(false)
    expect(campPlan({ field, seed: 7, soldiers: [], taken: [{ x: t.x, z: t.z, r: 2 }] }).length).toBeLessThan(free.length)
  })

  it('stops the hero at every tent and leaves the way out open', () => {
    for (const { m, plan, name } of plans) {
      const solid = campCircles(plan)
      expect(solid.length).toBeLessThan(180)
      for (const p of plan) expect(solid.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r + 0.5), `${name}: ${p.kind}`).toBe(true)
      const at = new Stage3Spawn(m)
      for (const c of solid) expect(Math.hypot(c.x - at.x, c.z - at.z) - c.r, name).toBeGreaterThan(6)
    }
  })

  it('soldiers hardly ever walk where something stands', { timeout: 60000 }, () => {
    for (const [a, d, seed, trophies, player] of [['flame', 'stone', 11, 900, null], ['gale', 'tide', 24, 1500, 'attacker'], ['stone', 'flame', 37, 400, 'defender']] as const) {
      const w = walked(a, d, seed, trophies, player)
      expect(w.looks).toBeGreaterThan(500)
      expect([...w.inside.values()].reduce((s, n) => s + n, 0) / w.looks, JSON.stringify([...w.inside])).toBeLessThan(0.01)
    }
  })
})

/** Where the player's hero begins (`Stage3.spawn`). */
class Stage3Spawn {
  x = 0
  z: number
  constructor(m: SiegeMatch) {
    this.z = m.ground.field.camp.maxZ + 6
  }
}

describe('what it is made of', () => {
  it('is sound for every army: numbers, normals, no triangle without area lit white', () => {
    const e = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (const f of FACTION_IDS) for (const kind of ['command', 'round', 'ridge', 'fire', 'rack', 'stores', 'drum', 'stakes'] as const) {
      const kit = build(kind, DYES[f], 5)
      for (const parts of [kit.canvas, kit.timber]) {
        if (!parts.length) continue
        const g = join(parts)
        const pos = g.getAttribute('position')
        const nor = g.getAttribute('normal')
        for (const a of Object.values(g.attributes)) for (const v of a.array) if (!Number.isFinite(v)) throw new Error(`${f} ${kind}: not a number`)
        let bad = 0
        for (let i = 0; i < pos.count; i++) if (Math.abs(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) - 1) > 0.02) bad++
        expect(bad, `${f} ${kind}: corners that face nowhere`).toBe(0)
        let flat = 0
        for (let i = 0; i < pos.count; i += 3) {
          e.forEach((v, k) => v.fromBufferAttribute(pos, i + k))
          if (e[1].sub(e[0]).cross(e[2].sub(e[0])).length() < 1e-9) flat++
        }
        expect(flat, `${f} ${kind}: triangles without area`).toBe(0)
        // what it takes up is what the rules think
        g.computeBoundingBox()
        const b = g.boundingBox!
        expect(Math.max(-b.min.x, b.max.x), `${f} ${kind}`).toBeLessThan(FOOT[kind].x + 0.75)
        g.dispose()
      }
    }
  })
})

describe('in a siege', () => {
  function start(m: SiegeMatch) {
    const { scene, w, camp } = world(m)
    const own = { init: vi.fn(), draw: vi.fn(), dispose: vi.fn(), circles: vi.fn(() => [{ x: 1, z: 2, r: 3 }]) }
    for (const k of ['init', 'draw', 'dispose', 'circles'] as const) vi.spyOn(Stage3.prototype, k).mockImplementation(own[k] as never)
    const before = triangles(camp.geometry)
    const on = settle()
    const smoke = { smoke: vi.fn() }
    const s = Object.assign(Object.create(Stage3.prototype) as Stage3, { match: m, world: w, h: { scene, heightAt: () => 0, smoke } })
    s.init()
    return { scene, camp, before, own, on, s, smoke }
  }

  it('takes the seven cones out of the siege’s mesh and leaves the pennants', () => {
    const { camp } = world(siege())
    const before = triangles(camp.geometry)
    expect(takeCones(camp.geometry)).toBe(7)
    expect(triangles(camp.geometry)).toBe(7 * 12)
    expect(before).toBeGreaterThan(7 * 12)
    expect(takeCones(camp.geometry)).toBe(0)
  })

  it('pitches the camp with the siege’s world, is solid, smokes, and goes with the siege', () => {
    const warn = vi.spyOn(console, 'warn')
    const { scene, camp, before, own, on, s, smoke } = start(siege())
    expect(warn).not.toHaveBeenCalled()
    expect(own.init).toHaveBeenCalledOnce()
    expect(triangles(camp.geometry)).toBeLessThan(before)
    const group = scene.children.find((o) => o.name === 'siege-war-camp')!
    const meshes = group.children as THREE.Mesh[]
    expect(meshes.map((o) => o.name)).toEqual(['camp-canvas', 'camp-timber', 'camp-fires'])
    expect(meshes.reduce((n, o) => n + triangles(o.geometry), 0)).toBeLessThan(45000)
    expect(s.circles()).toHaveLength(1 + on.of(s)!.solid.length)
    const eye = new THREE.PerspectiveCamera()
    eye.position.set(0, 3, -140)
    for (let i = 0; i < 120; i++) s.draw(1 / 60, eye, true, () => {})
    expect(own.draw).toHaveBeenCalledTimes(120)
    const near = smoke.smoke.mock.calls.length
    expect(near).toBeGreaterThan(8)
    expect(near).toBeLessThan(20)
    eye.position.set(0, 3, 20)
    for (let i = 0; i < 120; i++) s.draw(1 / 60, eye, true, () => {})
    expect(smoke.smoke, 'nobody sees it from inside the base').toHaveBeenCalledTimes(near)
    s.dispose()
    expect(own.dispose).toHaveBeenCalledOnce()
    expect(scene.children).not.toContain(group)
    expect(on.of(s)).toBeUndefined()
    on.undo()
    expect(Stage3.prototype.init).toBe(vi.mocked(Stage3.prototype.init))
  })

  it('leaves the old camp when the siege is not as it was', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const on = settle()
    const init = Stage3.prototype.init
    on.undo()
    const spy = vi.spyOn(Stage3.prototype, 'init').mockImplementation(() => {})
    const again = settle()
    const s = Object.create(Stage3.prototype) as Stage3
    s.init()
    expect(warn).toHaveBeenCalledOnce()
    expect(again.of(s)).toBeUndefined()
    again.undo()
    expect(Stage3.prototype.init).toBe(spy)
    expect(init).not.toBe(spy)
  })

  it('leaves next to no garbage behind in a frame', () => {
    const { on, s } = start(siege())
    const looks = on.of(s)!.looks
    const eye = new THREE.Vector3(0, 3, -140)
    const smoke = { smoke: () => {} }
    const run = (n: number): void => { for (let i = 0; i < n; i++) looks.update(1 / 60, eye, smoke) }
    run(5000)
    let best = Infinity
    for (let k = 0; k < 6; k++) {
      const a = process.memoryUsage().heapUsed
      run(5000)
      const d = process.memoryUsage().heapUsed - a
      if (d >= 0) best = Math.min(best, d / 5000)
    }
    expect(best).toBeLessThan(200)
    on.undo()
  })
})

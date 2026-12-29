// The besieged wall that runs on to the hills (src/features/siege-long-wall): it meets the base's own without a gap, leaves the
// fight alone, wears stones of one size, and is put away again. How it looks is for the built game: its lab/check.cjs.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { FACE, WINGS, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { LongWall, TILE, TONE, evenStones } from '../src/features/siege-long-wall/looks.ts'
import { LONG, MIDDLE, drumOf, inTheWay, longCircles, ownDrums, stretches } from '../src/features/siege-long-wall/plan.ts'
import { clearWay, settle } from '../src/features/siege-long-wall/register.ts'

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })
const siege = (o: Partial<SiegeMatch['o']> = {}): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 }, ...o,
})
const at = (g: THREE.BufferGeometry, name: string) => g.getAttribute(name) as THREE.BufferAttribute

/** What siege-world.ts makes of the walls and the towers, without a page. */
type World = { root: THREE.Group; stoneMat: THREE.Material; buildWalls(t: object): void; buildTowers(t: object): void }
function world(m: SiegeMatch): World {
  // (no page, no pictures)
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  const w = Object.create(SiegeWorld.prototype) as World
  Object.assign(w, { root: new THREE.Group(), own: [], front: new Map(), match: m, d: { heightAt: () => 0 } })
  const t = { ...TONE.stone, wood: 0x554433, roof: 0, plaster: 0, cloth: 0, glow: 0 }
  w.buildWalls(t)
  w.buildTowers(t)
  return w
}
afterEach(() => vi.restoreAllMocks())

describe('where it goes', () => {
  it('goes on where the base\'s own wall stopped, without a gap, into the bank round the field', () => {
    expect(LONG.from).toBe(WINGS[0].maxX)
    expect(-LONG.from).toBe(WINGS[1].minX)
    let to: number = LONG.from
    const all = [...stretches(), ...LONG.towers.map((x, i) => ({ from: x - drumOf(i).top, to: x + drumOf(i).top }))].sort((a, b) => a.from - b.from)
    for (const s of all) {
      expect(s.from).toBeLessThanOrEqual(to)
      to = Math.max(to, s.to)
    }
    expect(to).toBeGreaterThan(176)
    expect(to).toBeLessThan(188)
  })

  it('stands in nobody\'s way: not on a road, and no soldier of a whole siege comes near', () => {
    const solid = longCircles()
    for (const f of FACTION_IDS) {
      const g = siegeGround(f, 5).field
      for (const lane of Object.values(g.lanes)) for (const p of lane.line) for (const c of solid) expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeGreaterThan(c.r + lane.halfWidth)
    }
    for (const player of ['attacker', 'defender'] as const) {
      const m = siege({ player })
      m.begin()
      if (player === 'attacker') m.command({ command: 'attack-wall' })
      let near = Infinity
      for (let t = 0; t < 150 && m.phase !== 'ended'; t += 1 / 15) {
        m.step(1 / 15)
        m.events.length = 0
        for (const f of m.figures()) for (const c of solid) near = Math.min(near, Math.hypot(f.x - c.x, f.z - c.z) - c.r)
      }
      expect(near).toBeGreaterThan(1)
    }
  })
})

describe('the look', () => {
  it('has the colours of the siege\'s own walls', () => {
    const text = readFileSync('src/bases/integration/stage3/siege-world.ts', 'utf8')
    for (const f of FACTION_IDS) {
      const [, wall, cap] = new RegExp(`${f}: \\{ wall: (0x\\w+), cap: (0x\\w+)`).exec(text)!
      expect(TONE[f]).toEqual({ wall: Number(wall), cap: Number(cap) })
    }
  })

  it('is two meshes, light, with a facing at every corner', () => {
    const w = new LongWall('tide', new THREE.MeshStandardMaterial())
    expect(w.group.children.length).toBe(2)
    for (const o of w.group.children) {
      const g = (o as THREE.Mesh).geometry
      const p = at(g, 'position')
      const n = at(g, 'normal')
      expect(p.count / 3).toBeLessThan(6000)
      for (let i = 0; i < p.count; i++) {
        // (one that faces nowhere, lit, turns the whole picture black)
        if (!(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)) && n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2 > 0.5)) throw new Error(`corner ${i} faces nowhere`)
      }
    }
    w.dispose()
  })

  it('gives the siege\'s round towers stones as high as the wall\'s, and touches nothing else', () => {
    const m = siege()
    const w = world(m)
    const drums = ownDrums(m.ground.field.turrets)
    const seen = new Set<number>()
    for (const o of w.root.children) {
      if (!(o instanceof THREE.Mesh) || o.material !== w.stoneMat) continue
      const g = o.geometry as THREE.BufferGeometry
      const was = Float32Array.from(at(g, 'uv').array)
      const done = evenStones(g, drums)
      const [p, n, uv] = [at(g, 'position'), at(g, 'normal'), at(g, 'uv')]
      let moved = 0
      for (let i = 0; i < p.count; i += 3) {
        const same = [0, 1, 2].every((k) => uv.getX(i + k) === was[(i + k) * 2] && uv.getY(i + k) === was[(i + k) * 2 + 1])
        if (same) continue
        moved += 3
        const k = drums.findIndex((d) => Math.hypot(p.getX(i) - d.x, p.getZ(i) - d.z) < 3.4)
        expect(k).toBeGreaterThanOrEqual(0)
        seen.add(k)
        expect(Math.abs(n.getY(i))).toBeLessThan(0.5)
        // metres a repeat, up and down
        const high = Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2)) - Math.min(p.getY(i), p.getY(i + 1), p.getY(i + 2))
        const v = Math.max(uv.getY(i), uv.getY(i + 1), uv.getY(i + 2)) - Math.min(uv.getY(i), uv.getY(i + 1), uv.getY(i + 2))
        expect(high / v).toBeCloseTo(TILE, 1)
      }
      expect(moved).toBeLessThanOrEqual(done)
    }
    expect(seen.size).toBe(drums.length)
  })
})

describe('coming and going', () => {
  it('takes trees out of its way and lets them grow again', () => {
    const scene = new THREE.Scene()
    const trees = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3)
    trees.userData.onTerrain = true
    for (const [i, [x, z]] of [[-79, -41], [-79, -60], [30, -41]].entries()) trees.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.25, z))
    scene.add(trees)
    const was = [...trees.instanceMatrix.array]
    const back = clearWay(scene)
    expect([0, 1, 2].map((i) => trees.instanceMatrix.array[i * 16 + 13] < -10)).toEqual([true, false, false])
    back()
    expect([...trees.instanceMatrix.array]).toEqual(was)
    expect(inTheWay(LONG.towers[1], MIDDLE - drumOf(1).foot - 1)).toBe(true)
    expect(inTheWay(20, FACE)).toBe(false)
  })

  it('stands and is solid from init to dispose, and gives Stage3 back', () => {
    const P = Stage3.prototype as unknown as Record<'init' | 'circles' | 'dispose', () => unknown>
    const own = { init: P.init, circles: P.circles, dispose: P.dispose }
    const m = siege()
    const scene = new THREE.Scene()
    P.init = function (this: Record<string, unknown>) { this.world = world(m) } as () => unknown
    P.circles = () => [{ x: 0, z: 0, r: 1 }]
    P.dispose = () => undefined
    const bare = { ...{ init: P.init, circles: P.circles, dispose: P.dispose } }
    try {
      const made = settle()
      const s = Object.create(Stage3.prototype) as Stage3
      Object.assign(s, { h: { scene }, match: m })
      expect(s.circles().length).toBe(1)
      s.init()
      expect(scene.getObjectByName('siege-long-wall')).toBe(made.of(s)!.group)
      expect(s.circles().length).toBe(1 + longCircles().length)
      s.dispose()
      expect(scene.children.length).toBe(0)
      expect(s.circles().length).toBe(1)
      s.init()
      made.undo()
      expect(scene.children.length).toBe(0)
      expect({ init: P.init, circles: P.circles, dispose: P.dispose }).toEqual(bare)
    } finally {
      Object.assign(P, own)
    }
  })
})

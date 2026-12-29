// The marks on a base siege's gate (src/features/siege-gate-marks): they lie on what the siege really builds, go up with the
// doors, are handed back when the gate falls, and what of the siege's private parts the feature reads is still there.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { BreachVisuals } from '../src/bases/siege/breach-visuals/index.ts'
import { CLING as THEIRS } from '../src/bases/siege/breach-visuals/debris.ts'
import { LAYOUT } from '../src/bases/layout/layout.ts'
import { openSiegeMatchVisuals } from '../src/features/siege-wall-damage/visuals.ts'
import { CLING, GateMarks, breachesOf, clearDecals } from '../src/features/siege-gate-marks/marks.ts'
import { GATE, MARKS, iceLeft, piecesOf } from '../src/features/siege-gate-marks/rules.ts'
import plugin, { settle } from '../src/features/siege-gate-marks/register.ts'

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })
const siege = (): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'tide', defender: 'gale', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'defender', trophies: { attack: 700, defend: 700 },
})
const DT = 1 / 30

/** A real siege's walls and breach looks, without a page: pictures are not loaded, and nothing is drawn. */
function world(m: SiegeMatch) {
  const scene = new THREE.Scene()
  const w = Object.create(SiegeWorld.prototype) as Record<string, unknown> & { root: THREE.Group; doorMesh: THREE.Mesh; breaches: BreachVisuals; doors: number }
  Object.assign(w, { root: new THREE.Group(), flags: [], own: [], front: new Map(), match: m, d: { heightAt: () => 0, surfaceAt: () => 0 }, doors: 0 })
  scene.add(w.root)
  ;(w.buildWalls as (t: object) => void)({ wall: 0x888888, cap: 0x666666, roof: 0x444444, wood: 0x554433, plaster: 0xcccccc, cloth: 0x338833, glow: 0xffffff })
  w.breaches = new BreachVisuals(scene, { height: LAYOUT.wallHeight })
  w.breaches.begin(m.walls.parts)
  return { scene, w }
}
/** As `SiegeWorld.update` draws the doors up. */
function lift(door: THREE.Object3D, k: number): void {
  door.scale.y = 1 - k * 0.8
  door.position.y = k * 0.8 * (LAYOUT.wallHeight - 1.7)
}
type Inner = { strikeWall(id: string, damage: number, element: string): number }
const gateOf = (m: SiegeMatch) => m.walls.parts.find((p) => p.kind === 'gate')!
function batter(m: SiegeMatch, b: BreachVisuals, element: 'tide' | 'flame' | 'stone', left = 0.5): void {
  const g = gateOf(m)
  m.onWall = (id, el) => b.hit(id, el)
  while (g.hp > g.maxHp * left) (m as unknown as Inner).strikeWall(g.id, g.maxHp * 0.05, element)
  b.apply(m.events.filter((h) => h.from === 'walls').map((h) => h.e) as never)
  m.events.length = 0
}
const cutOf = (g: GateMarks, i: number) => new THREE.Vector4().fromBufferAttribute(g.mesh.geometry.getAttribute('iCut') as THREE.BufferAttribute, i)

beforeEach(() => void vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture()))
afterEach(() => void vi.restoreAllMocks())

describe('where the marks lie', () => {
  it('is on the boards, the bands and the span the siege builds', () => {
    const m = siege()
    const { w } = world(m)
    const g = gateOf(m)
    const mid = (g.box.minZ + g.box.maxZ) / 2
    const pieces = piecesOf(LAYOUT.wallHeight, g.box.maxZ - g.box.minZ)
    const boxOf = (o: THREE.Object3D): THREE.Box3 => new THREE.Box3().setFromBufferAttribute((o as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute)
    const doors = boxOf(w.doorMesh)
    const hung = pieces.filter((p) => p.hung)
    expect(Math.min(...hung.map((p) => p.from))).toBeCloseTo(doors.min.y, 5)
    expect(Math.max(...hung.map((p) => p.to))).toBeCloseTo(doors.max.y, 5)
    // (toward the road is -z)
    expect(mid - Math.max(...hung.map((p) => p.out + p.deep))).toBeCloseTo(doors.min.z, 5)
    expect(mid - Math.min(...hung.map((p) => p.out - p.deep))).toBeCloseTo(doors.max.z, 5)
    // every corner of the doors is one of a piece's
    const at = w.doorMesh.geometry.getAttribute('position')
    for (let i = 0; i < at.count; i++) {
      const out = mid - at.getZ(i)
      expect(hung.some((p) => Math.abs(Math.abs(out - p.out) - p.deep) < 1e-4 && (Math.abs(at.getY(i) - p.from) < 1e-4 || Math.abs(at.getY(i) - p.to) < 1e-4)), `${at.getY(i)} ${out}`).toBe(true)
    }
    const span = pieces.find((p) => !p.hung)!
    const stone = boxOf(w.doorMesh.parent!.children.find((o) => o !== w.doorMesh)!)
    expect(span.from).toBeCloseTo(stone.min.y, 5)
    expect(span.to).toBeLessThan(stone.max.y)
    expect(mid - span.deep).toBeCloseTo(stone.min.z, 5)
  })

  it('goes up with the doors, and the span keeps its own', () => {
    const m = siege()
    const { w } = world(m)
    const marks = new GateMarks(breachesOf(w.breaches), w.doorMesh)
    batter(m, w.breaches, 'stone')
    const bottom = (k: number, i: number): number => {
      lift(w.doorMesh, k)
      w.breaches.update(DT)
      marks.follow()
      const c = cutOf(marks, i)
      return c.x * c.z + c.w
    }
    marks.pieces.forEach((p, i) => {
      expect(bottom(0, i)).toBeCloseTo(p.from, 5)
      const door = p.from * w.doorMesh.scale.y + w.doorMesh.position.y
      expect(door).toBeCloseTo(p.from, 5)
      expect(bottom(1, i)).toBeCloseTo(p.hung ? p.from * 0.2 + 0.8 * (LAYOUT.wallHeight - 1.7) : p.from, 5)
    })
    // with the doors up a hero (1.9 m) goes under all of it
    for (let i = 0; i < marks.pieces.length; i++) expect(bottom(1, i)).toBeGreaterThan(4)
  })

  it("leaves out the breach looks' own block, and only the gate's", () => {
    const m = siege()
    const { w } = world(m)
    const b = breachesOf(w.breaches)
    const marks = new GateMarks(b, w.doorMesh)
    batter(m, w.breaches, 'stone')
    const wall = m.walls.parts.find((p) => p.kind === 'wall')!
    wall.hp *= 0.5
    for (let i = 0; i < 20; i++) w.breaches.update(DT)
    marks.follow()
    const at = (id: string) => b.skin.look.getX(b.looks.find((l) => l.part.id === id)!.index)
    expect(at(gateOf(m).id)).toBe(0)
    expect(at(wall.id)).toBeGreaterThan(0.3)
    expect((marks.mesh.geometry.getAttribute('iLook') as THREE.BufferAttribute).getX(0)).toBeGreaterThan(0.3)
  })
})

describe('ice', () => {
  it('stands before the doors, breaks off as they go up and grows again as they shut', () => {
    const m = siege()
    const { w } = world(m)
    const b = breachesOf(w.breaches)
    const marks = new GateMarks(b, w.doorMesh)
    batter(m, w.breaches, 'tide')
    expect(gateOf(m).state).toBe('frozen')
    const turn = (n: number, k: number): void => {
      lift(w.doorMesh, k)
      for (let i = 0; i < n; i++) {
        w.breaches.update(DT)
        marks.follow()
      }
    }
    turn(60, 0)
    const { pool } = b.ice
    const mine = [...Array(pool.used).keys()].filter((i) => pool.mode[i] === CLING && pool.part[i] === b.looks.find((l) => l.part.kind === 'gate')!.index)
    expect(mine.length).toBeGreaterThan(5)
    const z = (gateOf(m).box.minZ + gateOf(m).box.maxZ) / 2
    for (const i of mine) {
      expect(z - pool.at[i * 3 + 2]).toBeGreaterThan(GATE.boards.out)
      expect(z - pool.at[i * 3 + 2]).toBeLessThan(1.6)
      expect(pool.scale[i]).toBeGreaterThan(0.5)
    }
    // another blow of frost does not push them a second time
    const was = mine.map((i) => pool.at[i * 3 + 2])
    b.grow(b.looks.find((l) => l.part.kind === 'gate')!)
    expect(mine.map((i) => pool.at[i * 3 + 2])).toEqual(was)
    const size = new THREE.Matrix4()
    const ice = w.breaches.group.children.find((o) => o.name === 'breach-ice') as THREE.InstancedMesh
    turn(1, 1)
    for (const i of mine) {
      expect(pool.scale[i]).toBe(0)
      ice.getMatrixAt(i, size)
      expect(size.getMaxScaleOnAxis(), 'and drawn so in the same frame').toBe(0)
    }
    turn(1, 0)
    for (const i of mine) expect(pool.scale[i]).toBeGreaterThan(0.5)
  })

  it('is gone before the doors are half up', () => {
    expect(CLING).toBe(THEIRS)
    expect(iceLeft(0)).toBe(1)
    expect(iceLeft(MARKS.iceGone)).toBe(0)
    expect(iceLeft(1)).toBe(0)
  })
})

describe('the rest of the siege', () => {
  it('has the gate back when it falls', () => {
    const m = siege()
    const { w } = world(m)
    const b = breachesOf(w.breaches)
    const marks = new GateMarks(b, w.doorMesh)
    batter(m, w.breaches, 'flame', 0)
    w.breaches.update(DT)
    marks.follow()
    expect(b.looks.find((l) => l.part.kind === 'gate')!.fell).toBeGreaterThanOrEqual(0)
    expect((marks.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(0)
    expect(w.breaches.info().pieces).toBeGreaterThan(5)
  })

  it("loses only the gate's flat cracks of siege-wall-damage", () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
    const m = siege()
    const { scene } = world(m)
    const other = openSiegeMatchVisuals(m, scene)
    for (const p of m.walls.parts) p.hp = p.maxHp * 0.3
    for (let i = 0; i < 30; i++) other.update(DT)
    const mesh = other.group.children[0] as THREE.InstancedMesh
    const sizes = (): number[] => {
      const M = new THREE.Matrix4()
      return Array.from({ length: mesh.count }, (_, i) => (mesh.getMatrixAt(i, M), M.getMaxScaleOnAxis()))
    }
    expect(other.group.name).toBe('siege-wall-damage')
    expect(sizes().every((s) => s > 0.5)).toBe(true)
    const n = clearDecals(mesh, gateOf(m).box)
    expect(n).toBe(2)
    expect(sizes().filter((s) => s === 0)).toHaveLength(2)
    expect(mesh.count).toBe(m.walls.parts.length * 2)
    vi.unstubAllGlobals()
  })

  it('leaves the classes as they were, and says so once when it cannot join', () => {
    const { init, draw, dispose } = Stage3.prototype
    const off = plugin.mount!({} as never) as () => void
    expect(Stage3.prototype.draw).not.toBe(draw)
    off()
    expect([Stage3.prototype.init, Stage3.prototype.draw, Stage3.prototype.dispose]).toEqual([init, draw, dispose])

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const proto = Stage3.prototype as unknown as Record<string, unknown>
    proto.init = () => {}
    const on = settle()
    const m = siege()
    const { scene, w } = world(m)
    const s = { h: { scene }, world: w, match: m }
    Stage3.prototype.init.call(s as never)
    expect(on.of(s)).toBeInstanceOf(GateMarks)
    expect(w.breaches.group.children.some((o) => o.name === 'siege-gate-marks')).toBe(true)
    const mat = breachesOf(w.breaches).skin.mat
    mat.vertexShader = 'something else'
    Stage3.prototype.init.call({ ...s } as never)
    expect(warn).toHaveBeenCalledTimes(1)
    on.undo()
    expect(w.breaches.group.children.some((o) => o.name === 'siege-gate-marks')).toBe(false)
    expect(Object.hasOwn(w.breaches, 'burn')).toBe(false)
    proto.init = init
  })
})

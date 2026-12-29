// The siege gate's timber and iron (src/features/siege-gate-timber): that they fill the place of the blocks they stand for, move,
// break and go with them, and what of the siege's and the portcullis's private parts the feature reads.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { surfaceMaterial } from '../src/bases/city-details/modular-buildings/surfaces.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { PortcullisLooks, leafShape } from '../src/features/ov83-gatehouse-portcullis/looks.ts'
import { IRON } from '../src/features/ov83-gatehouse-portcullis/rules.ts'
import { over, type Looks, type World } from '../src/features/siege-gate-timber/dress.ts'
import plugin, { settle } from '../src/features/siege-gate-timber/register.ts'
import { BEAM, LINK, linksOn } from '../src/features/siege-gate-timber/rules.ts'
import { doors, forge, gantry, link, winch } from '../src/features/siege-gate-timber/shapes.ts'
import { takeOut } from '../src/features/siege-woven-banners/planks.ts'

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })
const siege = (): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 },
})
const TONE = { wall: 0x888888, cap: 0x666666, roof: 0x444444, wood: 0x554433, plaster: 0xcccccc, cloth: 0x338833, glow: 0xffffff }
const P = PortcullisLooks.prototype as unknown as Looks
const W = SiegeWorld.prototype as unknown as World
const kept = { place: P.place, update: P.update, dispose: P.dispose, buildWalls: W.buildWalls, end: W.dispose }

/** A siege's wall without a page. */
function world(tier = 'medium') {
  const w = Object.create(SiegeWorld.prototype) as World & { root: THREE.Group; front: Map<string, THREE.Object3D> }
  Object.assign(w, { root: new THREE.Group(), own: [], front: new Map(), match: siege(), d: { heightAt: () => 0, surfaceAt: () => 0, tier } })
  return w
}
type Iron = { phase: string; down: number; v: number; hp: number; max: number; calm: number }
function hung(down = 0) {
  const iron: Iron = { phase: 'down', down, v: 0, hp: 1, max: 1, calm: 9 }
  const of = { iron, fallen: false, pikes: [], pikesN: 0 }
  const looks = new PortcullisLooks(of as never, 'stone', () => 0.2)
  return { of, looks, l: looks as unknown as Looks, links: () => looks.group.getObjectByName('gate-timber-links') as THREE.InstancedMesh }
}
const boxOf = (...g: THREE.BufferGeometry[]): THREE.Box3 => g.reduce((b, q) => (q.computeBoundingBox(), b.union(q.boundingBox!)), new THREE.Box3())
const near = (a: THREE.Box3, b: THREE.Box3, by: number): void => {
  for (const e of ['min', 'max'] as const) for (const c of ['x', 'y', 'z'] as const) expect(Math.abs(a[e][c] - b[e][c]), `${e}.${c}: ${a[e][c]} for ${b[e][c]}`).toBeLessThan(by)
}
// (there is no page to load pictures on)
beforeEach(() => void vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture()))
const undo: (() => void)[] = []
afterEach(() => {
  undo.splice(0).forEach((f) => f())
  vi.restoreAllMocks()
})

describe('the shapes', () => {
  const was = new THREE.Box3(new THREE.Vector3(-5, -0.2, -42.36), new THREE.Vector3(5, 5.3, -41.68))

  it('are sound, for every side and coarser ones: numbers, surfaces, no corner without a facing', () => {
    for (const f of FACTION_IDS) for (const level of [0, 1]) for (const m of [gantry(f, level), winch(f, level), doors(f, was, level)]) for (const g of [m.wood, m.metal]) {
      for (const k of ['position', 'normal', 'color', 'uv']) expect([...g.getAttribute(k).array].every(Number.isFinite), k).toBe(true)
      const n = g.getAttribute('normal')
      let flat = 0
      for (let i = 0; i < n.count; i++) if (Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < 0.9) flat++
      expect(flat).toBe(0)
    }
  })

  it('stay within what a phone can draw', () => {
    const count = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.getAttribute('position').count) / 3
    const all = (level: number): number => [gantry('stone', level), winch('stone', level), doors('stone', was, level)].reduce((n, m) => n + count(m.wood) + count(m.metal), 0)
    expect(all(0)).toBeLessThan(9500)
    expect(all(1)).toBeLessThan(all(0) * 0.6)
    expect(count(link('stone')) * LINK.most).toBeLessThan(8500)
  })

  it('fill the place of the blocks', () => {
    const p = hung()
    near(boxOf(...Object.values(gantry('stone'))), boxOf(p.l.frame.geometry), 0.2)
    near(boxOf(...Object.values(winch('stone'))), boxOf(p.l.wheel.geometry), 0.15)
    near(boxOf(...Object.values(doors('stone', was))), was, 0.03)
    p.looks.dispose()
  })

  it('leave every corner of a beaten leaf where it was', () => {
    for (const stage of [0, 1, 2, 3] as const) {
      const old = leafShape(stage)
      const g = forge(old, 'tide')
      expect([...g.getAttribute('position').array]).toEqual([...old.getAttribute('position').array])
      expect([...g.getAttribute('uv').array, ...g.getAttribute('color').array].every(Number.isFinite)).toBe(true)
    }
  })

  it('keep the flags\' boards, which another feature hangs cloth in the place of', () => {
    const sizes = [[0.66, 1.5, 0.05], [0.66, 0.16, 0.06]] as const
    const p = hung()
    for (const f of FACTION_IDS) {
      const mine = takeOut(gantry(f).wood, sizes)
      expect(mine).toHaveLength(4)
      const theirs = takeOut(p.l.frame.geometry.clone(), sizes)
      mine.forEach((b, i) => expect(Object.values(b).every((v, k) => Math.abs(v - Object.values(theirs[i])[k]) < 0.01)).toBe(true))
      expect(takeOut(gantry(f, 0, false).wood, sizes)).toHaveLength(0)
    }
    p.looks.dispose()
  })
})

describe('the portcullis', () => {
  it('is dressed as it is made, in the shared surfaces, and its chains reach from the leaf to the beam', () => {
    undo.push(over(P, () => ['stone', 0]))
    for (const down of [0, 0.5, 1]) {
      const p = hung(down)
      expect(p.l.frame.material).toBe(surfaceMaterial('wood'))
      expect(p.l.leaf.material).toBe(surfaceMaterial('metal'))
      expect(p.l.chains.count).toBe(0)
      const long = BEAM + 0.3 - ((1 - down) * IRON.lift + IRON.tall - 0.1)
      expect(p.links().count).toBe(4 * linksOn(long))
      expect(p.links().count).toBeLessThanOrEqual(LINK.most)
      p.looks.dispose()
    }
  })

  it('that already hangs is dressed with its next frame, cloth on it or not', () => {
    const p = hung()
    const cloth = new THREE.Object3D()
    cloth.name = 'siege-woven-gate'
    p.l.frame.add(cloth)
    undo.push(over(P, () => ['stone', 0]))
    p.looks.update(1 / 60)
    expect(p.links()).toBeTruthy()
    expect(cloth.parent).toBe(p.l.frame)
    expect(takeOut(p.l.frame.geometry, [[0.66, 1.5, 0.05]])).toHaveLength(0)
    p.looks.dispose()
  })

  it('moves, wears and falls as before', () => {
    undo.push(over(P, () => ['stone', 0]))
    const p = hung()
    const up = p.links().count
    p.of.iron.down = 1
    p.looks.update(1 / 60)
    expect(p.links().count).toBeGreaterThan(up)
    const whole = p.l.leaf.geometry
    p.of.iron.hp = 0.5
    p.looks.update(1 / 60)
    expect(p.l.leaf.geometry).not.toBe(whole)
    expect(p.l.leaf.geometry.getAttribute('uv')).toBeTruthy()
    p.of.fallen = true
    p.looks.update(1 / 60)
    expect([p.l.frame.visible, p.l.wheel.visible, p.links().visible]).toEqual([false, false, false])
    p.looks.dispose()
  })

  it('lets go of its own shapes at the end, never of the shared surfaces', () => {
    const end = over(P, () => ['stone', 0])
    const p = hung()
    const gone = new Set<object>()
    const all: THREE.BufferGeometry[] = []
    p.looks.group.traverse((o) => { if (o instanceof THREE.Mesh) all.push(o.geometry) })
    for (const g of all) g.addEventListener('dispose', () => gone.add(g))
    const shared = vi.fn()
    for (const m of ['wood', 'metal'] as const) surfaceMaterial(m).addEventListener('dispose', shared)
    // (switched off in the middle of a siege, what hangs there still works and is still let go of)
    end()
    p.of.iron.down = 1
    p.looks.update(1 / 60)
    expect(p.links().count).toBeGreaterThan(60)
    p.looks.dispose()
    expect(gone.size).toBe(new Set(all).size)
    expect(shared).not.toHaveBeenCalled()
    expect([P.place, P.update, P.dispose]).toEqual([kept.place, kept.update, kept.dispose])
  })

  it('leaves next to nothing behind while it moves', () => {
    undo.push(over(P, () => ['stone', 0]))
    const p = hung()
    const step = (n: number): void => {
      for (let i = 0; i < n; i++) {
        p.of.iron.down = (i % 100) / 100
        p.looks.update(1 / 60)
      }
    }
    step(3000)
    let best = Infinity
    for (let k = 0; k < 5; k++) {
      const from = process.memoryUsage().heapUsed
      step(1000)
      const used = (process.memoryUsage().heapUsed - from) / 1000
      if (used >= 0) best = Math.min(best, used)
    }
    expect(best).toBeLessThan(600)
    p.looks.dispose()
  })
})

describe('in a siege', () => {
  const load = () => Promise.resolve({ PortcullisLooks })

  it('the doors are planks and iron on the siege\'s own mesh, and go back', async () => {
    const s = settle(load)
    const w = world()
    w.buildWalls(TONE)
    const door = w.doorMesh!
    expect(door).toBeInstanceOf(THREE.Mesh)
    expect(door.material).toBe(surfaceMaterial('wood'))
    expect(door.children.map((c) => c.name)).toEqual(['gate-timber-doors'])
    expect(w.front.get('war-gate')!.children).toContain(door)
    await Promise.resolve()
    await Promise.resolve()
    expect(P.place).not.toBe(kept.place)
    s.undo()
    expect(door.children).toHaveLength(0)
    expect(door.material).not.toBe(surfaceMaterial('wood'))
    expect([P.place, W.buildWalls, W.dispose]).toEqual([kept.place, kept.buildWalls, kept.end])
  })

  it('a portcullis that cannot be had costs the siege nothing, and is asked for again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const bad = vi.fn(() => Promise.reject(new Error('offline')))
    const s = settle(bad)
    undo.push(s.undo)
    await new Promise((r) => setTimeout(r, 0))
    const low = world('low')
    low.buildWalls(TONE)
    await new Promise((r) => setTimeout(r, 0))
    expect(bad).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledTimes(2)
    expect(s.doors(low)).toBeTruthy()
  })

  it('has the portcullis dressed before a siege can hang one: its shaders are made behind the loading screen', async () => {
    const s = settle(load)
    undo.push(s.undo)
    await new Promise((r) => setTimeout(r, 0))
    const p = hung()
    expect(p.links()).toBeTruthy()
    p.looks.dispose()
  })

  it('is a plugin that puts nothing on the page', () => {
    expect(plugin.id).toBe('siege-gate-timber')
    expect(plugin.update).toBeUndefined()
  })
})

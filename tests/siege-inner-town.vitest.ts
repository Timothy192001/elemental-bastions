// The houses inside a besieged base (src/features/siege-inner-town): where they stand, that no soldier is ever in one, that the
// siege's rules know nothing of them, and that they go with the siege. In the built game: its lab/check.cjs.
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { createDistrict } from '../src/bases/city-details/modular-buildings/index.ts'
import { fixedCircles, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { LAYOUT } from '../src/bases/layout/index.ts'
import { CITY_NIGHT } from '../src/game/city-look.ts'
import { walked } from '../src/features/siege-inner-town/lab/walked.ts'
import { mendNormals } from '../src/features/siege-inner-town/mend.ts'
import { FOOT, YARD, besideHouses, footprint, townCircles, townPlots } from '../src/features/siege-inner-town/plots.ts'
import { settle } from '../src/features/siege-inner-town/register.ts'

const facesNowhere = (g: THREE.BufferGeometry): number => {
  const n = g.getAttribute('normal')
  let k = 0
  for (let i = 0; i < n.count; i++) if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5)) k++
  return k
}

describe('siege-inner-town', () => {
  it('stands inside the walls, clear of the base’s own buildings and of one another', () => {
    expect(YARD).toEqual({ x: LAYOUT.halfWidth, z: LAYOUT.halfDepth })
    for (const f of FACTION_IDS) for (let seed = 1; seed < 40; seed += 3) {
      const g = siegeGround(f, seed)
      const boxes = townPlots(g.layout).map(footprint)
      expect(boxes).toHaveLength(7)
      boxes.forEach((b, i) => {
        expect(b.minX).toBeGreaterThanOrEqual(-YARD.x)
        expect(b.maxX).toBeLessThanOrEqual(YARD.x)
        expect(b.maxZ).toBeLessThanOrEqual(YARD.z)
        for (const c of boxes.slice(i + 1)) expect(b.minX < c.maxX && c.minX < b.maxX && b.minZ < c.maxZ && c.minZ < b.maxZ).toBe(false)
        for (const c of fixedCircles(g)) if (Math.abs(c.x) < YARD.x && Math.abs(c.z) < YARD.z) {
          const d = Math.hypot(Math.max(b.minX - c.x, 0, c.x - b.maxX), Math.max(b.minZ - c.z, 0, c.z - b.maxZ))
          expect(d, `${f} ${seed}: house ${i} and what stands at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`).toBeGreaterThan(c.r)
        }
      })
    }
  })

  it('puts the lodge behind the Training Ground, whichever side that is on', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { layout } = siegeGround('tide', seed)
      const yard = layout.zones.find((z) => z.id === 'training-ground')!.centre.x
      expect(Math.sign(townPlots(layout).find((p) => p.prefab === 'barracks-lodge')!.x)).toBe(-Math.sign(yard))
    }
  })

  it('knows how much ground the houses take', () => {
    const plots = townPlots(siegeGround('gale', 3).layout)
    const d = createDistrict({ faction: 'gale', lots: plots })
    d.buildings.forEach((b, i) => {
      const f = FOOT[plots[i].prefab]!
      const k = plots[i].scale
      const { solids } = b.meta
      expect(Math.max(...solids.map((s) => Math.max(-s.minX, s.maxX)))).toBeCloseTo(f.x * k, 0)
      expect(Math.max(...solids.map((s) => -s.minZ))).toBeCloseTo(f.back * k, 0)
      expect(Math.max(...solids.map((s) => s.maxZ))).toBeCloseTo(f.front * k, 0)
    })
    d.dispose()
  })

  it('is solid all round: no way into a house or behind the back row', () => {
    const plots = townPlots(siegeGround('stone', 7).layout)
    const solid = townCircles(plots)
    const hero = 0.45
    const free = (x: number, z: number): boolean => Math.abs(x) < YARD.x - hero && z < YARD.z - hero && z > -30 && solid.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + hero)
    // every place that can be walked to from the plaza
    const step = 0.25
    const key = (i: number, k: number): number => i * 1000 + k
    const seen = new Set([key(0, 0)])
    const todo = [[0, 0]]
    while (todo.length) {
      const [i, k] = todo.pop()!
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = key(i + a, k + b)
        if (seen.has(n) || !free((i + a) * step, (k + b) * step)) continue
        seen.add(n)
        todo.push([i + a, k + b])
      }
    }
    for (const p of plots) expect(seen.has(key(Math.round(p.x / step), Math.round(p.z / step))), `${p.prefab} at ${p.x}`).toBe(false)
    for (const x of [-17, -25.4, -36.6, 18.4, 36.5]) expect(seen.has(key(Math.round(x / step), Math.round(38 / step))), `behind the row at ${x}`).toBe(false)
    expect(solid.length).toBeLessThan(300)
  })

  it('soldiers hardly ever walk where a house stands, and are never seen in one', { timeout: 120000 }, () => {
    for (const [a, d, seed, trophies, errand] of [['flame', 'stone', 11, 900, true], ['gale', 'tide', 24, 1500, false], ['stone', 'flame', 37, 400, true]] as const) {
      const w = walked(a, d, seed, trophies, errand)
      expect(w.looks).toBeGreaterThan(1000)
      expect(w.inside / w.looks, w.at).toBeLessThan(0.0005)
      expect(w.drawn).toBe(0)
    }
    // and whoever is chased to any place in any house is put before it, in the yard
    const boxes = townPlots(siegeGround('stone', 7).layout).map(footprint)
    for (const b of boxes) for (let x = b.minX; x <= b.maxX; x += 0.5) for (let z = b.minZ; z <= b.maxZ; z += 0.5) {
      const p = { x, z }
      expect(besideHouses(boxes, p)).toBe(true)
      expect(boxes.some((h) => p.x > h.minX && p.x < h.maxX && p.z > h.minZ && p.z < h.maxZ), `${x}, ${z} -> ${p.x}, ${p.z}`).toBe(false)
      expect(Math.abs(p.x)).toBeLessThan(YARD.x)
    }
    expect(besideHouses(boxes, { x: 0, z: 0 })).toBe(false)
  })

  it('leaves no corner that faces nowhere (one of them blackens the whole picture)', () => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 1, 1, 0, 0, 2, 2, 2, 2, 2, 2, 2, 2, 2], 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, NaN, 0, 0], 3))
    expect(mendNormals(g)).toBe(5)
    expect(facesNowhere(g)).toBe(0)
    expect([...g.getAttribute('normal').array.slice(0, 3)]).toEqual([0, 1, 0])
    expect(mendNormals(g)).toBe(0)
  })

  it('comes and goes with a siege, and leaves the siege as it found it', () => {
    const proto = Stage3.prototype as unknown as Record<string, unknown>
    const names = ['init', 'draw', 'figure', 'circles', 'dispose']
    const was = names.map((n) => proto[n])
    let drawn = 0
    const at: number[] = []
    const own = [{ x: 0, z: 0, r: 1 }]
    Object.assign(proto, { init: () => {}, draw: () => void drawn++, figure: (f: { x: number; z: number }) => void at.push(f.x, f.z), circles: () => own, dispose: () => {} })
    const bare = names.map((n) => proto[n])
    const town = settle()
    try {
      for (const f of FACTION_IDS as readonly FactionId[]) {
        const scene = new THREE.Scene()
        const s = Object.assign(Object.create(Stage3.prototype) as Stage3, {
          h: { scene, heightAt: (x: number) => x * 0.001, tier: () => 'medium' }, match: { o: { attacker: 'flame', defender: f }, ground: siegeGround(f, 5) },
        })
        s.init()
        const houses = town.of(s)!
        expect(houses.parent).toBe(scene)
        houses.traverse((o) => void (o instanceof THREE.Mesh && expect(facesNowhere(o.geometry), o.name).toBe(0)))
        // from the field they are mere shapes: two draws for each kind of house
        const camera = new THREE.PerspectiveCamera()
        camera.position.set(0, 3, -120)
        CITY_NIGHT.value = 1
        s.draw(1, camera, true, () => {})
        const lamp = (houses.children as THREE.Mesh[]).find((m) => m.name.endsWith(':glow'))!.material as THREE.MeshStandardMaterial
        const lit = lamp.emissiveIntensity
        expect(houses.drawCalls).toBeLessThanOrEqual(6)
        camera.position.set(0, 3, 10)
        CITY_NIGHT.value = 0
        s.draw(1, camera, true, () => {})
        expect(lamp.emissiveIntensity).toBeLessThan(lit)
        expect(houses.drawCalls).toBeLessThanOrEqual(36)
        expect(s.circles().length).toBeGreaterThan(own.length)
        expect(own).toHaveLength(1)
        // somebody whom the rules lead into the lodge is drawn before it, and is where he was afterwards
        const lodge = townPlots(siegeGround(f, 5).layout)[0]
        const man = { x: lodge.x, z: lodge.z, alive: true }
        ;(s as unknown as { figure(m: typeof man, dt: number): void }).figure(man, 0.016)
        expect(at.at(-1)).toBeLessThan(footprint(lodge).minZ)
        expect(man).toEqual({ x: lodge.x, z: lodge.z, alive: true })
        s.dispose()
        expect(town.of(s)).toBeUndefined()
        expect(scene.children).toHaveLength(0)
      }
      expect(drawn).toBe(8)
    } finally {
      town.undo()
    }
    names.forEach((n, i) => expect(proto[n]).toBe(bare[i]))
    names.forEach((n, i) => (proto[n] = was[i]))
  })
})

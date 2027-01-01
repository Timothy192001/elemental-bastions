import { afterEach, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { FACTION_COLORS, FACTION_IDS } from '../src/bases/core/index.ts'
import { DIRT, HANG, dressShape, frameOf, pieces, stuffOf } from '../src/features/siege-hewn-works/dress.ts'
import plugin from '../src/features/siege-hewn-works/register.ts'
import { hewn } from '../src/features/siege-hewn-works/seam.ts'
import { MEAN, SHEET, STRIP, paintSheet, sheetsWorn, type Stuff } from '../src/features/siege-hewn-works/sheet.ts'
import { WorksLooks } from '../src/features/siege-field-works/looks.ts'
import { TentLooks } from '../src/features/siege-medic-tents/looks.ts'
import { EngineLooks } from '../src/features/siege-ram-catapult/looks.ts'
import { WagonLooks } from '../src/features/siege-supply-wagons/looks.ts'

const tents = { open: true, tents: [{ x: 13, z: -169, yaw: 0.4, side: 'attacker', busy: 0 }, { x: 11, z: -23, yaw: 2, side: 'defender', busy: 0 }, { x: -11, z: -23, yaw: -1, side: 'defender', busy: 0 }] }
const work = { rows: [{ x: 4, z: -90, yaw: 0.2 }], flag: { x: 0, z: -90 } }
const all = () => [
  new EngineLooks('stone', 'flame', () => 0),
  new WorksLooks('stone', [work] as never, () => 0),
  // (each tent on ground of its own height)
  new TentLooks(tents as never, { attacker: 'flame', defender: 'stone' }, (x, z) => (z < -100 ? 1.6 : x > 0 ? 0.2 : -0.4)),
  new WagonLooks('gale', () => 0),
]
type Lit = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
const lit = (group: THREE.Object3D): Lit[] => {
  const out: Lit[] = []
  group.traverse((o) => { if ((o as Lit).isMesh && (o as Lit).material.isMeshStandardMaterial) out.push(o as Lit) })
  return out
}

let off: (() => void) | void
const on = (): void => { off = plugin.mount!({} as never) }
afterEach(() => { off?.(); off = undefined })

describe('siege-hewn-works', () => {
  it('leaves everything as it was without the feature, and again once it is gone', () => {
    const bare = all()
    for (const l of bare) for (const o of lit(l.group)) expect(o.material.map).toBeNull()
    for (const l of bare) l.dispose()
    on()
    expect(hewn.dress).not.toBeNull()
    off!()
    off = undefined
    expect(hewn.dress).toBeNull()
  })

  it('dresses every set, with the meshes and materials it had, and lets go of the sheet with the last', () => {
    const before = all()
    on()
    const now = all()
    now.forEach((l, i) => {
      const [a, b] = [lit(before[i].group), lit(l.group)]
      expect(b.length).toBe(a.length)
      expect(new Set(b.map((o) => o.material)).size).toBe(new Set(a.map((o) => o.material)).size)
      for (const o of b) {
        expect(o.material.map!.name).toBe('hewn-tint')
        expect(o.material.flatShading).toBe(false)
      }
    })
    expect(sheetsWorn()).toBe(5)
    let freed = 0
    const { map } = lit(now[0].group)[0].material
    map!.addEventListener('dispose', () => freed++)
    now.forEach((l, i) => { expect(freed, `after ${i}`).toBe(0); l.dispose() })
    expect(sheetsWorn()).toBe(0)
    expect(freed).toBe(1)
    for (const l of before) l.dispose()
  })

  it('keeps each shape whole: sound numbers, every side facing out, the same bounds but for what hangs, few triangles more', () => {
    const before = all()
    on()
    const now = all()
    let more = 0
    now.forEach((l, i) => lit(l.group).forEach((o, k) => {
      const old = lit(before[i].group)[k].geometry
      const g = o.geometry
      const P = g.getAttribute('position')
      const N = g.getAttribute('normal')
      for (const name of ['position', 'normal', 'color', 'uv']) {
        const { array, count } = g.getAttribute(name)
        expect(count).toBe(P.count)
        expect((array as Float32Array).every(Number.isFinite), `${o.name} ${name}`).toBe(true)
      }
      const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3())
      let turned = 0
      for (let t = 0; t < P.count; t += 3) {
        a.fromBufferAttribute(P, t); b.fromBufferAttribute(P, t + 1); c.fromBufferAttribute(P, t + 2)
        b.sub(a).cross(c.sub(a))
        n.fromBufferAttribute(N, t)
        expect(Math.abs(n.length() - 1)).toBeLessThan(0.02)
        if (b.lengthSq() > 1e-12 && b.normalize().dot(n) < 0.2) turned++
      }
      expect(turned, `${o.name}: sides turned in`).toBe(0)
      const [was, is] = [old, g].map((q) => new THREE.Box3().setFromBufferAttribute(q.getAttribute('position') as THREE.BufferAttribute))
      expect(was.min.distanceTo(is.min), o.name).toBeLessThan(HANG.roof)
      expect(was.max.distanceTo(is.max), o.name).toBeLessThan(HANG.roof)
      more += (P.count - (old.index?.count ?? old.getAttribute('position').count)) / 3
    }))
    expect(more).toBeLessThan(4200)
    for (const l of [...before, ...now]) l.dispose()
  })

  it('tells each stuff by the colours the builders use', () => {
    const c = new THREE.Color()
    const is = (hex: number, stuff: Stuff, ...shades: number[]): void => {
      for (const k of [1, ...shades]) {
        c.setHex(hex).multiplyScalar(k)
        expect(stuffOf(c.r, c.g, c.b), `${hex.toString(16)} x ${k}`).toBe(stuff)
      }
    }
    for (const wood of [0x5b4128, 0x33261b, 0x6b4c2e, 0x3a2b1f, 0x5f4529, 0xb08a58]) is(wood, 'wood', 0.65, 1.3)
    for (const iron of [0x4b4f55, 0x53575c]) is(iron, 'iron', 0.7, 1.3)
    is(0x9a835a, 'rope', 0.9, 1.15)
    for (const canvas of [0xe2d8bd, 0xd8caa8, 0xf1ecdd]) is(canvas, 'cloth', 0.75)
    for (const f of FACTION_IDS) is(FACTION_COLORS[f].main, 'cloth', 0.55, 0.9)
  })

  it('lays the grain along a beam however it leans, and keeps every piece within its strip', () => {
    const g = new THREE.BoxGeometry(0.2, 4, 0.2).rotateX(0.7).rotateZ(0.4).toNonIndexed()
    g.deleteAttribute('uv')
    const wood = new THREE.Color(0x5b4128)
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 36 }, () => wood.toArray()).flat(), 3))
    const p = Array.from({ length: 36 }, (_, i) => new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), i))
    const f = frameOf(p)
    expect(f.box).toBe(true)
    expect(f.size[0]).toBeCloseTo(4, 4)
    dressShape(g, false)
    const uv = g.getAttribute('uv')
    const us = Array.from({ length: 36 }, (_, i) => uv.getX(i))
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo((4 * STRIP.wood.perMetre) / SHEET, 2)
    for (let i = 0; i < 36; i++) {
      expect(uv.getY(i)).toBeGreaterThan(0)
      expect(uv.getY(i)).toBeLessThan(STRIP.wood.rows / SHEET)
    }
    g.dispose()
  })

  it('finds the pieces of a merged shape', () => {
    const at = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0]
    const { of, count } = pieces(at, [0, 1, 2, 3, 4, 5, 6, 7, 8])
    expect(count).toBe(2)
    expect(of[0]).toBe(of[1])
    expect(of[2]).not.toBe(of[0])
  })

  it('puts dirt at the foot of each tent, on whatever ground it stands, and none on its roof', () => {
    on()
    const l = all()[2]
    const g = lit(l.group)[1].geometry // two tents, 0.6 m apart in height
    const P = g.getAttribute('position')
    const C = g.getAttribute('color')
    for (const [x, ground] of [[11, 0.2], [-11, -0.4]]) {
      let [low, lows, high, highs] = [0, 0, 0, 0]
      for (let i = 0; i < P.count; i++) {
        if (Math.abs(P.getX(i) - x) > 3) continue
        const y = P.getY(i) - ground
        const [r, gg, b] = [C.getX(i), C.getY(i), C.getZ(i)]
        // canvas only: the corners of walls near the ground, and of the roof
        if (y > 1.7 && y < 2.4 && Math.min(r, gg, b) > 0.35) { high += r; highs++ }
        if (y < 0.06 && Math.min(r, gg, b) > 0.15) { low += r; lows++ }
      }
      expect(lows).toBeGreaterThan(20)
      expect(low / lows).toBeLessThan((high / highs) * (1 - DIRT.most * 0.5))
    }
    l.dispose()
  })

  it('paints strips of one mean that go round without a seam', () => {
    const { tint, normal, rough } = paintSheet()
    for (const [stuff, { from, rows }] of Object.entries(STRIP)) {
      let sum = 0
      let seam = 0
      let next = 0
      let metal = 0
      for (let y = from; y < from + rows; y++) {
        for (let x = 0; x < SHEET; x++) { sum += tint[(y * SHEET + x) * 4 + 1]; metal += rough[(y * SHEET + x) * 4 + 2] }
        const px = (x: number): number => tint[(y * SHEET + x) * 4 + 1]
        seam += Math.abs(px(SHEET - 1) - px(0))
        next += Math.abs(px(200) - px(201)) + Math.abs(px(77) - px(78)) + Math.abs(px(400) - px(401))
      }
      expect(Math.abs(sum / rows / SHEET / 255 - MEAN), stuff).toBeLessThan(0.03)
      expect(seam / rows, stuff).toBeLessThan((next / rows / 3) * 2.5 + 4)
      expect(metal > 0, stuff).toBe(stuff === 'iron')
    }
    let flat = 255
    for (let i = 2; i < normal.length; i += 4) flat = Math.min(flat, normal[i])
    expect(flat).toBeGreaterThan(150)
  })
})

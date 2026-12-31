import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { createTheme } from '../src/bases/city-details/street-props/index.ts'
import { paints } from '../src/bases/city-details/street-props/goods.ts'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { madeUp, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { extend, Outwatch, roadside, roadX } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Dressing } from '../src/features/astra-siege-long-approach-garrison/dressing.ts'
import plugin from '../src/features/siege-waymarks/register.ts'
import { WAYMARK, waymark, weathered } from '../src/features/siege-waymarks/stones.ts'

const host = (tier = 'high', hill = 0) => ({
  scene: new THREE.Scene(), tier: () => tier, reduceMotion: () => false,
  heightAt: () => hill, surfaceAt: () => hill,
}) as unknown as Stage3Host

function lay(tier = 'high', hill = 0) {
  const m = new SiegeMatch(madeUp('attacker', 'flame', 'stone', { seed: 7 }).options)
  extend(m)
  const h = host(tier, hill)
  const art = new Dressing(h, m, new Outwatch(m))
  return { m, h, art, marks: art.root.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> }
}

let off: (() => void) | void
afterEach(() => {
  off?.()
  off = undefined
})
const mount = () => { off = plugin.mount!({} as never) }

/** The stone alone: what is drawn from the kit's stone lies within its own width. */
const box = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute)

describe('waymarks on the siege road', () => {
  it('gives everything along the road the painted sheet, and lets go of it with the siege', () => {
    mount()
    const { art, marks, h } = lay()
    const mat = marks.material
    expect(mat.map).toBeTruthy()
    expect(mat.normalMap).toBeTruthy()
    for (const i of [2, 3]) expect((art.root.children[i] as THREE.Mesh).material).toBe(mat)
    // one mesh still: no draw call more than before
    expect(art.root.children).toHaveLength(4)
    let freed = 0
    mat.addEventListener('dispose', () => freed++)
    mat.map!.addEventListener('dispose', () => freed++)
    art.dispose()
    expect(freed).toBe(2)
    expect(h.scene.children).toHaveLength(0)
  })

  it('leaves the road as it was once it is taken away', () => {
    const before = lay()
    mount()
    const now = lay()
    off!()
    off = undefined
    expect(roadside.looks).toBeNull()
    const after = lay()
    const count = (l: typeof before) => l.marks.geometry.getAttribute('position').count
    expect(count(after)).toBe(count(before))
    expect(count(now)).not.toBe(count(before))
    expect(after.marks.material.map).toBeNull()
    for (const l of [before, now, after]) l.art.dispose()
  })

  it.each(['high', 'low'])('stands the stones where the posts were, on the ground (%s)', (tier) => {
    mount()
    const { m, art, marks } = lay(tier, 3)
    const f = m.ground.field
    const p = marks.geometry.getAttribute('position')
    for (let row = 0; row < 10; row++) for (const side of [-1, 1]) {
      const z = f.camp.maxZ + 10 + row * 10
      const x = roadX(f, z) + side * 4.65
      let low = Infinity
      let high = -Infinity
      for (let i = 0; i < p.count; i++) {
        if (Math.hypot(p.getX(i) - x, p.getZ(i) - z) > 0.6) continue
        low = Math.min(low, p.getY(i))
        high = Math.max(high, p.getY(i))
      }
      expect(low).toBeLessThan(3)
      expect(high).toBeGreaterThan(3.2)
      expect(high).toBeLessThan(4.4)
    }
    art.dispose()
  })

  it('makes no two alike, whole at the camp, and some broken toward the wall', () => {
    const p = weathered(paints(createTheme('tide', 7)), 'flame')
    const near = Array.from({ length: 24 }, (_, i) => waymark(p, 'flame', i * 977 + 3, 1))
    const far = Array.from({ length: 24 }, (_, i) => waymark(p, 'flame', i * 977 + 3, 8))
    expect(near.some((s) => s.broken)).toBe(false)
    const broken = far.filter((s) => s.broken).length
    expect(broken).toBeGreaterThan(2)
    expect(broken).toBeLessThan(18)
    expect(new Set(near.map((s) => s.tall.toFixed(3))).size).toBeGreaterThan(20)
    for (const s of [...near, ...far]) {
      expect(Math.abs(s.lean)).toBeLessThanOrEqual(WAYMARK.lean)
      const b = box(s.geometry)
      expect(b.min.y).toBeLessThan(-0.05)
      expect(b.max.y - s.tall).toBeLessThan(0.25)
      const nrm = s.geometry.getAttribute('normal')
      for (let i = 0; i < nrm.count; i++) expect(Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i))).toBeCloseTo(1, 3)
      expect(Array.from(s.geometry.getAttribute('position').array).every(Number.isFinite)).toBe(true)
    }
  })

  it('is the same stone every time, and coarser on Low', () => {
    const p = weathered(paints(createTheme('stone', 7)), 'gale')
    const a = waymark(p, 'gale', 44, 2).geometry
    expect(waymark(p, 'gale', 44, 2).geometry.getAttribute('position').array).toEqual(a.getAttribute('position').array)
    const tris = (g: THREE.BufferGeometry) => g.index!.count / 3
    expect(tris(a)).toBeLessThan(420)
    expect(tris(waymark(p, 'gale', 44, 2, true).geometry)).toBeLessThan(tris(a) * 0.6)
  })

  it('has stone nowhere near white in any land', () => {
    const c = new THREE.Color()
    for (const land of FACTION_IDS) for (const of of FACTION_IDS) {
      const { stone } = weathered(paints(createTheme(of, 7)), land)
      c.set(stone.color)
      expect(Math.max(c.r, c.g, c.b)).toBeLessThan(0.45)
    }
  })

  it('runs nothing in a frame', () => {
    expect(plugin.update).toBeUndefined()
    expect(readFileSync('src/features/siege-waymarks/stones.ts', 'utf8')).not.toContain('Math.random')
  })
})

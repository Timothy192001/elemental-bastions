import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import plugin, { oldWorks, settle } from '../src/features/siege-wicker-works/register.ts'
import { SOIL, Works } from '../src/features/siege-wicker-works/looks.ts'
import { BANK, BUNDLES, lines, spotsOf, WORKS } from '../src/features/siege-wicker-works/rules.ts'
import { along, basket } from '../src/features/siege-wicker-works/shapes.ts'
import { BAND, paint, WEAVE } from '../src/features/siege-wicker-works/weave.ts'
import { companies } from '../src/features/siege-bf-crowd-soldiers/field.ts'
import { Ranks } from '../src/features/siege-bf-crowd-soldiers/ranks.ts'
import { Stage3, madeUp, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { siegeField } from '../src/bases/siege/field/index.ts'
import { Crowd } from '../src/game/crowd.ts'

const slope = (x: number, z: number) => 0.03 * x - 0.02 * z
const spots = (seed: number) => companies(siegeField(seed), slope).filter((p) => p.trench).map((p) => ({ x: p.x, y: slope(p.x, p.z - 1.03), z: p.z - 1.03 }))

/** The ranks as the siege makes them, with their old breastworks. */
function ranks() {
  const scene = new THREE.Scene()
  const host = { scene, crowd: new Crowd(scene), surfaceAt: slope, reduceMotion: () => false, tier: () => 'medium' } as Stage3Host
  const match = new SiegeMatch(madeUp('attacker', 'flame', 'stone').options)
  match.begin()
  const r = new Ranks(match, host, { army: false })
  const root = new THREE.Group()
  root.add(new THREE.Group(), r.root)
  return { host, match, r, root, old: oldWorks(root)! }
}

const spoil: (() => void)[] = []
afterEach(() => {
  for (const f of spoil.splice(0).reverse()) f()
  vi.restoreAllMocks()
})

describe('where the works stand', () => {
  it('two baskets for each old breastwork, at its place, the same every time', () => {
    for (const seed of [1, 7, 23, 91]) {
      const all = spots(seed)
      const rows = lines(all, seed)
      expect(rows.length).toBe(2)
      const baskets = rows.flatMap((r) => r.baskets)
      expect(baskets.length).toBe(all.length * 2)
      for (const b of baskets) expect(all.some((s) => Math.abs(s.x - b.x) < 0.4 && Math.abs(s.z - b.z) < 0.05)).toBe(true)
      expect(rows.flatMap((r) => r.runs).reduce((n, r) => n + r.bays, 0)).toBe(all.length)
      expect(lines(all, seed)).toEqual(rows)
    }
  })

  it('leaves every gap open that was open before', () => {
    const all = spots(7)
    for (const run of lines(all, 7).flatMap((r) => r.runs)) {
      for (let x = run.x0; x <= run.x1; x += 0.1) {
        expect(Math.min(...all.filter((s) => Math.abs(s.z - run.z) < 0.06).map((s) => Math.abs(s.x - x)))).toBeLessThan(WORKS.gap / 2 + 0.02)
      }
    }
  })
})

describe('the shapes', () => {
  const finite = (g: THREE.BufferGeometry) => {
    for (const name of ['position', 'normal', 'uv', 'color']) expect(Array.from(g.getAttribute(name).array).every(Number.isFinite), name).toBe(true)
    // a corner without a facing is a pixel that is no number, and the bloom spreads it over the whole picture
    const n = g.getAttribute('normal')
    for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 2)
  }

  it('a basket is no wider than its place, and its outside faces out', () => {
    for (const low of [false, true]) {
      const g = basket(low, SOIL.stone)
      finite(g)
      g.computeBoundingBox()
      expect(g.boundingBox!.max.x).toBeLessThan(0.4)
      expect(g.boundingBox!.max.y * 1.06).toBeLessThan(WORKS.top)
      expect(g.index!.count / 3).toBeLessThan(low ? 130 : 240)
      const p = g.getAttribute('position'), n = g.getAttribute('normal')
      const rings = low ? 2 : 3, around = low ? 8 : 12
      for (let i = 0; i < (around + 1) * (rings + 1); i++) expect(p.getX(i) * n.getX(i) + p.getZ(i) * n.getZ(i)).toBeGreaterThan(0)
    }
  })

  it('earth and brushwood follow the ground, face up and out, and stay within their strip', () => {
    for (const row of lines(spots(7), 7)) for (const low of [false, true]) {
      const g = along(row, slope, 7, low, SOIL.stone)
      finite(g)
      const p = g.getAttribute('position'), n = g.getAttribute('normal')
      const zs = row.runs.map((r) => r.z)
      let up = 0
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) - slope(p.getX(i), p.getZ(i))
        expect(y).toBeLessThan(WORKS.top)
        expect(y).toBeGreaterThan(-0.25)
        expect(zs.some((z) => p.getZ(i) > z - WORKS.front && p.getZ(i) < z + WORKS.back)).toBe(true)
        if (n.getY(i) > 0) up++
      }
      expect(up / p.count).toBeGreaterThan(0.5)
      // the first sheet is a bank: nowhere is its underside out
      const cols = row.runs[0].bays * (low ? 2 : 4) + 1
      for (let i = 0; i < cols * BANK.length; i++) expect(n.getY(i)).toBeGreaterThan(0)
    }
    expect(Math.max(...BUNDLES.map(([, y, r]) => y + r))).toBeLessThan(WORKS.top)
  })

  it('the picture closes from left to right and keeps its three stuffs apart', () => {
    const { color, normal } = paint()
    const { width: W, height: H } = WEAVE
    const step = (a: number, b: number) => {
      let sum = 0
      for (let y = 0; y < H; y++) sum += Math.abs(color[(y * W + a) * 4] - color[(y * W + b) * 4])
      return sum / H
    }
    expect(step(W - 1, 0)).toBeLessThan(2 * step(W / 2, W / 2 + 1) + 3)
    for (let i = 2; i < normal.length; i += 4 * 97) expect(normal[i]).toBeGreaterThan(140)
    expect(BAND.weave[1]).toBeLessThan(BAND.brush[0])
    expect(BAND.brush[1]).toBeLessThan(BAND.earth[0])
  })
})

describe('in a siege', () => {
  function stage(tier = 'medium') {
    const made = ranks()
    const P = Stage3.prototype as unknown as Record<string, unknown>
    // (the siege's own part of these is not what is tested)
    const own = { ready: P.ready, draw: P.draw, dispose: P.dispose }
    Object.assign(P, { ready: async () => {}, draw: () => {}, dispose: () => {} })
    spoil.push(() => Object.assign(P, own))
    const s = Object.assign(Object.create(Stage3.prototype) as object, { h: { ...made.host, surfaceAt: slope, tier: () => tier }, world: { root: made.root }, match: made.match })
    return { ...made, s: s as { ready(): Promise<void>; draw(): void; dispose(): void; match: SiegeMatch } }
  }

  it('finds the old breastworks by what they are called', () => {
    const { old, r } = ranks()
    expect(old).toBeInstanceOf(THREE.InstancedMesh)
    expect(old.count).toBe(r.posts.filter((p) => p.trench).length)
    expect(spotsOf(old.instanceMatrix.array, old.count)[0].y).toBeCloseTo(slope(old.instanceMatrix.array[12], old.instanceMatrix.array[14]), 4)
  })

  it('takes their place behind the loading screen, in four draws, and gives it back', async () => {
    const { s, old } = stage()
    const count = old.count
    const w = settle()
    await s.ready()
    const works = w.of(s)!
    expect(works).toBeInstanceOf(Works)
    expect(works.group.children.length).toBe(4)
    expect(works.group.parent).toBe(old)
    expect(old.count).toBe(0)
    const mats = new Set(works.group.children.map((o) => (o as THREE.Mesh).material))
    expect(mats.size).toBe(1)
    let gone = 0
    for (const m of mats) (m as THREE.Material).addEventListener('dispose', () => gone++)
    s.draw()
    expect(w.of(s)).toBe(works)
    s.dispose()
    expect(gone).toBe(1)
    expect(works.group.parent).toBeNull()
    expect(old.count).toBe(count)
    w.undo()
  })

  it('an instant rematch, whose ranks come late, is dressed in a frame; a frame makes no other garbage', () => {
    const { s, root, r } = stage()
    const w = settle()
    r.root.removeFromParent()
    s.draw()
    expect(w.of(s)).toBeUndefined()
    root.add(r.root)
    s.draw()
    expect(w.of(s)).toBeInstanceOf(Works)
    w.undo()
    expect(w.of(s)).toBeUndefined()
  })

  it('keeps the old ones when something fails, and says so once', () => {
    const { s, old } = stage()
    const said = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const count = old.count
    ;(s as unknown as { h: { surfaceAt: () => number } }).h.surfaceAt = () => { throw new Error('no ground') }
    const w = settle()
    s.draw()
    s.draw()
    expect(old.count).toBe(count)
    expect(said).toHaveBeenCalledTimes(1)
    w.undo()
  })

  it('is left out of a defense, and costs Low less', () => {
    const { s, old } = stage('low')
    ;(s.match.o as { player: string }).player = 'defender'
    const w = settle()
    s.draw()
    expect(w.of(s)).toBeUndefined()
    ;(s.match.o as { player: string }).player = 'attacker'
    s.draw()
    const works = w.of(s)!
    const triangles = works.group.children.reduce((n, o) => n + (o as THREE.Mesh).geometry.index!.count / 3 * ((o as THREE.InstancedMesh).count ?? 1), 0)
    expect(triangles).toBeLessThan(35000)
    expect(works.group.children.some((o) => o.castShadow)).toBe(false)
    expect(old.count).toBe(0)
    w.undo()
  })

  it('is a feature plugin that undoes itself', () => {
    const { ready, draw, dispose } = Stage3.prototype
    const off = plugin.mount!({} as never) as () => void
    expect(Stage3.prototype.draw).not.toBe(draw)
    off()
    expect([Stage3.prototype.ready, Stage3.prototype.draw, Stage3.prototype.dispose]).toEqual([ready, draw, dispose])
  })
})

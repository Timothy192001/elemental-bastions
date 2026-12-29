// One set of weapons a soldier in a base siege, forged (src/features/siege-forged-arms): the doubled sets put away and given back,
// shapes that fit the hands as the plain ones did, weapons down in a shield wall, seen through with their soldier, no garbage.
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FACTION_COLORS, FACTION_IDS } from '../src/bases/core/index.ts'
import type { SiegeMatch, Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { CROWD_CLIPS, type ClipSpan, type CrowdClip } from '../src/game/army.ts'
import { Crowd, GRIPS } from '../src/game/crowd.ts'
import type { Baked } from '../src/features/ai-soldier-realism-armies/refit.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { Equipment } from '../src/features/astra-siege-grand-army-tactics/equipment.ts'
import { Dressing } from '../src/features/astra-siege-long-approach-garrison/dressing.ts'
import { Arms, HOW } from '../src/features/siege-soldier-arms/arms.ts'
import { SPEAR, THINGS } from '../src/features/siege-soldier-arms/rules.ts'
import { shapeOf } from '../src/features/siege-soldier-arms/shapes.ts'
import { finish } from '../src/features/siege-forged-arms/looks.ts'
import plugin, { outfit } from '../src/features/siege-forged-arms/register.ts'
import { ARMS, DOUBLES, FLYING, GRAND, emblemPixels, grainPixels, isGrand } from '../src/features/siege-forged-arms/rules.ts'
import { forge } from '../src/features/siege-forged-arms/shapes.ts'

const undo: (() => void)[] = []
afterEach(() => { for (const f of undo.splice(0).reverse()) f() })

/** One kind of soldier as crowd.ts bakes them, standing with the fists before the chest. */
function baked(): Baked {
  const spans = {} as Record<CrowdClip, ClipSpan>
  CROWD_CLIPS.forEach((c, i) => (spans[c] = { start: i, frames: 1, loop: true }))
  const grips = new Float32Array(CROWD_CLIPS.length * GRIPS * 16)
  for (let f = 0; f < CROWD_CLIPS.length; f++) for (const [w, x, y, z] of [[0, -0.3, 1.2, 0.2], [1, 0.3, 1.2, 0.4], [2, 0, 1.75, 0]]) grips.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], (f * GRIPS + w) * 16)
  const attr = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(320 * n), n)
  const bands = [0, 1].map(() => ({ meshes: [], matrix: attr(16), anim: attr(4), glow: attr(3), fade: attr(1), count: 0, tris: 0 }))
  for (const b of bands) for (let i = 0; i < 320; i++) new THREE.Matrix4().toArray(b.matrix.array, i * 16)
  return { spans, dur: {}, bands, verts: 0, vatBytes: 0, grips } as unknown as Baked
}
const DYE = Float32Array.from(new THREE.Color(FACTION_COLORS.flame.main).toArray())
const tell = (a: Arms, pace = 0): void => {
  a.how[HOW.pace] = pace
  a.how[HOW.swing] = -1
  a.how[HOW.struck] = 9
}
const mesh = (a: Arms, i: number): THREE.InstancedMesh => a.group.children[i] as THREE.InstancedMesh
/** How far a spear or sword leans ahead, once it has come to rest. */
function lean(a: Arms, b: Baked, key: number, role: 'vanguard' | 'shieldbearer', pace = 0): number {
  for (let i = 0; i < 200; i++) {
    a.begin(1 / 60)
    tell(a, pace)
    a.carry(b, b.bands[0], 0, key, role, DYE)
    a.end()
  }
  const e = a.last(role === 'vanguard' ? 'spear' : 'sword').elements
  return Math.atan2(e[6], e[5])
}

describe('the shapes', () => {
  it('are sound: finite, facing out, with everything the surface asks for, and not dearer than they need be', () => {
    let all = 0
    for (const t of THINGS) {
      const g = forge(t)
      const p = g.getAttribute('position')
      const n = g.getAttribute('normal')
      for (const [name, size] of [['uv', 2], ['color', 3], ['aSurf', 3], ['aGrain', 4]] as const) {
        expect(g.getAttribute(name).count, `${t} ${name}`).toBe(p.count)
        expect(g.getAttribute(name).itemSize).toBe(size)
      }
      const [a, b, c, m] = Array.from({ length: 4 }, () => new THREE.Vector3())
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i)
        b.fromBufferAttribute(p, i + 1).sub(a)
        c.fromBufferAttribute(p, i + 2).sub(a)
        b.cross(c)
        expect(b.length(), `${t}: triangle ${i / 3} has an area`).toBeGreaterThan(1e-9)
        m.set(0, 0, 0)
        for (let k = 0; k < 3; k++) {
          const l = Math.hypot(n.getX(i + k), n.getY(i + k), n.getZ(i + k))
          expect(Math.abs(l - 1)).toBeLessThan(1e-4)
          m.add(c.fromBufferAttribute(n, i + k))
        }
        // (a normal against its own triangle is lit from behind)
        expect(m.dot(b), `${t}: triangle ${i / 3} faces its own way`).toBeGreaterThan(0)
      }
      expect(p.count / 3, t).toBeLessThan(330)
      all += p.count / 3
    }
    expect(all).toBeLessThan(1400)
  })
  it('fit the hands and backs the plain ones were made for', () => {
    for (const t of THINGS) {
      const [now, was] = [forge(t), shapeOf(t)].map((g) => { g.computeBoundingBox(); return g.boundingBox! })
      for (const k of ['x', 'y', 'z'] as const) {
        expect(Math.abs(now.min[k] - was.min[k]), `${t} from ${k}`).toBeLessThan(0.09)
        expect(Math.abs(now.max[k] - was.max[k]), `${t} to ${k}`).toBeLessThan(0.09)
      }
    }
    const g = forge('spear')
    g.computeBoundingBox()
    expect(g.boundingBox!.min.y).toBeCloseTo(SPEAR.foot, 4)
    expect(g.boundingBox!.max.y).toBeCloseTo(SPEAR.tip, 4)
  })
})

describe('the pictures', () => {
  it('are the same each time, meet themselves at the edge, and hold four emblems of their own', () => {
    const size = 64
    const g = grainPixels(size)
    expect(grainPixels(size)).toEqual(g)
    for (const ch of [0, 1, 2]) {
      let sum = 0
      let jump = 0
      for (let j = 0; j < size; j++) {
        jump = Math.max(jump, Math.abs(g[(j * size) * 4 + ch] - g[(j * size + size - 1) * 4 + ch]))
        for (let i = 0; i < size; i++) sum += g[(j * size + i) * 4 + ch]
      }
      expect(Math.abs(sum / size / size - 127)).toBeLessThan(16)
      if (ch === 2) expect(jump).toBeLessThan(110)
    }
    const e = emblemPixels(size)
    const cell = (n: number): number[] => Array.from({ length: size * size }, (_, k) => e[Math.floor(k / size) * size * 4 + n * size + (k % size)])
    const cells = FACTION_IDS.map((_, n) => cell(n))
    cells.forEach((c, n) => {
      const full = c.filter((v) => v > 127).length / c.length
      expect(full, FACTION_IDS[n]).toBeGreaterThan(0.06)
      expect(full).toBeLessThan(0.6)
      // the margin is empty: no emblem runs into the next when the picture is small
      for (let j = 0; j < size; j++) expect(c[j * size] + c[j * size + size - 1]).toBe(0)
      for (const o of cells.slice(n + 1)) expect(c).not.toEqual(o)
    })
  })
  it('go into the standard shader where they are meant to', () => {
    const f = finish()
    undo.push(() => f.dispose())
    const lib = THREE.ShaderLib.standard
    const s = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms
    f.mat.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer)
    for (const gone of ['clipping_planes_fragment', 'color_fragment']) expect(s.fragmentShader).toContain(`#include <${gone}>`)
    for (const gone of ['roughnessmap_fragment', 'metalnessmap_fragment']) expect(s.fragmentShader).not.toContain(`#include <${gone}>`)
    expect(s.vertexShader).not.toContain('#include <color_vertex>')
    expect(s.fragmentShader).toContain('ebDither() < vArmFade')
    expect(Object.keys(s.uniforms)).toEqual(['tArmGrain', 'tArmEmblem', 'uArmDyes'])
  })
})

describe('in a siege', () => {
  /** The other two sets as those features make them, without a siege's world. */
  const boxes = (): THREE.Group => new Equipment({ size: 144, figures: [], match: { o: { attacker: 'flame' }, ground: { field: { bounds: { minZ: -170 } } } } } as unknown as Army, () => 0).group
  const outwatch = (): THREE.Group => {
    const line = [{ x: 0, z: -130 }, { x: 0, z: -110 }, { x: 0, z: -43 }]
    const lanes = Object.fromEntries(['left', 'center', 'right'].map((l) => [l, { line }]))
    const h = { surfaceAt: () => 0, heightAt: () => 0, tier: () => 'medium', reduceMotion: () => false, scene: new THREE.Scene() }
    const d = new Dressing(h as unknown as Stage3Host, { o: { attacker: 'flame', defender: 'stone', seed: 1 }, stage: 'outer', ground: { field: { camp: { maxZ: -130 }, lanes } } } as unknown as SiegeMatch, { posts: [] } as never)
    return d.root
  }
  const shown = (g: THREE.Object3D): string[] => g.children.filter((o) => (o as THREE.InstancedMesh).isInstancedMesh && o.visible).map((o) => o.name)

  it('leaves one set of weapons, whichever comes first, and gives everything back', () => {
    for (const first of [true, false]) {
      const scene = new THREE.Scene()
      const arms = new Arms()
      const sets = [boxes(), outwatch()]
      expect(sets.map((s) => s.name)).toEqual(DOUBLES)
      expect(arms.group.name).toBe(ARMS)
      expect(shown(sets[0])).toHaveLength(5)
      expect(shown(sets[1])).toHaveLength(2)
      const plain = arms.group.children.map((o) => (o as THREE.InstancedMesh).geometry)
      const back = outfit(scene)
      if (first) scene.add(arms.group, ...sets)
      else scene.add(...sets, arms.group)
      expect(shown(sets[0])).toEqual([FLYING])
      expect(shown(sets[1])).toEqual([])
      // (the road's marks and ruts stay)
      expect(sets[1].children.filter((o) => o.visible)).toHaveLength(2)
      arms.group.children.forEach((o, i) => {
        expect((o as THREE.InstancedMesh).geometry).not.toBe(plain[i])
        expect(((o as THREE.InstancedMesh).material as THREE.Material).name).toBe('siege-forged-arms')
      })
      // the next siege has the same arms, and no second new shape
      const now = mesh(arms, 0).geometry
      arms.group.removeFromParent()
      scene.add(arms.group)
      expect(mesh(arms, 0).geometry).toBe(now)
      back()
      expect(shown(sets[0])).toHaveLength(5)
      expect(shown(sets[1])).toHaveLength(2)
      expect(arms.group.children.map((o) => (o as THREE.InstancedMesh).geometry)).toEqual(plain)
    }
  })
  it('never leaves anybody with empty hands: without the first set the others stay', () => {
    const scene = new THREE.Scene()
    undo.push(outfit(scene))
    const set = boxes()
    scene.add(set)
    expect(shown(set)).toHaveLength(5)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const odd = new THREE.Group()
    odd.name = ARMS
    scene.add(odd)
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
  it('brings the grand army\'s spears down in a shield wall, and nobody else\'s', () => {
    const step = vi.spyOn(Army.prototype, 'step').mockImplementation(() => {})
    undo.push(() => step.mockRestore())
    const scene = new THREE.Scene()
    undo.push(outfit(scene))
    const a = new Arms()
    scene.add(a.group)
    const b = baked()
    const order = (brace: number): void => Army.prototype.step.call({ brace } as Army, 1 / 60)
    order(0)
    expect(lean(a, b, GRAND.from + 1, 'vanguard')).toBeLessThan(0.3)
    order(1)
    expect(lean(a, b, GRAND.from + 1, 'vanguard')).toBeGreaterThan(1.2)
    expect(lean(a, b, 12, 'vanguard')).toBeLessThan(0.3)
    order(0)
    expect(lean(a, b, GRAND.from + 1, 'vanguard')).toBeLessThan(0.3)
    // who stands with a shield holds it before them; on the march it is at their side
    const turned = (pace: number): number => {
      lean(a, b, 40, 'shieldbearer', pace)
      const e = a.last('shield').elements
      return Math.abs(Math.atan2(e[8], e[10]))
    }
    expect(turned(0)).toBeLessThan(0.3)
    expect(turned(2)).toBeGreaterThan(0.8)
    expect([GRAND.from - 1, GRAND.from, GRAND.from + GRAND.most - 1, GRAND.from + GRAND.most].map(isGrand)).toEqual([false, true, true, false])
  })
  it('knows the keys and the words of the features it reads', () => {
    const lane = { line: [{ x: 0, z: -130 }, { x: 0, z: -43 }], goal: 'gate' }
    const match = { o: { attacker: 'flame', seed: 3 }, own: () => ({ total: 36 }), hero: null, opening: null, ground: { field: { camp: { maxZ: -130 }, wall: { faceZ: -43 }, bounds: { minX: -60, maxX: 60, minZ: -170 }, obstacles: [], lanes: { left: lane, center: lane, right: lane } } } }
    const army = new Army(match as unknown as SiegeMatch, 'high')
    expect(army.figures.length).toBe(GRAND.most)
    expect(army.figures.every((f) => isGrand(f.key))).toBe(true)
    expect(army.brace).toBe(0)
  })
  it('lets a weapon be seen through as much as whoever carries it, and leaves no garbage', () => {
    const scene = new THREE.Scene()
    undo.push(outfit(scene))
    const a = new Arms()
    scene.add(a.group)
    const b = baked()
    const crowd = new Crowd(scene)
    const [near, far] = b.bands
    const roles = ['vanguard', 'shieldbearer', 'ranged', 'breacher'] as const
    const picture = (men = 8): void => {
      a.begin(1 / 60)
      for (let i = 0; i < men; i++) {
        tell(a)
        a.carry(b, i % 2 ? far : near, i >> 1, i, roles[(i >> 1) % 4], DYE)
      }
      a.end()
      crowd.end()
    }
    const fade = (kind: number): number[] => Array.from((mesh(a, kind).geometry.getAttribute('aFade').array as Float32Array).slice(0, mesh(a, kind).count))
    picture()
    expect(THINGS.map((_, k) => fade(k).reduce((x, y) => x + y, 0))).toEqual([0, 0, 0, 0, 0, 0])
    // number 1 of the far ones is a shieldbearer; number 2 of the near ones shoots
    far.fade.array[1] = 0.75
    near.fade.array[2] = 0.5
    picture()
    expect(fade(THINGS.indexOf('sword'))).toEqual([0, 0.75])
    expect(fade(THINGS.indexOf('shield'))).toEqual([0, 0.75])
    expect(fade(THINGS.indexOf('bow'))).toEqual([0.5, 0])
    expect(fade(THINGS.indexOf('quiver'))).toEqual([0.5, 0])
    expect(fade(THINGS.indexOf('spear'))).toEqual([0, 0])
    const sent = mesh(a, 4).geometry.getAttribute('aFade') as THREE.BufferAttribute
    far.fade.array[1] = near.fade.array[2] = 0
    picture()
    expect(fade(4)).toEqual([0, 0])
    const v = sent.version
    picture()
    expect(sent.version, 'sent again though nobody is seen through').toBe(v)
    // (as `siege-soldier-arms` is measured: whole batches, and those the collector ran in say nothing)
    for (let i = 0; i < 3000; i++) picture(120)
    const heap = (): number => process.memoryUsage().heapUsed
    const runs: number[] = []
    for (let k = 0; k < 41; k++) {
      const h = heap()
      for (let i = 0; i < 100; i++) picture(120)
      if (heap() >= h) runs.push((heap() - h) / 100)
    }
    runs.sort((x, y) => x - y)
    const bytes = runs[runs.length >> 1]
    console.log(`siege-forged-arms: ${bytes.toFixed(0)} bytes a picture for 120, all of the arms`)
    expect(runs.length).toBeGreaterThan(10)
    expect(bytes).toBeLessThan(1500)
  })
  it('is a feature like any other', () => {
    expect(plugin.id).toBe('siege-forged-arms')
    expect(plugin.update).toBeUndefined()
  })
})

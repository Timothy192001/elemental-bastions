// The helms of a base siege's soldiers (src/features/siege-soldier-helms): the head found in the baked skin, a helm that covers
// it and turns with it, one outline a role and one colour a side; not on champions; as pale and as see-through as their soldier;
// a siege's drawing given back; no garbage.
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { TROOP_ROLES } from '../src/bases/army/roster/index.ts'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { Stage3, type Figure } from '../src/bases/integration/stage3/index.ts'
import { CROWD_CLIPS, type ClipSpan, type CrowdClip } from '../src/game/army.ts'
import { Crowd, GRIPS } from '../src/game/crowd.ts'
import type { Baked } from '../src/features/ai-soldier-realism-armies/refit.ts'
import { readHeads } from '../src/features/siege-soldier-helms/heads.ts'
import { Helms } from '../src/features/siege-soldier-helms/helms.ts'
import plugin, { helm } from '../src/features/siege-soldier-helms/register.ts'
import { HELMS, HELM_OF, dressOf, rankRole } from '../src/features/siege-soldier-helms/rules.ts'
import { shapeOf } from '../src/features/siege-soldier-helms/shapes.ts'

const EYES = 1.65
const WIDTH = 1024
/** Where the head of picture `f` has gone: nodded, turned, and down at the end of a fall. */
const moved = (f: number): THREE.Matrix4 =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.02 * f, 0.5 - 0.013 * f, 0.004 * f)).setPosition(0.01 * f, -0.015 * f, 0.2)

/** A soldier as crowd.ts bakes them, as far as a head goes: a skull 0.16 x 0.22 x 0.2 with a hood 2 cm over it. */
function baked(shift = 0): Baked {
  const spans = {} as Record<CrowdClip, ClipSpan>
  const dur = {} as Record<CrowdClip, number>
  let frames = 0
  for (const c of CROWD_CLIPS) {
    spans[c] = { start: frames, frames: 10, loop: c !== 'punch' && c !== 'death' }
    dur[c] = 0.5
    frames += 10
  }
  const ball = (x: number, y: number, z: number, up: number): THREE.BufferGeometry => {
    const g = new THREE.SphereGeometry(1, 12, 8).scale(x, y, z).translate(0, up, 0)
    return g
  }
  const made: [string, THREE.BufferGeometry][] = [
    ['skin', ball(0.08, 0.11, 0.1, EYES)],
    ['eyes', new THREE.BoxGeometry(0.08, 0.02, 0.01).translate(0, EYES, 0.09)],
    ['coat', ball(0.1, 0.13, 0.12, EYES)],
    // (a robe's hem is nobody's head)
    ['trim', new THREE.BoxGeometry(0.9, 0.2, 0.4).translate(0, 1, 0)],
  ]
  const verts = made.reduce((n, [, g]) => n + g.getAttribute('position').count, 0)
  const data = new Uint16Array(WIDTH * frames * 4)
  const texture = new THREE.DataTexture(data, WIDTH, frames, THREE.RGBAFormat, THREE.HalfFloatType)
  const vat = { uVatPos: { value: texture }, uVatRows: { value: 1 } }
  const meshes: THREE.InstancedMesh[] = []
  let first = 0
  const v = new THREE.Vector3()
  for (const [name, g] of made) {
    const p = g.getAttribute('position')
    g.setAttribute('aVid', new THREE.BufferAttribute(Float32Array.from({ length: p.count }, (_, i) => first + i), 1))
    for (let f = 0; f < frames; f++) for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(moved(f + shift))
      const o = (f * WIDTH + first + i) * 4
      ;[v.x, v.y, v.z].forEach((q, k) => (data[o + k] = THREE.DataUtils.toHalfFloat(q)))
    }
    const mat = new THREE.MeshStandardMaterial({ name })
    mat.userData.vat = vat
    meshes.push(new THREE.InstancedMesh(g, mat, 1))
    first += p.count
  }
  const attr = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(320 * n), n)
  const bands = [0, 1].map(() => ({ meshes, matrix: attr(16), anim: attr(4), glow: attr(3), fade: attr(1), count: 0, tris: 0 }))
  return { spans, dur, bands, verts, vatBytes: 0, grips: new Float32Array(frames * GRIPS * 16) } as unknown as Baked
}

const bodies = (crowd: Crowd): Map<string, Baked> => (crowd as unknown as { els: Map<string, Baked> }).els
const man = (o: Partial<Figure> = {}): Figure => ({ key: 5, side: 'attacker', squad: 's', role: 'vanguard', tier: 1, x: 3, z: 4, lift: 0, yaw: 0.8, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null, ...o })

/** A siege with only what drawing it reads. */
function siege(figures: Figure[], cut: ((c: Crowd) => void) | null = null) {
  const scene = new THREE.Scene()
  const crowd = new Crowd(scene)
  for (const el of ['fire', 'earth']) bodies(crowd).set(el, baked())
  const camera = new THREE.PerspectiveCamera(70, 2, 0.1, 400)
  camera.position.set(0, 8, -30)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const s = Object.create(Stage3.prototype) as Record<string, unknown>
  const nothing = (): void => {}
  Object.assign(s, {
    h: { scene, crowd, heightAt: () => 0, tier: () => 'high' }, match: { o: { attacker: 'flame', defender: 'stone' }, figures: () => figures, hero: null },
    world: { update: nothing, setTier: nothing, dispose: nothing }, hud: { shown: false, show: nothing, destroy: nothing }, followers: [], strides: new Map(), time: 0,
    look: { alive: true, deadT: 0, downT: -1, fall: 1, lie: 1, rise: 1, sinceStagger: 99, staggerLen: 0, hitT: 9, swing: -1, speed: 0, stride: 0, idle: 0 },
    cut: cut && { draw: () => cut(crowd), dispose: nothing },
  })
  return { scene, crowd, camera, s: s as unknown as Stage3 }
}
const init = Stage3.prototype.init
let undo: (() => void) | null = null
/** The plugin over a siege that does not build its world. */
function mount(): () => Helms {
  Stage3.prototype.init = () => {}
  const a = helm()
  undo = () => {
    a.undo()
    Stage3.prototype.init = init
    undo = null
  }
  return () => a.helms()!
}
afterEach(() => undo?.())
const picture = (q: ReturnType<typeof siege>, between = (): void => {}): void => {
  q.crowd.begin(q.camera)
  q.s.draw(1 / 60, q.camera, false, () => {})
  between()
  q.crowd.end()
}
const lit = (h: Helms, i: number, at: number): number[] => Array.from(((h.group.children[i] as THREE.InstancedMesh).geometry.getAttribute('aLit').array as Float32Array).slice(at * 4, at * 4 + 4))

describe('what is worn', () => {
  it('is one outline a role, and small enough for an army', () => {
    expect(new Set(TROOP_ROLES.map((r) => HELM_OF[r])).size).toBe(HELMS.length)
    for (const h of HELMS) {
      const g = shapeOf(h)
      expect(g.getAttribute('position').count / 3, h).toBeLessThan(420)
      const own = g.getAttribute('aStuff')
      expect(own.count).toBe(g.getAttribute('position').count)
      expect(Array.from(own.array).some((v) => v === 1), `${h} shows its side's colour`).toBe(true)
      expect(Array.from(g.getAttribute('normal').array).every(Number.isFinite)).toBe(true)
    }
  })
  it('covers the head and its hood all round over the brow, and leaves the eyes free', () => {
    const ray = new THREE.Raycaster()
    for (const h of HELMS) {
      const m = new THREE.Mesh(shapeOf(h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
      for (let a = 0; a < 360; a += 15) for (const up of [0.36, 0.6, 0.85]) {
        const d = new THREE.Vector3(Math.sin((a * Math.PI) / 180) * Math.sqrt(1 - up * up), up, Math.cos((a * Math.PI) / 180) * Math.sqrt(1 - up * up))
        ray.set(new THREE.Vector3(), d)
        const hits = ray.intersectObject(m)
        expect(hits.length, `${h} at ${a}, ${up}`).toBeGreaterThan(0)
        expect(hits[hits.length - 1].distance, `${h} at ${a}, ${up}`).toBeGreaterThan(1)
      }
      for (const x of [-0.35, 0.35]) {
        ray.set(new THREE.Vector3(x, 0, 0), new THREE.Vector3(0, 0, 1))
        expect(ray.intersectObject(m).length, `${h}: the eyes`).toBe(0)
      }
    }
  })
  it('tells the sides apart, also when a faction fights its own', () => {
    for (const a of FACTION_IDS) for (const d of FACTION_IDS) expect(dressOf('attacker', a, d).dye).not.toBe(dressOf('defender', a, d).dye)
    const roles = Array.from({ length: 30 }, (_, i) => rankRole((i * 0.6180339) % 1))
    for (const r of TROOP_ROLES) expect(roles).toContain(r)
  })
})

describe('the head', () => {
  it('is found in every picture, with its nod and turn, and measured with the hood', () => {
    const b = baked()
    const h = readHeads(b)!
    expect(h.size[0]).toBeCloseTo(0.1, 2)
    expect(h.size[1]).toBeCloseTo(0.13, 2)
    expect(h.size[2]).toBeCloseTo(0.12, 2)
    for (const f of [0, 13, 47, 79]) {
      const want = moved(f)
      const e = want.elements
      const eyes = new THREE.Vector3(0, EYES, 0).applyMatrix4(want)
      ;[e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], eyes.x, eyes.y, eyes.z].forEach((v, i) => expect(h.at[f * 12 + i], `picture ${f}, ${i}`).toBeCloseTo(v, 2))
    }
  })
  it('is not made up for a body without one', () => {
    const b = baked()
    b.bands[0].meshes.splice(1, 1)
    expect(readHeads(b)).toBeNull()
  })
})

describe('in a siege', () => {
  it('sits on the head shown, by role and side', () => {
    const helms = mount()
    const f = man()
    const q = siege([f, man({ key: 6, side: 'defender', role: 'breacher', x: -4 }), man({ key: -1, x: 0 }), man({ key: 7, z: -200 })])
    q.s.init()
    picture(q)
    const h = helms()
    expect(q.scene.children).toContain(h.group)
    // (neither the champion nor whoever is out of the picture)
    expect(h.worn).toBe(2)
    expect([h.count('crested'), h.count('closed')]).toEqual([1, 1])
    expect(lit(h, HELMS.indexOf('crested'), 0)[3]).toBeLessThan(1)
    expect(lit(h, HELMS.indexOf('closed'), 0)[3]).toBeGreaterThanOrEqual(2)
    // the middle of the head: where the soldier's own numbers put the eyes
    const band = bodies(q.crowd).get('fire')!.bands[0].count ? bodies(q.crowd).get('fire')!.bands[0] : bodies(q.crowd).get('fire')!.bands[1]
    const [a, b, k] = Array.from(band.anim.array.slice(0, 3))
    const eyes = new THREE.Vector3(0, EYES, 0).applyMatrix4(moved(a)).lerp(new THREE.Vector3(0, EYES, 0).applyMatrix4(moved(b)), k).applyMatrix4(new THREE.Matrix4().fromArray(band.matrix.array, 0))
    const at = new THREE.Vector3().setFromMatrixPosition(h.last('crested'))
    expect(at.distanceTo(eyes)).toBeLessThan(0.01)
  })
  it('goes by the last word on how pale and how see-through a soldier is', () => {
    const helms = mount()
    const q = siege([man()])
    q.s.init()
    picture(q, () => {
      for (const { fade, glow } of bodies(q.crowd).get('fire')!.bands) {
        fade.array[0] = 0.75
        glow.array[1] = 0.5
      }
    })
    expect(lit(helms(), 0, 0)[1]).toBe(0.5)
    expect(lit(helms(), 0, 0)[3]).toBe(0.75)
  })
  it('reads the heads anew when the soldiers were baked anew', () => {
    const helms = mount()
    const q = siege([man()])
    q.s.init()
    picture(q)
    const b = bodies(q.crowd).get('fire')!
    const was = helms().headsOf(b)!
    const vat = (m: Baked): { uVatPos: { value: THREE.DataTexture } } => (m.bands[0].meshes[0].material as THREE.Material).userData.vat
    vat(b).uVatPos.value = vat(baked(20)).uVatPos.value
    picture(q)
    const now = helms().headsOf(b)!
    expect(now).not.toBe(was)
    expect(now.at[1]).toBeCloseTo(moved(20).elements[1], 2)
  })
  it('is on the ranks of the walk-up, and on nobody else the crowd draws', () => {
    const helms = mount()
    const q = siege([], (c) => {
      for (let i = 0; i < 20; i++) c.add('fire', i - 10, 0, 0, 0, 1, 'idle', 0, 0, 0, 0, 0, (i * 0.6180339) % 1)
    })
    q.s.init()
    picture(q)
    expect(helms().worn).toBe(20)
    q.crowd.begin(q.camera)
    q.crowd.add('fire', 0, 0, 0, 0, 1, 'idle', 0, 0, 0, 0, 0, 0.3)
    q.crowd.end()
    expect(helms().worn).toBe(20)
  })
  it('is taken away with the siege, and the siege drawn as before without the plugin', () => {
    const own = { draw: Stage3.prototype.draw, dispose: Stage3.prototype.dispose, add: Crowd.prototype.add, end: Crowd.prototype.end }
    const helms = mount()
    const q = siege([man()])
    q.s.init()
    picture(q)
    q.s.dispose()
    expect(helms().worn).toBe(0)
    expect(q.scene.getObjectByName('siege-soldier-helms')).toBeUndefined()
    undo!()
    expect({ draw: Stage3.prototype.draw, dispose: Stage3.prototype.dispose, add: Crowd.prototype.add, end: Crowd.prototype.end }).toEqual(own)
    expect(plugin.id).toBe('siege-soldier-helms')
    expect(plugin.update).toBeUndefined()
  })
  it('leaves next to no garbage behind for 120 soldiers', () => {
    const h = new Helms()
    const b = baked()
    const [band] = b.bands
    for (let i = 0; i < 120; i++) {
      new THREE.Matrix4().setPosition(i, 0, 0).toArray(band.matrix.array, i * 16)
      band.anim.array.set([i % 70, (i % 70) + 1, 0.3, 0], i * 4)
    }
    const go = (n: number): void => {
      for (let k = 0; k < n; k++) {
        h.begin()
        for (let i = 0; i < 120; i++) h.note(b, band, i, TROOP_ROLES[i % 4], i % 2 === 0)
        h.end()
      }
    }
    go(3000)
    const runs: number[] = []
    for (let r = 0; r < 9; r++) {
      const from = process.memoryUsage().heapUsed
      go(300)
      const grown = process.memoryUsage().heapUsed - from
      if (grown >= 0) runs.push(grown / 300)
    }
    runs.sort((p, q) => p - q)
    console.log(`helms: ${runs[runs.length >> 1].toFixed(0)} bytes a picture`)
    expect(runs[runs.length >> 1]).toBeLessThan(1500)
    expect(h.worn).toBe(120)
    // the renderer's "clear" after an upload leaves our one range in place, sized to who wears this helm
    const mesh = h.group.children[0] as THREE.InstancedMesh
    const ranges = mesh.instanceMatrix.updateRanges
    mesh.instanceMatrix.clearUpdateRanges()
    expect(mesh.instanceMatrix.updateRanges).toBe(ranges)
    expect(ranges).toHaveLength(1)
    expect(ranges[0].count).toBe(mesh.count * 16)
  })
})

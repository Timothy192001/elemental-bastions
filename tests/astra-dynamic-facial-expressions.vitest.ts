import { readFileSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { splitGlb, reader } from '../src/game/motion-glb.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { Jaw } from '../src/features/astra-dynamic-facial-expressions/jaw.ts'
import plugin from '../src/features/astra-dynamic-facial-expressions/register.ts'

const dt = 1 / 60

function subject(quiet = false, fine = true) {
  const body = makeCaptainState(), clock = new FaceClock(71), layer = new Performance()
  const cue = { fight: false, blows: 0, won: false }
  function advance(n: number, casting = false) {
    for (let i = 0; i < n; i++) {
      const base = clock.step(dt, body, cue)
      layer.step(dt, body, clock.mood, base, casting, undefined, quiet, fine)
    }
  }
  return { body, cue, layer, w: layer.weights, advance }
}

// Exercise the shipped geometry and sparse face writer, including their colour attributes.
function head(name: string) {
  const bytes = readFileSync('public/models/forge/fighters/' + name + '.glb')
  const { json, bin } = splitGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer)
  const data = reader(json, bin), root = new THREE.Group()
  root.name = name
  for (const node of json.nodes!) {
    if (!node.name || !/^(Skin|Eyes|Brows|Lashes)$/.test(node.name)) continue
    const part = json.meshes![node.mesh!].primitives[0], g = new THREE.BufferGeometry()
    for (const [key, attr] of Object.entries({ POSITION: 'position', NORMAL: 'normal', COLOR_0: 'color', TEXCOORD_0: 'uv' })) {
      const id = part.attributes[key]
      if (id === undefined) continue
      const a = data(id)
      g.setAttribute(attr, new THREE.BufferAttribute(a, a.length / json.accessors![id].count))
    }
    g.setIndex(Array.from(data(part.indices!)))
    g.userData.parts = { names: [node.name], of: new Uint8Array(g.attributes.position.count) }
    const m = new THREE.SkinnedMesh(g, new THREE.MeshPhysicalMaterial())
    m.name = node.name
    root.add(m)
  }
  sculptHero(root)
  return root
}

describe('Facial expressions in motion', () => {
  it('keeps the clock input intact and holds the blended pose through hit-stop', () => {
    const body = makeCaptainState(), clock = new FaceClock(71), layer = new Performance()
    const base = Object.freeze(clock.step(dt, body))
    const pose = layer.weights
    for (let i = 0; i < 15; i++) layer.step(dt, body, 'focus', base, true, undefined, false, true)
    expect(layer.weights).toBe(pose)
    expect(pose.knit).toBeGreaterThan(base.knit)
    expect(pose.yaw).toBe(base.yaw)
    expect(pose.pitch).toBe(base.pitch)
    const shown = { ...pose }, open = layer.open
    layer.step(0, body, 'flinch', base, false, undefined, false, true)
    expect(pose).toEqual(shown)
    expect(layer.open).toBe(open)
  })

  it('breathes at rest, sets the jaw in a sprint, and holds a one-tick cast through contact', () => {
    const { body, layer, w, advance } = subject()
    advance(155)
    expect(layer.open).toBeGreaterThan(0.03)
    body.speed = 7
    advance(1)
    expect(w.knit).toBeLessThan(0.2)
    advance(45)
    expect(w.knit).toBeGreaterThan(0.94)
    expect(w.press).toBeGreaterThan(0.9)
    expect(w.jaw).toBeGreaterThan(0.9)
    expect(layer.cheek).toBeGreaterThan(0.4)
    body.cast = 'strike'
    advance(1)
    body.cast = ''
    advance(11)
    expect(w.knit).toBeGreaterThan(1.15)
    expect(layer.open).toBeGreaterThan(0.52)
    expect(layer.cheek).toBeGreaterThan(0.65)
    body.speed = 0
    advance(220)
    expect(w.knit).toBeLessThan(0)
    expect(layer.open).toBeLessThan(0.08)
  })

  it('reacts to a blow over a strike and exhales once on victory', () => {
    const { body, cue, layer, w, advance } = subject()
    body.comboStep = 1
    advance(24)
    expect(layer.open).toBeGreaterThan(0.6)
    body.comboStep = -1
    body.hits++
    advance(10)
    expect(w.lid).toBeGreaterThan(0.97)
    expect(w.inner).toBeGreaterThan(0.7)
    expect(layer.open).toBeGreaterThan(0.71)
    advance(90)
    cue.won = true
    advance(25)
    expect(layer.open).toBeGreaterThan(0.37)
    advance(100)
    expect(layer.open).toBeLessThan(0.01)
    expect(w.smileR).toBeGreaterThan(w.smileL)
    body.alive = false
    advance(100)
    expect(w.lid).toBeGreaterThan(0.95)
  })

  it('is repeatable, suppresses idle cycles on low and softens action under reduced motion', () => {
    const a = subject(), b = subject(), low = subject(false, false), quiet = subject(true)
    for (const f of [a, b, low, quiet]) {
      f.advance(158)
      if (f === low || f === quiet) expect(f.layer.open).toBe(0)
      f.advance(14, true)
    }
    expect(a.w).toEqual(b.w)
    expect(a.layer).toEqual(b.layer)
    expect(quiet.layer.open).toBeLessThan(a.layer.open / 2)
    expect(low.layer.open).toBeGreaterThan(0.5)
  })

  it.each(['fire', 'water', 'earth', 'stone', 'air'])('moves only private face vertices on %s, including across detail swaps', name => {
    const root = head(name)
    const mesh = root.getObjectByName('Skin') as THREE.SkinnedMesh
    const shared = mesh.geometry
    const source = shared.attributes.position.array.slice()
    const original = HeroFace.find, update = MotionDrive.prototype.update
    const off = plugin.mount!({} as FeatureContext) as () => void
    try {
      const f = HeroFace.find(root)!
      const s = makeCaptainState()
      f.update(dt, s)
      const own = mesh.geometry.attributes.position
      const base = own.array.slice()
      expect(own).not.toBe(shared.attributes.position)
      s.hits++
      for (let i = 0; i < 12; i++) f.update(dt, s)
      expect(f.clock.step(0, s).lid).toBeGreaterThan(0.96)
      const box = (root.getObjectByName('Eyes') as THREE.Mesh).geometry.boundingBox!
      const eye = (box.min.y + box.max.y) / 2
      let drop = 0
      for (let i = 0; i < own.count; i++) {
        const d = base[i * 3 + 1] - own.getY(i)
        if (d !== 0 && base[i * 3 + 1] < eye - 0.14) throw Error('Vertex below the head moved')
        drop = Math.max(drop, d)
      }
      expect(drop).toBeGreaterThan(0.006)
      mesh.geometry = shared
      f.update(dt, s, undefined, false)
      expect(mesh.geometry.attributes.position).toBe(own)
      for (let i = 0; i < 240; i++) f.update(dt, s)
      expect(shared.attributes.position.array.every((v, i) => v === source[i])).toBe(true)
      f.dispose()
      expect(mesh.geometry).toBe(shared)
    } finally { off() }
    expect(HeroFace.find).toBe(original)
    expect(MotionDrive.prototype.update).toBe(update)
  })

  it('reuses buffers while the jaw moves, including after a GPU upload', () => {
    const root = head('fire')
    const jaw = Jaw.fit(root)!
    const f = HeroFace.find(root)!
    const s = makeCaptainState()
    f.update(dt, s)
    const a = (root.getObjectByName('Skin') as THREE.Mesh).geometry.attributes
    const p = a.position as THREE.BufferAttribute, c = a.color as THREE.BufferAttribute
    const before = p.array.slice()
    const layer = new Performance(), w = f.clock.weights
    const graph = { breathT: 0 }
    function run(n: number) {
      for (let i = 0; i < n; i++) {
        p.clearUpdateRanges()
        c.clearUpdateRanges()
        w.lid = 0.09
        w.lower = 0.5
        w.knit = 0.92
        w.jaw = 1
        w.press = 0.6
        w.inner = w.smileL = w.smileR = w.stretch = 0
        graph.breathT = i * dt
        const phase = i % 150
        const mood = phase < 45 ? 'calm' : phase < 90 ? 'focus' : phase < 105 ? 'flinch' : 'smirk'
        s.speed = phase >= 45 && phase < 65 ? 6 : 0
        layer.step(dt, s, mood, w, phase >= 65 && phase < 90, graph, false, true)
        jaw.apply(layer)
        jaw.restore()
      }
    }
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    run(15000)
    const ticks = 1500
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const start = process.memoryUsage().heapUsed
      run(ticks)
      const delta = process.memoryUsage().heapUsed - start
      if (delta >= 0) least = Math.min(least, delta / ticks)
    }
    console.info('Face layer', least.toFixed(1), 'bytes per tick')
    expect(least).toBeLessThan(64)
    expect(p.array.every((v, i) => v === before[i])).toBe(true)
    f.dispose()
  })
})

// Stone's spires (src/features/stone-spires): that every spike of the game gets the new shape and gives it back, that they wear
// the material they wore, and that a spire keeps to the room of the spike it stands in for.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { EarthVisuals, spikeGeometry } from '../src/game/earth-visuals.ts'
import { SignatureVisuals } from '../src/game/signature-visuals.ts'
import { lay } from '../src/features/stone-spires/register.ts'
import { spire } from '../src/features/stone-spires/shape.ts'

vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
const undo: (() => void)[] = []
afterEach(() => undo.splice(0).forEach((f) => f()))

describe('the spikes of the game', () => {
  it('get the new shape, keep their material, and give the shape back', () => {
    const scene = new THREE.Scene()
    new EarthVisuals(scene, { dust: () => {} } as never)
    new SignatureVisuals(scene)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const all = scene.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh)
    const spikes = all.filter((o) => /^spike/.test(o.userData.construct))
    const old = all.map((o) => [o.geometry, o.material])
    expect(spikes.length).toBe(2)
    undo.push(lay(scene))
    expect(warn).not.toHaveBeenCalled()
    const crag = spikes[0].geometry
    // (what the rock's material reads of a corner)
    expect(Object.keys(crag.attributes).sort()).toEqual(Object.keys(spikeGeometry().attributes).sort())
    all.forEach((o, i) => {
      expect(o.geometry).toBe(spikes.includes(o) ? crag : old[i][0])
      expect(o.material).toBe(old[i][1])
    })
    undo.pop()!()
    all.forEach((o, i) => expect(o.geometry).toBe(old[i][0]))
  })
})

describe('a spire', () => {
  const s = spire()
  const box = (p: ArrayLike<number>) => {
    let [wide, low, high] = [0, 9, -9]
    for (let i = 0; i < p.length; i += 3) {
      wide = Math.max(wide, Math.hypot(p[i], p[i + 2]))
      low = Math.min(low, p[i + 1])
      high = Math.max(high, p[i + 1])
    }
    return { wide, low, high }
  }

  it('takes the room of the spike it stands in for', () => {
    const [now, was] = [box(s.position), box(spikeGeometry().attributes.position.array)]
    expect(now.wide).toBeLessThanOrEqual(was.wide + 1e-6)
    expect(now.wide).toBeGreaterThan(was.wide * 0.7)
    expect(now.low).toBeCloseTo(0, 5)
    expect(now.high).toBeGreaterThan(0.93)
    expect(now.high).toBeLessThanOrEqual(1)
  })

  it('is light enough for a phone, and every corner faces somewhere', () => {
    expect(s.position.length / 9).toBeLessThan(360)
    expect([...s.position, ...s.uv, ...s.rock].every(Number.isFinite)).toBe(true)
    for (let i = 0; i < s.normal.length; i += 3) expect(Math.hypot(s.normal[i], s.normal[i + 1], s.normal[i + 2])).toBeCloseTo(1, 4)
  })

  it('has its faces outward', () => {
    // the whole of it, as a closed shape, holds stone and not air
    let volume = 0
    const p = s.position
    for (let i = 0; i < p.length; i += 9) {
      volume += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])
    }
    expect(volume / 6).toBeGreaterThan(0.4)
  })
})

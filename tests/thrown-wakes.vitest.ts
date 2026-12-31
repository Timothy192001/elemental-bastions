// src/features/thrown-wakes: trails close once their shot has landed, rock does not glow, nothing else changes.
import * as THREE from 'three'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Effects as Spill } from '../src/features/astra-cast-vfx-light-spill/effects.ts'
import { Batch as SpillBatch } from '../src/features/astra-cast-vfx-light-spill/batch.ts'
import { CastEffects } from '../src/features/astra-ref-ability-cast-vfx/effects.ts'
import { Ribbons, limbTrack, makeStrip } from '../src/features/combat-trails-sparks/ribbons.ts'
import trails from '../src/features/combat-trails-sparks/register.ts'
import clarity from '../src/features/daylight-cast-clarity/register.ts'
import plugin from '../src/features/thrown-wakes/register.ts'
import { CLOSE, DUST, closing, shines } from '../src/features/thrown-wakes/rules.ts'
import { WAKE_FRAGMENT } from '../src/features/thrown-wakes/wake.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DT = 1 / 60
const ctx = {} as FeatureContext
let off: (() => void) | void
beforeEach(() => void (off = plugin.mount!(ctx)))
afterEach(() => {
  if (off) off()
  off = undefined
})
const without = <T>(what: () => T): T => {
  if (off) off()
  try {
    return what()
  } finally {
    off = plugin.mount!(ctx)
  }
}

/** A shot of `look` flies 20 m/s for 0.3 s and is then `gone` seconds past. The front half widths and strengths, row by row. */
function flown(gone: number, look = 3): { wide: number[]; strong: number[]; strip: ReturnType<typeof makeStrip> } {
  const r = new Ribbons()
  const strip = makeStrip()
  for (let i = 0; i < 18; i++) {
    r.step(DT)
    r.now.set([i * DT * 20, 1.2, 0, 1, 0.3])
    r.put(0, look)
  }
  for (let t = 0; t < gone - 1e-6; t += DT) r.step(DT)
  const n = r.write(strip)
  const wide: number[] = []
  const strong: number[] = []
  // (the first and the last row only join one ribbon to the next)
  for (let i = 1; i < n - 1; i++) {
    wide.push(Math.abs(strip.way[i * 8 + 3]))
    strong.push(strip.look[i * 8 + 2])
  }
  return { wide, strong, strip }
}

it('the rule: whole while it flies, a point soon after, and the old end is left as it was', () => {
  for (const along of [0, 0.2, 0.7, 1]) expect(closing(along, 0)).toBe(1)
  expect(closing(0, CLOSE.time)).toBe(0)
  expect(closing(0, 9)).toBe(0)
  for (let k = 0; k < 1; k += 0.05) expect(closing(k + 0.05, 0.03)).toBeGreaterThanOrEqual(closing(k, 0.03))
  expect(closing(CLOSE.reach, 1)).toBe(1)
  expect([shines(true, 'slab'), shines(true, 'face'), shines(true, 'stream'), shines(false, 'bolt')]).toEqual([false, false, true, true])
})

it('a ribbon is cut off square no longer once its shot has landed', () => {
  // in flight it is as it always was, to the last number
  const now = flown(0)
  const then = without(() => flown(0))
  expect(now.strip).toEqual(then.strip)
  expect(now.wide[0]).toBeGreaterThan(0.29)
  // three frames after: a point in front, all there in the middle; before, the front was the widest place of all
  const old = without(() => flown(3 * DT))
  expect(old.wide[0]).toBe(Math.max(...old.wide))
  const landed = flown(3 * DT)
  expect(landed.wide[0]).toBeLessThan(0.01)
  expect(landed.strong[0]).toBeLessThan(0.01)
  expect(Math.max(...landed.wide)).toBeGreaterThan(0.15)
  // no step in its outline
  for (let i = 1; i < landed.wide.length; i++) expect(Math.abs(landed.wide[i] - landed.wide[i - 1])).toBeLessThan(0.09)
  // and its tail end is not touched
  expect(landed.wide.at(-2)).toBe(old.wide.at(-2))
})

it('dust is wider than the ribbon was, has no dark band behind it, and a limb of Stone draws as before', () => {
  const was = without(() => flown(0, 2))
  expect(flown(0, 2).wide[3]).toBeCloseTo(was.wide[3] * DUST, 5)
  expect(flown(0, 2).strong).toEqual(was.strong)
  const undo = clarity.mount!({ scene: new THREE.Scene(), hook: () => null } as unknown as FeatureContext) as () => void
  const band = (look: number, track = 0): number => {
    const r = clarity.now!.ribbons
    const strip = makeStrip()
    r.clear()
    for (let i = 0; i < 10; i++) {
      r.step(DT)
      r.now.set([i * 0.3, 1.2, 0, 1, 0.3])
      r.put(track, look)
    }
    r.write(strip)
    return Math.abs(strip.way[2 * 4 + 3]) * strip.look[2 * 4 + 2]
  }
  expect(band(2)).toBe(0)
  expect(band(3)).toBeCloseTo(0.3, 5)
  expect(band(2, limbTrack(0, 0))).toBeCloseTo(0.3, 5)
  undo()
})

type Frame = Parameters<CastEffects['sync']>
type Shot = Frame[0][number]
const bodies = { part: () => false } as unknown as Frame[1]
const shot = (el: string, kind: string): Shot => ({ id: 1, kind, phase: 'live', x: 0, y: 1.3, z: 0, r: 0.4, el, pt: 0.2, vx: 18, vz: 0, len: 4, yaw: 0 } as unknown as Shot)

function cast(el: string, kind: string, lands = false): { n: number; front: number; lit: number } {
  const fx = new CastEffects(new THREE.Scene())
  const s = shot(el, kind)
  for (let i = 0; i < 8; i++) {
    s.x = i * 0.4
    fx.sync([s], bodies, 1 / 30)
  }
  if (lands) fx.sync([], bodies, DT)
  const g = fx.batch.mesh.geometry
  const out = { n: fx.batch.mesh.visible ? g.instanceCount : 0, front: g.attributes.span.getY(0), lit: fx.flight.light.intensity }
  fx.dispose()
  return out
}

it('a thrown rock has no glow and no light; everything else keeps its own, and its trail runs out to nothing', () => {
  expect(without(() => cast('earth', 'slab')).n).toBeGreaterThan(3)
  expect(cast('earth', 'slab')).toMatchObject({ n: 0, lit: 0 })
  for (const el of ['fire', 'water', 'air']) {
    expect(cast(el, 'bolt')).toEqual(without(() => cast(el, 'bolt')))
    expect(without(() => cast(el, 'bolt', true)).front).toBeGreaterThan(0.8)
    expect(cast(el, 'bolt', true).front).toBe(0)
  }
})

it('nor has it one from the light spill', () => {
  const count = (el: string): number => {
    const fx = new Spill()
    fx.sync([shot(el, 'slab')] as unknown as Parameters<Spill['sync']>[0], bodies as unknown as Parameters<Spill['sync']>[1], DT)
    const n = fx.batch.mesh.visible ? (fx.batch.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount : 0
    fx.batch.dispose()
    return n
  }
  expect(without(() => count('earth'))).toBe(3)
  expect([count('earth'), count('fire')]).toEqual([0, 3])
})

it('paints the ribbon of combat-trails-sparks anew, with the inputs it has, and puts everything back', () => {
  if (off) off()
  const scene = new THREE.Scene()
  const undo = trails.mount!({ scene, hook: () => null } as unknown as FeatureContext) as () => void
  const { material } = trails.now!.pictures.ribbons
  const before = { shader: material.fragmentShader, row: Ribbons.prototype['row'], fly: Spill.prototype['fly'], shot: CastEffects.prototype['shot'], put: SpillBatch.prototype.put }
  off = plugin.mount!(ctx)
  expect(material.fragmentShader).toBe(WAKE_FRAGMENT)
  const asked = [...WAKE_FRAGMENT.matchAll(/uniform \w+ (\w+);/g)].map((m) => m[1])
  for (const u of asked) expect(material.uniforms).toHaveProperty(u)
  expect(before.shader).toContain('varying vec4 vLook;')
  off!()
  off = undefined
  expect(material.fragmentShader).toBe(before.shader)
  expect({ shader: material.fragmentShader, row: Ribbons.prototype['row'], fly: Spill.prototype['fly'], shot: CastEffects.prototype['shot'], put: SpillBatch.prototype.put }).toEqual(before)
  undo()
})

it('makes next to no garbage', () => {
  const r = new Ribbons()
  const strip = makeStrip()
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      r.step(DT)
      // (thrown for 20 frames, gone for 10)
      if (i % 30 < 20) for (let t = 0; t < 8; t++) {
        r.now[0] = (i % 30) * 0.33
        r.now[1] = 1.2
        r.now[2] = t
        r.now[3] = 1
        r.now[4] = 0.3
        r.put(t, t & 3)
      }
      r.write(strip)
    }
  }
  const heap = (): number => process.memoryUsage().heapUsed
  const cost = (): number => {
    run(3000)
    const got: number[] = []
    for (let k = 0; k < 9; k++) {
      const h = heap()
      run(300)
      got.push((heap() - h) / 300)
    }
    return got.sort((a, b) => a - b)[4]
  }
  const was = without(cost)
  const now = cost()
  console.log(`thrown-wakes: eight trails cost ${now.toFixed(0)} bytes a picture, ${was.toFixed(0)} without it`)
  expect(now - was).toBeLessThan(200)
})

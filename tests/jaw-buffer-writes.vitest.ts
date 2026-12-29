import { readFileSync } from 'node:fs'
import { BufferAttribute, DynamicDrawUsage, Matrix4, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { Jaw } from '../src/features/astra-dynamic-facial-expressions/jaw.ts'
import expressions from '../src/features/astra-dynamic-facial-expressions/register.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import tracking from '../src/features/combat-eye-tracking/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/jaw-buffer-writes/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = { mode: 'duel', phase: 'play' } as FeatureContext
const original = Jaw.prototype.apply, restore = Jaw.prototype.restore
const dt = 1 / 60
const cleanup: (() => void)[] = []

beforeEach(() => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
})
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(Jaw.prototype.apply).toBe(original)
  expect(Jaw.prototype.restore).toBe(restore)
})

async function rig(name: string) {
  const raw = readFileSync(new URL('../public/models/forge/fighters/' + name + '.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')
  sculptHero(scene)
  const meshes = ['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => scene.getObjectByName(n) as SkinnedMesh)
  keepParts(scene, markParts(meshes))
  const face = HeroFace.find(scene, 26)!
  cleanup.push(() => face.dispose())
  return { face, skin: meshes[0] }
}

it.each(['air', 'earth', 'fire', 'stone', 'water'])('matches the original pose, shading and restore on %s', async name => {
  const { face, skin } = await rig(name)
  const jaw = Jaw.fit(face.root)!
  face.update(dt, makeCaptainState())
  cleanup.push(plugin.mount!(ctx) as () => void)
  const attrs = [skin.geometry.attributes.position, skin.geometry.attributes.color] as BufferAttribute[]
  const rest = attrs.map(a => a.array.slice())
  for (const motion of [{ open: 0, cheek: 0.85 }, { open: 0.23, cheek: 0.4 }, { open: 1, cheek: 0 }]) {
    const draw = (apply: typeof original) => {
      for (const a of attrs) {
        a.clearUpdateRanges()
        if (motion.open) a.addUpdateRange(0, 3)
      }
      const versions = attrs.map(a => a.version)
      apply.call(jaw, motion)
      return attrs.map((a, i) => ({
        bytes: Buffer.from(a.array.buffer.slice(0)),
        ranges: a.updateRanges.map(r => ({ ...r })),
        uploads: a.version - versions[i],
      }))
    }
    const reference = draw(original)
    restore.call(jaw)
    const actual = draw(jaw.apply)
    jaw.restore(true)
    for (const [i, a] of attrs.entries()) {
      expect(actual[i].bytes.equals(reference[i].bytes)).toBe(true)
      expect(actual[i].ranges).toEqual(reference[i].ranges)
      expect(actual[i].uploads).toBe(1)
      expect(a.array.every((v, j) => v === rest[i][j])).toBe(true)
    }
  }
})

it('uses direct reads on private floats and preserves conversion on packed colours', async () => {
  const { face, skin } = await rig('fire')
  const jaw = Jaw.fit(face.root)!
  const motion = { open: 0.8, cheek: 0.4 }
  const shared = skin.geometry
  const sharedVersion = shared.attributes.position.version
  cleanup.push(plugin.mount!(ctx) as () => void)
  jaw.apply(motion)
  expect(shared.attributes.position.version).toBe(sharedVersion)
  face.update(dt, makeCaptainState())
  const p = skin.geometry.attributes.position as BufferAttribute
  const reads = vi.spyOn(p, 'getX')
  jaw.apply(motion)
  expect(reads).not.toHaveBeenCalled()
  jaw.restore()
  const tint = new BufferAttribute(new Uint8Array(p.count * 4).fill(240), 4, true).setUsage(DynamicDrawUsage)
  skin.geometry.setAttribute('color', tint)
  jaw.apply(motion)
  expect(tint.array.some(v => v < 240)).toBe(true)
  expect(tint.array.every((v, i) => i % 4 !== 3 || v === 240)).toBe(true)
  jaw.restore()
  expect(tint.array.every(v => v === 240)).toBe(true)
})

it('restores the old detail level after a mesh swap and an unmount mid-pose', async () => {
  const { face, skin } = await rig('stone')
  const jaw = Jaw.fit(face.root)!
  const shared = skin.geometry
  face.update(dt, makeCaptainState())
  const own = skin.geometry
  const p = own.attributes.position as BufferAttribute
  const before = p.array.slice()
  const sharedVersion = shared.attributes.position.version
  const motion = { open: 0.6, cheek: 0.4 }
  const stop = plugin.mount!(ctx) as () => void
  try {
    jaw.apply(motion)
    expect(p.array.some((v, i) => v !== before[i])).toBe(true)
    skin.geometry = shared
    jaw.restore(true)
    expect(p.array.every((v, i) => v === before[i])).toBe(true)
    expect(shared.attributes.position.version).toBe(sharedVersion)
    skin.geometry = own
    jaw.apply(motion)
  } finally {
    stop()
  }
  jaw.restore(true)
  expect(p.array.every((v, i) => v === before[i])).toBe(true)
})

it('keeps a moving rig under 6,000 bytes per tick with the jaw and eyes active together', async () => {
  for (const layer of [expressions, realism, tracking, plugin]) cleanup.push(layer.mount!(ctx) as () => void)
  const { face } = await rig('fire')
  const lib = fighter('fire')
  const drive = new MotionDrive(new MotionBody(face.root, lib.rest, lib))
  const s = Object.assign(makeCaptainState(), { foeDist: 3, speed: 4.5 })
  const matrix = new Matrix4().elements
  const run = () => {
    for (let i = 0; i < 240; i++) {
      s.lookYaw = 0.5 * Math.cos(i * 0.11)
      matrix[12] += s.speed * dt
      drive.wish(1, 0, false)
      drive.follow(matrix, dt)
      drive.update(dt, s)
      face.update(dt, s)
    }
  }
  for (let i = 0; i < 40; i++) run()
  const samples: number[] = []
  for (let i = 0; i < 33 && samples.length < 11; i++) {
    const start = process.memoryUsage().heapUsed
    run()
    const delta = process.memoryUsage().heapUsed - start
    if (delta > 0) samples.push(delta / 240)
  }
  expect(samples).toHaveLength(11)
  const median = samples.sort((a, b) => a - b)[5]
  console.info('Moving rig with gaze and jaw', Math.round(median), 'bytes/tick')
  expect(median).toBeLessThan(6000)
}, 60_000)

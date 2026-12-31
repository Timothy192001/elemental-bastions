import { readFileSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { CaptainLod, dressBody, levelBody, makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { lightFace } from '../src/game/hero-skin.ts'
import * as settings from '../src/game/settings.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { restWeights } from '../src/features/hero-facial-expressions/face-shape.ts'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/astra-brow-compression/register.ts'
import { Relief } from '../src/features/astra-brow-compression/relief.ts'

const ctx = { hook: () => ({ quality: 'low' }) } as unknown as FeatureContext
const original = HeroFace.prototype.update
let off: () => void
let change: (s: settings.Settings) => void
const high = { ...settings.getSettings(), quality: 'high' as const, reduceMotion: false }
beforeEach(() => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  vi.spyOn(settings, 'getSettings').mockReturnValue(high)
  vi.spyOn(settings, 'onSettingsChange').mockImplementation(fn => { change = fn; return () => {} })
  off = plugin.mount!(ctx) as () => void
})
afterEach(() => {
  off()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(HeroFace.prototype.update).toBe(original)
})

async function fighter(id: string) {
  const bytes = readFileSync('public/models/forge/fighters/' + id + '.glb')
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  const meshes: T.SkinnedMesh[] = []
  scene.traverse(o => { if (o instanceof T.SkinnedMesh) meshes.push(o) })
  sculptHero(scene)
  const names = markParts(meshes)
  levelBody(scene)
  keepParts(scene, names)
  const materials = meshes.map(m => m.material as T.MeshPhysicalMaterial)
  for (const m of materials) lightFace(m)
  dressBody(scene, materials)
  return scene
}

function wear(root: T.Group) {
  const lod = new CaptainLod(root)
  lod.set(0)
  const mesh = root.getObjectByName('Skin') as T.SkinnedMesh
  const source = mesh.geometry
  const face = HeroFace.find(root)!
  const state = makeCaptainState()
  function tick(n = 1) {
    for (let i = 0; i < n; i++) face.update(1 / 60, state)
    return mesh.geometry.attributes.astraBrow as T.InstancedBufferAttribute
  }
  return { face, mesh, source, state, tick }
}

it('isolates two simultaneous draws sharing skin and material, including a resting blink', async () => {
  const root = await fighter('fire')
  const a = wear(root), b = wear(root.clone())
  expect(b.mesh.material).toBe(a.mesh.material)
  expect(b.source).toBe(a.source)
  a.state.blocking = true
  const pressed = a.tick(48)
  b.face.clock['nextBlink'] = 0
  const idle = b.tick(6)
  expect(b.face.clock.blink).toBe(1)
  expect(pressed).not.toBe(idle)
  expect(idle.getY(0)).toBe(0)
  expect(pressed.getY(0)).toBeGreaterThan(0.5)
  expect(a.source.attributes.astraBrow).toBeUndefined()
  expect(a.mesh.geometry.attributes.position).not.toBe(b.mesh.geometry.attributes.position)
  a.face.dispose()
  expect(a.mesh.geometry).toBe(a.source)
  expect(pressed.getY(0)).toBe(0)
  expect(b.tick()).toBe(idle)
  b.face.dispose()
})

it.each(['air', 'earth', 'stone', 'water', 'fire'])('measures %s through guard lift, charge and a detail swap during recovery', async id => {
  const { mesh, source, face, tick } = wear(await fighter(id))
  const weights = restWeights()
  const step = vi.spyOn(face.clock, 'step').mockReturnValue(weights)
  weights.knit = 0.92
  const signal = tick()
  const focus = signal.getY(0)
  weights.inner = 0.48
  const guard = tick().getY(0)
  expect(guard).toBeGreaterThan(focus + 0.15)
  weights.inner = -0.32
  weights.knit = 1.18
  const charge = tick().getY(0)
  expect(charge).toBeGreaterThan(0.85)
  expect(signal.getX(0)).toBeGreaterThan(1500)
  const own = mesh.geometry, pos = own.attributes.position
  weights.knit = 0.83
  const falling = tick().getY(0)
  expect(falling).toBeLessThan(charge)
  const coarse = new T.BufferGeometry()
  coarse.attributes = { ...source.attributes }
  coarse.setIndex(new T.BufferAttribute(source.index!.array.slice(0, 300), 1))
  mesh.geometry = coarse
  weights.knit = 0.68
  expect(tick()).toBe(signal)
  expect(signal.getY(0)).toBeGreaterThan(0)
  expect(signal.getY(0)).toBeLessThan(falling)
  expect(mesh.geometry.attributes.position).toBe(pos)
  expect(coarse.attributes.astraBrow).toBeUndefined()
  mesh.geometry = source
  weights.knit = 0
  expect(tick().getY(0)).toBe(0)
  expect(mesh.geometry).toBe(own)
  expect(step).toHaveBeenCalledTimes(6)
  face.dispose()
  expect(own.attributes.astraBrow).toBeUndefined()
})

it('keeps the original skin lighting and suppresses relief without recompiling', async () => {
  const { mesh, tick, state, face } = wear(await fighter('water'))
  const m = mesh.material as T.Material, key = m.customProgramCacheKey(), version = m.version
  const sh = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  expect(sh.uniforms.uPores).toBeDefined()
  expect(sh.uniforms.uTeamRim).toBeDefined()
  expect(sh.vertexShader).toContain('attribute vec2 astraBrow')
  const f = sh.fragmentShader
  const at = f.indexOf('normal = normalize(normal - load')
  expect(at).toBeGreaterThan(f.indexOf('tbn * vec3(pore.rg'))
  expect(at).toBeLessThan(f.indexOf('#include <lights_physical_fragment>'))
  expect(f).toContain('smoothstep(0.85, 2.8, pixel)')
  state.charging = true
  expect(tick(50).getY(0)).toBeGreaterThan(0)
  change({ ...high, reduceMotion: true })
  expect(tick().getY(0)).toBe(0)
  change({ ...high, quality: 'low' })
  expect(tick().getY(0)).toBe(0)
  change(high)
  plugin.onModeChange!(ctx, 'city')
  expect(tick().getY(0)).toBe(0)
  plugin.onModeChange!(ctx, 'duel')
  expect(tick().getY(0)).toBeGreaterThan(0)
  expect(m.version).toBe(version)
  expect(m.customProgramCacheKey()).toBe(key)
  off()
  expect(sh.uniforms.uBrowDetail.value).toBe(0)
  expect(mesh.geometry.attributes.astraBrow).toBeUndefined()
  expect(m.customProgramCacheKey()).not.toContain('|astra-brow')
  face.dispose()
})

it('skips an unmarked skin and a head without measured landmarks', async () => {
  const root = await fighter('fire')
  const mesh = root.getObjectByName('Skin') as T.SkinnedMesh
  delete (mesh.material as T.Material).userData.heroSkin
  const a = wear(root)
  expect(a.tick()).toBeUndefined()
  expect(HeroFace.find(new T.Group())).toBeNull()
  a.face.dispose()
})

it('samples only the posed buffers and reuses its draw record', async () => {
  const { face, mesh, tick, state } = wear(await fighter('air'))
  state.blocking = true
  tick(60)
  const relief = Relief.fit(face)!
  const pos = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal
  const p0 = pos.array.slice(), n0 = n.array.slice()
  const run = (count: number) => {
    for (let i = 0; i < count; i++) relief.sample(i % 2 === 0)
  }
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  run(30000)
  let least = Infinity
  for (let k = 0; k < 4; k++) {
    gc()
    const start = process.memoryUsage().heapUsed
    run(10000)
    least = Math.min(least, (process.memoryUsage().heapUsed - start) / 10000)
  }
  console.info(`Brow sampling: ${least.toFixed(2)} bytes per tick`)
  expect(least).toBeLessThan(32)
  expect(pos.array.every((x, i) => x === p0[i])).toBe(true)
  expect(n.array.every((x, i) => x === n0[i])).toBe(true)
  relief.clear()
  face.dispose()
})

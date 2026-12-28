import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { setFlagsFromString } from 'node:v8'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, expect, it, vi } from 'vitest'
import { HeroPaint } from '../src/bases/hero/paint.ts'
import { Finishes } from '../src/features/astra-character-realism/materials.ts'
import { Surfaces } from '../src/features/astra-face-realism/materials.ts'
import plugin from '../src/features/astra-realistic-character-skin/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainLod, COAT, dressBody, levelBody } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { finishSkin, lightFace } from '../src/game/hero-skin.ts'
import * as settings from '../src/game/settings.ts'

const ctx = { hook: () => ({ quality: 'low' }) } as unknown as FeatureContext
const original = { parts: CaptainLod.prototype.parts, set: CaptainLod.prototype.set }
const tier = COAT.strength.value
let off: (() => void) | undefined

afterEach(() => {
  off?.()
  off = undefined
  COAT.strength.value = tier
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(CaptainLod.prototype.parts).toBe(original.parts)
  expect(CaptainLod.prototype.set).toBe(original.set)
})

function mount() {
  off = plugin.mount!(ctx) as () => void
}

function compile(m: T.Material) {
  const sh = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

function actor() {
  const skin = new T.MeshPhysicalMaterial({ name: 'skin', map: new T.Texture() })
  finishSkin(skin)
  lightFace(skin)
  const eye = new T.MeshPhysicalMaterial()
  eye.userData.heroEyes = true
  const plain = new T.MeshPhysicalMaterial({ name: 'skin', map: skin.map })
  const geometry = new T.BoxGeometry().translate(0,1.65,0)
  const lod = new CaptainLod(new T.Group())
  Object.assign(lod, { meshes: [skin, plain, eye].map(m => ({
    mesh: new T.SkinnedMesh(geometry,m), geos: [geometry],
  })) })
  return { lod, skin, plain }
}

it.each(['stone', 'fire', 'air', 'water', 'earth'])('fits %s through real level selection and keeps the portrait layers', async id => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const bytes = readFileSync('public/models/forge/fighters/' + id + '.glb')
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length), '')
  sculptHero(scene)
  levelBody(scene)
  const lod = new CaptainLod(scene)
  const parts = lod.parts()
  const materials = parts.map(p => p.mesh.material as T.MeshPhysicalMaterial)
  for (const m of materials) lightFace(m)
  dressBody(scene, materials)
  const face = new Surfaces()
  face.apply(parts)
  const skin = materials.find(m => m.userData.heroSkin)!
  const otherKeys = materials.filter(m => m !== skin).map(m => m.customProgramCacheKey())
  mount()
  lod.set(0)
  const match = compile(skin)
  expect(match.uniforms.uDermisEye.value).toBeGreaterThan(1500)
  expect(match.uniforms.uDermisEye.value).toBeLessThan(1800)
  expect(match.uniforms.uRimCol).toBeDefined()
  expect(match.uniforms.uPores).toBeDefined()
  expect(match.vertexShader).toContain('vComplexion')
  expect(match.vertexShader).toContain('vDermis =')
  expect(match.vertexShader.indexOf('vDermis =')).toBeLessThan(match.vertexShader.indexOf('#include <skinning_vertex>'))
  expect(materials.filter(m => m !== skin).map(m => m.customProgramCacheKey())).toEqual(otherKeys)
  new HeroPaint(scene)
  const paint = skin.onBeforeCompile
  const city = new Finishes()
  city.add(skin, { face: new T.Vector3(), eyes: new T.Vector4(), tint: new T.Color(), skin })
  lod.parts()
  const base = compile(skin)
  expect(base.uniforms.uHeroSkin).toBeDefined()
  expect(base.uniforms.uAstraTile).toBeDefined()
  for (const sh of [match, base]) {
    const src = sh.fragmentShader
    expect(src.match(/float fleck =/g)).toHaveLength(1)
    expect(src.indexOf('float fleck =')).toBeLessThan(src.indexOf('#include <lights_physical_fragment>'))
    const sun = src.indexOf('getDirectionalLightInfo(')
    const shadow = src.indexOf('getShadow(',sun)
    const wrap = src.indexOf('vec3 scatter = wrap')
    expect(sun).toBeGreaterThan(0)
    expect(shadow).toBeGreaterThan(sun)
    expect(wrap).toBeGreaterThan(shadow)
    expect(wrap).toBeLessThan(src.indexOf('RE_Direct(',sun))
    expect(src).toContain('UNROLLED_LOOP_INDEX == 0')
    expect(src).toContain('uTeamRim')
  }
  city.dispose(true)
  off!()
  off = undefined
  expect(base.uniforms.uDermisDetail.value).toBe(-1)
  expect(compile(skin).uniforms.uDermisDetail).toBeUndefined()
  expect(skin.onBeforeCompile).toBe(paint)
  face.dispose()
})

it('uses one program across city, adaptive match quality and changes to settings', () => {
  const initial = settings.getSettings()
  let change!: (s: settings.Settings) => void
  const stop = vi.fn()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...initial, quality: 'auto' })
  vi.spyOn(settings, 'onSettingsChange').mockImplementation(fn => { change = fn; return stop })
  const { lod, skin, plain } = actor()
  const before = skin.onBeforeCompile, key = skin.customProgramCacheKey()
  mount()
  lod.parts()
  const version = skin.version
  const detail = compile(skin).uniforms.uDermisDetail
  COAT.strength.value = 1
  expect(detail.value).toBe(1)
  plugin.onModeChange!(ctx,'city')
  expect(detail.value).toBe(0)
  plugin.onModeChange!(ctx,'duel')
  expect(detail.value).toBe(1)
  COAT.strength.value = 0
  expect(detail.value).toBe(0)
  change({ ...initial, quality: 'high', reduceMotion: true })
  expect(detail.value).toBe(1)
  change({ ...initial, quality: 'low' })
  expect(detail.value).toBe(0)
  expect(skin.version).toBe(version)
  expect(skin.customProgramCacheKey()).toBe(key+'|astra-dermis')
  expect(compile(plain).fragmentShader).toBe(T.ShaderLib.physical.fragmentShader)
  skin.dispose()
  expect(skin.onBeforeCompile).toBe(before)
  expect(skin.customProgramCacheKey()).toBe(key)
  off!()
  off = undefined
  expect(stop).toHaveBeenCalledTimes(1)
})

it('adds no frame callback and keeps repeated level selection allocation free', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const { lod, skin } = actor()
  mount()
  expect(plugin.update).toBeUndefined()
  lod.set(0)
  const version = skin.version
  const detail = compile(skin).uniforms.uDermisDetail
  function tick(n: number) {
    let sum = 0
    for (let i = 0; i < n; i++) {
      lod.set(0)
      sum += detail.value
    }
    return sum
  }
  tick(50000)
  let best = Infinity
  for (let i = 0; i < 5; i++) {
    gc()
    const start = process.memoryUsage().heapUsed
    tick(20000)
    const bytes = (process.memoryUsage().heapUsed-start)/20000
    if (bytes >= 0) best = Math.min(best,bytes)
  }
  console.info(`Skin level selection and quality read used ${best.toFixed(2)} bytes per tick`)
  expect(best).toBeLessThan(2)
  expect(skin.version).toBe(version)
})

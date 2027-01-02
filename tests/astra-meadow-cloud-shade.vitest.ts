import * as THREE from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import plugin from '../src/features/astra-meadow-cloud-shade/register.ts'
import { Turf } from '../src/features/ref-vibrant-arena-atmosphere/turf.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { currentMap, useMap } from '../src/game/maps.ts'
import { buildNature, detailGround, GROUND_DETAIL, rockDetail } from '../src/game/nature.ts'

const first = currentMap().id
const strength = GROUND_DETAIL.cloud.value
const clock = GROUND_DETAIL.cloudT.value
let off: (() => void) | void

// Keep the real periodic noise pixels. Card painting and photo downloads
// aren't needed to exercise the game's instance buffers and shader hooks.
beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => {
    const canvas = {
      pixels: new Uint8ClampedArray(0),
      getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h) }),
        putImageData(image: ImageData) { canvas.pixels = image.data },
        createLinearGradient: () => ({ addColorStop() {} }),
        beginPath() {}, closePath() {}, stroke() {}, fill() {}, save() {}, restore() {},
        moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {}, translate() {}, rotate() {},
      }),
    }
    return canvas
  } })
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
})

afterEach(() => {
  off?.()
  off = undefined
  GROUND_DETAIL.cloud.value = strength
  GROUND_DETAIL.cloudT.value = clock
  useMap(first)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function compile(m: THREE.Material) {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader
}

// Evaluate the two emitted GLSL expressions against the real, repeating
// canvas texture at level zero. CanvasTexture flips Y on upload.
function light(source: string, uniforms: THREE.WebGLProgramParametersWithUniforms['uniforms']) {
  const code = source.replace(/\s/g, '')
  const drift = /vec2cw=\(w-vec2\(([\d.]+),([\d.]+)\)\*uCloudT\)\*([\d.]+);/
  const mask = /floatcs=smoothstep\(([\d.]+),([\d.]+),texture2D\(tPatch,cw\+([\d.]+)\)\.r\*([\d.]+)\+texture2D\(tPatch,cw\*([\d.]+)\+([\d.]+)\)\.r\*([\d.]+)\);/
  expect(code).toMatch(drift)
  expect(code).toMatch(mask)
  const [, dx, dz, scale] = drift.exec(code)!.map(Number)
  const [, low, high, offsetA, weightA, frequency, offsetB, weightB] = mask.exec(code)!.map(Number)
  const { pixels, width: n } = uniforms.tPatch.value.image
  const index = (i: number) => (i % n + n) % n
  const red = (x: number, y: number) => pixels[4 * (index(x) + n * index(y))] / 255
  function sample(u: number, v: number) {
    const x = u * n - 0.5, y = (1 - v) * n - 0.5
    const i = Math.floor(x), j = Math.floor(y)
    const row = (k: number) => THREE.MathUtils.lerp(red(i, k), red(i + 1, k), x - i)
    return THREE.MathUtils.lerp(row(j), row(j + 1), y - j)
  }
  expect(code).toContain('1.0-uCloud*cs;')
  return (x: number, z: number) => {
    const t = uniforms.uCloudT.value
    const u = (x - dx * t) * scale, v = (z - dz * t) * scale
    const a = sample(u + offsetA, v + offsetA)
    const b = sample(u * frequency + offsetB, v * frequency + offsetB)
    return 1 - uniforms.uCloud.value * THREE.MathUtils.smoothstep(a * weightA + b * weightB, low, high)
  }
}

it.each(['drowned-field', 'kagami-caldera'])('tracks the terrain on %s through wind, time and tier changes', (id) => {
  useMap(id)
  const scene = new THREE.Scene()
  const ctx = { scene } as FeatureContext
  const existing = id === 'drowned-field'
  if (!existing) off = plugin.mount!(ctx)
  const nature = buildNature(scene)
  if (existing) off = plugin.mount!(ctx)
  const turf = new Turf(scene)
  const ground = new THREE.MeshStandardMaterial()
  const detail = detailGround(ground)
  const soil = compile(ground)
  const mesh = scene.children.find(o => o instanceof THREE.InstancedMesh && o.material.alphaTest === 0.35) as THREE.InstancedMesh
  const m = mesh.material as THREE.MeshStandardMaterial
  const grass = compile(m)
  const patches = compile(turf.mesh.material)
  const vs = grass.vertexShader, fs = grass.fragmentShader
  expect(vs).toContain('meadowLight((modelMatrix * instanceMatrix[3]).xz)')
  expect(vs).toMatch(/if \(uCloud > 0.0\)[^]*return 1.0 - uCloud \* cs;\s*}\s*return 1.0;/)
  expect(vs.indexOf('vMeadowLight =')).toBeLessThan(vs.indexOf('float gg = ebGust'))
  expect(vs).toContain('transformed.xz +=')
  expect(fs).toMatch(/float ebHead[^]*vGust \* 0.55[^]*diffuseColor.rgb \*= vMeadowLight;[^]*diffuseColor.rgb \* uBladeGlow/)
  expect(fs).not.toContain('texture2D(tPatch')
  expect(patches.fragmentShader).toContain('diffuseColor.rgb *= meadowLight(vMeadowXZ)')
  expect(soil.uniforms.tPatch).toBe(rockDetail().tPatch)
  for (const shader of [grass, patches]) {
    for (const name of ['uCloud', 'uCloudT', 'tPatch']) expect(shader.uniforms[name]).toBe(soil.uniforms[name])
  }

  const terrain = light(soil.fragmentShader, soil.uniforms)
  const cards = light(vs, grass.uniforms)
  const turfLight = light(patches.fragmentShader, patches.uniforms)
  const keys = () => [m.customProgramCacheKey(), m.version, turf.mesh.material.customProgramCacheKey(), turf.mesh.material.version]
  const original = keys()
  const values = new Set<number>()
  for (const tier of ['high', 'low', 'medium', 'high'] as const) {
    nature.setDetail(tier)
    GROUND_DETAIL.cloud.value = tier === 'low' ? 0 : currentMap().look!.cloudShadow!
    for (const t of [0, 2.5, 13, 25.75, 54, 180]) {
      nature.update(t, { x: 0, y: 2, z: 0 })
      expect(grass.uniforms.uCloudT.value).toBe(t)
      for (const [x, z] of [[0, 0], [-13.4, 28], [30, -30], [17, 39]]) {
        const expected = terrain(x, z)
        expect(cards(x, z)).toBeCloseTo(expected, 9)
        expect(turfLight(x, z)).toBeCloseTo(expected, 9)
        if (tier === 'low') expect(expected).toBe(1)
        else values.add(expected)
      }
    }
    expect(keys()).toEqual(original)
    // A cold compilation on Low must produce the same sources as one on High.
    const nextGrass = compile(m)
    const nextTurf = compile(turf.mesh.material)
    expect(nextGrass.vertexShader).toBe(vs)
    expect(nextGrass.fragmentShader).toBe(fs)
    expect(nextTurf.vertexShader).toBe(patches.vertexShader)
    expect(nextTurf.fragmentShader).toBe(patches.fragmentShader)
  }
  expect(values.has(1)).toBe(true)
  expect(values.size).toBeGreaterThan(4)
  expect(plugin.update).toBeUndefined()
  turf.dispose()
  detail.dispose()
})

it('wraps a shared material once, skips leaf cards and restores hooks on disposal or unmount', () => {
  const scene = new THREE.Scene()
  const m = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), alphaTest: 0.35 })
  const prior = m.onBeforeCompile
  const key = m.customProgramCacheKey = () => 'field'
  function add(material: THREE.Material) {
    const cell = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, 1)
    cell.userData.onTerrain = true
    scene.add(cell)
  }
  off = plugin.mount!({ scene } as FeatureContext)
  add(m)
  const version = m.version
  add(m)
  expect(m.version).toBe(version)
  expect(m.customProgramCacheKey()).toBe('field|meadow-cards')
  // This plain cutout has the same threshold as grass, but no blade shader.
  const plain = compile(m)
  expect(plain.vertexShader).toBe(THREE.ShaderLib.standard.vertexShader)
  expect(plain.fragmentShader).toBe(THREE.ShaderLib.standard.fragmentShader)
  expect(plain.uniforms.uCloud).toBeUndefined()
  const leaves = new THREE.MeshStandardMaterial({ map: m.map, alphaTest: 0.4 })
  add(leaves)
  expect(leaves.onBeforeCompile).toBe(prior)
  m.dispose()
  expect(m.onBeforeCompile).toBe(prior)
  expect(m.customProgramCacheKey).toBe(key)
  add(m)
  expect(m.onBeforeCompile).not.toBe(prior)
  off?.()
  off = undefined
  add(m)
  expect(m.onBeforeCompile).toBe(prior)
  expect(m.customProgramCacheKey).toBe(key)
})

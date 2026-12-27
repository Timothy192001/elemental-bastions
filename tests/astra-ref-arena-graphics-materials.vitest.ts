import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import plugin from '../src/features/astra-ref-arena-graphics-materials/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { RIM } from '../src/game/captain.ts'
import { chargeNow, showCharge } from '../src/game/hold-charge.ts'
import { currentMap, useMap } from '../src/game/maps.ts'
import { detailGround } from '../src/game/nature.ts'
import * as settings from '../src/game/settings.ts'

const original = RIM.color.value.clone()
const firstMap = currentMap().id
let off: (() => void) | void
afterEach(() => {
  off?.()
  off = undefined
  RIM.color.value.copy(original)
  showCharge(chargeNow.match, false)
  useMap(firstMap)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function field() {
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight()
  const shadow = new THREE.MeshBasicMaterial({ opacity: 0.9 })
  const geometry = new THREE.PlaneGeometry()
  geometry.setAttribute('aBlob', new THREE.InstancedBufferAttribute(new Float32Array(2), 1))
  scene.add(sun, new THREE.InstancedMesh(geometry, shadow, 2))
  const options = settings.getSettings()
  vi.spyOn(settings, 'getSettings').mockReturnValue(options)
  const state = { scene, mode: 'duel', phase: 'intro', weather: 'clear', hook: () => state.weather }
  const ctx = state as unknown as FeatureContext
  off = plugin.mount!(ctx)
  const turf = new THREE.MeshStandardMaterial({ name: 'vibrant-turf' })
  scene.add(new THREE.Mesh(new THREE.BufferGeometry(), turf))
  const step = () => plugin.update!(ctx, 1 / 60)
  return { scene, state, step, sun, shadow, turf, options }
}

// Use the game's real terrain material, with a memory canvas and its initial
// placeholder textures. No WebGL context or downloads are needed.
function ground(scene: THREE.Scene, id: string) {
  useMap(id)
  vi.stubGlobal('document', { createElement: () => ({
    getContext: () => ({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h) }),
      putImageData() {},
    }),
  }) })
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  const m = new THREE.MeshStandardMaterial()
  const detail = detailGround(m)
  const before = m.onBeforeCompile
  const group = new THREE.Group()
  group.name = 'ground'
  group.add(new THREE.Mesh(new THREE.BufferGeometry(), m))
  const version = m.version
  scene.add(group)
  const compile = () => {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
    m.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
    return shader.uniforms
  }
  const u = compile()
  const remove = () => {
    group.removeFromParent()
    expect(m.onBeforeCompile).toBe(before)
    detail.dispose()
  }
  return { m, u, compile, remove, version }
}

it('clears both stone scans without changing the ground program, mask, pool relief or river bed', () => {
  const { scene, state, step } = field()
  const floor = ground(scene, 'ruined-plain')
  const u = floor.u
  const mask = u.tCourtMask.value
  const relief = u.nCourt.value
  const dust = u.uCourtMix.value.clone()
  const tint = u.uCourtTint.value.clone()
  step()
  expect(u.uCourtMix.value.x).toBeLessThan(dust.x / 3)
  expect(u.uLush.value).toBeGreaterThan(0.7)
  expect(u.uCourtTint.value.y).toBeGreaterThan(tint.y)
  const lit = u.uCourtTint.value.clone()
  expect(floor.compile().uCourtTint.value).toEqual(lit)
  expect(floor.m.customProgramCacheKey()).toBe('eb-ground-court')
  expect(floor.m.version).toBe(floor.version)
  expect(u.tCourtMask.value).toBe(mask)
  expect(u.nCourt.value).toBe(relief)
  state.mode = 'stand'
  step()
  expect(u.uCourtTint.value).toEqual(tint)
  expect(u.uCourtMix.value).toEqual(dust)
  expect(u.uLush.value).toBe(0)
  state.mode = 'trial'
  step()
  expect(u.uCourtTint.value).toEqual(lit)
  floor.remove()
  expect(u.uCourtTint.value).toEqual(tint)
  const shrine = ground(scene, 'drowned-field')
  expect(shrine.u.uCourtMix.value.y).toBeLessThan(currentMap().court!.moss)
  expect(shrine.u.uCourtMix.value.y).toBeGreaterThan(0)
  shrine.remove()
  const bed = ground(scene, 'tide-meadow')
  expect(bed.u.uCourtTint.value.toArray()).toEqual(currentMap().court!.tint)
  expect(bed.u.uCourtMix.value.x).toBe(currentMap().court!.dust)
  bed.remove()
})

it('respects weather, quiet hours, low quality, shadows off and a new sky on exit', () => {
  const { scene, step, state, sun, turf, shadow, options } = field()
  const cards = new THREE.MeshStandardMaterial({ alphaTest: 0.4, map: new THREE.Texture() })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('aBroad', new THREE.InstancedBufferAttribute(new Float32Array(1), 1))
  for (let i = 0; i < 2; i++) {
    const cell = new THREE.InstancedMesh(geo, cards, 1)
    cell.userData.onTerrain = true
    scene.add(cell)
  }
  const count = scene.children.length
  const key = sun.intensity
  const flash = RIM.flash
  step()
  const normal = shadow.opacity
  expect(normal).toBeLessThan(0.9)
  expect(cards.color.g).toBeGreaterThan(1)
  expect(turf.color.g).toBeGreaterThan(cards.color.g)
  const lit = turf.color.clone()
  expect(RIM.color.value.b).toBeGreaterThan(original.b)
  expect(sun.intensity).toBe(key)
  options.quality = 'low'
  options.reduceMotion = true
  step()
  expect(shadow.opacity).toBeLessThan(normal)
  sun.shadow.intensity = 0
  step()
  expect(shadow.opacity).toBe(0.9)
  expect(sun.shadow.intensity).toBe(0)
  state.weather = 'mist'
  sun.intensity *= 0.55
  step()
  expect(turf.color.g).toBe(1)
  expect(RIM.color.value).toEqual(original)
  state.weather = 'clear'
  sun.intensity = key
  options.timeOfDay = 'dusk'
  step()
  expect(cards.color.g).toBe(1)
  options.timeOfDay = 'noon'
  step()
  expect(turf.color).toEqual(lit)
  expect(RIM.flash).toBe(flash)
  expect(scene.children.length).toBe(count)
  const incoming = new THREE.Color(0.4, 0.6, 0.9)
  RIM.color.value.copy(incoming)
  off?.()
  off = undefined
  expect(RIM.color.value).toEqual(incoming)
  expect(turf.color.g).toBe(1)
  expect(cards.color.g).toBe(1)
})

it('keeps the same draws and materials during charge and hold', () => {
  const { scene, state, step, turf } = field()
  state.phase = 'play'
  step()
  const count = scene.children.length
  const version = turf.version
  const run = (charging: boolean) => {
    for (let i = 0; i < 4096; i++) {
      showCharge(chargeNow.match, true, 'flame', charging ? (i % 70) / 70 : 1)
      step()
    }
  }
  for (const charging of [true, false]) {
    for (let i = 0; i < 5; i++) run(charging)
    const samples: number[] = []
    for (let i = 0; i < 9; i++) {
      const heap = process.memoryUsage().heapUsed
      run(charging)
      samples.push((process.memoryUsage().heapUsed - heap) / 4096)
    }
    const bytes = samples.sort((a, b) => a - b)[4]
    console.log(`Arena materials ${charging ? 'charge' : 'hold'} ${bytes.toFixed(2)} bytes/tick`)
    expect(bytes).toBeGreaterThanOrEqual(0)
    expect(bytes).toBeLessThan(64)
  }
  expect(scene.children.length).toBe(count)
  expect(turf.version).toBe(version)
})

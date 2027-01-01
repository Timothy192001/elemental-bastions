import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, expect, it, vi } from 'vitest'
import plugin, { fold } from '../src/features/mouth-shadow/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainLod, dressBody, levelBody } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { lightFace } from '../src/game/hero-skin.ts'

const { parts, set } = CaptainLod.prototype
let off: void | (() => void)
afterEach(() => {
  off?.()
  off = undefined
  vi.unstubAllGlobals()
  expect(CaptainLod.prototype.parts).toBe(parts)
  expect(CaptainLod.prototype.set).toBe(set)
})

function compile(m: T.Material) {
  const sh = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

it.each(['air', 'earth', 'fire', 'stone', 'water'])('shades only the lip fold on %s through level changes', async id => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const bytes = readFileSync('public/models/forge/fighters/' + id + '.glb')
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  sculptHero(scene)
  levelBody(scene)
  const lod = new CaptainLod(scene)
  const all = lod.parts()
  const materials = all.map(p => p.mesh.material as T.MeshStandardMaterial)
  for (const m of materials) lightFace(m)
  dressBody(scene, materials)
  const skin = materials.find(m => m.userData.heroSkin)!
  const eyes = materials.find(m => m.userData.heroEyes)!
  const { position, uv } = all[materials.indexOf(skin)].geo.attributes
  const eyeBox = new T.Box3().setFromBufferAttribute(all[materials.indexOf(eyes)].geo.attributes.position as T.BufferAttribute)
  const eyeY = (eyeBox.min.y + eyeBox.max.y) / 2
  let inside = 0
  for (let i = 0; i < position.count; i++) {
    const x = (uv.getX(i) - fold.u) / fold.radiusU
    const y = (uv.getY(i) - fold.v) / fold.radiusV
    if (x * x + y * y >= 1) continue
    // Hands share this texture. Bound the entire feathered region in the bind pose.
    expect(Math.abs(position.getX(i))).toBeLessThan(0.028)
    expect(eyeY - position.getY(i)).toBeGreaterThan(0.058)
    expect(eyeY - position.getY(i)).toBeLessThan(0.085)
    expect(position.getZ(i)).toBeGreaterThan(0.065)
    inside++
  }
  expect(inside).toBeGreaterThan(20)

  const original = compile(skin), key = skin.customProgramCacheKey()
  const others = materials.filter(m => m !== skin)
  const keys = others.map(m => m.customProgramCacheKey())
  off = plugin.mount!({} as FeatureContext)
  lod.set(0)
  const version = skin.version
  lod.parts()
  lod.set(1)
  lod.set(0)
  expect(skin.version).toBe(version)
  expect(skin.customProgramCacheKey()).toBe(key + '|mouth-shadow')
  expect(others.map(m => m.customProgramCacheKey())).toEqual(keys)
  const sh = compile(skin)
  expect(sh.vertexShader).toBe(original.vertexShader)
  expect(sh.uniforms.uPores).toBeDefined()
  expect(sh.uniforms.uRimCol).toBeDefined()
  expect(sh.fragmentShader).toMatch(/vec3 outgoingLight =[\s\S]*vec2 lipUV =[\s\S]*#include <opaque_fragment>/)
  if (id === 'air') skin.dispose()
  else {
    off?.()
    off = undefined
  }
  expect(skin.customProgramCacheKey()).toBe(key)
  expect(compile(skin).fragmentShader).toBe(original.fragmentShader)
})

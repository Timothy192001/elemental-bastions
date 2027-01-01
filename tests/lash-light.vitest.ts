import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { CaptainLod } from '../src/game/captain.ts'
import { reader, splitGlb } from '../src/game/motion-glb.ts'
import plugin from '../src/features/lash-light/register.ts'

const proto = CaptainLod.prototype
const { parts, set } = proto
let off: () => void
let list: ReturnType<CaptainLod['parts']>
beforeEach(() => {
  list = []
  proto.parts = () => list
  off = plugin.mount!({} as never) as () => void
})
afterEach(() => {
  off()
  proto.parts = parts
  expect(proto.set).toBe(set)
})

function add(name = 'hair', part = 2) {
  const geo = new THREE.BufferGeometry()
  geo.userData.parts = { names: ['Hair', 'Brows', 'Lashes'], of: new Uint8Array([part]) }
  const material = new THREE.MeshPhysicalMaterial({ name, alphaTest: 0.38, map: new THREE.Texture() })
  list.push({ mesh: new THREE.SkinnedMesh(geo, material), geo })
  return material
}

function compile(m: THREE.Material, fragmentShader = THREE.ShaderLib.physical.fragmentShader) {
  const sh = { fragmentShader }
  m.onBeforeCompile(sh as never, null as never)
  return sh.fragmentShader
}

it('isolates both lash strips from every brow and scalp triangle in the shipped outfits', () => {
  const material = add()
  new CaptainLod(new THREE.Group()).parts()
  const mask = compile(material).match(/vMapUv.y > ([\d.]+) && vMapUv.x > ([\d.]+)/)!
  const v = Number(mask[1]), u = Number(mask[2])
  const dir = 'public/models/forge/fighters/'
  const files = readdirSync(dir).filter(file => file.endsWith('.glb'))
  expect(files.length).toBeGreaterThanOrEqual(15)
  for (const file of files) {
    const bytes = readFileSync(dir + file)
    const { json, bin } = splitGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer)
    const read = reader(json, bin)
    for (const name of ['Lashes', 'Brows', 'Hair']) {
      const node = json.nodes!.find(n => n.name === name)!
      const part = json.meshes![node.mesh!].primitives[0]
      const uv = read(part.attributes.TEXCOORD_0)
      let minU = 1, minV = 1, maxU = 0, maxV = 0
      for (let i = 0; i < uv.length; i += 2) {
        minU = Math.min(minU, uv[i])
        maxU = Math.max(maxU, uv[i])
        minV = Math.min(minV, uv[i + 1])
        maxV = Math.max(maxV, uv[i + 1])
      }
      if (name === 'Lashes') {
        expect(minU > u && minV > v && minV < 0.9375 && maxV > 0.9375, file).toBe(true)
      } else expect(maxU <= u || maxV <= v, file + ' ' + name).toBe(true)
    }
  }
})

it('preserves prior light layers, the alpha cut and tone mapping across detail changes', () => {
  const m = add()
  m.onBeforeCompile = sh => { sh.fragmentShader = '// prior\n' + sh.fragmentShader }
  m.customProgramCacheKey = () => 'prior'
  const lod = new CaptainLod(new THREE.Group())
  lod.set(1)
  const version = m.version
  for (let i = 0; i < 30; i++) {
    lod.parts()
    lod.set(i % 3)
  }
  expect(m.version).toBe(version)
  expect(m.customProgramCacheKey()).toBe('prior|lash-light')
  const text = compile(m)
  expect(text.startsWith('// prior')).toBe(true)
  expect(text.split('vec3 lashGlint')).toHaveLength(2)
  expect(text.indexOf('vec3 lashGlint')).toBeGreaterThan(text.indexOf('vec3 outgoingLight'))
  expect(text.indexOf('vec3 lashGlint')).toBeLessThan(text.indexOf('#include <opaque_fragment>'))
  const original = THREE.ShaderLib.physical.fragmentShader
  const output = original.indexOf('#include <opaque_fragment>')
  expect(text.startsWith('// prior\n' + original.slice(0, output))).toBe(true)
  expect(text.endsWith(original.slice(output))).toBe(true)
  expect(compile(m, 'other shader')).toBe('// prior\nother shader')
})

it('leaves other head materials and unrelated hair alone', () => {
  const other = [add('eyes'), add('skin'), add('hair', 0), add('hair', 1), add(), add()]
  other[4].map = null
  other[5].alphaTest = 0
  new CaptainLod(new THREE.Group()).parts()
  for (const m of other) expect(compile(m)).toBe(THREE.ShaderLib.physical.fragmentShader)
})

it('releases disposed materials and removes the layer beneath a later hook', () => {
  const a = add(), b = add()
  const previous = a.onBeforeCompile, key = a.customProgramCacheKey
  new CaptainLod(new THREE.Group()).parts()
  a.dispose()
  expect(a.onBeforeCompile).toBe(previous)
  expect(a.customProgramCacheKey).toBe(key)
  const before = b.onBeforeCompile
  const later = b.onBeforeCompile = (sh, r) => before.call(b, sh, r)
  off()
  expect(b.onBeforeCompile).toBe(later)
  expect(compile(b)).toBe(THREE.ShaderLib.physical.fragmentShader)
  expect(b.customProgramCacheKey()).not.toContain('lash-light')
})

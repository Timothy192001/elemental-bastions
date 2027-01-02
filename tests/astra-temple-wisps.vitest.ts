import { readFileSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { CaptainLod, COAT } from '../src/game/captain.ts'
import { locks } from '../src/features/astra-temple-wisps/locks.ts'
import plugin, { coverage } from '../src/features/astra-temple-wisps/register.ts'

// Keep the shipped geometry, labels and bind matrices, with no browser image decoder.
async function fighter(id: string) {
  const loader = new GLTFLoader().register(parser => {
    for (const m of parser.json.materials) {
      delete m.pbrMetallicRoughness
      delete m.normalTexture
      delete m.occlusionTexture
      delete m.extensions
    }
    return { name: 'shape-only' }
  })
  const f = readFileSync(`public/models/forge/fighters/${id}.glb`)
  const root = (await loader.parseAsync(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength), '')).scene
  const meshes: THREE.SkinnedMesh[] = []
  root.traverse(o => { if (o instanceof THREE.SkinnedMesh) meshes.push(o) })
  const labels = markParts(meshes)
  const hair = root.getObjectByName('Hair') as THREE.SkinnedMesh
  const same = meshes.filter(m => m.material === hair.material)
  hair.geometry = mergeGeometries(same.map(m => m.geometry))
  for (const m of same) if (m !== hair) m.removeFromParent()
  keepParts(root, labels)
  root.userData.fadeU = { value: 1 }
  const parts = meshes.filter(m => m.parent).map(mesh => ({ mesh, geo: mesh.geometry }))
  const lod = new CaptainLod(root)
  lod.parts = () => parts
  return { root, parts, hair, lod, head: root.getObjectByName('Head')! }
}

describe('temple wisps', () => {
  it('fits repeatable distinct tapers to the exposed hairstyles and clears the lowered hood', async () => {
    const dye = new THREE.Color(0.1, 0.05, 0.02)
    for (const id of ['fire', 'air_battlegear', 'water_samurai']) {
      const { parts, hair, root } = await fighter(id)
      const geo = locks(parts, hair.geometry, dye)!
      const pos = geo.getAttribute('position')
      expect(pos.array).toEqual(locks(parts, hair.geometry, dye)!.getAttribute('position').array)
      expect(geo.index!.count / 3).toBeLessThan(700)
      const eyes = (root.getObjectByName('Eyes') as THREE.Mesh).geometry.boundingBox!
      const eye = (eyes.min.y + eyes.max.y) / 2
      const tips = []
      for (let i = 0; i < pos.count; i += 43) {
        const a = new THREE.Vector3().fromBufferAttribute(pos, i)
        const tip = new THREE.Vector3().fromBufferAttribute(pos, i + 42)
        const width = (j: number) => new THREE.Vector3().fromBufferAttribute(pos, j)
          .distanceTo(new THREE.Vector3().fromBufferAttribute(pos, j + 3))
        expect(geo.getAttribute('color').getW(i)).toBe(0)
        expect(geo.getAttribute('color').getW(i + 24)).toBeGreaterThan(0.9)
        expect(width(i + 36)).toBeLessThan(width(i) * 0.3)
        expect(tip.y).toBeLessThan(eye)
        expect(tip.y).toBeGreaterThan(eye - 0.042)
        expect(Math.abs(tip.x)).toBeGreaterThan(Math.abs(a.x))
        expect(Math.abs(tip.x)).toBeLessThan(0.11)
        expect(tip.z).toBeLessThan(0.05)
        tips.push(tip)
      }
      for (const side of [-1, 1]) {
        const own = tips.filter(t => side * t.x > 0)
        expect(own.some(t => t.z > 0), id).toBe(true)
        expect(own.some(t => t.z < -0.04), id).toBe(true)
      }
      expect(new Set(tips.map(t => t.y)).size).toBeGreaterThan(3)
    }
  })

  it('ignores raised hoods, cropped hair and missing hair, including merged brows and lashes', async () => {
    for (const id of ['water', 'air', 'stone_battlegear']) {
      const { parts, hair } = await fighter(id)
      expect(locks(parts, hair.geometry, new THREE.Color()), id).toBeNull()
    }
    const { hair, parts } = await fighter('fire')
    hair.geometry.userData.parts.names[hair.geometry.userData.parts.names.indexOf('Hair')] = 'Brows'
    expect(locks(parts, hair.geometry, new THREE.Color())).toBeNull()
  })

  it('follows the head, detaches on equipment changes and disposes its own resources', async () => {
    const { root, lod, head, hair, parts } = await fighter('fire')
    const original = CaptainLod.prototype.set
    const off = plugin.mount!({} as never) as () => void
    try {
      lod.set(1)
      const mesh = head.getObjectByName('temple-wisps') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
      expect(mesh.parent).toBe(head)
      expect(mesh.renderOrder).toBeGreaterThan(hair.renderOrder)
      expect(mesh.material.depthTest).toBe(true)
      expect(mesh.material.transparent).toBe(true)
      const local = new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), 0)
      const bind = locks(parts, hair.geometry, new THREE.Color())!
      const anchor = new THREE.Vector3().fromBufferAttribute(bind.getAttribute('position'), 0)
      const inverse = hair.skeleton.boneInverses[hair.skeleton.bones.indexOf(head)]
      for (const yaw of [0, 0.64, -1.2]) {
        head.rotateY(yaw)
        root.updateMatrixWorld(true)
        const expected = anchor.clone().applyMatrix4(hair.bindMatrix).applyMatrix4(inverse).applyMatrix4(head.matrixWorld)
        expect(mesh.localToWorld(local.clone()).distanceTo(expected)).toBeLessThan(1e-6)
      }
      bind.dispose()
      let disposed = 0
      for (const resource of [mesh.material, mesh.geometry]) resource.addEventListener('dispose', () => disposed++)
      root.userData.gear = { info: { key: 'robes|own|headband+cloak|fire|true' } }
      lod.set(1)
      expect(mesh.parent).toBeNull()
      root.userData.gear.info.key = 'robes|own|cloak|fire|true'
      lod.set(1)
      expect(mesh.parent).toBe(head)
      root.userData.gear.info.hidden = ['Hair']
      lod.set(1)
      expect(mesh.parent).toBeNull()
      root.userData.gear.info.hidden = []
      lod.set(1)
      expect(mesh.parent).toBe(head)
      hair.visible = false
      lod.set(1)
      expect(mesh.parent).toBeNull()
      hair.visible = true
      lod.set(0)
      expect(head.children.filter(c => c.name === mesh.name)).toEqual([mesh])
      lod.set(3)
      expect(mesh.visible).toBe(false)
      lod.set(1)
      expect(mesh.visible).toBe(true)
      expect(disposed).toBe(0)
      const scene = new THREE.Scene()
      scene.add(root)
      scene.remove(root)
      expect(mesh.parent).toBeNull()
      expect(disposed).toBe(2)
    } finally { off() }
    expect(CaptainLod.prototype.set).toBe(original)
  })

  it('fades smoothly, follows the material dye and stays within the per-frame budget', async () => {
    const { lod, head, hair } = await fighter('fire')
    const off = plugin.mount!({} as never) as () => void
    const before = COAT.strength.value
    try {
      lod.set(1)
      const mesh = head.getObjectByName('temple-wisps') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
      const camera = new THREE.PerspectiveCamera(60, 1, 0.02, 100)
      const renderer = { domElement: { height: 390 } } as THREE.WebGLRenderer
      const scene = new THREE.Scene()
      head.updateWorldMatrix(true, false)
      camera.position.setFromMatrixPosition(head.matrixWorld)
      camera.position.z += 1
      camera.updateMatrixWorld()
      const draw = () => mesh.onBeforeRender(renderer, scene, camera, mesh.geometry, mesh.material, null as never)
      const mat = hair.material as THREE.MeshStandardMaterial
      mat.color.setHex(0x753211)
      draw()
      expect(mesh.material.color).toEqual(mat.color)
      expect(mesh.material.opacity).toBe(1)
      expect([20, 40, 75, 110, 300].map(coverage)).toEqual([0, 0, 0.5, 1, 1])
      camera.position.z += 9
      camera.updateMatrixWorld()
      draw()
      expect(mesh.material.opacity).toBe(0)
      expect(mesh.geometry.drawRange.count).toBe(0)
      camera.position.z -= 9
      camera.updateMatrixWorld()
      draw()
      expect(mesh.geometry.drawRange.count).toBe(mesh.geometry.index!.count)
      COAT.strength.value = 0
      lod.set(1)
      expect(mesh.visible).toBe(false)
      COAT.strength.value = before
      setFlagsFromString('--expose-gc')
      const gc = runInNewContext('gc')
      // Warm up the same moving-camera batches that we measure. A single
      // long loop can optimise mid-call and then deoptimise on return.
      const ticks = 4096
      const run = () => {
        for (let i = 0; i < ticks; i++) {
          lod.set(1)
          camera.matrixWorld.elements[14] = head.matrixWorld.elements[14] + 3 + i % 50 / 100
          draw()
        }
      }
      for (let i = 0; i < 40; i++) run()
      let least = Infinity
      for (let i = 0; i < 6; i++) {
        gc()
        const start = process.memoryUsage().heapUsed
        run()
        const bytes = (process.memoryUsage().heapUsed - start) / ticks
        if (bytes >= 0) least = Math.min(least, bytes)
      }
      console.info(`Temple wisps: ${least.toFixed(1)} bytes a tick`)
      expect(least).toBeLessThan(128)
    } finally {
      COAT.strength.value = before
      off()
    }
    expect(head.getObjectByName('temple-wisps')).toBeUndefined()
  })
})

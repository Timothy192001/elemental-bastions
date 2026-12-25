import assert from 'node:assert/strict'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { reader, splitGlb } from '../../game/motion-glb.ts'
import { sculptHero } from '../../game/hero-face.ts'
import { lightFace } from '../../game/hero-skin.ts'
import { disposePortraitMaps } from './portrait.ts'

const { readFileSync } = await import('node:fs' as string) as { readFileSync(url: URL): Uint8Array }
for (const fighter of ['earth', 'stone', 'air', 'water', 'fire']) {
  for (const outfit of ['', '_battlegear', '_samurai']) {
    const scene = new THREE.Group()
    scene.name = fighter + outfit
    const bytes = readFileSync(new URL(`../../../public/models/forge/fighters/${scene.name}.glb`, import.meta.url))
    const { json, bin } = splitGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
    const data = reader(json, bin)
    const meshes: THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>[] = []
    for (const node of json.nodes!) {
      if (!node.name || !/^(Skin|Hair|Eyes|Brows|Lashes|Hood|HoodTrim)$/.test(node.name)) continue
      const prim = json.meshes![node.mesh!].primitives[0]
      const g = new THREE.BufferGeometry()
      for (const [key, attribute] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['TEXCOORD_0', 'uv'], ['COLOR_0', 'color']] as const) {
        if (key in prim.attributes) {
          const arr = data(prim.attributes[key])
          g.setAttribute(attribute, new THREE.BufferAttribute(arr, arr.length / json.accessors![prim.attributes[key]].count))
        }
      }
      g.setIndex(Array.from(data(prim.indices!)))
      const part = new THREE.SkinnedMesh(g, new THREE.MeshPhysicalMaterial())
      part.name = node.name
      meshes.push(part)
      scene.add(part)
    }
    const skin = meshes.find(m => m.name === 'Skin')!
    const eyes = meshes.find(m => m.name === 'Eyes')!
    const before = skin.geometry.attributes.position.clone()
    const gaze = eyes.geometry.attributes.position.clone()
    sculptHero(scene)
    assert.ok(skin.material.userData.heroSkin && eyes.material.userData.heroEyes, scene.name)
    assert.deepEqual(eyes.geometry.attributes.position.array, gaze.array)
    assert.ok(eyes.material.map instanceof THREE.DataTexture && eyes.material.roughness < skin.material.roughness)
    const eye = eyes.geometry.boundingBox!.getCenter(new THREE.Vector3()).y
    const face = skin.geometry.attributes.position
    let sculpt = 0
    for (let i = 0; i < face.count; i++) {
      if (before.getY(i) < eye - 0.115) continue
      const d = Math.hypot(face.getX(i) - before.getX(i), face.getY(i) - before.getY(i), face.getZ(i) - before.getZ(i))
      sculpt = Math.max(sculpt, d)
    }
    assert.ok(sculpt > 0.001 && sculpt < 0.006, scene.name + ' restrained sculpt ' + sculpt)
    const body = new MeshBVH(skin.geometry)
    if (!outfit) {
      // Check the visible aperture through the lids, not just the eye mesh.
      const balls = new MeshBVH(eyes.geometry)
      for (const side of [-1, 1]) {
        let visible = 0
        for (let mm = -8; mm <= 8; mm++) {
          const ray = new THREE.Ray(new THREE.Vector3(side * 0.03, eye + mm / 1000, 0.2), new THREE.Vector3(0, 0, -1))
          const hit = balls.raycastFirst(ray, THREE.DoubleSide)
          if (hit && hit.distance < (body.raycastFirst(ray, THREE.DoubleSide)?.distance ?? Infinity)) visible++
        }
        assert.ok(visible >= 8, scene.name + ' visible iris and sclera')
      }
    }
    for (const m of meshes.filter(m => m.name.startsWith('Hood'))) {
      m.geometry.boundsTree = new MeshBVH(m.geometry)
      assert.ok(!body.intersectsGeometry(m.geometry, new THREE.Matrix4()), scene.name + ' skin intersects ' + m.name)
      const pos = m.geometry.attributes.position
      const rim = [Infinity, Infinity]
      for (let i = 0; i < pos.count; i++) {
        const x = Math.abs(pos.getX(i)), y = pos.getY(i) - eye, z = pos.getZ(i)
        assert.ok(Number.isFinite(x + y + z))
        if (z > 0.035 && Math.abs(y + 0.035) < 0.009) {
          const side = pos.getX(i) < 0 ? 0 : 1
          rim[side] = Math.min(rim[side], x)
        }
        if (fighter === 'fire') assert.ok(y < 0, 'lowered hood')
        if (y < -0.085 || y > 0.12 || z < 0) continue
        if (y < 0.025 && z > 0.035) assert.ok(x > 0.056, 'opening clears cheeks and brows')
        if (x < 0.045 && y > 0) assert.ok(y > 0.028 && z < 0.12, 'brim clears forehead without overhang')
      }
      if (!outfit && m.name === 'HoodTrim' && (fighter === 'earth' || fighter === 'stone'))
        assert.ok(rim.every(x => x < 0.078), scene.name + ' trim follows both cheeks')
    }
    skin.material.map = new THREE.Texture()
    lightFace(skin.material)
    const shader = { uniforms: {}, fragmentShader: THREE.ShaderLib.physical.fragmentShader }
    skin.material.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    assert.ok(shader.fragmentShader.includes('float bridge') && shader.fragmentShader.includes('float faceDot'))
  }
}
disposePortraitMaps()
console.log('Portrait geometry and shading passed on 15 outfits')

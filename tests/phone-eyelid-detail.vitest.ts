import { readFileSync } from 'node:fs'
import { FrontSide, Ray, SkinnedMesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshBVH } from 'three-mesh-bvh'
import { expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { CaptainLod, levelBody, lodsReady, makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { HeroFace, rememberParts } from '../src/features/hero-facial-expressions/hero-face.ts'
import plugin from '../src/features/phone-eyelid-detail/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

async function gale() {
  const bytes = readFileSync('public/models/forge/fighters/air.glb')
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  const meshes: SkinnedMesh[] = []
  scene.traverse(o => { if (o instanceof SkinnedMesh) meshes.push(o) })
  sculptHero(scene)
  const names = markParts(meshes)
  levelBody(scene)
  keepParts(scene, names)
  await lodsReady(scene)
  return scene
}

it('closes the phone mesh over both eyes without changing shared bodies, distant levels or gaze', async () => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const set = CaptainLod.prototype.set, update = HeroFace.prototype.update, dispose = HeroFace.prototype.dispose
  const off = plugin.mount!({} as FeatureContext) as () => void
  try {
    const root = await gale()
    const lod = new CaptainLod(root)
    const skin = root.getObjectByName('Skin') as SkinnedMesh
    const eyes = root.getObjectByName('Eyes') as SkinnedMesh
    const full = skin.geometry
    for (const part of lod.parts()) rememberParts(part.geo)
    lod.set(1)
    const phone = skin.geometry, eyeIndex = eyes.geometry.index
    expect(phone.index!.count).toBeLessThan(full.index!.count)
    const original = phone.index!
    const face = HeroFace.find(root)!
    const state = makeCaptainState()
    state.foeDist = 2
    face.clock['nextBlink'] = 0
    for (let i = 0; i < 6; i++) face.update(1 / 60, state)
    expect(face.clock.blink).toBe(1)
    expect(eyes.geometry.index === eyeIndex).toBe(true)
    expect(phone.index === original).toBe(true)
    const own = skin.geometry
    const gaze = eyes.geometry.attributes.position
    const lid = face['worn'].find(x => x.mesh === skin)!.morphs.lid!
    const reduced = new Set(original.array)
    const drawn = new Set(own.index!.array)
    expect(lid.verts.some(v => !reduced.has(v))).toBe(true)
    expect(lid.verts.every(v => drawn.has(v))).toBe(true)

    const visible = () => {
      // Use private index copies because BVH construction can reorder triangles.
      const lids = new MeshBVH(own.clone())
      const balls = new MeshBVH(eyes.geometry.clone())
      const ray = new Ray(new Vector3(), new Vector3(0, 0, -1))
      eyes.geometry.computeBoundingBox()
      const center = eyes.geometry.boundingBox!.getCenter(new Vector3())
      let count = 0
      for (let x = -51; x <= 51; x += 0.5) for (let y = -9; y <= 9; y += 0.5) {
        ray.origin.set(x / 1000, center.y + y / 1000, 0.2)
        const eye = balls.raycastFirst(ray, FrontSide)
        if (eye && eye.distance < (lids.raycastFirst(ray, FrontSide)?.distance ?? Infinity)) count++
      }
      return count
    }
    expect(visible()).toBe(0)
    expect(own.index === full.index).toBe(true)
    lod.set(2)
    const far = skin.geometry.index
    face.update(0, state)
    expect(skin.geometry.index === far).toBe(true)
    lod.set(1)
    face.update(0, state)
    expect(skin.geometry === own).toBe(true)
    expect(eyes.geometry.attributes.position === gaze).toBe(true)
    for (let i = 0; i < 14; i++) face.update(1 / 60, state)
    expect(visible()).toBeGreaterThan(300)

    // A change of kit can supply a trimmed level with the same attributes.
    const trimmed = phone.clone()
    trimmed.attributes = phone.attributes
    trimmed.setIndex([0, 1, 2])
    lod.through(g => g === phone ? trimmed : g)
    face.update(0, state)
    expect(skin.geometry.index === trimmed.index).toBe(true)
    lod.through(null)
    face.update(0, state)
    expect(skin.geometry.index === full.index).toBe(true)
    off()
    expect(own.index === original).toBe(true)
    face.dispose()
    expect(skin.geometry === phone).toBe(true)
  } finally {
    off()
    vi.unstubAllGlobals()
    expect(CaptainLod.prototype.set).toBe(set)
    expect(HeroFace.prototype.update).toBe(update)
    expect(HeroFace.prototype.dispose).toBe(dispose)
  }
}, 30000)

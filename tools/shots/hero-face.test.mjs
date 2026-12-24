// node --experimental-transform-types tools/shots/hero-face.test.mjs
// Load the shipped rigs, including the separate Stone models used in the base.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Raycaster, ShaderLib, Vector3 } from 'three'
import { buildBody, freshBody } from '../../src/game/bending-body.ts'
import { Finishes } from '../../src/hub/finish.ts'

globalThis.self = globalThis
globalThis.matchMedia = () => ({ matches: false })
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} })
const fetchBlob = globalThis.fetch
globalThis.fetch = (input, options) => String(input.url ?? input).startsWith('blob:')
  ? fetchBlob(input, options) : Promise.resolve(new Response(null, { status: 404 }))

// The procedural tiles only need a writable RGBA buffer.
globalThis.document = {
  createElement: () => ({
    getContext() {
      return {
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: image => { this.data = image.data },
      }
    },
  }),
}

for (const el of ['earth', 'stone', 'air', 'fire', 'water']) {
  for (const outfit of ['', '_battlegear', '_samurai']) {
    const name = el + outfit
    const bytes = readFileSync(new URL(`../../public/models/forge/fighters/${name}.glb`, import.meta.url))
    const [info, model] = await buildBody(bytes.buffer, 'site')
    assert.ok(model, name + ' ' + info.note)
    const cap = freshBody(model, el === 'stone' ? 'earth' : el)
    const skin = cap.root.getObjectByName('Skin')
    const eyes = cap.root.getObjectByName('Eyes')
    const meshes = cap.lod.parts().map(p => p.mesh)
    cap.root.updateMatrixWorld(true)
    const mat = skin.material
    assert.ok(mat.vertexColors && mat.normalMap && mat.roughnessMap, name)
    assert.equal(mat.emissive.getHex(), 0)
    assert.equal(mat.clearcoat, 0)
    assert.ok(mat.roughness >= 0.52 && mat.roughness <= 0.65)
    assert.ok(eyes.material.map.isCanvasTexture)
    assert.ok(Array.from(skin.geometry.attributes.normal.array).every(Number.isFinite))

    // Each pupil centre must be visible through its lid and the hood opening.
    const { uv, color } = eyes.geometry.attributes
    const pupils = new Set()
    for (let i = 0; i < uv.count; i++) {
      if (Math.hypot(uv.getX(i) - 0.5, uv.getY(i) - 0.5) > 0.001) continue
      if (color) assert.ok(color.getY(i) > 0.8, name)
      const p = eyes.getVertexPosition(i, new Vector3()).applyMatrix4(eyes.matrixWorld)
      pupils.add(Math.sign(p.x))
      for (const offset of [new Vector3(0, 0, 1), new Vector3(0.18, -0.18, 1), new Vector3(-0.22, 0.14, 1)]) {
        const ray = new Raycaster(p.clone().add(offset), offset.negate().normalize())
        assert.equal(ray.intersectObjects(meshes, false)[0]?.object.name, 'Eyes', name)
      }
    }
    assert.equal(pupils.size, 2, name)

    // Both the arena and the menu keep the shared skin detail after cloning.
    const check = () => {
      const shader = { ...ShaderLib.physical, uniforms: {} }
      mat.onBeforeCompile(shader)
      assert.ok(shader.uniforms.uPores.value.isCanvasTexture)
      assert.ok(shader.uniforms.uEbBounce)
      return shader.uniforms.uPores.value
    }
    const tile = check()
    const finishes = new Finishes()
    finishes.apply(cap, cap.id)
    assert.equal(check(), tile)
    assert.ok(mat.roughnessMap)
    finishes.dispose()
  }
}
console.log('Hero face passed for 12 faction outfits and 3 Stone variants')

// Small seamless detail tiles for the showcase. Keep the export's painted
// seams, folds and wear underneath, and let the shop dye the base colour.
import * as THREE from 'three'
import { toFaction } from '../bases/core/index.ts'
import { emblemSvg } from '../bases/factions/picker/emblems.ts'
import type { Captain } from '../game/captain.ts'
import type { ElementId } from '../game/elements.ts'

type Surface = 'cloth' | 'leather' | 'steel' | 'stone'
export const TRIM: Record<ElementId, number> = {
  fire: 0xcf693f, water: 0x5eacc6, earth: 0xb6a261, air: 0xb7ddda,
}

function tile(kind: Surface): THREE.CanvasTexture {
  const n = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(n, n)
  const height = new Float32Array(n * n)
  // Periodic noise at several scales, identical after every faction change.
  let seed = 71
  const noise = Float32Array.from(height, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296 - 0.5
  })
  const at = (x: number, y: number) => (x & 255) + (y & 255) * n
  const grain = (x: number, y: number, step: number) => {
    const u = x % step, v = y % step
    const a = at(x - u, y - v), b = at(x - u, y - v + step)
    const mix = THREE.MathUtils.lerp
    return mix(mix(noise[a], noise[at(x - u + step, y - v)], u / step),
      mix(noise[b], noise[at(x - u + step, y - v + step)], u / step), v / step)
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = at(x, y)
    const wear = grain(x, y, 32) + 0.6 * grain(x, y, 8)
    const fleck = noise[i]
    let relief: number
    if (kind === 'cloth') {
      // Alternating warp and weft crossing over one another.
      const over = ((x >> 2) + (y >> 2)) % 2
      relief = 0.32 * Math.sin(((over ? x : y) - 0.5) * Math.PI / 2) + 0.18 * fleck
    } else if (kind === 'leather') {
      relief = 0.24 - Math.abs(grain(x, y, 4) + grain(x, y, 2) * 0.55) + 0.18 * fleck
    } else if (kind === 'steel') {
      relief = 0.38 * noise[at(0, y)] + 0.15 * fleck
    } else {
      const value = 164 + 97 * wear + 45 * fleck + 48 * grain(x, y, 2)
      pixels.data.set([value, value, value, 255], i * 4)
      continue
    }
    height[i] = relief + 0.3 * wear
    // Pack tangent normal XY, roughness and linear albedo into one sample.
    pixels.data[i * 4 + 2] = 128 - 90 * relief + 70 * wear
    pixels.data[i * 4 + 3] = 203 + 68 * height[i]
  }
  if (kind !== 'stone') {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = at(x, y) * 4
      pixels.data[i] = 128 + 90 * (height[at(x - 1, y)] - height[at(x + 1, y)])
      pixels.data[i + 1] = 128 + 90 * (height[at(x, y + 1)] - height[at(x, y - 1)])
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return map
}

export function stoneMaterial(): THREE.MeshStandardMaterial {
  const map = tile('stone')
  map.repeat.set(3, 3)
  return new THREE.MeshStandardMaterial({ color: 0x61594f, map, bumpMap: map, bumpScale: 0.012, roughness: 0.93 })
}

export class Finishes {
  private readonly maps = new Map<Surface, THREE.Texture>()

  apply(cap: Captain, el: ElementId): void {
    // freshBody owns its materials. Its geometries and original maps are shared.
    const materials = new Set(cap.lod.parts().map(({ mesh }) => mesh.material))
    for (const m of materials) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue
      if (m.name === 'skin' && !m.userData.heroSkin) {
        m.metalness = 0
        m.roughness = 0.87
        m.roughnessMap = null
        continue
      }
      let kind: Surface
      if (/^(coat|under|wrap|trim)$/.test(m.name)) {
        kind = 'cloth'
        if (m.name === 'trim') m.color.setHex(TRIM[el])
        m.roughness = 0.94
        m.metalness = 0
      } else if (m.name === 'leather') {
        kind = 'leather'
        m.roughness = 0.76
        m.metalness = 0
      } else if (/^(metal|guard|armour)$/.test(m.name)) {
        kind = 'steel'
        m.metalness = 0.8
        m.roughness = 0.48
        if (m.name === 'metal') m.color.setHex(0xc5a078)
      } else continue
      if (!m.map) continue
      const detail = this.maps.get(kind) ?? tile(kind)
      this.maps.set(kind, detail)
      const previous = m.onBeforeCompile
      const key = m.customProgramCacheKey()
      m.customProgramCacheKey = () => key + '|menu-detail'
      m.onBeforeCompile = (shader, renderer) => {
        previous.call(m, shader, renderer)
        shader.uniforms.uDetail = { value: detail }
        shader.fragmentShader = 'uniform sampler2D uDetail;\n' + shader.fragmentShader
          .replace('#include <map_fragment>', `#include <map_fragment>
            vec4 grain = texture2D(uDetail, vMapUv * 3.0);
            diffuseColor.rgb *= grain.a * 1.25;`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            roughnessFactor = clamp(mix(roughnessFactor, roughness, 0.55) + (grain.b - 0.5) * 0.42, 0.28, 1.0);`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            #ifdef USE_NORMALMAP_TANGENTSPACE
              normal = normalize(normal + tbn * vec3((grain.rg - 0.5) * 0.75, 0.0));
            #endif`)
      }
    }
  }

  dispose(): void {
    for (const map of this.maps.values()) map.dispose()
    this.maps.clear()
  }
}

/** A bronze clasp on the title robe. Fit it to the mantle before posing,
 * so the pin follows the chest during a breath or a move preview. */
export function pinClasp(cap: Captain, el: ElementId): () => void {
  const chest = cap.root.getObjectByName('spine_03')!
  const origin = chest.getWorldPosition(new THREE.Vector3())
  origin.y += 0.04
  origin.z = 1
  const ray = new THREE.Raycaster(origin, new THREE.Vector3(0, 0, -1))
  const hit = ray.intersectObjects(cap.lod.parts().map(p => p.mesh), false)[0]
  if (!hit?.face) return () => {}

  const mark = emblemSvg(toFaction(el))
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" ')
    .replaceAll('currentColor', '#ffe0a4')
    .replace('><', '><rect width="64" height="64" stroke="none" fill="#382920"/><')
  const face = new THREE.TextureLoader().load('data:image/svg+xml,' + encodeURIComponent(mark))
  face.colorSpace = THREE.SRGBColorSpace
  const inset = new THREE.Mesh(new THREE.CircleGeometry(0.038, 40),
    new THREE.MeshStandardMaterial({ map: face, bumpMap: face, bumpScale: 0.001, metalness: 0.4, roughness: 0.48 }))
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.005, 10, 40),
    new THREE.MeshStandardMaterial({ color: 0xc39b68, metalness: 0.82, roughness: 0.38 }))
  inset.add(rim)
  const normal = hit.face.normal.transformDirection(hit.object.matrixWorld)
  inset.position.copy(hit.point).addScaledVector(normal, 0.006)
  inset.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
  chest.attach(inset)
  return () => {
    inset.removeFromParent()
    face.dispose()
    for (const part of [inset, rim]) {
      part.geometry.dispose()
      part.material.dispose()
    }
  }
}

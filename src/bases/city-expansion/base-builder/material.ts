// The one material of the custom base: three's own standard (PBR) material, fed from the painted array textures by a
// surface number on every vertex. Lights, shadows, fog and reflections all stay three's.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { Pool } from './pool.ts'
import { SURFACES, paintSurfaces, surfaceIndex } from './surfaces.ts'

export interface CityMaterial {
  material: THREE.MeshStandardMaterial
  /** How bright lit windows, lamps and coals are; 1 by day, more after dark. */
  setGlow(k: number): void
  release(): void
}

function arrayTexture(data: Uint8Array, size: number, srgb: boolean, anisotropy: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, size, size, SURFACES.length)
  t.format = THREE.RGBAFormat
  t.type = THREE.UnsignedByteType
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = anisotropy
  t.needsUpdate = true
  return t
}

function build(faction: FactionId, seed: number, size: number): { material: THREE.MeshStandardMaterial; glow: THREE.IUniform<number>; dispose: () => void } {
  const maps = paintSurfaces(faction, seed, size)
  const color = arrayTexture(maps.color, size, true, 8)
  const relief = arrayTexture(maps.relief, size, false, 4)
  const glow: THREE.IUniform<number> = { value: 1 }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })
  material.name = `base-builder-${faction}`
  material.customProgramCacheKey = () => 'eb-base-builder'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.ebbColor = { value: color }
    shader.uniforms.ebbRelief = { value: relief }
    shader.uniforms.ebbGlow = glow
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSurface;\nvarying vec2 vEbbUv;\nvarying float vEbbSurface;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvEbbUv = uv;\nvEbbSurface = aSurface;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2DArray ebbColor;
uniform sampler2DArray ebbRelief;
uniform float ebbGlow;
varying vec2 vEbbUv;
varying float vEbbSurface;`)
      .replace('#include <map_fragment>', `float ebbLayer = floor(vEbbSurface + 0.5);
vec4 ebbC = texture(ebbColor, vec3(vEbbUv, ebbLayer));
vec4 ebbR = texture(ebbRelief, vec3(vEbbUv, ebbLayer));
bool ebbLit = ebbLayer == ${surfaceIndex('glow')}.0;
diffuseColor.rgb *= ebbC.rgb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = ebbC.a;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ebbR.a;')
      .replace('#include <normal_fragment_maps>', `{
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  vec2 dtx = dFdx(vEbbUv), dty = dFdy(vEbbUv);
  vec3 a = cross(dpy, normal), b = cross(normal, dpx);
  vec3 T = a * dtx.x + b * dty.x, B = a * dtx.y + b * dty.y;
  float m = max(dot(T, T), dot(B, B));
  if (m > 0.0) {
    vec2 n = ebbR.xy * 2.0 - 1.0;
    float s = inversesqrt(m) * faceDirection;
    normal = normalize(T * (n.x * s) + B * (n.y * s) + normal * sqrt(max(0.05, 1.0 - dot(n, n))));
  }
}`)
      .replace('#include <emissivemap_fragment>', 'if (ebbLit) { totalEmissiveRadiance += vColor.rgb * ebbGlow; diffuseColor.rgb *= 0.15; }')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= ebbR.b;\nreflectedLight.indirectSpecular *= ebbR.b;\nreflectedLight.directDiffuse *= mix(1.0, ebbR.b, 0.4);')
  }
  return {
    material, glow,
    dispose() {
      material.dispose()
      color.dispose()
      relief.dispose()
    },
  }
}

type Made = ReturnType<typeof build>
export const materialPool = new Pool<Made>((made) => made.dispose())

/** The material of a faction and seed. Everyone who asks for the same one shares it; the last to let go frees it. */
export function cityMaterial(faction: FactionId, seed: number, size: number): CityMaterial {
  const key = `${faction}|${seed}|${size}`
  const made = materialPool.take(key, () => build(faction, seed, size))
  let held = true
  return {
    material: made.material,
    setGlow: (k) => void (made.glow.value = k),
    release() {
      if (held) materialPool.give(key)
      held = false
    },
  }
}

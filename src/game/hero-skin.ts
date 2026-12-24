import * as THREE from 'three'
import { portraitMap, skinRoughness, skyBounce } from '../art/astra-3d/portrait.ts'

const { smoothstep, lerp } = THREE.MathUtils

const irises: Record<string, number[]> = {
  earth: [114, 83, 51], stone: [100, 69, 44], fire: [68, 94, 84],
  air: [95, 89, 59], water: [60, 87, 105],
}

function irisMap(fighter: string): THREE.Texture {
  const iris = irises[fighter]
  const white = [222, 215, 204]
  return portraitMap(fighter, data => {
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const u = (x - 128) / 54, v = (y - 128) / 54
      const r = Math.hypot(u, v), a = Math.atan2(v, u)
      const fibre = 0.12 * Math.sin(73 * a + 4 * r) + 0.09 * Math.sin(129 * a - 7 * r)
        + 0.07 * Math.sin(31 * a + Math.sin(82 * a))
      const ring = (1 - 0.77 * smoothstep(r, 0.77, 1)) * (0.94 + fibre + 0.24 * v)
      const shade = (0.61 + 0.39 * smoothstep(v, -0.7, 0.1)) * (1 - 0.19 * smoothstep(r, 1, 2))
      // A small sky reflection survives even when the sun is behind the hood.
      const glint = 1 - smoothstep(Math.hypot(u + 0.29, v + 0.10), 0.10, 0.21)
        + 0.64 * (1 - smoothstep(Math.hypot(u - 0.32, v + 0.18), 0.03, 0.073))
      const i = (y * 256 + x) * 4
      for (let k = 0; k < 3; k++) {
        const pigment = lerp(9, iris[k] * ring, smoothstep(r, 0.38, 0.44))
        const base = lerp(pigment, white[k] * shade, smoothstep(r, 0.97, 1.05))
        data[i + k] = lerp(base, 255, glint)
      }
      data[i + 3] = 255
    }
  })
}

export function finishEyes(mat: THREE.MeshPhysicalMaterial, fighter: string): void {
  mat.map = irisMap(fighter)
  mat.roughness = 0.22
  mat.clearcoat = 0.4
  mat.clearcoatRoughness = 0.12
  mat.userData.heroEyes = true
}

// Pack tangent XY, local roughness and albedo variation into one linear
// sample. Keep the painter's complexion, stubble and larger normal detail.
function pores(): THREE.Texture {
  const n = 256
  return portraitMap('pores', data => {
    let seed = 107
    const noise = Float32Array.from({ length: n * n }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296 - 0.5
    })
    const at = (x: number, y: number) => (x & 255) + (y & 255) * n
    const height = new Float32Array(n * n)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = at(x, y)
      const patch = noise[at(x - 1, y)] + noise[at(x + 1, y)] + noise[at(x, y - 1)] + noise[at(x, y + 1)]
      const pore = smoothstep(noise[i] + patch * 0.19, 0.35, 0.68)
      height[i] = patch * 0.18 - pore
      data[4 * i + 2] = 148 + 15 * noise[i] - 6 * pore + 4 * patch
      data[4 * i + 3] = 224 + 8 * patch + 12 * noise[i] - 26 * pore
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = 4 * at(x, y)
      data[i] = 128 + 18 * (height[at(x - 1, y)] - height[at(x + 1, y)])
      data[i + 1] = 128 + 18 * (height[at(x, y - 1)] - height[at(x, y + 1)])
    }
  })
}

export function finishSkin(mat: THREE.MeshPhysicalMaterial): void {
  mat.userData.heroSkin = true
  mat.roughness = 0.59
  mat.metalness = mat.clearcoat = 0
  mat.specularIntensity = 0.32
  mat.aoMapIntensity = 0.55
  mat.sheen = 0.26
  mat.sheenColor.setRGB(0.065, 0.022, 0.014)
  mat.sheenRoughness = 0.75
}

// Called on the fighter's material clone, before marks, fade and arena light.
export function lightFace(mat: THREE.MeshStandardMaterial): void {
  const skin = mat.userData.heroSkin
  if (!skin && !mat.userData.heroEyes) return
  const detail = skin && mat.map ? pores() : null
  mat.customProgramCacheKey = () => skin ? 'eb-hero-skin' : 'eb-hero-eyes'
  mat.onBeforeCompile = sh => {
    if (skin && detail) {
      sh.uniforms.uPores = { value: detail }
      sh.fragmentShader = 'uniform sampler2D uPores;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec4 pore = texture2D(uPores, vMapUv * 12.0);
          // Blend the two dark beard edges into the stubble below the lip.
          vec2 chin = vec2(abs(vMapUv.x - 0.482), vMapUv.y);
          float beard = smoothstep(0.50, 0.53, chin.y) * (1.0 - smoothstep(0.59, 0.63, chin.y))
            * (1.0 - smoothstep(0.053, 0.084, chin.x));
          vec3 stubble = texture2D(map, vec2(0.568 + chin.x, chin.y)).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, stubble * diffuse, beard * 0.68);
          diffuseColor.rgb *= pore.a * (255.0 / 224.0);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          ${skinRoughness}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          #ifdef USE_NORMALMAP_TANGENTSPACE
            normal = normalize(normal + tbn * vec3(pore.rg * 2.0 - 1.0, 0.0));
          #endif`)
    }
    // Bounce the scene's own sky into the hood. It follows the time of day
    // and fades with the ambient light, even in a fully shadowed courtyard.
    sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
      ${skyBounce(skin)}`)
  }
}

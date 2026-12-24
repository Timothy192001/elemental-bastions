import * as THREE from 'three'

const { smoothstep, lerp } = THREE.MathUtils

// Small, repeatable maps shared by every outfit. The canvas rows follow glTF
// UVs (top to bottom). Headless animation tools can keep the embedded maps.
function paint(size: number, draw: (data: Uint8ClampedArray) => void): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const pixels = ctx.createImageData(size, size)
  draw(pixels.data)
  ctx.putImageData(pixels, 0, 0)
  const map = new THREE.CanvasTexture(canvas)
  map.flipY = false
  map.anisotropy = 4
  return map
}

const irises: Record<string, number[]> = {
  earth: [114, 83, 51], stone: [100, 69, 44], fire: [68, 94, 84],
  air: [95, 89, 59], water: [60, 87, 105],
}
const eyes = new Map<string, THREE.Texture>()

function irisMap(iris: number[]): THREE.Texture | null {
  return paint(256, data => {
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const u = (x - 128) / 60, v = (y - 128) / 60
      const r = Math.hypot(u, v), a = Math.atan2(v, u)
      const fibre = 0.12 * Math.sin(73 * a + 4 * r) + 0.09 * Math.sin(129 * a - 7 * r)
        + 0.07 * Math.sin(31 * a + Math.sin(82 * a))
      const ring = (1 - 0.77 * smoothstep(r, 0.77, 1)) * (0.94 + fibre + 0.24 * v)
      const shade = (0.48 + 0.52 * smoothstep(v, -0.6, 0.38)) * (1 - 0.38 * smoothstep(r, 1, 2))
      // A small sky reflection survives even when the sun is behind the hood.
      const glint = 1 - smoothstep(Math.hypot(u + 0.29, v + 0.10), 0.09, 0.16)
        + 0.64 * (1 - smoothstep(Math.hypot(u - 0.32, v + 0.18), 0.03, 0.073))
      const i = (y * 256 + x) * 4
      for (let k = 0; k < 3; k++) {
        const pigment = lerp(9, iris[k] * ring, smoothstep(r, 0.38, 0.44))
        const base = lerp(pigment, [186, 176, 167][k] * shade, smoothstep(r, 0.97, 1.05))
        data[i + k] = lerp(base, 255, glint)
      }
      data[i + 3] = 255
    }
  })
}

export function finishEyes(mat: THREE.MeshPhysicalMaterial, fighter: string): void {
  const map = eyes.get(fighter) ?? irisMap(irises[fighter])
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace
    eyes.set(fighter, map)
    mat.map = map
  }
  mat.roughness = 0.28
  mat.clearcoat = 0.4
  mat.clearcoatRoughness = 0.12
  mat.userData.heroEyes = true
}

// Pack tangent XY, local roughness and albedo variation into one linear
// sample. Keep the painter's complexion, stubble and larger normal detail.
function pores(): THREE.Texture | null {
  const n = 256
  const map = paint(n, data => {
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
  if (map) map.wrapS = map.wrapT = THREE.RepeatWrapping
  return map
}

export function finishSkin(mat: THREE.MeshPhysicalMaterial): void {
  mat.userData.heroSkin = true
  mat.roughness = 0.59
  mat.metalness = mat.clearcoat = 0
  mat.specularIntensity = 0.32
  mat.aoMapIntensity = 0.55
  mat.sheenColor.setRGB(0.045, 0.016, 0.009)
  mat.sheenRoughness = 0.75
}

let detail: THREE.Texture | null = null

// Called on the fighter's material clone, before marks, fade and arena light.
export function lightFace(mat: THREE.MeshStandardMaterial): void {
  const skin = mat.userData.heroSkin
  if (!skin && !mat.userData.heroEyes) return
  if (skin) detail ??= pores()
  mat.customProgramCacheKey = () => skin ? 'eb-hero-skin' : 'eb-hero-eyes'
  mat.onBeforeCompile = sh => {
    if (skin && detail) {
      sh.uniforms.uPores = { value: detail }
      sh.fragmentShader = 'uniform sampler2D uPores;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec4 pore = texture2D(uPores, vMapUv * 12.0);
          diffuseColor.rgb *= pore.a * (255.0 / 224.0);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(pore.b + (roughnessFactor - 0.4) * 0.14, 0.52, 0.65);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          #ifdef USE_NORMALMAP_TANGENTSPACE
            normal = normalize(normal + tbn * vec3(pore.rg * 2.0 - 1.0, 0.0));
          #endif`)
    }
    // Bounce the scene's own sky into the hood. It follows the time of day
    // and fades with the ambient light, even in a fully shadowed courtyard.
    sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
      float facing = max(0.0, dot(normal, normalize(vViewPosition)));
      reflectedLight.indirectDiffuse *= 1.0 + facing * ${skin ? 'vec3(0.48, 0.39, 0.35)' : 'vec3(0.7)'};`)
  }
}

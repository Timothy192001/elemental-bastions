// The cloth itself: woven and moved as in the walkable city (`city-banner-cloth-sway`), and here it also wears: soot, then
// holes with a charred edge that eat their way up from the hem, glowing while the wall behind burns.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { clothGeometry, clothMaterials } from '../city-banner-cloth-sway/cloth.ts'
import type { ClothQuality } from '../city-banner-cloth-sway/looks.ts'
import type { Hang } from '../city-banner-cloth-sway/places.ts'
import { weaveRows, type ClothMaps } from '../city-banner-cloth-sway/weave.ts'

export interface Woven { faction: FactionId; maps: ClothMaps; cloth: THREE.MeshStandardMaterial }

const HEAD = /* glsl */ `#include <common>
varying vec2 vWear;
varying vec2 vHang;`

/** Eaten from the hem up, in tatters: `gone` below 0 is a hole, a little above it the char round one. */
const WEAR = /* glsl */ `#include <alphatest_fragment>
float ebwbChar = 0.0;
if (vWear.x > 0.0) {
  vec2 p = vHang * vec2(3.1, 2.2);
  float n = ebwbNoise(p) * 0.55 + ebwbNoise(p * 2.7 + 7.0) * 0.3 + ebwbNoise(p * 7.0) * 0.15;
  float gone = n * 0.62 + (1.0 - vHang.y / 3.8) * 0.62 + 0.12 - vWear.x * 0.9;
  if (gone < 0.0) discard;
  ebwbChar = 1.0 - smoothstep(0.0, 0.11, gone);
  float soot = clamp(vWear.x * 1.1, 0.0, 1.0) * smoothstep(0.25, 0.75, n);
  diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.6 * soot), vec3(0.018, 0.013, 0.01), ebwbChar);
}`

/** Lays the wear over a material of the city's cloth. */
export function wearing(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const sway = m.onBeforeCompile
  m.name = 'siege-woven-banner'
  m.onBeforeCompile = (s, r) => {
    sway.call(m, s, r)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `${HEAD}\nattribute vec2 aWear;`)
      // (bars and knobs are not eaten)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear = aSway.z > 0.0 ? aWear : vec2(0.0);\nvHang = aSway.xy;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `${HEAD}
float ebwbHash(vec2 p) { return fract(sin(dot(p, vec2(12.71, 31.17))) * 4375.85); }
float ebwbNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ebwbHash(i), ebwbHash(i + vec2(1.0, 0.0)), f.x), mix(ebwbHash(i + vec2(0.0, 1.0)), ebwbHash(i + 1.0), f.x), f.y);
}`)
      .replace('#include <alphatest_fragment>', WEAR)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.6, 0.42, 0.07) * vWear.y * ebwbChar * ebwbChar;')
  }
  m.customProgramCacheKey = () => 'eb-siege-woven-banner'
  return m
}

function picture(data: Uint8ClampedArray<ArrayBuffer>, size: number, srgb: boolean): THREE.Texture {
  // (the rows come from the top down, a texture's run up; turned here, for a plain data texture is not turned on its way up)
  const rows = new Uint8Array(data.length)
  const w = size * 4
  for (let j = 0; j < size; j++) rows.set(data.subarray(j * w, (j + 1) * w), (size - 1 - j) * w)
  const t = new THREE.DataTexture(rows, size, size)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

/**
 * Paints one side's cloth in one go, some tenths of a second: this is behind the loading screen, whose frames are so long
 * there that cloth woven a few milliseconds a frame, as in the city, was not done when the siege began.
 */
export function weave(faction: FactionId, size: number, time: THREE.IUniform<number>): Woven {
  const rows = weaveRows(faction, size)
  let at = rows.next()
  while (!at.done) at = rows.next()
  const all = [picture(at.value.color, size, true), picture(at.value.normal, size, false), picture(at.value.surface, size, false)] as const
  const maps: ClothMaps = { map: all[0], normalMap: all[1], surface: all[2], dispose: () => all.forEach((t) => t.dispose()) }
  const { cloth, shadow } = clothMaterials(maps, time)
  // (they cast none: a banner that falls into the sun's box mid-fight would have to be compiled for it there)
  shadow.dispose()
  // (a siege is lit lower and warmer than the city, and the dyes were too bright in it)
  cloth.color.setScalar(0.7)
  return { faction, maps, cloth: wearing(cloth) }
}

export function unweave(w: Woven): void {
  w.cloth.dispose()
  w.maps.dispose()
}

export function hung(w: Woven, hangs: readonly Hang[], quality: ClothQuality): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const g = clothGeometry(w.faction, hangs, quality)
  g.setAttribute('aWear', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
  g.computeBoundingSphere()
  // (the wind takes it out of its rest a little)
  g.boundingSphere!.radius += 0.5
  const mesh = new THREE.Mesh(g, w.cloth)
  mesh.receiveShadow = true
  return mesh
}

/** Each banner blows at its own time. */
export function setPhase(g: THREE.BufferGeometry, phase: number): void {
  const a = g.getAttribute('aSway') as THREE.BufferAttribute
  for (let i = 0; i < a.count; i++) a.setW(i, phase)
}

export function setWear(g: THREE.BufferGeometry, worn: number, hot: number): void {
  const a = g.getAttribute('aWear') as THREE.BufferAttribute
  const v = a.array
  for (let i = 0; i < v.length; i += 2) {
    v[i] = worn
    v[i + 1] = hot
  }
  a.needsUpdate = true
}

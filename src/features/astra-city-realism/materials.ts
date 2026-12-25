import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { Tiles } from './tiles.ts'

type Material = THREE.MeshStandardMaterial

// The plaza's old vertex red carries baked shade under the market, wear and
// wheel tracks. Its mask follows the actual streets, including the wall walk.
function courtyard(m: Material, path: Tiles, yard: Tiles, flame: boolean) {
  Object.assign(m, yard)
  m.bumpMap = null
  m.roughness = 1
  m.customProgramCacheKey = () => 'astra-court-' + flame
  m.onBeforeCompile = s => {
    s.uniforms.street = { value: path.map }
    s.uniforms.streetN = { value: path.normalMap }
    s.uniforms.streetR = { value: path.roughnessMap }
    s.vertexShader = 'attribute float aPaved; varying float streetShare;\n' + s.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nstreetShare = aPaved;')
    s.fragmentShader = 'varying float streetShare; uniform sampler2D street, streetN, streetR;\n' +
      s.fragmentShader.replace('#include <map_fragment>', `
        vec2 lane = vMapUv * 1.81;
        float paving = smoothstep(0.32, 0.65, streetShare);
        diffuseColor.rgb *= mix(texture2D(map, vMapUv).rgb, texture2D(street, lane).rgb, paving);
      `).replace('#include <color_fragment>', 'diffuseColor.rgb *= clamp(vColor.r * 1.85, 0.36, 1.32);')
        .replace('#include <roughnessmap_fragment>', `
          vec2 finishRG = mix(texture2D(roughnessMap, vMapUv).rg, texture2D(streetR, lane).rg, paving);
          float roughnessFactor = finishRG.g;
          ${flame ? 'totalEmissiveRadiance += finishRG.r * vec3(1.6, 0.155, 0.009);' : ''}
        `).replace('#include <normal_fragment_maps>', `
          vec3 relief = mix(texture2D(normalMap, vMapUv).xyz, texture2D(streetN, lane).xyz, paving);
          normal = normalize(mat3(viewMatrix) * (relief.xzy * 2.0 - 1.0));
        `)
  }
}

function finish(m: Material, key: string, chunk: string, code: string) {
  const old = m.onBeforeCompile, id = m.customProgramCacheKey() + '-astra-' + key
  m.customProgramCacheKey = () => id
  m.onBeforeCompile = (s, renderer) => {
    old.call(m, s, renderer)
    s.fragmentShader = s.fragmentShader.replace(chunk, chunk + '\n' + code)
  }
}

const masonry = new Set(['fort-masonry', 'fort-dressed', 'eb-building-ashlar', 'eb-building-rubble', 'city-wall'])
const paving = new Set(['city-paving', 'city-road'])
const metal = new Set(['fort-iron', 'eb-building-metal', 'city-metal', 'monument-metal'])
const timber = new Set(['fort-timber', 'eb-building-wood', 'city-wood', 'monument-trim'])
const rim = {
  flame: 'vec3(0.34,0.086,0.025)', tide: 'vec3(0.19,0.53,0.72)',
  stone: 'vec3(0.32,0.16,0.048)', gale: 'vec3(0.2,0.28,0.31)',
}

function dress(mesh: THREE.Mesh, m: Material, f: FactionId, path: Tiles, yard: Tiles) {
  const name = m.name
  const flame = f === 'flame', tide = f === 'tide', stone = f === 'stone', gale = f === 'gale'
  const wall = mesh.name === 'wall-defense-stone'
  const gun = mesh.parent?.name === 'wall-defense-cannons'
  const cap = name === 'fort-cap'
  const road = paving.has(name) || name === f + '-paver'
  if (mesh.geometry.hasAttribute('aPaved')) {
    courtyard(m, path, yard, flame)
  } else if (gun) {
    m.roughness = 0.3
    m.envMapIntensity *= 1.38
    m.color.setScalar(1.28)
  } else if (mesh.geometry.hasAttribute('uv') &&
    (masonry.has(name) || name === f + '-masonry' || cap || road || wall || name === 'city-ground')) {
    const ground = name === 'city-ground'
    const ice = tide && !road && !ground && !cap && name !== 'fort-dressed'
    Object.assign(m, ground ? yard : path)
    m.aoMap = m.metalnessMap = m.bumpMap = null
    m.roughness = ice ? 0.79 : 1
    m.metalness = flame ? 0.18 : 0
    m.envMapIntensity = tide ? 1.44 : 1
    m.normalScale.setScalar(stone ? 1.5 : tide ? 1.16 : 1)
    m.color.setScalar(wall && flame ? 5.6 : wall && stone ? 1.28 : cap ? 0.69 : gale ? 0.91 : 1)
    // Pale carved courses above darker slate caps. Keep the same joints
    // in the walkway below, where the stone is free of the frost layer.
    if (ice) m.color.setRGB(3.3, 2.52, 1.97)
    if (flame) {
      // The emissive map reads only the red channel through the copper-red tint.
      m.emissiveMap = m.roughnessMap
      m.emissive.setRGB(1.35, 0, 0)
      finish(m, 'coals', '#include <emissivemap_fragment>', 'totalEmissiveRadiance.gb = totalEmissiveRadiance.r * vec2(0.115, 0.009);')
    }
  } else if (((stone && name === 'monument-trim') || metal.has(name) || name === f + '-metal' || name === f + '-crown-metal' ||
      mesh.name === 'wall-defense-iron') && (stone || flame)) {
    m.color.setHex(stone ? 0xf9b16a : 0x895544).multiplyScalar(stone ? 1.65 : 1.14)
    m.metalness = 0.79
    m.roughness = 0.48
    m.envMapIntensity = 1.38
    if (stone && m.roughnessMap) {
      finish(m, 'bronze', '#include <roughnessmap_fragment>',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08,0.21,0.15), smoothstep(0.31,0.45,roughnessFactor)*0.7);')
    }
  } else if (gale && (timber.has(name) || name === 'gale-timber')) {
    m.color.multiply(new THREE.Color(0xc6977c))
    m.normalScale.multiplyScalar(1.35)
  } else if (gale && name === 'street-props') {
    // Only the first two tiles of the prop atlas are wood and planks.
    finish(m, 'cedar', '#include <color_fragment>',
      'if (vMapUv.y < 0.25 && vMapUv.x < 0.5) diffuseColor.rgb *= vec3(0.68,0.38,0.22);')
  } else if (gale && name === 'monument-stone') {
    m.color.setHex(0xbfb9a7)
    m.roughness = 0.85
    m.bumpScale *= 1.28
  } else if (tide && name === 'monument-ice') {
    m.envMapIntensity *= 1.55
    m.color.setHex(0xb2edff)
    m.bumpScale *= 1.45
  } else if (name === 'city-hills' || name === 'city-field' || name === 'city-land') {
    m.color.setHex(({ flame: 0x493642, tide: 0x45677e, stone: 0xa05839, gale: 0x918e83 })[f])
    if (name === 'city-hills') m.color.multiplyScalar(0.53)
  } else return false
  if (gun || wall || name === 'monument-ice') {
    finish(m, 'rim-' + f, '#include <emissivemap_fragment>', `
      float grazing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      totalEmissiveRadiance += ${rim[f]} * grazing * grazing * grazing;
    `)
  }
  return true
}

// Preserve the actual material instances. The gate asks for these by name,
// and the street props and monuments keep animating their original uniforms.
export function dressDistrict(root: THREE.Object3D, f: FactionId, path: Tiles, yard: Tiles) {
  const seen = new Set<Material>()
  const undo: (() => void)[] = []
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return
    const m = o.material
    if (!(m instanceof THREE.MeshStandardMaterial) || seen.has(m) || m.userData.astraCity) return
    seen.add(m)
    const { map, roughnessMap, normalMap, aoMap, metalnessMap, bumpMap, emissiveMap, roughness, metalness,
      envMapIntensity, bumpScale, onBeforeCompile, customProgramCacheKey } = m
    const color = m.color.clone(), emissive = m.emissive.clone(), scale = m.normalScale.clone()
    if (!dress(o, m, f, path, yard)) return
    m.userData.astraCity = true
    m.needsUpdate = true
    undo.push(() => {
      Object.assign(m, { map, roughnessMap, normalMap, aoMap, metalnessMap, bumpMap, emissiveMap, roughness,
        metalness, envMapIntensity, bumpScale, onBeforeCompile, customProgramCacheKey })
      m.color.copy(color)
      m.emissive.copy(emissive)
      m.normalScale.copy(scale)
      delete m.userData.astraCity
      m.needsUpdate = true
    })
  })
  return () => { for (const off of undo) off() }
}

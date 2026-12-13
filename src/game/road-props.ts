// Look plan Step 70: stone lanterns (tōrō) along the roads, one instanced mesh for every road on the map.
// Placement is `map-look.ts` `waySpots` (tested); this file only draws them. No colliders: the layout stays as it was.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { waySpots } from './map-look.ts'
import { CITY_NIGHT } from './city-look.ts'
import { BASE_POS, ORDER, ROAD_LIST } from './elements.ts'
import { CITY } from './base-plan.ts'
import { HAZARDS, inMoat, surfaceAt } from './terrain.ts'

/** Tuning: the lantern's parts (m) and its warm window glow. */
export const LANTERN = {
  stone: 0x8a857a,
  glow: 0xffb45a,
  glowLevel: 1.3,
  /** share of the glow by day (full at dusk: `city-look.ts` `CITY_NIGHT`) */
  dayGlow: 0.25,
}

function part(g: THREE.BufferGeometry, y: number, color: THREE.Color): THREE.BufferGeometry {
  g.translate(0, y, 0)
  const n = g.getAttribute('position').count
  const c = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.set([color.r, color.g, color.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  const ng = g.index ? g.toNonIndexed() : g
  return ng
}

function lanternGeometry(): THREE.BufferGeometry {
  const stone = new THREE.Color(LANTERN.stone)
  const dark = stone.clone().multiplyScalar(0.8)
  const glow = new THREE.Color(LANTERN.glow)
  const parts = [
    part(new THREE.CylinderGeometry(0.36, 0.42, 0.16, 6), 0.08, dark), // foot
    part(new THREE.CylinderGeometry(0.11, 0.14, 0.78, 8), 0.55, stone), // post
    part(new THREE.CylinderGeometry(0.3, 0.24, 0.12, 6), 1.0, stone), // platform
    part(new THREE.BoxGeometry(0.34, 0.3, 0.34), 1.21, glow), // the light box (its windows glow)
    part(new THREE.ConeGeometry(0.46, 0.3, 6), 1.51, dark), // roof
    part(new THREE.SphereGeometry(0.07, 6, 4), 1.7, stone), // jewel on top
  ]
  return mergeGeometries(parts) as THREE.BufferGeometry
}

/** Build the lanterns along this map's roads (none on maps without city roads). */
export function buildRoadLanterns(scene: THREE.Scene): THREE.InstancedMesh | null {
  const skip = (x: number, z: number) => {
    for (const id of ORDER) if (Math.hypot(x - BASE_POS[id].x, z - BASE_POS[id].z) < CITY.wallR + 9) return true
    if (Math.hypot(x, z) < 20) return true
    if (inMoat(x, z, -2)) return true
    return HAZARDS.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + 2.5)
  }
  const spots = waySpots(ROAD_LIST, skip)
  if (spots.length === 0) return null
  return lanternMesh(scene, spots.map((p) => ({ ...p, y: surfaceAt(p.x, p.z) - 0.04 })))
}

/** Stone lanterns at the given spots (world x, y, z and yaw); their windows glow by the time of day. */
export function lanternMesh(scene: THREE.Scene, spots: { x: number; y: number; z: number; yaw: number }[]): THREE.InstancedMesh {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCityNight = CITY_NIGHT
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uCityNight;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      totalEmissiveRadiance += vColor * step(0.95, vColor.r) * step(vColor.b, 0.5) * ${LANTERN.glowLevel.toFixed(2)} * mix(${LANTERN.dayGlow.toFixed(2)}, 1.0, uCityNight);`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-lantern'
  const mesh = new THREE.InstancedMesh(lanternGeometry(), mat, spots.length)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  spots.forEach((p, i) => {
    q.setFromAxisAngle(up, p.yaw)
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(1, 1, 1))
    mesh.setMatrixAt(i, m)
  })
  mesh.computeBoundingSphere()
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.userData.onTerrain = true
  scene.add(mesh)
  return mesh
}

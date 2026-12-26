// The city's own air (`lighting-atmosphere/effects.ts`): its clock, wind, sun, sky and fog as uniform objects that it writes
// once a frame for its own smoke and motes. Sharing them is why motes and flags have nothing to do in a frame here.
import type * as THREE from 'three'

export interface Air {
  [name: string]: THREE.IUniform
  uTime: THREE.IUniform<number>
  uNoise: THREE.IUniform<THREE.Texture>
  uFog: THREE.IUniform<THREE.Color>
  uFogK: THREE.IUniform<number>
  uSunCol: THREE.IUniform<THREE.Color>
  uSky: THREE.IUniform<THREE.Color>
  /** m/s, and which way (unit, along the ground) */
  uWind: THREE.IUniform<number>
  uWindDir: THREE.IUniform<THREE.Vector2>
}

const NEEDED = ['uTime', 'uNoise', 'uFog', 'uFogK', 'uSunCol', 'uSky', 'uWind', 'uWindDir'] as const

/** Read off the motes that drift in it. */
export function airOf(scene: THREE.Scene): Air {
  const motes = scene.getObjectByName('city-atmosphere')?.getObjectByName('city-motes') as THREE.Mesh | undefined
  const all = (motes?.material as THREE.ShaderMaterial | undefined)?.uniforms
  const own: Record<string, THREE.IUniform> = {}
  for (const k of NEEDED) {
    if (!all?.[k]) throw new Error(`the city's air has no ${k}`)
    own[k] = all[k]
  }
  return own as Air
}

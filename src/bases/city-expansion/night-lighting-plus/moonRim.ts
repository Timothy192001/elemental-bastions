// The moon's cold edge on people, statues and props: one layer added to materials the city already has. It costs no light;
// by day its strength is 0. Add it before the first frame (`addMoonRim` changes the program), then only uniforms move.
import * as THREE from 'three'

/** Shared by every material that has the layer, whichever city it belongs to. */
const RIM = {
  uMoonRim: { value: new THREE.Color(0, 0, 0) },
  uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
}
const done = new WeakSet<THREE.Material>()

export const MOON_RIM = {
  /** How bright the edge is at full moon. */
  strength: 0.55,
  /** Higher is thinner. */
  power: 3.4,
} as const

const HEAD = /* glsl */ `
uniform vec3 uMoonRim;
uniform vec3 uMoonDir;
`
const BODY = /* glsl */ `
{
  vec3 ebToEye = normalize(vViewPosition);
  vec3 ebMoon = normalize((viewMatrix * vec4(uMoonDir, 0.0)).xyz);
  float ebEdge = pow(1.0 - clamp(dot(normal, ebToEye), 0.0, 1.0), ${MOON_RIM.power.toFixed(1)});
  // on the side the moon is on, and most of all when it stands behind what is looked at
  ebEdge *= smoothstep(-0.25, 0.55, dot(normal, ebMoon)) * (0.3 + 0.7 * smoothstep(-0.5, 0.8, -dot(ebToEye, ebMoon)));
  // flat ground is all edge from low down: leave it out
  ebEdge *= 1.0 - smoothstep(0.45, 0.85, inverseTransformDirection(normal, viewMatrix).y);
  outgoingLight += uMoonRim * ebEdge;
}
`

/** Adds the layer to one lit material, over whatever it does already. False if it has it or cannot take it. */
export function addMoonRim(mat: THREE.Material): boolean {
  const m = mat as THREE.MeshStandardMaterial & { isMeshLambertMaterial?: boolean; isMeshPhongMaterial?: boolean }
  if (done.has(m) || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return false
  done.add(m)
  const before = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    Object.assign(sh.uniforms, RIM)
    sh.fragmentShader = HEAD + sh.fragmentShader.replace('#include <opaque_fragment>', `${BODY}#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => key + '|eb-moon-rim'
  m.needsUpdate = true
  return true
}

/** Adds it to everything under `root` that is lit. For round things: people, statues, posts. Cloth and long flat walls seen
 *  along their length catch it as a bright streak, so leave those out. Returns how many materials took it. */
export function addMoonRimTo(root: THREE.Object3D): number {
  let n = 0
  root.traverse((o) => {
    const of = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
    for (const m of Array.isArray(of) ? of : of ? [of] : []) if (addMoonRim(m)) n++
  })
  return n
}

/** `share` 0..1 of a full moon. */
export function setMoonRim(color: readonly [number, number, number], share: number, toMoon: readonly [number, number, number]): void {
  RIM.uMoonRim.value.setRGB(...color).multiplyScalar(share * MOON_RIM.strength)
  RIM.uMoonDir.value.set(...toMoon)
}

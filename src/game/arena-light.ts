// The arena's light on its fighters (23 Dec): one layer in the shader of everything a captain wears, for what the scene's
// lights leave out. What faces the ground is lit by the ground's own colour, more the nearer it is (grounding.ts); the
// boots and hems get less of the sky, as anything close to the ground does; the edge toward the sun catches it in a
// narrow bright line, only where the sun really reaches; and character-forge's cloth, leather and skin answer the sun as
// the samurai's do. Uniforms only: every piece shares one program per kind of material, and nothing compiles in a fight.
import * as THREE from 'three'

export const ARENA_LIGHT = {
  /** the light coming up off the ground (irradiance, linear; game.ts `lightFighters`) */
  bounce: { value: new THREE.Color(0, 0, 0) },
  /** the bounce falls off by this height (m); share of the sky's light left at the very ground, all of it from here (m) */
  reach: 1.1,
  floor: 0.42,
  open: 0.55,
  /** the sun's edge: strength, how narrow, how much of it is the material's own colour */
  rim: 0.85,
  narrow: 4.5,
  own: 0.55,
}

/** What the sun does on each kind of surface: skin (soft red edge of the shade; -1 = none, and no bright edge), cloth (sheen), leather, lacquer. */
export type Surfaces = [skin: number, cloth: number, leather: number, lacquer: number]

/** Which of them a material is, by the names character-forge and gear.ts give theirs. */
export function surfacesOf(name: string): Surfaces {
  if (/skin/.test(name)) return [1, 0, 0, 0]
  if (/^(coat|under|wrap)|cloth/.test(name)) return [0, 1, 0, 0]
  if (/leather/.test(name)) return [0, 0, 1, 0]
  if (/^(guard|armour|gear_plate)/.test(name)) return [0, 0, 0, 1]
  // (buttons, piping and buckles are all edge at their size: a bright edge makes them a row of dots)
  if (/^(trim|buckle)/.test(name)) return [-1, 0, 0, 0]
  return [0, 0, 0, 0]
}

const f = (v: number): string => v.toFixed(3)

const LIGHT = /* glsl */ `
{
  vec3 ebUpV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float ebDown = 0.5 - 0.5 * dot(normal, ebUpV);
  float ebH = max(0.0, vEbHigh);
  // close to the ground the sky is half hidden
  float ebOpen = mix(${f(ARENA_LIGHT.floor)}, 1.0, smoothstep(0.0, ${f(ARENA_LIGHT.open)}, ebH));
  reflectedLight.indirectDiffuse *= ebOpen;
  reflectedLight.indirectSpecular *= ebOpen;
  reflectedLight.indirectDiffuse += uEbBounce * ebDown * ebDown * (0.3 + 0.7 * exp(-ebH / ${f(ARENA_LIGHT.reach)})) * BRDF_Lambert(material.diffuseColor);
  #if NUM_DIR_LIGHTS > 0
    // (directLight is the sun after three's light loop, its shadow included)
    vec3 ebV = normalize(vViewPosition);
    vec3 ebL = directionalLights[0].direction;
    float ebNLs = dot(normal, ebL);
    float ebNL = max(ebNLs, 0.0);
    float ebNv = clamp(dot(normal, ebV), 0.0, 1.0);
    float ebEdge = pow(1.0 - ebNv, ${f(ARENA_LIGHT.narrow)}) * smoothstep(-0.1, 0.45, ebNLs) * (0.3 + 0.7 * max(0.0, -dot(ebV, ebL))) * step(-0.5, uEbKind.x);
    reflectedLight.directSpecular += directLight.color * mix(vec3(0.5), diffuseColor.rgb, ${f(ARENA_LIGHT.own)}) * ebEdge * ${f(ARENA_LIGHT.rim)} * RECIPROCAL_PI;
    float ebWrap = max(0.0, (ebNLs + 0.45) / 1.45) - ebNL;
    float ebSheen = pow(1.0 - ebNv, 2.2) * (0.25 + 0.75 * ebNL);
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * (max(0.0, uEbKind.x) * ebWrap * vec3(0.55, 0.23, 0.165) + uEbKind.y * ebSheen * 0.32) * RECIPROCAL_PI;
    float ebNh = max(dot(normal, normalize(ebL + ebV)), 0.0);
    reflectedLight.directSpecular += directLight.color * ebNL * (uEbKind.z * pow(ebNh, 36.0) * 0.12 + uEbKind.w * pow(ebNh, 220.0) * 0.35);
  #endif
}`

/** Puts the layer on a material. `ground`: the height of the ground under whoever wears it (world, m). */
export function addArenaLight(mat: THREE.MeshStandardMaterial, ground: { value: number }, kind: Surfaces): void {
  if (mat.userData.arenaLight) return
  mat.userData.arenaLight = true
  const prev = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey()
  const uKind = { value: new THREE.Vector4(...kind) }
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r)
    sh.uniforms.uEbBounce = ARENA_LIGHT.bounce
    sh.uniforms.uEbGround = ground
    sh.uniforms.uEbKind = uKind
    sh.vertexShader = ('uniform float uEbGround;\nvarying float vEbHigh;\n' + sh.vertexShader).replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      #ifdef USE_INSTANCING
        vEbHigh = (mat3(instanceMatrix) * transformed).y; // a crowd soldier: over its own feet
      #else
        vEbHigh = (modelMatrix * vec4(transformed, 1.0)).y - uEbGround;
      #endif`,
    )
    sh.fragmentShader =
      'uniform vec3 uEbBounce;\nuniform vec4 uEbKind;\nvarying float vEbHigh;\n' +
      sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + LIGHT)
  }
  mat.customProgramCacheKey = () => prevKey + '|eb-arena'
  mat.needsUpdate = true
}

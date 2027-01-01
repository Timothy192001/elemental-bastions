// The forged surface in a material's shader: laid on by the place a corner has on the body at rest, so it is fixed to the
// plate however the fighter moves, and needs no unwrapping. Colour, roughness and relief before the light; what is
// reflected held back after it. README.md.
import * as THREE from 'three'
import { FAR, LOOKS, SHINE, SIZE, STEEP, forgedPicture } from './rules.ts'

const f = (v: number): string => v.toFixed(4)
const four = (pick: (l: (typeof LOOKS)[number]) => number): string => `vec4(${LOOKS.map(l => f(pick(l))).join(', ')})`

const HEAD_VERTEX = 'varying vec3 vForgeAt;\nvarying vec3 vForgeUp;\n'
const HEAD_FRAGMENT = 'uniform sampler2D tForge;\nuniform float uForge;\nvarying vec3 vForgeAt;\nvarying vec3 vForgeUp;\n'

const SURFACE = /* glsl */ `
if (uForge > 0.0) {
  // which of the four surfaces: the gear says so in its uv
  vec4 fgIs = step(abs(vec4(0.125, 0.375, 0.625, 0.875) - vRoughnessMapUv.x), vec4(0.12));
  vec3 fgP = vForgeAt / max(0.001, dot(fgIs, ${four(l => l.tile)}));
  vec3 fgW = abs(vForgeUp);
  fgW = max(fgW * fgW * fgW * fgW, vec3(0.0001));
  fgW /= fgW.x + fgW.y + fgW.z;
  vec4 fgX = texture2D(tForge, fgP.zy);
  vec4 fgY = texture2D(tForge, fgP.xz + 0.37);
  vec4 fgZ = texture2D(tForge, fgP.xy + 0.71);
  vec2 fgMarks = fgX.ba * fgW.x + fgY.ba * fgW.y + fgZ.ba * fgW.z;
  vec3 fgSlope = vec3(0.0, fgX.g - 0.502, fgX.r - 0.502) * fgW.x + vec3(fgY.r - 0.502, 0.0, fgY.g - 0.502) * fgW.y + vec3(fgZ.rg - 0.502, 0.0) * fgW.z;
  fgSlope *= ${f(2 * STEEP)} * uForge * dot(fgIs, ${four(l => l.relief)});

  // the relief (three.js's own way with a bump map, but the slope comes out of the picture, so it fades with its mipmaps)
  vec3 fgA = dFdx(-vViewPosition);
  vec3 fgB = dFdy(-vViewPosition);
  vec3 fgR = cross(fgB, normal);
  vec3 fgS = cross(normal, fgA);
  float fgDet = dot(fgA, fgR);
  vec3 fgN = abs(fgDet) * normal - sign(fgDet) * (dot(fgSlope, dFdx(vForgeAt)) * fgR + dot(fgSlope, dFdy(vForgeAt)) * fgS);
  float fgL = dot(fgN, fgN);
  // (a plate seen edge-on has no slope to speak of, and must not become a pixel that is no number)
  if (fgL > 1e-30 && fgL < 1e30) normal = fgN * inversesqrt(fgL);

  float fgStain = fgMarks.x;
  float fgScratch = fgMarks.y * dot(fgIs, ${four(l => l.scratch)});
  diffuseColor.rgb *= mix(vec3(1.0), dot(fgIs, ${four(l => l.clean)}) * mix(vec3(1.0), vec3(0.5, 0.46, 0.42), fgStain * dot(fgIs, ${four(l => l.tone)})), uForge);
  diffuseColor.rgb *= 1.0 + uForge * fgScratch * 0.8;
  float fgFar = smoothstep(${f(FAR.from)}, ${f(FAR.to)}, length(fwidth(vForgeAt)));
  float fgRough = dot(fgIs, ${four(l => l.rough[0])}) + fgStain * dot(fgIs, ${four(l => l.rough[1])}) - 0.16 * fgScratch + ${f(FAR.rough)} * fgFar * fgIs.y;
  roughnessFactor = mix(roughnessFactor, fgRough, uForge);
}
`

const HELD = /* glsl */ `
{
  // (the sun and the sky together: where both meet on an upturned edge, neither alone is too much)
  vec3 fgT = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
  float fgM = max(fgT.r, max(fgT.g, fgT.b));
  if (uForge > 0.0 && fgM > ${f(SHINE.from)}) {
    float fgK = ${f(SHINE.from)} + ${f(SHINE.most - SHINE.from)} * (1.0 - exp(-(fgM - ${f(SHINE.from)}) / ${f(SHINE.most - SHINE.from)}));
    fgK = mix(1.0, fgK / fgM, uForge);
    reflectedLight.directSpecular *= fgK;
    reflectedLight.indirectSpecular *= fgK;
  }
}
`

/** The picture on the graphics card, made once and shared by every fighter. */
export function forgedTexture(): THREE.DataTexture {
  const t = new THREE.DataTexture(forgedPicture(), SIZE, SIZE, THREE.RGBAFormat)
  t.name = 'forged-plates'
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 2
  t.needsUpdate = true
  return t
}

const done = new WeakSet<THREE.Material>()

/** Puts the surface on a gear material, on top of what it has. Only once, and before its program is made. */
export function forge(mat: THREE.MeshStandardMaterial, texture: { value: THREE.Texture | null }, on: { value: number }): void {
  if (done.has(mat)) return
  done.add(mat)
  const before = mat.onBeforeCompile
  const key = mat.customProgramCacheKey
  mat.onBeforeCompile = function (this: THREE.Material, sh, renderer) {
    before.call(this, sh, renderer)
    sh.uniforms.tForge = texture
    sh.uniforms.uForge = on
    sh.vertexShader = HEAD_VERTEX + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvForgeAt = position;\nvForgeUp = normal;')
    sh.fragmentShader = HEAD_FRAGMENT + sh.fragmentShader
      .replace('#include <lights_physical_fragment>', SURFACE + '#include <lights_physical_fragment>')
      .replace('#include <aomap_fragment>', HELD + '#include <aomap_fragment>')
  }
  mat.customProgramCacheKey = function (this: THREE.Material) { return key.call(this) + '|forged-plates' }
  mat.needsUpdate = true
}

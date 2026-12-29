// The weathered stone in the shader: chained onto a stone material's own `onBeforeCompile` (whatever it already does
// stays), under a program key of its own. The carved tile is laid on from three sides in world space (one side on Low),
// its normals blended with the surface's ("whiteout"), and the layers (worn rims, moss and lichen, dust, soot, wet and
// puddles, frost and snow) are masked by the tile's relief, which way the surface faces, where it stands and a little
// noise in world space so no two stones wear alike. Only uniforms change after that: never a program.
import type * as THREE from 'three'

/** Added to the material's own program key. */
export const KEY = '|eb-stone-pbr'
/** The vertex attribute with each vertex's height above the ground, stored as 1 / (1 + metres); missing reads 0 = "far up". */
export const FOOT = 'aLpsFoot'

/** What every dressed material reads; the same objects for all of them, so one write changes every stone. */
export interface SharedUniforms {
  tLpsA: THREE.IUniform<THREE.Texture | null>
  tLpsB: THREE.IUniform<THREE.Texture | null>
  /** wet, snow, scorch, dust */
  uLpsLayer: THREE.IUniform<THREE.Vector4>
  /** moss, wear, damp foot (m), three projections (1) or one (0) */
  uLpsLife: THREE.IUniform<THREE.Vector4>
  /** how far off the relief still shows, metres */
  uLpsFar: THREE.IUniform<number>
}

const VERTEX_PARS = /* glsl */ `
attribute float ${FOOT};
varying vec3 vLpsW;
varying vec3 vLpsN;
varying float vLpsFoot;`

const VERTEX = /* glsl */ `
{
  vec4 lpsP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  lpsP = instanceMatrix * lpsP;
  #endif
  lpsP = modelMatrix * lpsP;
  vLpsW = lpsP.xyz;
  vLpsN = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);
  vLpsFoot = ${FOOT} > 0.0 ? 1.0 / ${FOOT} - 1.0 : 99.0;
}
`

const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D tLpsA;
uniform sampler2D tLpsB;
uniform vec4 uLpsLayer;
uniform vec4 uLpsLife;
uniform vec4 uLpsKind;
uniform float uLpsFar;
varying vec3 vLpsW;
varying vec3 vLpsN;
varying float vLpsFoot;
vec4 gLpsA;
vec4 gLpsB;
vec3 gLpsN;
float gLpsNear;
float gLpsWear;
float gLpsMoss;
float gLpsDust;
float gLpsSoot;
float gLpsWet;
float gLpsPool;
float gLpsSnow;
float gLpsCrev;
float lpsHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float lpsNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lpsHash(i), lpsHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(lpsHash(i + vec3(0.0, 1.0, 0.0)), lpsHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(lpsHash(i + vec3(0.0, 0.0, 1.0)), lpsHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(lpsHash(i + vec3(0.0, 1.0, 1.0)), lpsHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// a tangent normal from the surface picture, its x turned for the side it is seen from
vec2 lpsTilt(vec4 b, float side) {
  vec2 t = (b.xy * 2.0 - 1.0) * uLpsKind.z;
  t.x *= side;
  return t;
}`

/** The stone and its layers: after the colour is known, before roughness is read. */
const SURFACE = /* glsl */ `
{
  vec3 N = normalize(vLpsN);
  vec3 bl = pow(abs(N), vec3(4.0));
  bl /= max(bl.x + bl.y + bl.z, 1e-5);
  vec3 sg = sign(N) + vec3(equal(N, vec3(0.0)));
  vec3 p = vLpsW * uLpsKind.x;
  vec2 uvX = vec2(p.z * sg.x, p.y);
  vec2 uvY = vec2(p.x * sg.y, p.z) + vec2(0.31, 0.57);
  vec2 uvZ = vec2(-p.x * sg.z, p.y) + vec2(0.73, 0.19);
  if (uLpsLife.w > 0.5) {
    vec4 bX = texture2D(tLpsB, uvX);
    vec4 bY = texture2D(tLpsB, uvY);
    vec4 bZ = texture2D(tLpsB, uvZ);
    gLpsA = texture2D(tLpsA, uvX) * bl.x + texture2D(tLpsA, uvY) * bl.y + texture2D(tLpsA, uvZ) * bl.z;
    gLpsB = bX * bl.x + bY * bl.y + bZ * bl.z;
    vec2 tX = lpsTilt(bX, sg.x);
    vec2 tY = lpsTilt(bY, sg.y);
    vec2 tZ = lpsTilt(bZ, -sg.z);
    vec3 wX = vec3(tX + N.zy, N.x).zyx;
    vec3 wY = vec3(tY + N.xz, N.y).xzy;
    vec3 wZ = vec3(tZ + N.xy, N.z);
    gLpsN = normalize(wX * bl.x + wY * bl.y + wZ * bl.z);
  } else if (bl.y >= bl.x && bl.y >= bl.z) {
    gLpsA = texture2D(tLpsA, uvY);
    gLpsB = texture2D(tLpsB, uvY);
    gLpsN = normalize(vec3(lpsTilt(gLpsB, sg.y) + N.xz, N.y).xzy);
  } else if (bl.x >= bl.z) {
    gLpsA = texture2D(tLpsA, uvX);
    gLpsB = texture2D(tLpsB, uvX);
    gLpsN = normalize(vec3(lpsTilt(gLpsB, sg.x) + N.zy, N.x).zyx);
  } else {
    gLpsA = texture2D(tLpsA, uvZ);
    gLpsB = texture2D(tLpsB, uvZ);
    gLpsN = normalize(vec3(lpsTilt(gLpsB, -sg.z) + N.xy, N.z));
  }
  gLpsNear = 1.0 - smoothstep(uLpsFar * 0.5, uLpsFar, length(vViewPosition));
  float rel = gLpsB.a - 0.5;
  float crev = 1.0 - smoothstep(-0.17, -0.03, rel);
  gLpsCrev = crev;
  float edge = smoothstep(0.03, 0.16, rel);
  float up = N.y;
  float lying = smoothstep(0.55, 0.95, up);
  float n1 = lpsNoise(vLpsW * 0.55);
  float n2 = lpsNoise(vLpsW * 1.9 + 7.0);
  float n3 = lpsNoise(vLpsW * 0.21 + 3.0);
  float L = uLpsKind.w;
  // the stone's own grain, tone and grime
  diffuseColor.rgb *= mix(vec3(1.0), gLpsA.rgb * 2.0, uLpsKind.y);
  // damp creeping up from the ground, ragged at its top
  float footK = uLpsLife.z > 0.0 ? 1.0 - smoothstep(uLpsLife.z * 0.4, uLpsLife.z * (0.85 + 0.5 * n2), vLpsFoot) : 0.0;
  // worn rims: the fresh, paler stone under the weathered skin
  gLpsWear = edge * uLpsLife.y * L * (0.55 + 0.45 * n2);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.34 + vec3(0.012, 0.011, 0.009), gLpsWear * 0.6);
  // moss in the joints, on ledges and where the ground keeps it damp; pale lichen crusts on the open faces
  gLpsMoss = uLpsLife.x * L * smoothstep(0.42, 0.8, crev * 0.55 + max(up, 0.0) * 0.26 + footK * 0.32 + n2 * 0.42 + n1 * 0.22 - 0.22 - edge * 0.3);
  vec3 mossC = mix(vec3(0.028, 0.048, 0.012), vec3(0.11, 0.125, 0.035), n1);
  diffuseColor.rgb = mix(diffuseColor.rgb, mossC, gLpsMoss * 0.88);
  float lichen = uLpsLife.x * L * smoothstep(0.7, 0.78, lpsNoise(vLpsW * 3.7)) * (1.0 - crev) * (1.0 - gLpsMoss);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.31, 0.22) * (0.7 + 0.6 * n2), lichen * 0.45);
  // soot from fires: patchy, heaviest low down and on faces turned from the sky, a heat-browned fringe round it
  float sootX = n1 * 0.7 + n3 * 0.5 + (1.0 - max(up, 0.0)) * 0.16 + footK * 0.18 + crev * 0.22 - 0.24;
  gLpsSoot = uLpsLayer.z * L * smoothstep(0.3, 0.58, sootX);
  float fringe = uLpsLayer.z * L * smoothstep(0.14, 0.28, sootX) * (1.0 - smoothstep(0.28, 0.5, sootX));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.64, 0.5), fringe * 0.55);
  diffuseColor.rgb *= 1.0 - gLpsSoot * 0.84;
  // wet: soaked stone darkens and deepens its colour, joints first; water stands in the hollows of what faces up
  gLpsWet = clamp(uLpsLayer.x * (0.78 + 0.22 * crev) + footK * 0.6, 0.0, 1.0) * L;
  gLpsPool = uLpsLayer.x * L * lying * smoothstep(0.55, 0.85, crev + n2 * 0.35 - 0.1);
  // dust in the joints and on the ledges; with water in it, dark mud
  gLpsDust = uLpsLayer.w * L * clamp(crev * 1.1 + lying * (0.25 + 0.55 * n1) + smoothstep(0.55, 0.8, n2) * 0.3 + footK * 0.25, 0.0, 1.0) * (1.0 - gLpsMoss) * (1.0 - gLpsSoot * 0.6);
  vec3 dustC = mix(vec3(0.34, 0.28, 0.2), vec3(0.075, 0.06, 0.042), gLpsWet);
  diffuseColor.rgb = mix(diffuseColor.rgb, dustC, gLpsDust * 0.78);
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  vec3 soaked = max(mix(vec3(lum), diffuseColor.rgb, 1.25), vec3(0.0)) * 0.52;
  diffuseColor.rgb = mix(diffuseColor.rgb, soaked, gLpsWet);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.82, gLpsPool);
  // frost and snow: first in the joints and on the flattest tops, then over every face that looks up; rime on the rims
  float s = uLpsLayer.y;
  float lie = up * 0.8 + crev * 0.3 + (n1 - 0.5) * 0.35 + (n2 - 0.5) * 0.15 - gLpsSoot * 0.4;
  float t = 1.05 - s * 0.75;
  gLpsSnow = s > 0.0 ? smoothstep(t, t + 0.12, lie) * L : 0.0;
  float rime = s * L * edge * 0.5 * (1.0 - gLpsSnow);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.76, 0.82), max(gLpsSnow, rime));
  gLpsWet *= 1.0 - gLpsSnow;
  gLpsPool *= 1.0 - gLpsSnow;
}
`

/** Roughness: after every other part has set its own. */
const ROUGH = /* glsl */ `
{
  float r = clamp(roughnessFactor + (gLpsB.b - 0.8) * 0.9 * uLpsKind.y, 0.22, 1.0);
  r = mix(r, r - 0.16, gLpsWear);
  r = mix(r, 0.96, gLpsSoot);
  r = mix(r, 0.93, gLpsMoss);
  r = mix(r, 0.95, gLpsDust * 0.6);
  // soaked stone keeps some of its tooth: a sheen, not a varnish; only standing water is a mirror
  r = mix(r, min(r, 0.46 - 0.12 * gLpsCrev), gLpsWet);
  r = mix(r, 0.07, gLpsPool);
  r = mix(r, 0.58, gLpsSnow);
  roughnessFactor = clamp(r, 0.04, 1.0);
}
`

/** The relief: added to whatever normal the surface already has, fading out with distance, under water and snow. */
const NORMAL = /* glsl */ `
{
  float lpsK = gLpsNear * (1.0 - gLpsPool * 0.92) * (1.0 - gLpsSnow * 0.7) * (1.0 - gLpsMoss * 0.3);
  vec3 lpsD = (viewMatrix * vec4(gLpsN - normalize(vLpsN), 0.0)).xyz * lpsK;
  vec3 lpsNn = normal + lpsD;
  normal = dot(lpsNn, lpsNn) > 1e-6 ? normalize(lpsNn) : normal;
}
`

/** Occlusion: the cracks and pits keep the sky's light out, a little of the sun's too; snow fills them. */
const OCCLUSION = /* glsl */ `
{
  float lpsAo = mix(1.0, gLpsA.a, 0.9 * (1.0 - gLpsSnow * 0.7));
  reflectedLight.indirectDiffuse *= lpsAo;
  reflectedLight.indirectSpecular *= mix(1.0, lpsAo, 0.8);
  reflectedLight.directDiffuse *= mix(1.0, lpsAo, 0.3);
}
`

const ANCHORS = {
  vertexCommon: '#include <common>',
  project: '#include <project_vertex>',
  fragmentCommon: '#include <common>',
  rough: '#include <roughnessmap_fragment>',
  metal: '#include <metalnessmap_fragment>',
  normal: '#include <normal_fragment_maps>',
  ao: '#include <aomap_fragment>',
} as const

/** Whether a shader has every place this one writes into (a standard or physical material's). */
export function fits(vertex: string, fragment: string): boolean {
  return vertex.includes(ANCHORS.vertexCommon) && vertex.includes(ANCHORS.project) && vertex.includes('#include <defaultnormal_vertex>')
    && fragment.includes(ANCHORS.fragmentCommon) && fragment.includes(ANCHORS.rough) && fragment.includes(ANCHORS.metal)
    && fragment.includes(ANCHORS.normal) && fragment.includes(ANCHORS.ao)
}

/** Writes the stone into a shader's sources (already through the material's own `onBeforeCompile`). */
export function weave(sh: { vertexShader: string; fragmentShader: string }): boolean {
  if (!fits(sh.vertexShader, sh.fragmentShader)) return false
  sh.vertexShader = sh.vertexShader
    .replace(ANCHORS.vertexCommon, `${ANCHORS.vertexCommon}\n${VERTEX_PARS}`)
    .replace(ANCHORS.project, `${VERTEX}\n${ANCHORS.project}`)
  sh.fragmentShader = sh.fragmentShader
    .replace(ANCHORS.fragmentCommon, `${ANCHORS.fragmentCommon}\n${FRAGMENT_PARS}`)
    .replace(ANCHORS.rough, `${SURFACE}\n${ANCHORS.rough}`)
    .replace(ANCHORS.metal, `${ROUGH}\n${ANCHORS.metal}`)
    .replace(ANCHORS.normal, `${ANCHORS.normal}\n${NORMAL}`)
    .replace(ANCHORS.ao, `${ANCHORS.ao}\n${OCCLUSION}`)
  return true
}

/**
 * Puts the stone on a material. `kind`: its own (tile, colour, relief, layers) uniform. Gives back what takes it off:
 * if nothing was chained on after it, the material is as it was; otherwise this part only steps aside.
 */
export function dress(m: THREE.MeshStandardMaterial, shared: SharedUniforms, kind: THREE.IUniform<THREE.Vector4>): () => void {
  const before = m.onBeforeCompile
  const key = m.customProgramCacheKey
  let live = true
  const compile: THREE.MeshStandardMaterial['onBeforeCompile'] = function (this: THREE.Material, sh, renderer) {
    before.call(m, sh, renderer)
    if (!live) return
    if (!weave(sh)) return
    sh.uniforms.tLpsA = shared.tLpsA
    sh.uniforms.tLpsB = shared.tLpsB
    sh.uniforms.uLpsLayer = shared.uLpsLayer
    sh.uniforms.uLpsLife = shared.uLpsLife
    sh.uniforms.uLpsFar = shared.uLpsFar
    sh.uniforms.uLpsKind = kind
  }
  const program = (): string => (live ? key.call(m) + KEY : key.call(m))
  m.onBeforeCompile = compile
  m.customProgramCacheKey = program
  m.needsUpdate = true
  return () => {
    if (!live) return
    live = false
    if (m.onBeforeCompile === compile) m.onBeforeCompile = before
    if (m.customProgramCacheKey === program) m.customProgramCacheKey = key
    m.needsUpdate = true
  }
}

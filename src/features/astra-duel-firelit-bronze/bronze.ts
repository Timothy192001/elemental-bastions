// The firelight, in the bowls' own shader: a few lines more in three.js's standard material, added once as the duel is set up
// and before the bowls are first drawn, so nothing is compiled in the fight. No light is added to the scene, no pass, no mesh:
// each bowl's fire is a light that only that bowl's bronze sees, worked out where the bowl's own sun and sky are.
//
// - Inside, the fire is a ball of light just above the bowl. It is reflected by the same GGX model three.js gives its own
//   lights, with the bronze's own colour and roughness, the lobe widened for so large a source, falling off with distance.
// - On the rolled rim the facets are too coarse to hold a narrow highlight, so the rim's surface direction is worked out from
//   where on the roll a point is (`rimAngle` in rules.ts): a thin amber line runs where it mirrors the fire to the eye.
// - Under the bowl (collar, stem, foot) and on its outside nothing changes: those are in the bowl's own shadow.
// - Each bowl's fire breathes on its own (`flicker`), by the instance's number, as its sprite does.
//
// It goes in before whatever else is in the shader and keeps what was there: `fire-bowls-aside` puts its cut in after this, and
// where the cut leaves a bowl out, its fragments are thrown away before any of this is worked out, so the reflection goes with
// the metal, pixel for pixel, and comes back with it.
import * as THREE from 'three'
import { BRONZE } from './rules.ts'

/** The one key this adds to the material's program (after whatever was there). */
export const KEY = 'astra-duel-firelit-bronze'

/** Shared by every bowl and set each frame: seconds (the fires' own clock), and the look. */
export const FIRELIT = {
  clock: { value: 0 },
  /** x: how much of it (0: none), y: detail (rim glint and embers; 0 on low quality), z: flicker amount, w: unused */
  look: { value: new THREE.Vector4(1, 1, BRONZE.flicker.amount, 0) },
  fire: { value: new THREE.Color(BRONZE.color[0] * BRONZE.power, BRONZE.color[1] * BRONZE.power, BRONZE.color[2] * BRONZE.power) },
}

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(+n.toFixed(5)))
const pair = (v: readonly number[]): string => `${f(v[0])}, ${f(v[1])}`
const B = BRONZE
const W = B.flicker.waves

const VERTEX_HEAD = /* glsl */ `
uniform float uEbdbClock;
uniform vec4 uEbdbLook;
varying vec3 vEbdbLocal;
varying vec3 vEbdbFire;
varying vec3 vEbdbBase;
varying vec3 vEbdbAxis;
varying float vEbdbFlick;
`

// (after `project_vertex`: `transformed` is the bowl's own space, `mvPosition` the eye's)
const VERTEX = /* glsl */ `
vEbdbLocal = transformed;
vEbdbFlick = 0.0;
vEbdbFire = vec3(0.0);
vEbdbBase = vec3(0.0);
vEbdbAxis = vec3(0.0, 1.0, 0.0);
#ifdef USE_INSTANCING
{
  mat4 ebdbToEye = modelViewMatrix * instanceMatrix;
  vEbdbFire = (ebdbToEye * vec4(0.0, ${f(B.fire.y)}, 0.0, 1.0)).xyz;
  vEbdbBase = (ebdbToEye * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vEbdbAxis = normalize(mat3(ebdbToEye) * vec3(0.0, 1.0, 0.0));
  float ebdbI = float(gl_InstanceID);
  vEbdbFlick = 1.0 + uEbdbLook.z * (
    ${f(W[0][2])} * sin(${f(W[0][0])} * uEbdbClock + ${f(W[0][1])} * ebdbI) +
    ${f(W[1][2])} * sin(${f(W[1][0])} * uEbdbClock + ${f(W[1][1])} * ebdbI + 1.3) +
    ${f(W[2][2])} * sin(${f(W[2][0])} * uEbdbClock + ${f(W[2][1])} * ebdbI));
}
#endif
`

const FRAGMENT_HEAD = /* glsl */ `
uniform vec4 uEbdbLook;
uniform vec3 uEbdbFire;
varying vec3 vEbdbLocal;
varying vec3 vEbdbFire;
varying vec3 vEbdbBase;
varying vec3 vEbdbAxis;
varying float vEbdbFlick;
float ebdbInside(float y) {
  if (y <= ${f(B.inside[1][1])}) return ${f(B.inside[1][0])} * clamp((y - ${f(B.inside[0][1])}) / ${f(B.inside[1][1] - B.inside[0][1])}, 0.0, 1.0);
  return ${f(B.inside[1][0])} + ${f(B.inside[2][0] - B.inside[1][0])} * min(1.0, (y - ${f(B.inside[1][1])}) / ${f(B.inside[2][1] - B.inside[1][1])});
}
`

// (after `lights_fragment_end`: three.js's own lights are in `reflectedLight`; `material` is the bronze. The fragment stage has
// no USE_INSTANCING: a flicker of 0 says the mesh is not instanced, and then nothing is added.)
const FRAGMENT = /* glsl */ `
if (uEbdbLook.x > 0.001 && vEbdbFlick > 0.0) {
  float ebdbY = vEbdbLocal.y;
  float ebdbR = length(vEbdbLocal.xz);
  // the facet's own direction in the bowl's space: how much it faces up
  float ebdbUp = normalize(cross(dFdx(vEbdbLocal), dFdy(vEbdbLocal))).y;
  // (lit() in rules.ts)
  float ebdbEdge = ebdbInside(ebdbY);
  float ebdbLit = smoothstep(${pair(B.under)}, ebdbY) *
    max(1.0 - smoothstep(ebdbEdge + ${f(B.wall[0])}, ebdbEdge + ${f(B.wall[1])}, ebdbR),
        smoothstep(${pair(B.crown.y)}, ebdbY) * (1.0 - smoothstep(${pair(B.crown.r)}, ebdbR))) *
    smoothstep(${pair(B.facing)}, ebdbUp);
  // (rimPlace() in rules.ts)
  float ebdbPlace = -1.0;
  if (ebdbY >= ${f(B.rim.top - 0.012)}) ebdbPlace = clamp((ebdbR - ${f(B.rim.inner)}) / ${f(B.rim.outer - B.rim.inner)}, 0.0, 1.0);
  else if (ebdbR >= ${f(B.rim.outer - 0.05)} && ebdbY >= ${f(B.rim.lip - 0.03)}) ebdbPlace = 1.0 + clamp((${f(B.rim.top)} - ebdbY) / ${f(B.rim.top - B.rim.lip)}, 0.0, 1.0);
  float ebdbRim = ebdbPlace >= 0.0 ? uEbdbLook.y : 0.0;
  if (ebdbLit + ebdbRim > 0.001) {
    vec3 ebdbTo = vEbdbFire - geometryPosition;
    float ebdbD2 = dot(ebdbTo, ebdbTo);
    float ebdbD = sqrt(ebdbD2);
    vec3 ebdbL = ebdbTo / max(ebdbD, 0.0001);
    vec3 ebdbV = geometryViewDir;
    vec3 ebdbH = normalize(ebdbL + ebdbV);
    float ebdbVoH = saturate(dot(ebdbV, ebdbH));
    // radiance from a ball of fire: the inverse square, softened inside the ball
    vec3 ebdbIn = uEbdbFire * (uEbdbLook.x * vEbdbFlick / (ebdbD2 + ${f(B.fire.radius * B.fire.radius * 0.5)}));
    if (ebdbLit > 0.001) {
      vec3 ebdbN = geometryNormal;
      // a large source wraps a little round the facet and widens the reflection (Karis's sphere light, roughly)
      float ebdbWrap = min(${f(B.fire.radius)} / max(ebdbD, 0.0001), 0.8);
      float ebdbNoL = saturate((dot(ebdbN, ebdbL) + ebdbWrap) / (1.0 + ebdbWrap));
      float ebdbNoV = saturate(dot(ebdbN, ebdbV));
      float ebdbNoH = saturate(dot(ebdbN, ebdbH));
      float ebdbA = saturate(pow2(material.roughness) + ${f(B.spread)} * ${f(B.fire.radius)} / max(ebdbD, 0.0001));
      vec3 ebdbF = F_Schlick(material.specularColor, material.specularF90, ebdbVoH);
      vec3 ebdbE = ebdbIn * (ebdbNoL * ebdbLit);
      reflectedLight.directSpecular += ebdbE * ebdbF * (V_GGX_SmithCorrelated(ebdbA, ebdbNoL, ebdbNoV) * D_GGX(ebdbA, ebdbNoH));
      reflectedLight.directDiffuse += ebdbE * BRDF_Lambert(material.diffuseColor);
      // the embers' own warmth on the floor under the fire
      totalEmissiveRadiance += uEbdbFire * (${f(B.embers.power)} * uEbdbLook.y * uEbdbLook.x * vEbdbFlick * ebdbLit *
        (1.0 - smoothstep(${pair(B.embers.r)}, ebdbR)) * (1.0 - smoothstep(${f(B.inside[1][1])}, ${f(B.inside[1][1] + 0.06)}, ebdbY)));
    }
    if (ebdbRim > 0.0) {
      // the rolled rim's own direction, smooth all round, by where on the roll the point is (rimAngle() in rules.ts)
      vec3 ebdbRel = geometryPosition - vEbdbBase;
      vec3 ebdbOut = ebdbRel - vEbdbAxis * dot(ebdbRel, vEbdbAxis);
      ebdbOut /= max(length(ebdbOut), 0.0001);
      float ebdbAng = ebdbPlace <= 1.0 ? mix(${f(B.roll[0])}, ${f(B.roll[1])}, ebdbPlace) : mix(${f(B.roll[1])}, ${f(B.roll[2])}, ebdbPlace - 1.0);
      vec3 ebdbRN = ebdbOut * cos(ebdbAng) + vEbdbAxis * sin(ebdbAng);
      // hammered, worn: the line is a little brighter here and there round the rim
      float ebdbAz = atan(vEbdbLocal.z, vEbdbLocal.x);
      float ebdbWear = 0.78 + 0.22 * sin(ebdbAz * 7.0 + 1.9) * sin(ebdbAz * 3.0 - 0.6);
      // (the fire must stand above this bit of rim's horizon, and the eye too: the line goes over the roll, not through it)
      float ebdbG = exp((dot(ebdbRN, ebdbH) - 1.0) * ${f(B.glint.sharp)}) * smoothstep(0.0, ${f(B.glint.horizon)}, dot(ebdbRN, ebdbL)) * saturate(dot(ebdbRN, ebdbV) * 8.0);
      reflectedLight.directSpecular += ebdbIn * F_Schlick(material.specularColor, 1.0, ebdbVoH) * (${f(B.glint.power)} * ebdbG * ebdbWear * ebdbRim);
    }
  }
}
`

const ANCHOR_V = '#include <project_vertex>'
const ANCHORS_F = ['#include <lights_fragment_end>', '#include <aomap_fragment>']

/** The shader's text with the firelight in it; null where the text has no place for it (then it is left as it was). */
export function compose(vertex: string, fragment: string): { vertex: string; fragment: string } | null {
  if (!vertex.includes(ANCHOR_V)) return null
  const anchor = ANCHORS_F.find((a) => fragment.includes(a))
  if (!anchor) return null
  const after = anchor === ANCHORS_F[0] ? anchor + FRAGMENT : FRAGMENT + anchor
  return {
    vertex: VERTEX_HEAD + vertex.replace(ANCHOR_V, ANCHOR_V + VERTEX),
    fragment: FRAGMENT_HEAD + fragment.replace(anchor, after),
  }
}

type Patched = { compile: THREE.Material['onBeforeCompile']; key: () => string; was: THREE.Material['onBeforeCompile']; wasKey: () => string }
const patched = new WeakMap<THREE.Material, Patched>()

/** Whether this bowl material has the firelight already. */
export const hasFirelight = (m: THREE.Material): boolean => patched.has(m)

/** Gives a bowl material the firelight, keeping whatever its shader had (once only: false the second time). It is built anew
 *  when next drawn: call it before the bowls are first drawn. */
export function addFirelight(m: THREE.Material): boolean {
  if (patched.has(m)) return false
  const was = m.onBeforeCompile
  const wasKey = m.customProgramCacheKey
  const compile: THREE.Material['onBeforeCompile'] = (s, r) => {
    was.call(m, s, r)
    if (!patched.has(m)) return
    const out = compose(s.vertexShader, s.fragmentShader)
    if (!out) return
    s.uniforms.uEbdbClock = FIRELIT.clock
    s.uniforms.uEbdbLook = FIRELIT.look
    s.uniforms.uEbdbFire = FIRELIT.fire
    s.vertexShader = out.vertex
    s.fragmentShader = out.fragment
  }
  // (as fire-bowls-aside does: the key as it was now. three.js's own default is the text of `onBeforeCompile`, which this
  // replaces)
  const base = wasKey.call(m)
  const key = (): string => base + '|' + KEY
  patched.set(m, { compile, key, was, wasKey })
  m.onBeforeCompile = compile
  m.customProgramCacheKey = key
  m.needsUpdate = true
  return true
}

/** Takes the firelight off again where it is still the last thing on (else, as another feature built on it, it is left in but
 *  adds nothing). Nothing is rebuilt here: `FIRELIT.look.x` 0 already shows the bowl as it was. */
export function removeFirelight(m: THREE.Material): void {
  const p = patched.get(m)
  if (!p) return
  patched.delete(m)
  if (m.onBeforeCompile === p.compile) m.onBeforeCompile = p.was
  if (m.customProgramCacheKey === p.key) m.customProgramCacheKey = p.wasKey
}

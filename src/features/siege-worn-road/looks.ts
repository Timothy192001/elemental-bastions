// The road's material: the strip the siege laid, drawn as trodden soil. One program, made with the siege's world behind the
// loading screen; one draw call as before; nothing runs in a frame.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { rockDetail } from '../../game/nature.ts'
import { LANDS, ROAD } from './rules.ts'

const f = (n: number): string => n.toFixed(4)

const VERT_HEAD = /* glsl */ `
attribute vec4 aSwrAt; attribute vec2 aSwrSide;
varying vec4 vSwrAt; varying vec2 vSwrSide; varying vec3 vSwrP; varying vec3 vSwrN;`
const VERT = /* glsl */ `
vSwrAt = aSwrAt; vSwrSide = aSwrSide;
vSwrP = (modelMatrix * vec4(transformed, 1.0)).xyz;
vSwrN = mat3(modelMatrix) * objectNormal;`

const FRAG_HEAD = /* glsl */ `
varying vec4 vSwrAt; varying vec2 vSwrSide; varying vec3 vSwrP; varying vec3 vSwrN;
uniform sampler2D tSwrSoil; uniform sampler2D nSwrSoil; uniform sampler2D tSwrPatch;
uniform vec4 uSwrLand; // how wet, how much grass, how light, prints or none
float swrGrain; float swrWet; float swrNear;
float swrDeep; // how deep the wheels went here, 0..1: hard ground hardly takes a mark
float swrRand(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// how far from the middle of the nearer rut, in ruts
float swrRut(vec2 p) {
  float w = ${f(ROAD.wander)} * (sin(p.y * 0.27 + vSwrAt.w) + 0.45 * sin(p.y * 0.83 + 1.7 * vSwrAt.w));
  return (abs(p.x - w) - ${f(ROAD.gauge)}) / ${f(ROAD.rut)};
}
// the road's height, metres: ruts with the soil they pressed out beside them, and boot prints going both ways
float swrHeight(vec2 p) {
  float r = swrRut(p);
  float h = ${f(ROAD.deep)} * swrDeep * (0.34 * exp(-(abs(r) - 1.45) * (abs(r) - 1.45) * 5.0) - exp(-r * r * r * r));
  if (swrNear > 0.0) {
    vec2 c = p / vec2(${f(ROAD.print.across)}, ${f(ROAD.print.along)});
    c.y += 0.5 * mod(floor(c.x), 2.0);
    vec2 id = floor(c) + vSwrAt.w * 31.0;
    float a = swrRand(id), b = swrRand(id + 7.7);
    vec2 q = (fract(c) - 0.5 - vec2(a - 0.5, b - 0.5) * vec2(0.4, 0.34)) * vec2(${f(ROAD.print.across)}, ${f(ROAD.print.along)});
    float t = (b - 0.5) * 0.9;
    q = mat2(cos(t), sin(t), -sin(t), cos(t)) * q;
    // a sole, and behind it the heel
    q.y *= a > 0.45 ? 1.0 : -1.0;
    float sole = length((q - vec2(0.0, 0.035)) / vec2(0.052 - 0.1 * max(0.0, -q.y), 0.105));
    float heel = length((q + vec2(0.0, 0.108)) / vec2(0.037, 0.043));
    float in1 = 1.0 - smoothstep(0.3, 1.2, min(sole, heel));
    h -= ${f(ROAD.print.deep)} * in1 * swrNear * smoothstep(0.35, 0.9, fract(a * 7.3 + b));
  }
  return h;
}`

/** How light the soil's picture is on the whole (linear). */
const MEAN = [0.1526, 0.1088, 0.0641] as const
const COLOR = /* glsl */ `
{
  vec2 w = vSwrP.xz;
  vec2 p = vSwrAt.xy;
  swrNear = uSwrLand.w * (1.0 - smoothstep(${f(ROAD.near[0])}, ${f(ROAD.near[1])}, distance(vSwrP, cameraPosition)));
  float broad = texture2D(tSwrPatch, w * 0.047).r;
  float fine = texture2D(tSwrPatch, w * 0.21 + 0.4).r;
  // the soil's picture twice, the second one turned: no tile is seen to repeat down 100 m of road
  vec3 a = texture2D(tSwrSoil, w * 0.33).rgb;
  vec3 b = texture2D(tSwrSoil, mat2(0.8, -0.6, 0.6, 0.8) * w * 0.21 + 0.37).rgb;
  vec3 s = mix(a, b, smoothstep(0.38, 0.62, broad)) / vec3(${MEAN.map(f).join(', ')});
  swrGrain = dot(s, vec3(0.3, 0.59, 0.11));
  // (each wheel for itself)
  float lie = vSwrAt.w * 0.37 + sign(p.x) * 0.11;
  swrDeep = mix(0.12, 1.0, smoothstep(0.34, 0.62, texture2D(tSwrPatch, vec2(p.y * 0.019, lie)).r + (fine - 0.5) * 0.22));
  float rut = swrRut(p);
  float inRut = exp(-rut * rut * rut * rut) * swrDeep;
  float crown = 1.0 - smoothstep(0.25, 0.75, abs(p.x));
  vec3 soil = vColor.rgb * mix(vec3(swrGrain), s, 0.6) * uSwrLand.z;
  // dust on what stands high, dark damp soil where the wheels run
  soil *= 0.82 + 0.4 * broad;
  float dent = clamp(-swrHeight(p) / ${f(ROAD.print.deep)}, 0.0, 1.0);
  soil *= 1.0 - 0.26 * dent * mix(1.0, 0.75 + 0.5 * swrGrain, 0.6);
  swrWet = uSwrLand.x * inRut * smoothstep(0.42, 0.53, texture2D(tSwrPatch, vec2(p.y * 0.031, lie + 0.5)).r + (fine - 0.5) * 0.16);
  soil *= 1.0 - 0.45 * swrWet;
  diffuseColor.rgb = soil;
  // it frays into the grass along its own stones, and between the ruts some grass is left
  float edge = smoothstep(0.0, 0.3, 0.86 - abs(vSwrAt.z) + (fine - 0.5) * 0.75 + (swrGrain - 1.0) * 0.12);
  float left = uSwrLand.y * crown * smoothstep(0.4, 0.52, fine * 0.55 + broad * 0.45 - (swrGrain - 1.0) * 0.08);
  // (how it begins at the camp is the siege's: the strip's own cover, 0.85 in the middle and 0 at the rim)
  float starts = smoothstep(0.0, 0.5, vColor.a / max(0.05, 1.0 - abs(vSwrAt.z)));
  diffuseColor.a = edge * (1.0 - 0.85 * left) * starts * 0.96;
}`
const ROUGH = /* glsl */ `
float roughnessFactor = mix(clamp(1.04 - 0.1 * swrGrain, 0.82, 1.0), 0.24, swrWet * smoothstep(1.5, 0.7, swrGrain));`
const NORMAL = /* glsl */ `
{
  vec2 p = vSwrAt.xy;
  // slopes by steps on the road itself, never by what the next pixel holds
  const float e = 0.012;
  float h = swrHeight(p);
  float du = (swrHeight(p + vec2(e, 0.0)) - h) / e;
  float dv = (swrHeight(p + vec2(0.0, e)) - h) / e;
  vec3 n = normalize(vSwrN);
  if (n.y < 0.0) n = -n;
  vec3 across = vec3(vSwrSide.x, 0.0, vSwrSide.y);
  vec3 down = vec3(-vSwrSide.y, 0.0, vSwrSide.x);
  vec2 t = texture2D(nSwrSoil, vSwrP.xz * 0.33).xy * 2.0 - 1.0;
  n += (vec3(t.x, 0.0, t.y) * 0.9 - across * du * 0.9 - down * dv * 0.9) * (1.0 - 0.85 * swrWet);
  normal = normalize((viewMatrix * vec4(normalize(n), 0.0)).xyz);
}`

/** A picture of one dot, until the real one is there: a picture is changed, never the program. */
function dot(r: number, g: number, b: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
  t.needsUpdate = true
  return t
}
let pictures: { soil: { value: THREE.Texture }; relief: { value: THREE.Texture } } | null = null
/** The scan of the ground's own soil, fetched once and kept (the ground keeps its copy to itself). */
function soil(): NonNullable<typeof pictures> {
  if (pictures) return pictures
  const mine = (pictures = { soil: { value: dot(110, 94, 72) as THREE.Texture }, relief: { value: dot(128, 128, 255) as THREE.Texture } })
  mine.soil.value.colorSpace = THREE.SRGBColorSpace
  const load = (file: string, slot: { value: THREE.Texture }, color: boolean): void => {
    new THREE.TextureLoader().loadAsync(`./textures/${file}.jpg`).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      if (color) t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 4
      slot.value = t
    }).catch(() => {
      pictures = null // (asked for again at the next siege)
    })
  }
  load('forest_ground_04_col', mine.soil, true)
  load('forest_ground_04_nor', mine.relief, false)
  return mine
}

/** What is put in, and for what: the test looks that three.js still has each of these places. */
export const PLACES = {
  vertex: [['#include <common>', '#include <common>' + VERT_HEAD], ['#include <project_vertex>', '#include <project_vertex>' + VERT]],
  fragment: [
    ['#include <common>', '#include <common>' + FRAG_HEAD],
    ['#include <color_fragment>', COLOR],
    ['#include <roughnessmap_fragment>', ROUGH],
    ['#include <normal_fragment_maps>', NORMAL],
  ],
} as const

/** `old`: the siege's own; how it is blended and laid over the ground is taken over. */
export function roadMaterial(old: THREE.MeshStandardMaterial, land: FactionId, low: boolean): THREE.MeshStandardMaterial {
  const mat = old.clone()
  const l = LANDS[land]
  const p = soil()
  mat.name = 'siege-worn-road'
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tSwrSoil: p.soil, nSwrSoil: p.relief, tSwrPatch: rockDetail().tPatch, uSwrLand: { value: new THREE.Vector4(l.wet, l.grass, l.light, low ? 0 : 1) } })
    for (const [at, by] of PLACES.vertex) sh.vertexShader = sh.vertexShader.replace(at, by)
    for (const [at, by] of PLACES.fragment) sh.fragmentShader = sh.fragmentShader.replace(at, by)
  }
  mat.customProgramCacheKey = () => 'siege-worn-road'
  return mat
}

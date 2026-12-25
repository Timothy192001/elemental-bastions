// The boots' leather, as a last layer in the shader the fighter's leather has already (its pictures, dye, arena light and
// moonlight all stay under it). Everything is worked out from where a point of the boot was when it was made, so there is
// no texture, no draw call and nothing written to shapes that fighters share. The same material is on the bracers: they
// are at the height of the arms then, and are left as they are.
import * as THREE from 'three'
import { SETTLE } from './rules.ts'

export interface BootUniforms {
  /** how far heel and toes go down (m): left heel, left toes, right heel, right toes */
  uBootDown: { value: THREE.Vector4 }
  /** as made (m): the sole's underside, the back of the heel, the tip of the toes, half the way between the boots */
  uBootFrame: { value: THREE.Vector4 }
  /** 1 = on; 0 leaves the leather as it was */
  uBootOn: { value: number }
}

export const bootUniforms = (): BootUniforms => ({
  uBootDown: { value: new THREE.Vector4() },
  uBootFrame: { value: new THREE.Vector4(-0.01, -0.16, 0.146, 0.114) },
  uBootOn: { value: 1 },
})

const f = (n: number): string => n.toFixed(4)

const VERTEX_HEAD = /* glsl */ `uniform vec4 uBootDown;
uniform vec4 uBootFrame;
uniform float uBootOn;
varying vec3 vBoot;
varying vec3 vBootN;
`
const VERTEX = /* glsl */ `#include <skinning_vertex>
{
  vec3 made = position;
  vec3 facing = normal;
  #ifdef USE_SKINNING
    made = (bindMatrix * vec4(position, 1.0)).xyz;
    facing = mat3(bindMatrix) * normal;
  #endif
  vBoot = vec3(made.x - (made.x > 0.0 ? uBootFrame.w : -uBootFrame.w), made.y - uBootFrame.x, (made.z - uBootFrame.y) / (uBootFrame.z - uBootFrame.y));
  vBootN = facing;
  vec2 down = made.x > 0.0 ? uBootDown.xy : uBootDown.zw;
  float whole = 1.0 - smoothstep(${f(SETTLE.whole)}, ${f(SETTLE.none)}, vBoot.y);
  // (a figure only ever turns about its own upright while its boots are on the floor)
  transformed.y -= mix(down.x, down.y, clamp(vBoot.z, 0.0, 1.0)) * whole * uBootOn / length(modelMatrix[1].xyz);
}`

const HEAD = /* glsl */ `uniform float uBootOn;
varying vec3 vBoot;
varying vec3 vBootN;
float bootHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
// 0..1; its middle once the grain is finer than a pixel (it would crawl)
float bootNoise(vec3 p) {
  vec3 w = fwidth(p);
  float seen = 1.0 - smoothstep(0.35, 0.9, max(w.x, max(w.y, w.z)));
  if (seen <= 0.0) return 0.5;
  vec3 i = floor(p);
  vec3 q = fract(p);
  q = q * q * (3.0 - 2.0 * q);
  float a = mix(mix(bootHash(i), bootHash(i + vec3(1, 0, 0)), q.x), mix(bootHash(i + vec3(0, 1, 0)), bootHash(i + vec3(1, 1, 0)), q.x), q.y);
  float b = mix(mix(bootHash(i + vec3(0, 0, 1)), bootHash(i + vec3(1, 0, 1)), q.x), mix(bootHash(i + vec3(0, 1, 1)), bootHash(i + vec3(1, 1, 1)), q.x), q.y);
  return mix(0.5, mix(a, b, q.z), seen);
}
// a thin line where v goes through 0, no thinner than a pixel and then fainter
float bootLine(float v, float half_) {
  float w = fwidth(v);
  return (1.0 - smoothstep(half_, half_ + max(w, half_ * 0.6), abs(v))) * min(1.0, half_ * 2.0 / max(w, 1e-6));
}
`

// h: metres over the underside; a: 0 heel .. 1 toes
const COLOUR = /* glsl */ `#include <color_fragment>
// (the bracers are the same leather, a metre higher)
float boot = uBootOn * (1.0 - step(0.6, vBoot.y));
float bootH = vBoot.y;
float bootA = vBoot.z;
vec3 bootAt = vec3(vBoot.x, vBoot.y, vBoot.z * 0.306);
// (the ledge the sole makes round the upper is sole as well)
float bootLedge = smoothstep(0.55, 0.8, normalize(vBootN).y) * (1.0 - smoothstep(0.024, 0.027, bootH));
float bootSole = boot * max(1.0 - smoothstep(0.0168, 0.0186, bootH), bootLedge);
float bootHide = boot - bootSole;
float bootGrain = bootNoise(bootAt * 900.0);
float bootPatch = bootNoise(bootAt * 34.0 + 7.0);
float bootBend = bootNoise(bootAt * vec3(24.0, 30.0, 24.0) + 21.0) - 0.5;
// where it gives at each step: over the toes' joint, and round the ankle
float bootVamp = smoothstep(0.56, 0.63, bootA) * (1.0 - smoothstep(0.75, 0.82, bootA)) * smoothstep(0.03, 0.05, bootH) * (1.0 - smoothstep(0.1, 0.13, bootH));
float bootAnkle = smoothstep(0.075, 0.1, bootH) * (1.0 - smoothstep(0.15, 0.19, bootH));
float bootFold = pow(0.5 + 0.5 * sin((bootAt.z + bootBend * 0.022) * 420.0), 4.0) * bootVamp
  + pow(0.5 + 0.5 * sin((bootH + bootBend * 0.034 + bootAt.z * 0.18) * 260.0), 4.0) * bootAnkle * 0.8;
bootFold *= bootHide * (0.45 + 0.9 * bootPatch) * (1.0 - smoothstep(0.004, 0.012, fwidth(bootH) + fwidth(bootA) * 0.306));
// rubbed bright at the toecap, the back of the heel and along the welt
float bootRub = bootHide * clamp((smoothstep(0.84, 1.0, bootA) + 1.0 - smoothstep(0.0, 0.09, bootA)) * (1.0 - smoothstep(0.03, 0.075, bootH)) + 0.5 * (1.0 - smoothstep(0.019, 0.032, bootH)), 0.0, 1.0) * smoothstep(0.25, 0.75, bootNoise(bootAt * 85.0 + 3.0) * 0.5 + bootPatch * 0.6);
// the seam between sole and upper, and the thread that holds them
float bootSeam = boot * bootLine(bootH - 0.0186, 0.0011);
float bootRound = abs(vBootN.x) > abs(vBootN.z) ? bootAt.z : bootAt.x;
float bootThread = bootHide * bootLine(bootH - 0.0222, 0.0007) * smoothstep(0.3, 0.45, abs(fract(bootRound * 170.0) - 0.5) * 2.0);
// dust of the paving, low on the boot and in the folds
float bootDust = boot * clamp((1.0 - smoothstep(0.004, 0.055, bootH)) * (0.35 + 0.8 * bootPatch) + 0.25 * bootFold, 0.0, 1.0);
{
  vec3 hide = diffuseColor.rgb * (1.12 + 0.5 * (bootPatch - 0.5) + 0.35 * (bootGrain - 0.5));
  hide *= 1.0 - 0.4 * bootFold;
  hide = mix(hide, hide * vec3(2.1, 1.95, 1.8) + vec3(0.012, 0.008, 0.005), 0.55 * bootRub);
  // stacked leather: a few layers, seen from close by
  float layers = bootLine(fract(bootH / 0.0056) - 0.5, 0.12);
  vec3 sole = (diffuseColor.rgb * 0.45 + vec3(0.03, 0.02, 0.013)) * (0.8 + 0.4 * bootPatch) * (1.0 - 0.35 * layers);
  vec3 own = mix(hide, sole, bootSole / max(boot, 1e-4));
  own *= 1.0 - 0.75 * bootSeam;
  own = mix(own, vec3(0.27, 0.2, 0.125), 0.6 * bootThread);
  own = mix(own, vec3(0.3, 0.255, 0.2), 0.16 * bootDust);
  diffuseColor.rgb = mix(diffuseColor.rgb, own, boot);
}`

const ROUGH = /* glsl */ `#include <roughnessmap_fragment>
{
  // waxed, not lacquered: a soft gleam on the leather, none on the sole, in a fold or under dust
  float own = 0.5 + 0.16 * (bootGrain - 0.5) + 0.18 * (bootPatch - 0.5) + 0.2 * bootFold - 0.06 * bootRub + 0.25 * bootDust;
  own = mix(own, 0.92, max(bootSole, max(bootSeam, bootThread)));
  roughnessFactor = mix(roughnessFactor, clamp(own, 0.36, 0.95), boot);
}`

const RELIEF = /* glsl */ `#include <normal_fragment_maps>
if (boot > 0.0) {
  // metres in and out of the surface
  float rise = 0.00022 * (bootGrain - 0.5) - 0.0011 * bootFold - 0.0012 * bootSeam + 0.0004 * bootThread;
  vec3 across = dFdx(-vViewPosition);
  vec3 upward = dFdy(-vViewPosition);
  vec3 r1 = cross(upward, normal);
  vec3 r2 = cross(normal, across);
  float det = dot(across, r1);
  vec3 lean = sign(det) * (dFdx(rise) * r1 + dFdy(rise) * r2);
  normal = normalize(max(abs(det), 1e-9) * normal - boot * lean);
}`

/** where three.js adds up the light, after everybody else's layers */
const ANCHOR = 'vec3 totalDiffuse ='
const LIGHT = /* glsl */ `{
  // the floor and the robe keep the sky from the foot of the boot
  float open_ = mix(1.0, mix(0.4, 1.0, smoothstep(0.0, 0.14, bootH)), boot);
  reflectedLight.indirectDiffuse *= open_;
  reflectedLight.indirectSpecular *= open_ * open_;
}
`

export const KEY = '|hero-boot-grounding'

export interface ShaderSource {
  uniforms: Record<string, THREE.IUniform>
  vertexShader: string
  fragmentShader: string
}

export function addBoots(sh: ShaderSource, uniforms: BootUniforms): void {
  Object.assign(sh.uniforms, uniforms)
  sh.vertexShader = VERTEX_HEAD + sh.vertexShader.replace('#include <skinning_vertex>', VERTEX)
  sh.fragmentShader = HEAD + sh.fragmentShader
    .replace('#include <color_fragment>', COLOUR)
    .replace('#include <roughnessmap_fragment>', ROUGH)
    .replace('#include <normal_fragment_maps>', RELIEF)
    .replace(ANCHOR, LIGHT + ANCHOR)
}

/** The layer on one material. `off` gives back what was there; if somebody has added theirs since, ours falls silent under it. */
export class BootLayer {
  readonly material: THREE.Material
  private readonly compile: THREE.Material['onBeforeCompile']
  private readonly key: THREE.Material['customProgramCacheKey']
  private readonly mine: THREE.Material['onBeforeCompile']

  constructor(material: THREE.Material, uniforms: BootUniforms) {
    this.material = material
    const compile = (this.compile = material.onBeforeCompile)
    const key = (this.key = material.customProgramCacheKey)
    this.mine = material.onBeforeCompile = (sh, renderer) => {
      compile.call(material, sh, renderer)
      addBoots(sh, uniforms)
    }
    // (three's own key is the text of `onBeforeCompile`, which would now be ours whatever lies below)
    const below = key === THREE.Material.prototype.customProgramCacheKey ? compile.toString() : null
    material.customProgramCacheKey = () => (below ?? key.call(material)) + KEY
    material.needsUpdate = true
  }

  /** Has somebody put back what lay below us? (hero-wardrobe does when it undresses a hero.) */
  get lost(): boolean {
    return this.material.onBeforeCompile === this.compile
  }

  off(): void {
    const { material } = this
    if (material.onBeforeCompile !== this.mine) return
    material.onBeforeCompile = this.compile
    material.customProgramCacheKey = this.key
    material.needsUpdate = true
  }
}

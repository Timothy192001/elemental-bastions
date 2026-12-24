// Draws soldiers by the hundred: one instanced mesh per level of detail, one material, nothing skinned at run time. Each
// soldier is a matrix and four numbers (where in the stride, where in the breath, how much of a march it is, whose it is).
import * as THREE from 'three'
import { BAKE, TELL, type BakedSoldier } from './soldierBake.ts'
import type { MarchSoldier } from './formationMarch.ts'

export const DRAW = {
  /** Metres from the eye to where the second, the third and the fourth level begin. */
  levels: { high: [8, 22, 48], low: [5, 13, 30] },
  /** How many levels cast a shadow. */
  shadows: { high: 3, low: 2 },
  /** A soldier keeps its level this much past the line, so nobody flickers on it. */
  keep: 0.08,
  /** Bounding ball of a soldier with the colours raised; and as much again for what only its shadow reaches. */
  middle: 1.35, radius: 1.8, shadow: 1.6,
  /** Difference between one soldier and the next: height, dye. */
  height: 0.035, dye: 0.09,
  /** Turns of the breath a second. */
  breath: 0.24,
} as const

const HEAD = /* glsl */ `
uniform highp sampler2D uPos;
uniform highp sampler2D uNrm;
uniform int uRows;
attribute float aVid;
attribute vec4 aSurf;
attribute float aUnder;
attribute vec4 aAnim;
ivec2 ebAt(int frame) {
  int v = int(aVid + .5);
  return ivec2(v % ${BAKE.width}, frame * uRows + v / ${BAKE.width});
}
vec3 ebFrame(highp sampler2D t, float at, int first, int count) {
  int a = int(at) % count;
  return mix(texelFetch(t, ebAt(first + a), 0).xyz, texelFetch(t, ebAt(first + (a + 1) % count), 0).xyz, fract(at));
}
vec3 ebRead(highp sampler2D t) {
  if (aAnim.z > .998) return ebFrame(t, aAnim.x, 0, ${BAKE.march});
  vec3 stand = ebFrame(t, aAnim.y, ${BAKE.march}, ${BAKE.stand});
  return aAnim.z < .002 ? stand : mix(stand, ebFrame(t, aAnim.x, 0, ${BAKE.march}), aAnim.z);
}
// the colour bearer has no blade, the others no banner: folded away
bool ebGone() {
  float worn = floor(aSurf.w * .125);
  return worn > .5 && (worn > 1.5) != (aAnim.w >= 1.);
}
`
const FOLD = 'vec3 transformed = ebGone() ? vec3(0., -40., 0.) : ebRead(uPos);'

interface Uniforms extends Record<string, THREE.IUniform> {
  uPos: { value: THREE.Texture }
  uNrm: { value: THREE.Texture }
  uRows: { value: number }
  uColors: { value: THREE.Texture }
  uDetails: { value: THREE.Texture }
}

function soldierMaterial(u: Uniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ name: 'eb-soldier', vertexColors: true, roughness: 1, metalness: 1, alphaTest: 0.4, side: THREE.DoubleSide })
  mat.customProgramCacheKey = () => 'eb-soldier'
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}
flat varying vec4 vSurf; varying vec2 vEbUv; flat varying float vOwn;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = ebRead(uNrm);\nvSurf = vec4(aSurf.xyz, mod(aSurf.w, 8.)); vEbUv = uv; vOwn = fract(aAnim.w);')
      .replace('#include <begin_vertex>', FOLD)
      // cloth under cloth is drawn as if it lay deeper: knees do not come through a coat
      .replace('#include <project_vertex>', `#include <project_vertex>
if (aUnder > 0.) {
  vec4 ebBack = projectionMatrix * vec4(mvPosition.xyz * (1. + aUnder * .1 / max(.2, length(mvPosition.xyz))), 1.);
  gl_Position.z = ebBack.z / ebBack.w * gl_Position.w;
}`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform mediump sampler2DArray uColors;
uniform mediump sampler2DArray uDetails;
flat varying vec4 vSurf; varying vec2 vEbUv; flat varying float vOwn;`)
      .replace('#include <map_fragment>', `// a lining is not seen through the cloth outside it
if (vSurf.w > 3.5 && !gl_FrontFacing) discard;
float ebTell = mod(vSurf.w, 4.);
vec4 ebC = texture(uColors, vec3(vEbUv, vSurf.x));
vec4 ebD = texture(uDetails, vec3(vEbUv, vSurf.x));
diffuseColor *= ebC;
{
  // no two alike: skin from pale to dark, cloth from new to sun-bleached
  float a = fract(vOwn * 7.31), b = fract(vOwn * 23.7), c = fract(vOwn * 91.3);
  if (ebTell == ${TELL.skin.toFixed(1)}) diffuseColor.rgb *= mix(vec3(1.05, 1.04, 1.03), vec3(.74, .68, .62), a * a);
  else if (ebTell == ${TELL.cloth.toFixed(1)}) diffuseColor.rgb *= 1. + (vec3(a, a * .7 + b * .3, a * .6 + c * .4) - .5) * ${(DRAW.dye * 2).toFixed(3)};
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(ebD.b * vSurf.y, .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ebD.a * vSurf.z;')
      // scanned cloth has folds wound the wrong way round: what faces the eye by its normal is lit as it faces
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
normal = normalize(vNormal) * (gl_FrontFacing || dot(vNormal, vViewPosition) > 0. ? 1. : -1.);
nonPerturbedNormal = normal;`)
      .replace('#include <normal_fragment_maps>', `{
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 s0 = dFdx(vEbUv), s1 = dFdy(vEbUv);
  vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
  vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
  float det = max(dot(T, T), dot(B, B));
  if (det > 0.) {
    vec2 t = ebD.rg * 2. - 1.;
    normal = normalize(normal * sqrt(max(.05, 1. - dot(t, t))) + (T * t.x + B * t.y) * inversesqrt(det));
  }
}`)
  }
  return mat
}

function soldierDepth(u: Uniforms): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  mat.customProgramCacheKey = () => 'eb-soldier-depth'
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', FOLD)
  }
  return mat
}

export interface SquadMeshInfo {
  soldiers: number
  /** Drawn in the last frame, per level; the rest was out of view. */
  drawn: number[]
  triangles: number
  calls: number
}

/** Frees one mesh's own soldiers. The shape is taken off first: other squads draw from the same buffers. */
function letGo(m: THREE.InstancedMesh): void {
  const g = m.geometry
  for (const name of Object.keys(g.attributes)) if (name !== 'aAnim') g.deleteAttribute(name)
  g.setIndex(null)
  g.dispose()
  m.dispose()
}

const _view = new THREE.Matrix4(), _ball = new THREE.Sphere()

export class SquadUnitMesh {
  readonly group = new THREE.Group()
  readonly soldier: BakedSoldier
  private readonly meshes: THREE.InstancedMesh[] = []
  private readonly anims: THREE.InstancedBufferAttribute[] = []
  private readonly material: THREE.MeshStandardMaterial
  private readonly depth: THREE.MeshDepthMaterial
  private readonly frustum = new THREE.Frustum()
  private readonly eye = new THREE.Vector3()
  private level = new Uint8Array(0)
  private room = 0
  private count = 0
  private time = 0

  /** `capacity`: how many soldiers at first; it grows by itself. */
  constructor(soldier: BakedSoldier, capacity = 64) {
    this.soldier = soldier
    this.group.name = `soldier-squads-${soldier.faction}`
    const u: Uniforms = { uPos: { value: soldier.positions }, uNrm: { value: soldier.normals }, uRows: { value: soldier.rows }, uColors: { value: soldier.colors }, uDetails: { value: soldier.details } }
    this.material = soldierMaterial(u)
    this.depth = soldierDepth(u)
    this.grow(Math.max(1, capacity))
  }

  private grow(room: number): void {
    this.room = room
    for (const m of this.meshes) {
      m.removeFromParent()
      letGo(m)
    }
    this.meshes.length = this.anims.length = 0
    this.soldier.levels.forEach((from, level) => {
      // the shape is everybody's, the soldiers are ours
      const geo = new THREE.BufferGeometry()
      for (const [name, a] of Object.entries(from.attributes)) geo.setAttribute(name, a)
      geo.setIndex(from.index)
      geo.boundingSphere = from.boundingSphere
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage)
      geo.setAttribute('aAnim', anim)
      const m = new THREE.InstancedMesh(geo, this.material, room)
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.customDepthMaterial = this.depth
      m.name = `soldiers-${level}`
      m.receiveShadow = true
      m.castShadow = level < DRAW.shadows[this.soldier.quality]
      // every soldier is looked at by itself, in `draw`
      m.frustumCulled = false
      m.count = 0
      m.visible = false
      this.meshes.push(m)
      this.anims.push(anim)
      this.group.add(m)
    })
  }

  /**
   * Once a frame. `camera` null draws everybody at the middle level (a picture from nowhere in particular).
   * `groundAt`: the height under a place.
   */
  draw(dt: number, soldiers: readonly MarchSoldier[], camera: THREE.Camera | null, groundAt: (x: number, z: number) => number = () => 0): void {
    this.time += dt
    this.count = soldiers.length
    if (soldiers.length > this.room) this.grow(Math.ceil(soldiers.length * 1.25))
    if (this.level.length < soldiers.length) this.level = new Uint8Array(soldiers.length).fill(1)
    const { meshes, anims, eye } = this, lines = DRAW.levels[this.soldier.quality], n = meshes.map(() => 0)
    if (camera) {
      camera.updateWorldMatrix(true, false)
      this.group.updateWorldMatrix(true, false)
      // everything in the group's own space: the city may stand anywhere
      _view.copy(camera.matrixWorld).invert().premultiply((camera as THREE.PerspectiveCamera).projectionMatrix).multiply(this.group.matrixWorld)
      this.frustum.setFromProjectionMatrix(_view)
      eye.setFromMatrixPosition(camera.matrixWorld)
      this.group.worldToLocal(eye)
    }
    const mats = meshes.map((m) => m.instanceMatrix.array as Float32Array), data = anims.map((a) => a.array as Float32Array)
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i], y = groundAt(s.x, s.z)
      let l = 1
      if (camera) {
        const d = Math.hypot(s.x - eye.x, y + DRAW.middle - eye.y, s.z - eye.z), was = this.level[i]
        l = 0
        while (l < lines.length && d >= lines[l] * (was <= l ? 1 + DRAW.keep : 1)) l++
        this.level[i] = l
        _ball.center.set(s.x, y + DRAW.middle, s.z)
        _ball.radius = DRAW.radius + (meshes[l].castShadow ? DRAW.shadow : 0)
        if (!this.frustum.intersectsSphere(_ball)) continue
      }
      const k = n[l]++, e = mats[l], o = k * 16, tall = 1 + (((s.own * 13.7) % 1) - 0.5) * 2 * DRAW.height, c = Math.cos(s.yaw) * tall, q = Math.sin(s.yaw) * tall
      e[o] = c
      e[o + 1] = 0
      e[o + 2] = -q
      e[o + 4] = e[o + 6] = 0
      e[o + 5] = tall
      e[o + 8] = q
      e[o + 9] = 0
      e[o + 10] = c
      e[o + 12] = s.x
      e[o + 13] = y
      e[o + 14] = s.z
      e[o + 15] = 1
      const a = data[l], p = k * 4
      // in step, but not one body: a hair early or late
      a[p] = (((s.stride + (s.own - 0.5) * 0.05) % 1) + 1) % 1 * BAKE.march
      a[p + 1] = ((this.time * DRAW.breath + s.own * 7) % 1) * BAKE.stand
      a[p + 2] = s.going
      a[p + 3] = Math.min(0.999, s.own) + (s.bearer ? 1 : 0)
    }
    for (let l = 0; l < meshes.length; l++) {
      const m = meshes[l]
      m.count = n[l]
      m.visible = n[l] > 0
      if (!n[l]) continue
      m.instanceMatrix.clearUpdateRanges()
      m.instanceMatrix.addUpdateRange(0, n[l] * 16)
      m.instanceMatrix.needsUpdate = true
      anims[l].clearUpdateRanges()
      anims[l].addUpdateRange(0, n[l] * 4)
      anims[l].needsUpdate = true
    }
  }

  info(): SquadMeshInfo {
    const drawn = this.meshes.map((m) => m.count)
    return { soldiers: this.count, drawn, triangles: drawn.reduce((n, c, l) => n + c * this.soldier.triangles[l], 0), calls: drawn.filter((c) => c > 0).length }
  }

  /** The baked soldier stays (other squads may wear it): `soldier.dispose()` lets go of that too. */
  dispose(): void {
    this.group.removeFromParent()
    for (const m of this.meshes) letGo(m)
    this.material.dispose()
    this.depth.dispose()
  }
}

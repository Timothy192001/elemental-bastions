// The standard itself: a turned pole in a leather boot, bound where the cloth hangs, a gilt spearhead over it, and the cloth,
// bent and rippled by the vertex shader. It takes the old pennant's place in the same `InstancedMesh`: one draw call.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CELL, CLOTH, PICTURE } from './paint.ts'

/** m: the pole's foot (it sits in a boot on the bearer's belt) and its top; the cloth hangs from just under that */
export const POLE = { foot: 0.7, top: 3.05, drop: 0.07 } as const
/** Pieces of cloth along and down. */
const WEFT = [12, 3] as const

const f = (v: number): string => v.toFixed(5)

/** 0 the shaft and its metal, 1 the cloth; how much of it is metal. */
const VERT_HEAD = /* glsl */ `#include <common>
attribute vec2 aPart;
attribute vec2 aLook; // faction, sign
attribute vec4 aFly; // where to (sine, cosine), how straight, its moment
uniform float uTime;
varying vec2 vCell;
varying vec2 vPart;
vec3 ebssCloth(vec2 at) {
  float s = at.x, slack = 1.0 - aFly.z;
  // it hangs from the pole in a bow, the more the less wind there is
  vec2 run = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float u = s * (float(i) + 0.5) * 0.25;
    float lean = slack * 1.7 * u * (2.0 - u);
    run += vec2(cos(lean), -sin(lean));
  }
  run *= s * ${f(CLOTH[0] / 4)};
  // waves that run out to its end, over the folds of what hangs slack
  float wave = sin(s * 6.2 - uTime * 7.4 + at.y * 1.1 + aFly.w) * 0.085 + sin(s * 11.0 - uTime * 11.3 - at.y * 1.9 + aFly.w * 1.7) * 0.03;
  float fold = sin(s * 8.5 + at.y * 2.2 + aFly.w * 2.0) * 0.085 * slack;
  float side = (wave * (0.45 + 0.55 * aFly.z) + fold) * min(1.0, s * 1.6);
  return vec3(aFly.x * run.x + aFly.y * side, ${f(POLE.top - POLE.drop - CLOTH[1])} + at.y * ${f(CLOTH[1])} + run.y, aFly.y * run.x - aFly.x * side);
}`
const VERT_NORMAL = /* glsl */ `#include <beginnormal_vertex>
vPart = aPart;
vec3 ebssAt = position;
if (aPart.x > 0.5) {
  ebssAt = ebssCloth(uv);
  objectNormal = normalize(cross(ebssCloth(uv + vec2(0.02, 0.0)) - ebssAt, ebssCloth(uv + vec2(0.0, 0.05)) - ebssAt));
}
vCell = (vec2(aLook.y, aLook.x) * vec2(${f(CELL.w)}, ${f(CELL.h)}) + ${f(CELL.edge)} + uv * vec2(${f(CELL.w - CELL.edge * 2)}, ${f(CELL.h - CELL.edge * 2)})) / vec2(${f(PICTURE[0])}, ${f(PICTURE[1])});`

const FRAG_HEAD = /* glsl */ `#include <common>
uniform sampler2D uCloth;
varying vec2 vCell;
varying vec2 vPart;`
const FRAG_COLOR = /* glsl */ `#include <color_fragment>
{
  vec4 ebssDye = texture2D(uCloth, vCell);
  if (vPart.x > 0.5) {
    if (ebssDye.a < 0.5) discard;
    diffuseColor.rgb = ebssDye.rgb * 0.8;
  }
}`

/** One plain piece, dyed; `metal` 0-1. */
function piece(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, metal: number): THREE.BufferGeometry {
  const n = g.getAttribute('position').count
  const c = new THREE.Color(color)
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => c.toArray()[i % 3]), 3))
  g.setAttribute('aPart', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i & 1 ? metal : 0)), 2))
  return g
}

export function standardShape(): THREE.BufferGeometry {
  const { foot, top, drop } = POLE
  const ring = (y: number, r: number, high: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, high, 7).translate(0, y, 0)
  const cloth = piece(new THREE.PlaneGeometry(1, 1, WEFT[0], WEFT[1]), 0xffffff, 0)
  const part = cloth.getAttribute('aPart')
  for (let i = 0; i < part.count; i++) part.setX(i, 1)
  const parts = [
    piece(new THREE.CylinderGeometry(0.019, 0.026, top - foot, 7).translate(0, (top + foot) / 2, 0), 0x4a2f1b, 0),
    piece(new THREE.CylinderGeometry(0.04, 0.034, 0.24, 7).translate(0, foot + 0.1, 0), 0x2a1a10, 0),
    // cords where the sleeve is tied, a collar, and the spearhead
    ...[top - drop + 0.012, top - drop - CLOTH[1] - 0.012].map((y) => piece(ring(y, 0.031, 0.03), 0xc79a3c, 0.5)),
    piece(new THREE.SphereGeometry(0.043, 8, 5).translate(0, top + 0.02, 0), 0xc79a3c, 1),
    piece(new THREE.OctahedronGeometry(1).scale(0.052, 0.15, 0.02).translate(0, top + 0.19, 0), 0xc79a3c, 1),
    cloth,
  ].map((g) => (g.index ? g.toNonIndexed() : g))
  const all = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return all
}

/** The painted cloth of all factions: empty rows until somebody fights under them. */
export function picture(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(PICTURE[0] * PICTURE[1] * 4), PICTURE[0], PICTURE[1])
  t.name = 'siege-squad-standards'
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  return t
}

export function standardMaterial(cloth: THREE.Texture, time: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: 'siege-squad-standard', vertexColors: true, side: THREE.DoubleSide, roughness: 0.86, metalness: 1 })
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time
    s.uniforms.uCloth = { value: cloth }
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <beginnormal_vertex>', VERT_NORMAL)
      .replace('#include <begin_vertex>', 'vec3 transformed = ebssAt;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_HEAD).replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.34, vPart.y);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vPart.y * 0.85;')
  }
  m.customProgramCacheKey = () => 'eb-siege-squad-standard'
  return m
}


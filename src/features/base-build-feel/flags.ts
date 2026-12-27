// A small pennant or two on whatever is built, in the faction's cloth: all of them one mesh and one draw call. They run in
// the city's own wind on the graphics card, and shoot up their pole when their building has come to rest.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { plots, type Building } from '../../bases/integration/city-details/construction.ts'
import type { Air } from './air.ts'
import { FLAGS, flagsOf } from './rules.ts'

/** m: how far the cloth flies, how high it is at its pole, how thick the pole */
const LONG = 1.25
const HIGH = 0.52
const POLE = 0.035
const ALONG = 9

/** One pennant on a pole one metre long. `aPart`: how far along the cloth (0 to 1), how far across it; -1: the pole, -2: its knob. */
export function pennant(): THREE.BufferGeometry {
  const at: number[] = []
  const normal: number[] = []
  const part: number[] = []
  const index: number[] = []
  const SIDES = 5
  for (const y of [0, 1]) for (let k = 0; k < SIDES; k++) {
    const a = (k / SIDES) * Math.PI * 2
    at.push(Math.sin(a) * POLE, y, Math.cos(a) * POLE)
    normal.push(Math.sin(a), 0, Math.cos(a))
    part.push(-1, 0)
  }
  for (let k = 0; k < SIDES; k++) {
    const next = (k + 1) % SIDES
    index.push(k, next, next + SIDES, k, next + SIDES, k + SIDES)
  }
  // (its corners say how far they are from the pole's tip)
  const knob = new THREE.OctahedronGeometry(0.085)
  const first = at.length / 3
  at.push(...knob.getAttribute('position').array)
  normal.push(...knob.getAttribute('normal').array)
  for (let i = 0; i < knob.getAttribute('position').count; i++) {
    part.push(-2, 0)
    index.push(first + i)
  }
  knob.dispose()
  const cloth = at.length / 3
  for (let i = 0; i <= ALONG; i++) for (let j = 0; j <= 2; j++) {
    const u = i / ALONG
    // narrower towards its end, which is cut in like a swallow's tail
    at.push(u * (j === 1 ? 0.74 : 1), -j / 2, 0)
    normal.push(0, 0, 1)
    part.push(u * (j === 1 ? 0.74 : 1), j / 2)
  }
  for (let i = 0; i < ALONG; i++) for (let j = 0; j < 2; j++) {
    const a = cloth + i * 3 + j
    index.push(a, a + 1, a + 4, a, a + 4, a + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2))
  g.setIndex(index)
  return g
}

const PARS = /* glsl */ `
attribute vec2 aPart;
attribute vec4 aFoot;  // where it stands, and its pole's length (0: none)
attribute vec2 aSet;   // its own number, when it was put up
uniform float uTime;
uniform float uPace;
uniform float uWind;
uniform vec2 uWindDir;
varying vec2 vPart;
`

/** Its normal first (three.js wants it before the place), all that both need with it. */
const TURN = /* glsl */ `
vPart = aPart;
float bfAge = uTime - aSet.y;
// (the city's clock starts over every two hours)
if (bfAge < 0.0) bfAge = 100.0;
float bfPole = aFoot.w * smoothstep(0.0, 0.22, bfAge);
float bfOut = clamp((bfAge - 0.14) / 0.5, 0.0, 1.0) - 1.0;
bfOut = 1.0 + bfOut * bfOut * (2.4 * bfOut + 1.4);
float bfT = uTime * uPace;
// a breeze that comes and goes and runs over the yard; in a light one the cloth hangs, in a stiff one it stands out
float bfGust = sin(bfT * 0.61 - dot(aFoot.xz, uWindDir) * 0.21 + aSet.x * 1.7) * 0.6 + sin(bfT * 1.37 + aSet.x * 5.0) * 0.4;
float bfBlow = clamp(0.46 + uWind * 0.28 + bfGust * 0.2, 0.2, 1.1);
float bfHang = mix(1.25, 0.12, min(1.0, bfBlow));
vec3 bfAlong = vec3(uWindDir.x, 0.0, uWindDir.y);
vec3 bfSide = vec3(-uWindDir.y, 0.0, uWindDir.x);
float bfU = max(aPart.x, 0.0);
float bfPhase = bfU * 6.4 - bfT * (3.2 + 2.4 * bfBlow) + aSet.x * 30.0;
float bfAmp = (0.09 + 0.09 * bfBlow) * bfU;
if (aPart.x >= 0.0) objectNormal = normalize(bfSide - bfAlong * (cos(bfPhase) * 6.4 * bfAmp + sin(bfPhase) * 0.14) / ${LONG.toFixed(2)});
`

const MOVE = /* glsl */ `
if (aPart.x >= 0.0) {
  float bfFar = bfU * ${LONG.toFixed(2)} * bfOut;
  transformed = bfAlong * (bfFar * cos(bfHang * 0.8) + ${POLE.toFixed(3)}) + bfSide * sin(bfPhase) * bfAmp;
  transformed.y = bfPole - 0.05 + position.y * ${HIGH.toFixed(2)} * (1.0 - 0.3 * bfU) * min(1.0, 0.25 + bfOut)
    - bfFar * sin(bfHang * 0.8) * (0.45 + 0.55 * bfU) + sin(bfPhase * 0.7 + 1.0) * bfAmp * 0.3;
} else if (aPart.x < -1.5) transformed.y += bfPole;
else transformed.y *= bfPole;
transformed = aFoot.w > 0.0 ? transformed + aFoot.xyz : vec3(0.0, -50.0, 0.0);
`

const PAINT = /* glsl */ `
#include <color_fragment>
if (vPart.x < -1.5) diffuseColor.rgb = uTrim;
else if (vPart.x < 0.0) diffuseColor.rgb = uPole;
else {
  // a border along both sides and at the pole, a stripe before the tail
  float w = fwidth(vPart.y);
  float edge = 1.0 - smoothstep(0.13, 0.13 + w, min(vPart.y, 1.0 - vPart.y));
  float v = fwidth(vPart.x);
  edge = max(edge, 1.0 - smoothstep(0.06, 0.06 + v, vPart.x));
  edge = max(edge, smoothstep(0.045 + v, 0.045, abs(vPart.x - 0.52)));
  diffuseColor.rgb = mix(uCloth, uTrim, edge);
}
`

export class Flags {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>
  private readonly foot: THREE.InstancedBufferAttribute
  private readonly set: THREE.InstancedBufferAttribute
  private readonly air: Air
  private readonly pace = { value: 1 }

  constructor(air: Air, cloth: { cloth: THREE.ColorRepresentation; trim: THREE.ColorRepresentation; pole: THREE.ColorRepresentation }) {
    this.air = air
    const g = new THREE.InstancedBufferGeometry()
    const one = pennant()
    g.setIndex(one.index)
    for (const [name, a] of Object.entries(one.attributes)) g.setAttribute(name, a)
    const n = plots.length * FLAGS
    this.foot = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)
    this.set = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2)
    g.setAttribute('aFoot', this.foot)
    g.setAttribute('aSet', this.set)
    g.instanceCount = n
    const material = new THREE.MeshStandardMaterial({ name: 'build-pennants', roughness: 0.86, metalness: 0, side: THREE.DoubleSide })
    const { uTime, uWind, uWindDir } = air
    const own = { uTime, uWind, uWindDir, uPace: this.pace, uCloth: { value: new THREE.Color(cloth.cloth) }, uTrim: { value: new THREE.Color(cloth.trim) }, uPole: { value: new THREE.Color(cloth.pole) } }
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, own)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${PARS}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${TURN}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${MOVE}`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uCloth;\nuniform vec3 uTrim;\nuniform vec3 uPole;\nvarying vec2 vPart;')
        .replace('#include <color_fragment>', PAINT)
    }
    material.customProgramCacheKey = () => 'build-pennants'
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.name = 'build-pennants'
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.raycast = () => undefined
  }

  still(pace: number): void {
    this.pace.value = pace
  }

  /** The flags of one plot; null: none. `fresh`: they are put up now, else they have long flown. */
  dress(plot: number, b: Building | null, fresh: boolean): void {
    const all = b ? flagsOf(b) : []
    const { x, z } = plots[plot]
    // (a building faces the middle of the yard)
    const front = z > 0 ? -1 : 1
    for (let k = 0; k < FLAGS; k++) {
      const i = plot * FLAGS + k
      const f = all[k]
      this.foot.setXYZW(i, x + (f?.x ?? 0) * front, f?.y ?? 0, z + (f?.front ?? 0) * front, f?.long ?? 0)
      this.set.setXY(i, ((plot * 0.37 + k * 0.61) % 1), fresh ? this.air.uTime.value : -100)
    }
    this.foot.needsUpdate = this.set.needsUpdate = true
  }

  /** How many are up. */
  get count(): number {
    let n = 0
    for (let i = 0; i < this.foot.count; i++) if (this.foot.getW(i) > 0) n++
    return n
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

/** A faction's cloth, as its own banners are dyed (`architectureTheme`). */
export const dyesOf = (faction: FactionId, theme: { cloth: number; clothAccent: number; timber: number }): { cloth: number; trim: number; pole: number } => ({
  // (Gale's own cloth is as pale as its walls and its sky: its pennants are gold on cream)
  cloth: faction === 'gale' ? theme.clothAccent : theme.cloth, trim: faction === 'gale' ? theme.cloth : theme.clothAccent, pole: theme.timber,
})

// The factions' pennants: tall ones on staffs along the back of the stands and small ones in the crowd's hands, all one
// InstancedMesh and one draw call. The cloth runs in the world's wind; the sign on it is drawn by the shader, no pictures.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { WIND } from '../../game/wind.ts'
import { HAND } from './crowd.ts'
import { FEELING_GLSL, type Feeling } from './feeling.ts'
import { CLOTH, SIDES, STAND, rowAt, type Bay, type Seat } from './rules.ts'

/** a tall one's staff and cloth (m), and how much smaller one for the hand is */
const STAFF = 4.6
const LONG = 2.3
const HIGH = 1.25
const SMALL = 0.2
const ALONG = 10

/** One pennant. `aCloth`: along the cloth 0-1 (-1: the staff), and up it 0-1. */
export function pennant(): THREE.BufferGeometry {
  const at: number[] = []
  const normal: number[] = []
  const cloth: number[] = []
  const index: number[] = []
  for (const y of [0, STAFF]) for (let k = 0; k < 4; k++) {
    const t = (k / 4) * Math.PI * 2
    at.push(Math.sin(t) * 0.045, y, Math.cos(t) * 0.045)
    normal.push(Math.sin(t), 0, Math.cos(t))
    cloth.push(-1, 0)
  }
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4
    index.push(k, n, n + 4, k, n + 4, k + 4)
  }
  const first = at.length / 3
  for (let i = 0; i <= ALONG; i++) for (let j = 0; j <= 2; j++) {
    const u = i / ALONG
    // narrower towards its end, which is cut in like a swallow's tail
    const x = 0.04 + u * LONG * (j === 1 ? 0.76 : 1)
    at.push(x, STAFF - 0.1 - HIGH / 2 + (j / 2 - 0.5) * HIGH * (1 - 0.34 * u), 0)
    normal.push(0, 0, 1)
    cloth.push(x / LONG, j / 2)
  }
  for (let i = 0; i < ALONG; i++) for (let j = 0; j < 2; j++) {
    const a = first + i * 3 + j
    index.push(a, a + 3, a + 4, a, a + 4, a + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('aCloth', new THREE.Float32BufferAttribute(cloth, 2))
  g.setIndex(index)
  return g
}

/** `aHold`: seed, faction's place in SIDES, and for one in a hand how many of its own lengths a metre is (else 0). */
const PARS = /* glsl */ `
attribute vec2 aCloth;
attribute vec3 aHold;
attribute vec3 aMain;
attribute vec3 aTrim;
varying vec3 vCloth;
varying vec3 vMain;
varying vec3 vTrim;
${FEELING_GLSL}
`

const TURN = /* glsl */ `
float eHeld = step(0.01, aHold.z);
float eUp = ebcaUp(aHold.x, aHold.y, instanceMatrix[3].xz);
float eDown = ebcaDown(aHold.x, aHold.y, eUp);
vCloth = vec3(aCloth, aHold.y);
vMain = aMain;
vTrim = aTrim;
float eU = max(aCloth.x, 0.0);
// the gust carries the cloth out and makes it run; a hand does it too
float eBlow = clamp(0.35 + 0.65 * uWave.w + 0.6 * eUp, 0.0, 1.3);
float ePh = eU * 7.5 - uNow * (4.0 + 1.5 * aHold.x + 2.0 * eHeld) + aHold.x * 30.0;
float eAmp = (0.1 + 0.13 * eBlow) * uWave.z;
// (what the wave's slope does to the way the cloth looks)
if (aCloth.x >= 0.0) objectNormal = normalize(vec3(-(cos(ePh) * 7.5 * eU + sin(ePh)) * eAmp / ${LONG.toFixed(2)} * 1.6, 0.0, 1.0));
`

const MOVE = /* glsl */ `
if (aCloth.x >= 0.0) {
  transformed.z += sin(ePh) * eU * eAmp * 1.6;
  transformed.y -= eU * eU * 0.75 * (1.0 - min(eBlow, 1.0)) + sin(ePh * 0.7 + 1.0) * eU * eAmp * 0.4;
  transformed.xy = mix(transformed.xy, vec2(transformed.x * 1.45, ${(STAFF - 0.1).toFixed(2)} + (transformed.y - ${(STAFF - 0.1).toFixed(2)}) * 1.5), eHeld);
} else transformed.xz *= 1.0 + 1.6 * eHeld;
// waved from side to side
float eWag = eHeld * sin(uNow * (3.2 + 2.6 * aHold.x) + aHold.x * 40.0) * (0.1 + 0.6 * eUp) * uWave.z - eHeld * 0.7 * eDown;
transformed.xy = mat2(cos(eWag), sin(eWag), -sin(eWag), cos(eWag)) * transformed.xy;
transformed.y += ebcaFeet(aHold.x, eUp, eDown) * aHold.z;
`

/** Four plain signs, our own: a stone set on its corner, three waves, a tongue of flame, a whirl of wind. */
const SIGN = /* glsl */ `
varying vec3 vCloth;
varying vec3 vMain;
varying vec3 vTrim;
float ebcaSign(vec2 p, float who) {
  float r = length(p);
  float s = 0.08;
  if (who < 0.5) {
    float d = abs(p.x) + abs(p.y);
    return smoothstep(0.95 + s, 0.95, d) * (1.0 - smoothstep(0.62 + s, 0.62, d) * smoothstep(0.4, 0.4 + s, d));
  }
  if (who < 1.5) return smoothstep(0.26, 0.26 - s, abs(fract((p.y + 0.17 * sin(p.x * 5.5)) * 1.5 + 0.5) - 0.5)) * smoothstep(1.0, 1.0 - s, r);
  if (who < 2.5) {
    float w = 0.72 * (1.0 - smoothstep(-0.35, 1.0, p.y)) * smoothstep(-1.02, -0.5, p.y);
    return smoothstep(w, w - s, abs(p.x + 0.16 * sin(p.y * 4.5))) * smoothstep(0.1, 0.1 + s, length((p - vec2(0.0, -0.5)) * vec2(1.0, 0.7)));
  }
  return smoothstep(0.24 + s, 0.24, abs(fract(r * 1.55 - atan(p.y, p.x) / 6.28319) - 0.5)) * smoothstep(0.98, 0.98 - s, r);
}
`

const PAINT = /* glsl */ `
#include <color_fragment>
if (vCloth.x < 0.0) diffuseColor.rgb = vec3(0.11, 0.066, 0.036);
else {
  float edge = max(smoothstep(0.1, 0.07, min(vCloth.y, 1.0 - vCloth.y)), smoothstep(0.075, 0.06, vCloth.x));
  float mark = ebcaSign(vec2((vCloth.x - 0.34) * ${(LONG / HIGH / 0.31).toFixed(3)}, (vCloth.y - 0.5) / 0.31), vCloth.z);
  diffuseColor.rgb = mix(vMain, vTrim, max(edge, mark));
}
`

export function dyePennants(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${TURN}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${MOVE}`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${SIGN}`)
    .replace('#include <color_fragment>', PAINT)
}

export class Pennants {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

  constructor(bays: readonly Bay[], seats: readonly Seat[], feeling: Feeling) {
    const held = seats.filter((s) => s.flag)
    const n = bays.length + held.length
    const g = pennant()
    const hold = new Float32Array(n * 3)
    const main = new Float32Array(n * 3)
    const trim = new Float32Array(n * 3)
    const material = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide })
    feeling.into(material, 'ebca-pennant', dyePennants)
    this.mesh = new THREE.InstancedMesh(g, material, n)
    this.mesh.name = 'arena-pennants'
    const rnd = makeRng(2203)
    const m = new THREE.Matrix4()
    const at = new THREE.Vector3()
    const turn = new THREE.Quaternion()
    const size = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const c = new THREE.Color()
    let i = 0
    const put = (fan: FactionId, x: number, y: number, z: number, yaw: number, scale: number, seed: number, own: number): void => {
      this.mesh.setMatrixAt(i, m.compose(at.set(x, y, z), turn.setFromAxisAngle(up, yaw), size.setScalar(scale)))
      hold.set([seed, SIDES.indexOf(fan), own], i * 3)
      const { main: field, dark, accent } = CLOTH[fan]
      // (Gale's own colour is as pale as its trim: its sign is dark on light)
      c.set(field).toArray(main, i * 3)
      c.set(fan === 'gale' ? dark : accent).multiplyScalar(fan === 'gale' ? 0.45 : 0.9).toArray(trim, i * 3)
      i++
    }
    const wind = Math.atan2(-WIND.dirZ, WIND.dirX)
    for (const bay of bays) {
      const d = rowAt(bay.rows - 1) + STAND.depth / 2 + 0.12
      put(bay.faction, Math.sin(bay.a) * d, bay.y + (bay.rows - 1) * STAND.rise, Math.cos(bay.a) * d, wind + (rnd() - 0.5) * 0.3, 0.92 + rnd() * 0.16, rnd(), 0)
    }
    for (const s of held) {
      const [sin, cos] = [Math.sin(s.yaw), Math.cos(s.yaw)]
      const [x, z] = [HAND.x * s.tall, HAND.z * s.tall]
      put(s.fan, s.x + x * cos + z * sin, s.y + HAND.y * s.tall - 0.08, s.z - x * sin + z * cos, s.yaw + (rnd() - 0.5) * 0.8, SMALL, s.seed, s.tall / SMALL)
    }
    g.setAttribute('aHold', new THREE.InstancedBufferAttribute(hold, 3))
    g.setAttribute('aMain', new THREE.InstancedBufferAttribute(main, 3))
    g.setAttribute('aTrim', new THREE.InstancedBufferAttribute(trim, 3))
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}

// The spectators: one low robed figure in one InstancedMesh, one draw call. Matrices and colours are written once; sitting,
// getting up, clapping, fists in the air and heads going down all happen in the vertex shader (feeling.ts).
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { FEELING_GLSL, type Feeling } from './feeling.ts'
import { CLOTH, SIDES, type Seat } from './rules.ts'

/** Slots of colour a part of the figure takes: told apart in the shader. */
const ROBE = 0, SASH = 1, SKIN = 2, HAIR = 3

/** The right arm of whoever holds a pennant, where its hand is at that angle: pennants.ts puts the staff there. */
export const HOLD = { angle: 2.4, x: 0.23, y: 1.36, arm: 0.56 } as const
export const HAND = {
  x: HOLD.x,
  y: HOLD.y - Math.cos(HOLD.angle) * HOLD.arm,
  z: Math.sin(HOLD.angle) * HOLD.arm,
} as const

/** The figure, 1.68 m tall, facing +z. `aPart`: which arm (-1, 0, 1), and the colour's slot. */
export function figure(): THREE.BufferGeometry {
  const at: number[] = []
  const normal: number[] = []
  const part: number[] = []
  const index: number[] = []
  /** Rings of `n` points, one over the other: [y, half width, half depth, z]. `cap`: closed at its last ring. */
  const tube = (rings: readonly (readonly [number, number, number, number?])[], n: number, slot: number, arm = 0, cap = false): void => {
    const first = at.length / 3
    rings.forEach(([y, rx, rz, z = 0], i) => {
      // (how much the side leans back here: the way it looks up or down)
      const a = rings[Math.max(0, i - 1)]
      const b = rings[Math.min(rings.length - 1, i + 1)]
      const lean = (a[1] - b[1]) / Math.max(1e-3, Math.abs(b[0] - a[0]))
      for (let k = 0; k < n; k++) {
        const t = ((k + 0.5) / n) * Math.PI * 2
        at.push(arm * HOLD.x + Math.sin(t) * rx, y, z + Math.cos(t) * rz)
        const v = new THREE.Vector3(Math.sin(t), lean * Math.sign(b[0] - a[0]), Math.cos(t)).normalize()
        normal.push(v.x, v.y, v.z)
        part.push(arm, slot)
      }
    })
    const up = rings[rings.length - 1][0] > rings[0][0]
    const face = (a: number, b: number, c: number): void => { index.push(a, up ? b : c, up ? c : b) }
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) {
      const a = first + i * n + k
      const b = first + i * n + ((k + 1) % n)
      face(a, b, b + n)
      face(a, b + n, a + n)
    }
    if (cap) for (let k = 1; k + 1 < n; k++) {
      const l = first + (rings.length - 1) * n
      face(l, l + k, l + k + 1)
    }
  }
  tube([[0, 0.27, 0.24], [0.75, 0.2, 0.17], [1.22, 0.235, 0.15], [1.42, 0.09, 0.085]], 8, ROBE)
  tube([[0.88, 0.222, 0.186], [1, 0.225, 0.183]], 8, SASH)
  tube([[1.38, 0.05, 0.05], [1.43, 0.085, 0.09, 0.01], [1.53, 0.098, 0.112, 0.01], [1.6, 0.085, 0.1]], 7, SKIN)
  tube([[1.5, 0.108, 0.1, -0.035], [1.6, 0.105, 0.115, -0.01], [1.67, 0.055, 0.065, -0.01]], 7, HAIR, 0, true)
  for (const side of [-1, 1]) {
    // wide sleeves, and a hand
    tube([[1.38, 0.05, 0.06], [0.93, 0.085, 0.075]], 5, ROBE, side)
    tube([[0.94, 0.036, 0.036], [0.8, 0.03, 0.034]], 4, SKIN, side, true)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2))
  g.setIndex(index)
  return g
}

/** Whom an instance is (`aWho`): seed, faction's place in SIDES, shade, holds a pennant. */
const PARS = /* glsl */ `
attribute vec2 aPart;
attribute vec4 aWho;
attribute vec3 aRobe;
attribute vec3 aSash;
${FEELING_GLSL}
`

const TURN = /* glsl */ `
float eUp = ebcaUp(aWho.x, aWho.y, instanceMatrix[3].xz);
float eDown = ebcaDown(aWho.x, aWho.y, eUp);
// hanging, clapping before the chest, then up in the air and pumping; both hands to the head for a blow that hurt
float eHigh = smoothstep(0.42, 0.75, eUp + 0.25 * sin(aWho.x * 91.0));
float eBeat = sin(uNow * (7.0 + 3.0 * aWho.x) + aWho.x * 50.0) * uWave.z;
float eArm = mix(mix(0.5, 1.45, smoothstep(0.05, 0.3, eUp)), 2.75 + 0.32 * eBeat, eHigh);
eArm = mix(eArm, 2.35, smoothstep(0.35, 0.8, eDown));
if (aWho.w > 0.5 && aPart.x > 0.0) eArm = ${HOLD.angle};
float eC = cos(eArm);
float eS = -sin(eArm);
if (aPart.x != 0.0) objectNormal = vec3(objectNormal.x, objectNormal.y * eC - objectNormal.z * eS, objectNormal.y * eS + objectNormal.z * eC);
`

const MOVE = /* glsl */ `
if (aPart.x != 0.0) {
  float hang = ${HOLD.y} - transformed.y;
  vec2 r = vec2(transformed.y - ${HOLD.y}, transformed.z);
  // the hands meet when they clap, and when they go to the head
  float clap = smoothstep(0.05, 0.3, eUp) * (1.0 - eHigh) * (0.55 + 0.45 * sin(uNow * 12.0 + aWho.x * 60.0) * uWave.z);
  if (!(aWho.w > 0.5 && aPart.x > 0.0)) transformed.x -= aPart.x * max(hang, 0.0) * (0.36 * clap + 0.2 * smoothstep(0.35, 0.8, eDown) - 0.12 * eHigh);
  transformed.y = ${HOLD.y} + r.x * eC - r.y * eS;
  transformed.z = r.x * eS + r.y * eC;
}
if (aWho.w < 0.5) {
  float over = max(transformed.y - 0.85, 0.0);
  transformed.z += over * (0.34 * eDown + 0.05);
  transformed.y -= over * 0.12 * eDown;
  transformed.x += over * 0.09 * (sin(uNow * (0.7 + aWho.x) + aWho.x * 70.0) * 0.6 + eBeat * eUp) * uWave.z;
}
transformed.y += ebcaFeet(aWho.x, eUp, eDown);
`

const COLOUR = /* glsl */ `
vColor.rgb = aPart.y < 0.5 ? aRobe : aPart.y < 1.5 ? aSash
  : aPart.y < 2.5 ? mix(vec3(0.6, 0.36, 0.235), vec3(0.13, 0.06, 0.035), aWho.z)
  : mix(vec3(0.022, 0.014, 0.01), vec3(0.4, 0.38, 0.36), step(0.86, fract(aWho.z * 9.0)));
`

export function dressCrowd(shader: { vertexShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <color_vertex>', `#include <color_vertex>\n${COLOUR}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${TURN}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${MOVE}`)
}

const LINEN = [0xcbbd9e, 0x8d7a5e, 0x5a4a3c, 0xa8a196] as const

export class Crowd {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

  constructor(seats: readonly Seat[], feeling: Feeling) {
    const n = seats.length
    const g = figure()
    const who = new Float32Array(n * 4)
    const robe = new Float32Array(n * 3)
    const sash = new Float32Array(n * 3)
    const material = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, vertexColors: true })
    feeling.into(material, 'ebca-crowd', dressCrowd)
    this.mesh = new THREE.InstancedMesh(g, material, n)
    this.mesh.name = 'arena-crowd'
    const m = new THREE.Matrix4()
    const at = new THREE.Vector3()
    const turn = new THREE.Quaternion()
    const size = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const c = new THREE.Color()
    const plain = new THREE.Color()
    const rnd = makeRng(611)
    seats.forEach((s, i) => {
      m.compose(at.set(s.x, s.y, s.z), turn.setFromAxisAngle(up, s.yaw), size.setScalar(s.tall))
      this.mesh.setMatrixAt(i, m)
      who.set([s.seed, SIDES.indexOf(s.fan), s.shade, s.flag ? 1 : 0], i * 4)
      const own = CLOTH[s.fan]
      const pick = rnd()
      plain.set(LINEN[Math.floor(rnd() * LINEN.length)])
      // their faction's colours, or plain linen with a sash in them
      c.set(pick < 0.42 ? own.main : pick < 0.68 ? own.dark : 0).lerp(plain, pick < 0.68 ? 0.06 + rnd() * 0.22 : 1).multiplyScalar(0.7 + rnd() * 0.4)
      c.toArray(robe, i * 3)
      c.set(pick < 0.42 ? own.dark : own.accent).multiplyScalar(0.8)
      c.toArray(sash, i * 3)
    })
    g.setAttribute('aWho', new THREE.InstancedBufferAttribute(who, 4))
    g.setAttribute('aRobe', new THREE.InstancedBufferAttribute(robe, 3))
    g.setAttribute('aSash', new THREE.InstancedBufferAttribute(sash, 3))
    this.mesh.frustumCulled = false // (all round the court: some of them are always in the picture)
    this.mesh.matrixAutoUpdate = false
  }

  /** How many of them came. */
  set people(n: number) {
    this.mesh.count = Math.min(n, this.mesh.instanceMatrix.count)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}

// The people on the upper tier: dark, simple shapes in one instanced draw. Matrices and colours are written once; sitting,
// getting up, throwing up their arms and the wave after a knockout are the front rows' own (feeling.ts there).
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { FEELING_GLSL, type Feeling } from '../arena-crowd-atmosphere/feeling.ts'
import { CLOTH, SIDES } from '../arena-crowd-atmosphere/rules.ts'
import type { Watcher } from './plan.ts'

const SHOULDER = 1.36

/** 1.7 m tall, facing +z. `aLimb`: which arm (-1, 0, 1), and how much of its own cloth's colour a part has. */
export function shape(): THREE.BufferGeometry {
  const at: number[] = []
  const normal: number[] = []
  const limb: number[] = []
  const index: number[] = []
  const tube = (rings: readonly (readonly [number, number, number])[], n: number, x: number, arm: number, cloth: number): void => {
    const first = at.length / 3
    for (const [y, rx, rz] of rings) for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) / n) * Math.PI * 2
      at.push(x + Math.sin(t) * rx, y, Math.cos(t) * rz)
      normal.push(Math.sin(t) * 0.95, 0.3, Math.cos(t) * 0.95)
      limb.push(arm, cloth)
    }
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) {
      const a = first + i * n + k
      const b = first + i * n + ((k + 1) % n)
      index.push(a, b, b + n, a, b + n, a + n)
    }
  }
  tube([[0, 0.26, 0.22], [0.85, 0.18, 0.15], [1.3, 0.25, 0.14], [1.42, 0.06, 0.06]], 5, 0, 0, 1)
  tube([[1.4, 0.06, 0.06], [1.54, 0.135, 0.14], [1.7, 0.03, 0.03]], 5, 0, 0, 0)
  for (const s of [-1, 1]) tube([[0.8, 0.045, 0.05], [SHOULDER + 0.02, 0.06, 0.06]], 3, s * 0.24, s, 0.8)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('aLimb', new THREE.Float32BufferAttribute(limb, 2))
  g.setIndex(index)
  return g
}

const PARS = /* glsl */ `
attribute vec2 aLimb;
attribute vec2 aFan; // seed, the faction's place in SIDES
${FEELING_GLSL}
`

const MOVE = /* glsl */ `
#include <begin_vertex>
float eUp = ebcaUp(aFan.x, aFan.y, instanceMatrix[3].xz);
float eDown = ebcaDown(aFan.x, aFan.y, eUp);
float eBeat = sin(uNow * (6.0 + 3.0 * aFan.x) + aFan.x * 50.0) * uWave.z;
if (aLimb.x != 0.0) {
  // at their side; before the chest; up and out over the head
  float arm = mix(mix(0.35, 1.3, smoothstep(0.05, 0.35, eUp)), 2.7 + 0.35 * eBeat, smoothstep(0.4, 0.75, eUp + 0.25 * sin(aFan.x * 91.0)));
  arm = mix(arm, 2.3, smoothstep(0.35, 0.8, eDown));
  vec2 r = vec2(transformed.y - ${SHOULDER}, transformed.z);
  transformed.x += aLimb.x * -r.x * 0.35 * smoothstep(1.6, 2.6, arm);
  transformed.y = ${SHOULDER} + r.x * cos(arm) + r.y * sin(arm);
  transformed.z = -r.x * sin(arm) + r.y * cos(arm);
}
float eOver = max(transformed.y - 0.85, 0.0);
transformed.z += eOver * 0.34 * eDown;
transformed.x += eOver * 0.11 * (0.5 * sin(uNow * (0.7 + aFan.x) + aFan.x * 70.0) + eBeat * eUp) * uWave.z;
transformed.y += ebcaFeet(aFan.x, eUp, eDown);
`

const COLOUR = /* glsl */ `
#include <color_vertex>
// a face under dark hair; a robe that darkens towards its foot, with a pale sash
vec3 eHead = position.z > 0.0 && position.y < 1.58 ? mix(vec3(0.46, 0.27, 0.17), vec3(0.12, 0.06, 0.035), fract(aFan.x * 13.0)) : vec3(0.02, 0.014, 0.01);
vColor = aLimb.y < 0.5 ? eHead : instanceColor * (aLimb.x != 0.0 ? 0.85 : position.y < 0.1 ? 0.45 : position.y < 0.9 ? 1.35 : 1.0);
`

const LINEN = [0x9d8f74, 0x6b5a45, 0x453a30] as const

export class Watchers {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>

  constructor(places: readonly Watcher[], feeling: Feeling) {
    const n = places.length
    const g = shape()
    const fan = new Float32Array(n * 2)
    const material = new THREE.MeshLambertMaterial()
    feeling.into(material, 'ebcv-watchers', (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${PARS}`)
        .replace('#include <color_vertex>', COLOUR)
        .replace('#include <begin_vertex>', MOVE)
    })
    this.mesh = new THREE.InstancedMesh(g, material, n)
    this.mesh.name = 'coliseum-watchers'
    const m = new THREE.Matrix4()
    const at = new THREE.Vector3()
    const turn = new THREE.Quaternion()
    const size = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const c = new THREE.Color()
    const plain = new THREE.Color()
    const rnd = makeRng(977)
    places.forEach((s, i) => {
      this.mesh.setMatrixAt(i, m.compose(at.set(s.x, s.y, s.z), turn.setFromAxisAngle(up, s.yaw), size.setScalar(s.tall)))
      fan.set([s.seed, s.fan], i * 2)
      const own = CLOTH[SIDES[s.fan]]
      const pick = rnd()
      plain.set(LINEN[Math.floor(rnd() * LINEN.length)])
      this.mesh.setColorAt(i, c.set(pick < 0.5 ? own.main : own.dark).lerp(plain, pick < 0.72 ? 0.2 : 0.9).multiplyScalar(0.55 + rnd() * 0.35))
    })
    g.setAttribute('aFan', new THREE.InstancedBufferAttribute(fan, 2))
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
  }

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

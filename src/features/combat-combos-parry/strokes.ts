// The strokes on the screen: one instanced ribbon, one program, one draw call while something shows and none otherwise. A
// stroke is written once, when it is born; the shader flies it. All buffers are made at the start, the oldest makes way.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import { EL_ID, LOOKS, type Strokes } from './looks.ts'

export const POOL = { low: 64, medium: 112, high: 160 } as const
export type Tier = keyof typeof POOL
/** pieces a ribbon is made of */
const PIECES = 14
/** numbers a stroke has: from + birth, way + life, kind / width / reach / element, yaw / roll / seed */
const FLOATS = 16

const VERT = /* glsl */ `
  attribute vec4 aFrom; attribute vec4 aWay; attribute vec4 aLook; attribute vec4 aTurn;
  uniform float uTime;
  varying vec4 vS; // along, across (-1..1), age 0..1, kind
  varying vec2 vE; // element, seed
  vec3 flown(float t) {
    float k = 3.2;
    return aFrom.xyz + aWay.xyz * (1.0 - exp(-k * t)) / k - vec3(0.0, 0.5 * aLook.z * t * t, 0.0);
  }
  void main() {
    float t = uTime - aFrom.w;
    float age = t / aWay.w;
    vS = vec4(position.x, position.y, clamp(age, 0.0, 1.0), aLook.x);
    vE = vec2(aLook.w, aTurn.z);
    vec3 p;
    float u = position.x;
    if (age < 0.0 || age >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // (every corner in one place: no pixel)
      return;
    }
    if (aLook.x < 1.5) {
      vec3 a; vec3 b; float w = aLook.y;
      if (aLook.x < 0.5) {
        float tail = aLook.w > 1.5 && aLook.w < 2.5 ? 0.018 : 0.05;
        a = flown(max(0.0, t - tail));
        b = flown(t);
        w *= (1.0 - age * 0.7) * (0.25 + 0.75 * u) ;
      } else {
        a = aFrom.xyz;
        b = a + aWay.xyz;
        w *= 1.0 - age * 0.55;
      }
      p = mix(a, b, u);
      vec3 side = cross(b - a, cameraPosition - p);
      p += side / max(1e-5, length(side)) * position.y * w;
    } else {
      float grow = 1.0 - pow(1.0 - age, 3.0);
      vec3 f = vec3(sin(aTurn.x), 0.0, cos(aTurn.x));
      vec3 r = vec3(-f.z, 0.0, f.x);
      float a; float R;
      if (aLook.x < 2.5) {
        a = (u - 0.5) * 2.7 * aWay.x;
        R = aLook.z * (0.7 + 0.3 * grow);
        float thick = aLook.y * (1.0 - age * 0.6) * pow(max(0.0, cos((u - 0.5) * 3.1)), 0.8);
        vec3 s = r * cos(aTurn.y) + vec3(0.0, 1.0, 0.0) * sin(aTurn.y);
        p = aFrom.xyz - f * aLook.z * 0.72 + (f * cos(a) + s * sin(a)) * (R - (0.5 - 0.5 * position.y) * thick);
      } else {
        a = u * 6.2831853;
        R = max(0.05, aLook.z * grow + position.y * aLook.y * 0.5 * (1.0 - age * 0.6));
        p = aFrom.xyz + (f * cos(a) + r * sin(a)) * R;
      }
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`

const FRAG = /* glsl */ `
  ${FLOW_GLSL}
  uniform float uTime;
  uniform vec3 uHot[4]; uniform vec3 uCool[4];
  varying vec4 vS; varying vec2 vE;
  void main() {
    int e = int(vE.x + 0.5);
    vec3 hot = e == 0 ? uHot[0] : e == 1 ? uHot[1] : e == 2 ? uHot[2] : uHot[3];
    vec3 cool = e == 0 ? uCool[0] : e == 1 ? uCool[1] : e == 2 ? uCool[2] : uCool[3];
    float u = vS.x; float v = vS.y; float age = vS.z;
    float a; float heat;
    if (vS.w < 0.5) {
      a = (1.0 - v * v) * smoothstep(0.0, 0.5, u) * (1.0 - age * age);
      heat = u * (1.0 - age);
    } else {
      bool arc = vS.w > 1.5;
      float n = ebNoise(vec2(u * (arc ? 0.9 : 0.25) + vE.y, v * 0.12 + vE.y * 3.0 - uTime * 0.35)).r;
      float lines = ebNoise(vec2(u * 0.35 + vE.y - uTime * 0.6, v * 0.45 + vE.y)).b;
      // bright along the outer edge, torn toward the inner one; Gale is drawn in lines, Stone in lumps
      float edge = arc ? smoothstep(-1.0, 0.75, v) * (1.0 - smoothstep(0.82, 1.0, v)) : 1.0 - v * v;
      float tear = smoothstep(age * 1.1 - 0.15, age * 1.1 + (e == 2 ? 0.06 : 0.3), n + 0.12);
      a = edge * tear * (1.0 - age);
      if (e == 3) a *= 0.3 + 0.9 * lines;
      // a crescent is drawn from one end to the other
      if (vS.w > 1.5 && vS.w < 2.5) a *= smoothstep(0.0, 0.14, age * 3.2 - u + 0.14);
      heat = edge * edge * (1.0 - age) * (0.5 + 0.7 * n);
    }
    if (a < 0.004) discard;
    vec3 c = mix(cool, hot, clamp(heat, 0.0, 1.0));
    gl_FragColor = vec4(c * a, a * (e == 2 ? 0.75 : 0.35));
  }
`

export class StrokeMesh implements Strokes {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly most: number
  /** strokes made since the start, for checks */
  made = 0
  private readonly data: Float32Array
  private readonly buffer: THREE.InstancedInterleavedBuffer
  private readonly time = { value: 0 }
  private readonly rng = makeRng(8117)
  private next = 0
  private used = 0
  /** when the last of them is gone */
  private until = 0
  private limit: number = POOL.medium

  constructor(scene: THREE.Object3D, most: number = POOL.high) {
    this.most = most
    this.data = new Float32Array(most * FLOATS)
    // (never born: gone long ago)
    for (let i = 0; i < most; i++) this.data[i * FLOATS + 3] = -99
    const g = new THREE.InstancedBufferGeometry()
    const at = new Float32Array((PIECES + 1) * 2 * 3)
    const index: number[] = []
    for (let i = 0; i <= PIECES; i++) {
      at.set([i / PIECES, -1, 0, i / PIECES, 1, 0], i * 6)
      if (i < PIECES) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    g.setAttribute('position', new THREE.BufferAttribute(at, 3))
    g.setIndex(index)
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS)
    this.buffer.setUsage(THREE.DynamicDrawUsage)
    ;['aFrom', 'aWay', 'aLook', 'aTurn'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)))
    g.instanceCount = 0
    const order = (Object.keys(EL_ID) as ElementId[]).sort((a, b) => EL_ID[a] - EL_ID[b])
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, ...OVER_AND_GLOW, side: THREE.DoubleSide, forceSinglePass: true,
      uniforms: {
        uTime: this.time, uNoise: noiseUniform(),
        uHot: { value: order.map((e) => new THREE.Vector3(...LOOKS[e].hot)) }, uCool: { value: order.map((e) => new THREE.Vector3(...LOOKS[e].cool)) },
      },
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.name = 'combat-combos-parry'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 8
    this.mesh.visible = false
    scene.add(this.mesh)
  }

  setTier(t: Tier): void {
    this.limit = Math.min(this.most, POOL[t])
  }

  roll(): number {
    return this.rng()
  }

  put(kind: number, el: ElementId, x: number, y: number, z: number, a: number, b: number, c: number, life: number, w: number, r: number, yaw: number, roll: number, delay: number): void {
    if (this.next >= this.limit) this.next = 0
    const { data } = this
    const born = this.time.value + delay
    let i = this.next++ * FLOATS
    data[i++] = x
    data[i++] = y
    data[i++] = z
    data[i++] = born
    data[i++] = a
    data[i++] = b
    data[i++] = c
    data[i++] = life
    data[i++] = kind
    data[i++] = w
    data[i++] = r
    data[i++] = EL_ID[el]
    data[i++] = yaw
    data[i++] = roll
    data[i] = this.rng()
    this.used = Math.max(this.used, this.next)
    this.until = Math.max(this.until, born + life)
    this.made++
    this.buffer.needsUpdate = true
    this.mesh.geometry.instanceCount = this.used
    this.mesh.visible = true
  }

  /** Once a frame, real seconds (they go on while the world holds its breath: that is what makes the hold crisp). */
  update(dt: number): void {
    if (!this.mesh.visible) return
    this.time.value += dt
    if (this.time.value < this.until) return
    this.clear()
  }

  clear(): void {
    this.data.fill(0)
    for (let i = 0; i < this.most; i++) this.data[i * FLOATS + 3] = -99
    this.time.value = this.until = this.next = this.used = 0
    this.mesh.geometry.instanceCount = 0
    this.mesh.visible = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

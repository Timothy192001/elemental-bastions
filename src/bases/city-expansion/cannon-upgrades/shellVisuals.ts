// What the cannons shoot and what it breaks into: shells of fire, water and wind in one shader, solid ones in the
// cannons' own material, and a pool of splinters. Everything is instanced; a shot makes no objects in the scene.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { WATER_LIGHT } from '../../../game/water-visuals.ts'
import { boulderShape, lanceShape, quakeShape } from './cannonGeometry.ts'
import type { AmmoId } from './elementalAmmoTypes.ts'

/** Which look of the element shader a shape wears. */
const [MAGMA, WATER, WAVE, CYCLONE, BLADE] = [0, 1, 2, 3, 4]

function worn(g: THREE.BufferGeometry, kind: number): THREE.BufferGeometry {
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(kind), 1))
  return g
}

/** A sheet over (u, v) 0..1; `at` writes a point of it. */
function sheet(nu: number, nv: number, at: (u: number, v: number, out: THREE.Vector3) => void): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const p = new THREE.Vector3()
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      at(i / nu, j / nv, p)
      pos.push(p.x, p.y, p.z)
      uv.push(i / nu, j / nv)
      if (i < nu && j < nv) {
        const a = j * (nu + 1) + i, b = a + nu + 1
        idx.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** A breaking wave a metre high, from x = -1 to 1, running along +z. */
export function waveShape(): THREE.BufferGeometry {
  const curl = new THREE.CatmullRomCurve3(
    [[-1.5, 0], [-0.95, 0.2], [-0.45, 0.66], [-0.05, 0.98], [0.28, 1], [0.48, 0.82], [0.46, 0.62]].map(([z, y]) => new THREE.Vector3(0, y, z)),
  )
  return worn(sheet(28, 16, (u, v, out) => {
    const x = u * 2 - 1
    const high = Math.sqrt(Math.max(0, 1 - x ** 4)) * (0.9 + 0.1 * Math.sin(x * 9))
    curl.getPoint(v, out)
    out.set(x, out.y * high, out.z * (0.55 + 0.45 * high) - x * x * 0.5)
  }), WAVE)
}

/** Three funnels of air, one in another, pointing along +z. */
function cycloneShape(): THREE.BufferGeometry {
  // (one sheet, wound three times and drawn in at every turn)
  return worn(sheet(72, 8, (u, v, out) => {
    const a = u * Math.PI * 6, r = (0.95 - u * 0.62) * (0.35 + 0.75 * Math.sin(Math.PI * (0.15 + 0.7 * v)))
    out.set(Math.cos(a) * r, Math.sin(a) * r, (v - 0.5) * (2.6 - u))
  }), CYCLONE)
}

/** A crescent lying flat, its horns behind. */
function bladeShape(): THREE.BufferGeometry {
  return worn(sheet(24, 3, (u, v, out) => {
    const a = (u - 0.5) * 2.5
    const r = 0.62 - (1 - v) * 0.3 * Math.cos((u - 0.5) * Math.PI)
    out.set(Math.sin(a) * r, 0, Math.cos(a) * r - 0.35)
  }), BLADE)
}

const VERT = /* glsl */ `
  uniform float uTime;
  attribute float aKind;
  attribute vec2 aLife; // strength, seed
  varying vec2 vUv;
  varying vec3 vP, vN, vW;
  varying vec3 vK; // kind, strength, seed
  void main() {
    vUv = uv;
    vK = vec3(aKind, aLife);
    vec3 p = position;
    if (aKind > 0.5 && aKind < 1.5) p *= 1.0 + 0.09 * sin(p.x * 9.0 + uTime * 17.0 + aLife.y * 9.0) * sin(p.y * 8.0 - uTime * 13.0);
    if (aKind > 1.5 && aKind < 2.5) p.z += (0.1 * sin(p.x * 7.0 + uTime * 6.0) + 0.05 * sin(p.x * 17.0 - uTime * 9.0)) * p.y;
    vP = p;
    vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunW, uSunCol, uSkyCol;
  varying vec2 vUv;
  varying vec3 vP, vN, vW, vK;
  ${FLOW_GLSL}
  void main() {
    float kind = vK.x, k = vK.y, seed = vK.z;
    vec3 eye = normalize(cameraPosition - vW);
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    float edge = 1.0 - abs(dot(n, eye));
    float a = 1.0;
    vec3 c;
    if (kind < 1.5 && !gl_FrontFacing) discard;
    if (kind < 0.5) {
      // a black crust split by fire
      vec2 p = vP.xz * 0.4 + vP.yy * vec2(0.34, 0.46) + seed;
      vec4 b = ebNoise(p), m = ebNoise(p * 2.3 + 0.2 - uTime * 0.03);
      float hot = smoothstep(0.38, 0.9, b.b * 0.6 + m.b * 0.5) + edge * 0.35 + (m.r - 0.5) * 0.4;
      c = ebFire(clamp(0.14 + hot * 0.78, 0.0, 1.0));
    } else if (kind < 2.5) {
      // water: dark where it is looked into, sky at its edge, white where it is torn
      vec2 p = kind < 1.5 ? vP.xy * 0.35 + seed - uTime * 0.12 : vec2(vP.x * 0.75 + seed, vUv.y * 0.3 - uTime * 0.4);
      vec4 b = ebNoise(p), m = ebNoise(p * 2.9 + 0.37);
      vec3 bump = normalize(n + (vec3(b.r, b.g, m.r) - 0.5) * 0.9);
      float spark = pow(max(dot(reflect(-uSunW, bump), eye), 0.0), 40.0);
      // (veins, broken up, so they do not draw a net over it)
      float torn = smoothstep(0.35, 0.95, m.b) * smoothstep(0.42, 0.72, b.g) * (0.4 + 0.9 * m.g);
      float foam = kind < 1.5 ? torn * 0.8
        : smoothstep(0.62, 0.95, vUv.y + (b.r - 0.5) * 0.5) + torn * 0.55 + smoothstep(0.2, 0.0, vUv.y + (m.r - 0.5) * 0.12);
      foam = clamp(foam, 0.0, 1.0);
      float thin = kind < 1.5 ? 0.3 : smoothstep(0.3, 0.8, vUv.y);
      c = mix(vec3(0.02, 0.14, 0.26), vec3(0.08, 0.42, 0.55), thin) * (uSkyCol * 0.7 + uSunCol * 0.5);
      c = mix(c, uSkyCol, pow(edge, 3.0) * 0.65);
      c = mix(c, vec3(0.93, 0.97, 1.0) * (uSkyCol * 0.55 + uSunCol * 0.5), foam) + uSunCol * spark * 1.6;
      a = mix(0.84, 0.97, max(foam, edge));
      if (kind > 1.5) a *= smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.8, abs(vP.x) + (m.g - 0.5) * 0.25);
    } else if (kind < 3.5) {
      // wind wound round its own way
      vec2 s = ebStreak(vec2(vUv.x * 3.0 - uTime * 2.6, vUv.y), vec2(vUv.y * 0.8, seed));
      a = (0.25 + 0.75 * s.x) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.7, vUv.y) * smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.9, vUv.x) * 0.62;
      c = ebWind(0.35 + 0.65 * s.y) * (uSkyCol * 0.5 + uSunCol * 0.55);
    } else {
      // a blade: hair-thin and bright in front, streaming away behind
      float n2 = ebNoise(vec2(vUv.x * 1.3 + seed, vUv.y * 0.3 + uTime * 1.7)).r;
      float ends = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
      float front = smoothstep(0.72, 0.98, vUv.y);
      a = ends * (front + vUv.y * vUv.y * (0.25 + 0.75 * n2) * 0.7);
      c = ebWind(0.3 + 0.7 * front) * (1.0 + 0.7 * front);
    }
    a *= k;
    if (a < 0.006) discard;
    gl_FragColor = vec4(c * a, a);
  }`

/** How many of each may be seen at once. */
const MOST: Readonly<Record<AmmoId, number>> = {
  'magma-mortar': 12, 'ember-scattershot': 90, 'frost-lance': 12, 'surge-wave': 12,
  'shatter-boulder': 12, 'quake-mortar': 12, 'cyclone-push': 12, 'razor-volley': 60,
}

const SHAPES: Readonly<Record<AmmoId, () => THREE.BufferGeometry>> = {
  'magma-mortar': () => worn(new THREE.IcosahedronGeometry(0.5, 4), MAGMA),
  'ember-scattershot': () => worn(new THREE.IcosahedronGeometry(0.5, 2), MAGMA),
  'frost-lance': lanceShape,
  'surge-wave': () => worn(new THREE.IcosahedronGeometry(0.5, 5), WATER),
  'shatter-boulder': boulderShape,
  'quake-mortar': quakeShape,
  'cyclone-push': cycloneShape,
  'razor-volley': bladeShape,
}
const SOLID: ReadonlySet<AmmoId> = new Set(['frost-lance', 'shatter-boulder', 'quake-mortar'])

/** One instanced mesh with an extra value or two a copy, filled anew every frame. */
export class Copies {
  readonly mesh: THREE.InstancedMesh
  private readonly extra: THREE.InstancedBufferAttribute
  private n = 0

  constructor(root: THREE.Object3D, g: THREE.BufferGeometry, mat: THREE.Material, most: number, name: 'aHeat' | 'aLife', shadow: boolean) {
    this.extra = new THREE.InstancedBufferAttribute(new Float32Array(most * (name === 'aLife' ? 2 : 1)), name === 'aLife' ? 2 : 1).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute(name, this.extra)
    this.mesh = new THREE.InstancedMesh(g, mat, most)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = shadow
    this.mesh.count = 0
    this.mesh.visible = false
    if (!shadow) this.mesh.userData.noAO = true
    root.add(this.mesh)
  }

  begin(): void {
    this.n = 0
  }

  put(m: THREE.Matrix4, value: number, seed = 0): void {
    if (this.n >= this.mesh.instanceMatrix.count) return
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16)
    const w = this.extra.itemSize
    this.extra.array[this.n * w] = value
    if (w > 1) this.extra.array[this.n * w + 1] = seed
    this.n++
  }

  end(): void {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (this.n) this.mesh.instanceMatrix.needsUpdate = this.extra.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.dispose()
  }
}

/** Shells in the air and waves on the ground. */
export class ShellVisuals {
  private readonly time = { value: 0 }
  private readonly flow: THREE.ShaderMaterial
  private readonly kinds = new Map<AmmoId, Copies>()
  private readonly waves: Copies | null

  constructor(root: THREE.Object3D, solid: THREE.Material, ammo: readonly AmmoId[]) {
    this.flow = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uNoise: noiseUniform(), uSunW: WATER_LIGHT.uSunW, uSunCol: WATER_LIGHT.uSunCol, uSkyCol: WATER_LIGHT.uSkyCol },
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, ...OVER_AND_GLOW,
    })
    this.flow.customProgramCacheKey = () => 'eb-cannon-flow'
    for (const id of ammo) this.kinds.set(id, new Copies(root, SHAPES[id](), SOLID.has(id) ? solid : this.flow, MOST[id], SOLID.has(id) ? 'aHeat' : 'aLife', SOLID.has(id)))
    this.waves = ammo.includes('surge-wave') ? new Copies(root, waveShape(), this.flow, 12, 'aLife', false) : null
    for (const c of [...this.kinds.values(), this.waves]) if (c) c.mesh.renderOrder = 3
  }

  begin(time: number): void {
    this.time.value = time % 600
    for (const c of this.kinds.values()) c.begin()
    this.waves?.begin()
  }

  shell(id: AmmoId, m: THREE.Matrix4, strength: number, seed: number): void {
    this.kinds.get(id)?.put(m, strength, seed)
  }

  wave(m: THREE.Matrix4, strength: number, seed: number): void {
    this.waves?.put(m, strength, seed)
  }

  end(): void {
    for (const c of this.kinds.values()) c.end()
    this.waves?.end()
  }

  dispose(): void {
    for (const c of this.kinds.values()) c.dispose()
    this.waves?.dispose()
    this.flow.dispose()
  }
}

const SPLINTERS = 120
const W = 14 // x y z, vx vy vz, age, life, size, turn, floor, axis x y z

/** Broken rock or ice: thrown, falls, bounces, lies a while and sinks away. */
export class Splinters {
  private readonly copies: Copies
  private readonly at = new Float32Array(SPLINTERS * W)
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private next = 0
  live = 0

  constructor(root: THREE.Object3D, g: THREE.BufferGeometry, mat: THREE.Material) {
    this.copies = new Copies(root, g, mat, SPLINTERS, 'aHeat', true)
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number): void {
    const a = Math.random() * 6.3, up = Math.random() * 2 - 1, f = Math.sqrt(1 - up * up)
    this.at.set([x, y, z, vx, vy, vz, 0, life, size, a, floor, Math.cos(a) * f, up, Math.sin(a) * f], this.next * W)
    this.next = (this.next + 1) % SPLINTERS
  }

  update(dt: number): void {
    const d = this.at
    this.copies.begin()
    this.live = 0
    for (let o = 0; o < d.length; o += W) {
      if (d[o + 7] <= 0) continue
      d[o + 6] += dt
      if (d[o + 6] >= d[o + 7]) {
        d[o + 7] = 0
        continue
      }
      const size = d[o + 8], rest = d[o + 10] + size * 0.3
      if (d[o + 1] > rest || d[o + 4] > 0) {
        d[o + 4] -= 16 * dt
        for (let k = 0; k < 3; k++) d[o + k] += d[o + 3 + k] * dt
        d[o + 9] += Math.hypot(d[o + 3], d[o + 4], d[o + 5]) * dt * 1.6
        if (d[o + 1] < rest) {
          d[o + 1] = rest
          d[o + 4] = d[o + 4] < -1.6 ? d[o + 4] * -0.32 : 0
          d[o + 3] *= 0.5
          d[o + 5] *= 0.5
        }
      }
      const left = Math.min(1, (d[o + 7] - d[o + 6]) / 0.6)
      this.q.setFromAxisAngle(this.s.set(d[o + 11], d[o + 12], d[o + 13]), d[o + 9])
      this.copies.put(this.m.compose(this.p.set(d[o], d[o + 1] - (1 - left) * size * 0.6, d[o + 2]), this.q, this.s.setScalar(size * left)), 0.6)
      this.live++
    }
    this.copies.end()
  }

  clear(): void {
    this.at.fill(0)
  }

  dispose(): void {
    this.copies.dispose()
  }
}

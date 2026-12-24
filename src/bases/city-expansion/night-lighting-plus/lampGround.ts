// What lamps do to the ground without costing a light: a warm patch under every one of them, and the soft shadow the
// nearest throws of whoever stands by it. Two draw calls for a whole city, on every quality.
import * as THREE from 'three'
import type { AtmosphereLook } from '../../city-details/lighting-atmosphere/index.ts'
import { personShadow, type Lamp, type PersonShadow } from './lamps.ts'
import { POOL } from './lanternLightPool.ts'

/** Metres across which a lamp warms the ground, and how strongly. */
const PATCH = { brazier: { r: 7.4, k: 0.85 }, hearth: { r: 5, k: 0.8 }, lantern: { r: 5.4, k: 0.95 } } as const
/** A lamp with a real light keeps this much less of its patch. */
const SERVED_LESS = 0.7
export const MOST_PEOPLE = 24
const LIFT = 0.035
/** Cells along a patch's side: it lies over steps, kerbs and bridge ends. */
const CELLS = 12

const quad = (): THREE.InstancedBufferGeometry => {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}

/** One patch of ground under each lamp, all in one shape. Each corner lies as high as the highest ground round it, for a
 *  patch only brightens what is seen through it: a little too high does not show, too low and the paving hides it. */
export function patchGeometry(lamps: readonly Lamp[], groundAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const n = CELLS + 1
  const pos = new Float32Array(lamps.length * n * n * 3)
  const at = new Float32Array(lamps.length * n * n * 4)
  const index: number[] = []
  lamps.forEach((l, k) => {
    const r = PATCH[l.kind].r * l.scale
    const cell = (2 * r) / CELLS
    const high = Array.from({ length: (n + 2) ** 2 }, (_, i) => groundAt(l.x - r + ((i % (n + 2)) - 1) * cell, l.z - r + (Math.floor(i / (n + 2)) - 1) * cell))
    const first = k * n * n
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let y = -Infinity
        for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) y = Math.max(y, high[(j + b) * (n + 2) + i + a])
        const v = first + j * n + i
        const u = (i / CELLS) * 2 - 1
        const w = (j / CELLS) * 2 - 1
        pos.set([l.x + u * r, y + LIFT, l.z + w * r], v * 3)
        // where in the patch, how far in front of its wall, which lamp
        at.set([u, w, (u * Math.sin(l.yaw) + w * Math.cos(l.yaw)) * r, k], v * 4)
        if (i < CELLS && j < CELLS) index.push(v, v + n, v + n + 1, v, v + n + 1, v + 1)
      }
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aAt', new THREE.BufferAttribute(at, 4))
  g.setIndex(index)
  return g
}

const layer = <G extends THREE.BufferGeometry>(name: string, g: G, m: THREE.ShaderMaterial, order: number): THREE.Mesh<G, THREE.ShaderMaterial> => {
  const mesh = new THREE.Mesh(g, m)
  mesh.name = m.name = name
  // it is all over the city
  mesh.frustumCulled = false
  // under the smoke, mist and water that are drawn at 0
  mesh.renderOrder = order
  return mesh
}

const FLAT = { transparent: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false, fog: false } as const

export class LampGround {
  readonly group = new THREE.Group()
  private patches: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null
  /** each lamp's light (r), and whether it is a wall's (g) or a lantern (b) */
  private lit: THREE.DataTexture | null = null
  private readonly people: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly spots = new THREE.InstancedBufferAttribute(new Float32Array(MOST_PEOPLE * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly falls = new THREE.InstancedBufferAttribute(new Float32Array(MOST_PEOPLE * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly u = { uFire: { value: new THREE.Color() }, uLamp: { value: new THREE.Color() }, uFogK: { value: 0 } }
  private lamps: readonly Lamp[] = []
  private readonly one: PersonShadow = { x: 0, z: 1, length: 0, dark: 0 }

  constructor() {
    this.group.name = 'night-lamp-ground'
    const g = quad()
    g.setAttribute('aSpot', this.spots)
    g.setAttribute('aFall', this.falls)
    g.instanceCount = 0
    this.people = layer('night-person-shadows', g, new THREE.ShaderMaterial({
      ...FLAT,
      uniforms: { uFogK: this.u.uFogK },
      vertexShader: /* glsl */ `
        attribute vec4 aSpot; // feet, half width
        attribute vec4 aFall; // way it falls (x, z), length, darkness
        uniform float uFogK;
        varying vec2 vP;
        varying float vDark;
        void main() {
          vec2 way = aFall.xy;
          vec2 side = vec2(-way.y, way.x);
          float along = position.z * 0.5 + 0.5;
          float w = aSpot.w * (1.0 + along * 0.9);
          vec2 at = aSpot.xz + way * (along * (aFall.z + 0.3) - 0.25) + side * position.x * w;
          vec4 mv = modelViewMatrix * vec4(at.x, aSpot.y + ${LIFT + 0.01}, at.y, 1.0);
          float f = uFogK * length(mv.xyz);
          vP = vec2(position.x, along);
          vDark = aFall.w * exp(-f * f);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP;
        varying float vDark;
        void main() {
          // sharp at the feet, wider and softer the farther it falls
          float soft = mix(0.45, 0.95, vP.y);
          float side = 1.0 - smoothstep(1.0 - soft, 1.0, abs(vP.x));
          float along = smoothstep(0.0, 0.1, vP.y) * (1.0 - smoothstep(0.35, 1.0, vP.y));
          gl_FragColor = vec4(0.01, 0.012, 0.03, vDark * side * along);
        }`,
    }), -1)
    this.group.add(this.people)
  }

  setLamps(lamps: readonly Lamp[], groundAt: (x: number, z: number) => number): void {
    this.lamps = lamps
    this.dropPatches()
    if (!lamps.length) return
    const rows = new Float32Array(lamps.length * 4)
    lamps.forEach((l, i) => rows.set([0, l.kind === 'lantern' ? 0 : 1, l.kind === 'lantern' ? 1 : 0, 0], i * 4))
    this.lit = new THREE.DataTexture(rows, lamps.length, 1, THREE.RGBAFormat, THREE.FloatType)
    this.lit.needsUpdate = true
    this.patches = layer('night-lamp-patches', patchGeometry(lamps, groundAt), new THREE.ShaderMaterial({
      ...FLAT,
      uniforms: { ...this.u, uLit: { value: this.lit } },
      // what is there already, made brighter: dark stone stays dark and keeps its joints
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aAt; // place in the patch, metres in front of the wall, which lamp
        uniform sampler2D uLit;
        uniform float uFogK;
        varying vec3 vP;
        varying vec3 vLit;
        void main() {
          vP = aAt.xyz;
          vLit = texelFetch(uLit, ivec2(int(aAt.w + 0.5), 0), 0).xyz;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float f = uFogK * length(mv.xyz);
          vLit.x *= exp(-f * f);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uFire;
        uniform vec3 uLamp;
        varying vec3 vP;
        varying vec3 vLit;
        void main() {
          float r2 = dot(vP.xy, vP.xy);
          float k = max(0.0, 1.0 - r2);
          k *= k;
          // a lantern stands in its own light
          k *= mix(1.0, smoothstep(0.0, 0.012, r2) * 0.45 + 0.55, vLit.z);
          // nothing behind the wall a torch hangs on
          k *= mix(1.0, smoothstep(-0.7, -0.2, vP.z), vLit.y);
          gl_FragColor = vec4(mix(uFire, uLamp, vLit.z) * k * vLit.x, 1.0);
        }`,
    }), -2)
    this.group.add(this.patches)
  }

  /** `level`: how brightly each lamp burns now; `served`: how much of a real light it has. */
  update(
    look: Readonly<AtmosphereLook>, level: Float32Array, served: Float32Array,
    people: readonly Readonly<{ x: number; z: number; radius?: number }>[], groundAt: (x: number, z: number) => number,
  ): void {
    this.u.uFogK.value = look.fogDensity
    // the blend works on the finished picture, so colours are the screen's own and at full strength
    const shown = (c: THREE.Color, from: readonly [number, number, number]): void => {
      c.setRGB(...from).lerp(POOL.warm, POOL.warmth)
      c.multiplyScalar(1 / Math.max(c.r, c.g, c.b)).convertLinearToSRGB()
    }
    shown(this.u.uFire.value, look.fireColor)
    shown(this.u.uLamp.value, look.lampColor)

    let any = false
    for (const v of level) if (v > 0) any = true
    this.group.visible = any
    if (!any) {
      this.people.geometry.instanceCount = 0
      return
    }
    if (this.lit) {
      const rows = this.lit.image.data as unknown as Float32Array
      this.lamps.forEach((l, i) => { rows[i * 4] = level[i] * PATCH[l.kind].k * (1 - SERVED_LESS * served[i]) })
      this.lit.needsUpdate = true
    }
    let n = 0
    for (const p of people) {
      if (n >= MOST_PEOPLE) break
      const y = groundAt(p.x, p.z)
      const s = personShadow(p.x, y, p.z, this.lamps, level, this.one)
      if (s.dark < 0.02) continue
      this.spots.setXYZW(n, p.x, y, p.z, Math.min(0.4, p.radius ?? 0.34))
      this.falls.setXYZW(n, s.x, s.z, s.length, s.dark * 0.55)
      n++
    }
    this.people.geometry.instanceCount = n
    this.spots.needsUpdate = this.falls.needsUpdate = true
  }

  /** People whose lamp shadow is drawn now. */
  get shadows(): number {
    return this.people.geometry.instanceCount
  }

  private dropPatches(): void {
    this.patches?.removeFromParent()
    this.patches?.geometry.dispose()
    this.patches?.material.dispose()
    this.patches = null
    this.lit?.dispose()
    this.lit = null
  }

  dispose(): void {
    this.dropPatches()
    this.people.geometry.dispose()
    this.people.material.dispose()
    this.group.clear()
    this.group.removeFromParent()
  }
}

// Instanced decals laid flat on the drawn ground (fire scorch and crater glow, MASTER_PLAN 6.1; wet
// ground, 6.2). Each decal has a fade (aAlpha, set from its age every frame) and an atlas cell (aKind:
// the left or right half of the texture). Darkening decals only darken the ground under them (like the
// footprints in ground-marks.ts, so they read the same in any light); glow decals add light.
import * as THREE from 'three'
import { surfaceAt } from './terrain.ts'

export interface DecalOptions {
  /** Adds light (crater glow) instead of darkening. */
  glow?: boolean
  /** How strongly the ground is darkened (or how bright the glow is). */
  strength: number
  /** Shader program key: one per decal look (three.js reuses programs with the same key). */
  key: string
}

// One instanced set of flat quads on the ground; each has a fade (aAlpha) and an atlas cell (aKind).
export class GroundDecals {
  readonly mesh: THREE.InstancedMesh
  private readonly alpha: THREE.InstancedBufferAttribute
  private readonly kind: THREE.InstancedBufferAttribute
  readonly birth: Float32Array
  readonly x: Float32Array
  readonly z: Float32Array
  private next = 0
  private live = 0
  private fresh = false
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly qYaw = new THREE.Quaternion()
  private readonly nrm = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor(scene: THREE.Scene, readonly max: number, map: THREE.Texture, opts: DecalOptions) {
    const glow = !!opts.glow
    const geo = new THREE.PlaneGeometry(1, 1)
    geo.rotateX(-Math.PI / 2)
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)
    this.kind = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)
    this.alpha.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aAlpha', this.alpha)
    geo.setAttribute('aKind', this.kind)
    this.birth = new Float32Array(max).fill(-1000)
    this.x = new Float32Array(max)
    this.z = new Float32Array(max)
    // Scorch only darkens the ground (like the footprints in ground-marks.ts, so it reads the same in
    // any light); the crater glow adds light.
    const mat = new THREE.MeshBasicMaterial({
      map,
      color: glow ? 0xff5a10 : 0xffffff,
      transparent: true,
      depthWrite: false,
      fog: !glow,
      blending: glow ? THREE.AdditiveBlending : THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    })
    const strength = opts.strength.toFixed(3)
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nattribute float aKind;\nvarying float vDecA;\nvarying float vDecK;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDecA = aAlpha;\nvDecK = aKind;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vDecA;\nvarying float vDecK;')
        .replace(
          '#include <map_fragment>',
          glow
            ? `float shape = texture2D(map, vec2(vMapUv.x * 0.5 + vDecK * 0.5, vMapUv.y)).a;
          float hot = shape * shape;
          diffuseColor.rgb *= hot * vDecA * ${strength};
          diffuseColor.rgb += vec3(1.0, 0.75, 0.35) * hot * hot * vDecA;`
            : `float shape = texture2D(map, vec2(vMapUv.x * 0.5 + vDecK * 0.5, vMapUv.y)).a;
          diffuseColor.a *= shape * vDecA * ${strength};`,
        )
    }
    mat.customProgramCacheKey = () => opts.key
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.m.makeScale(0, 0, 0)
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, this.m)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = glow ? 2 : 1
    scene.add(this.mesh)
  }

  /** Lay a decal (oldest reused) at (x, z), `size` m across (`len` m long along `yaw`; random turn when
   *  omitted), lying on the drawn ground. */
  add(x: number, z: number, size: number, kind: 0 | 1, time: number, len = size, yaw = Math.random() * Math.PI * 2): number {
    const i = this.next
    this.next = (this.next + 1) % this.max
    const h = surfaceAt(x, z)
    // tilt to the ground: the slope from the drawn ground either side
    const e = 0.8
    this.nrm.set(surfaceAt(x - e, z) - surfaceAt(x + e, z), 2 * e, surfaceAt(x, z - e) - surfaceAt(x, z + e)).normalize()
    this.q.setFromUnitVectors(this.up, this.nrm)
    this.qYaw.setFromAxisAngle(this.up, yaw)
    this.q.multiply(this.qYaw)
    this.p.set(x, h + 0.04, z)
    this.s.set(size, 1, len)
    this.m.compose(this.p, this.q, this.s)
    this.mesh.setMatrixAt(i, this.m)
    this.mesh.instanceMatrix.needsUpdate = true
    this.kind.setX(i, kind)
    this.kind.needsUpdate = true
    this.birth[i] = time
    this.fresh = true
    this.x[i] = x
    this.z[i] = z
    return i
  }

  /** Set each decal's fade from its age. */
  fade(time: number, alphaFor: (age: number) => number): number {
    // nothing showing now or last time: no work, no upload
    if (this.live === 0 && !this.fresh) return 0
    this.fresh = false
    let live = 0
    for (let i = 0; i < this.max; i++) {
      const a = alphaFor(time - this.birth[i])
      if (a > 0) live++
      this.alpha.setX(i, a)
    }
    this.alpha.needsUpdate = true
    this.live = live
    return live
  }

  clear(): void {
    this.birth.fill(-1000)
    this.live = 0
    this.fresh = false
    this.alpha.array.fill(0)
    this.alpha.needsUpdate = true
  }
}

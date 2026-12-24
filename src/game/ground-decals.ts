// Instanced decals laid flat on the drawn ground (fire scorch and crater glow, MASTER_PLAN 6.1; wet
// ground, 6.2). Each decal has a fade (aAlpha, set from its age every frame) and an atlas cell (aKind:
// the left or right half of the texture). Darkening decals only darken the ground under them (like the
// footprints in ground-marks.ts, so they read the same in any light); glow decals add light.
import * as THREE from 'three'
import { decalCap, fitDecal, nextSlot, type DecalTier } from './decals.ts'
import { surfaceAt } from './terrain.ts'

export interface DecalOptions {
  /** Adds light (crater glow) instead of darkening. */
  glow?: boolean
  /** A frozen splash with radial crystal growth. */
  frost?: boolean
  /** Look plan Step 59: a second, additive layer over the same decals that shines like a wet surface (the sun's
   *  glint and a sheen of sky at a low angle). The uniforms are shared, set once a frame by their owner. */
  shine?: { sun: { value: THREE.Vector3 }; sunCol: { value: THREE.Color }; sky: { value: THREE.Color }; glint: number; sheen: number }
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

  /** Step 63: distance from a point to the nearest wall or solid (set once by the game; none by default). */
  static clearAt: (x: number, z: number) => number = () => Infinity
  /** Slots used on this tier (Step 63; the oldest reused first). */
  private cap: number

  /** The wet-shine layer (Step 59), when asked for. */
  shineMesh: THREE.InstancedMesh | null = null

  constructor(scene: THREE.Scene, readonly max: number, map: THREE.Texture, opts: DecalOptions) {
    const glow = !!opts.glow
    this.cap = max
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
      blending: opts.frost ? THREE.NormalBlending : glow ? THREE.AdditiveBlending : THREE.CustomBlending,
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
          opts.frost
            ? `vec2 frostP = vMapUv * 2.0 - 1.0;
          float radius = length(frostP);
          float angle = atan(frostP.y, frostP.x + 1e-6);
          float vein = abs(sin(angle * 9.0 + 0.28 * sin(radius * 37.0)));
          float branch = 1.0 - smoothstep(0.02, 0.12 + min(fwidth(vein), 0.2), vein);
          float ice = texture2D(map, vec2(vMapUv.x * 0.5, vMapUv.y)).a;
          float front = min(0.9, 0.15 + (1.0 - vDecA) * 14.0) - radius + ice * 0.09;
          float rim = 1.0 - smoothstep(0.0, 0.045, abs(front));
          diffuseColor.rgb = mix(vec3(0.075, 0.36, 0.56), vec3(0.75, 1.15, 1.45), max(branch, rim));
          diffuseColor.a = vDecA * ${strength} * smoothstep(-0.04, 0.0, front) * min(1.0, ice * 0.65 + branch * 0.68 + rim);`
            : glow
            ? `float shape = texture2D(map, vec2(vMapUv.x * 0.5 + vDecK * 0.5, vMapUv.y)).a;
          float hot = shape * shape;
          diffuseColor.rgb *= hot * vDecA * ${strength};
          diffuseColor.rgb += vec3(1.0, 0.75, 0.35) * hot * hot * vDecA;
          float seam = 1.0 - smoothstep(0.0, 0.08, abs(shape - 0.55));
          diffuseColor.rgb += vec3(1.1, 0.23, 0.025) * seam * vDecA * vDecA;`
            : `float shape = texture2D(map, vec2(vMapUv.x * 0.5 + vDecK * 0.5, vMapUv.y)).a;
          diffuseColor.a *= shape * vDecA * ${strength};`,
        )
    }
    mat.customProgramCacheKey = () => opts.key
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.m.makeScale(0, 0, 0)
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, this.m)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = glow ? 2 : 1
    scene.add(this.mesh)
    if (opts.shine) {
      // the same instances (shared geometry and matrices), drawn after the darkening pass
      const sh = opts.shine
      const shineMat = new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -6,
      })
      shineMat.onBeforeCompile = (shader) => {
        shader.uniforms.uShSun = sh.sun
        shader.uniforms.uShSunCol = sh.sunCol
        shader.uniforms.uShSky = sh.sky
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nattribute float aKind;\nvarying float vDecA;\nvarying float vDecK;\nvarying vec3 vShW;\nvarying vec3 vShN;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
vDecA = aAlpha;
vDecK = aKind;
mat4 shM = modelMatrix * instanceMatrix;
vShW = (shM * vec4(transformed, 1.0)).xyz;
vShN = normalize(mat3(shM) * vec3(0.0, 1.0, 0.0));`)
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uShSun;\nuniform vec3 uShSunCol;\nuniform vec3 uShSky;\nvarying float vDecA;\nvarying float vDecK;\nvarying vec3 vShW;\nvarying vec3 vShN;')
          .replace('#include <map_fragment>', `float shape = texture2D(map, vec2(vMapUv.x * 0.5 + vDecK * 0.5, vMapUv.y)).a;
          vec3 shV = normalize(cameraPosition - vShW);
          float shF = pow(1.0 - clamp(dot(vShN, shV), 0.0, 1.0), 4.0);
          float shG = pow(max(dot(reflect(-shV, vShN), normalize(uShSun)), 0.0), 48.0);
          diffuseColor.rgb = (uShSunCol * shG * ${sh.glint.toFixed(3)} + uShSky * shF * ${sh.sheen.toFixed(3)}) * shape * vDecA;`)
      }
      shineMat.customProgramCacheKey = () => opts.key + '-shine'
      const shine = new THREE.InstancedMesh(geo, shineMat, max)
      shine.instanceMatrix = this.mesh.instanceMatrix
      shine.count = 0
      shine.frustumCulled = false
      shine.renderOrder = 2
      scene.add(shine)
      this.shineMesh = shine
    }
  }

  /** Lay a decal (oldest reused) at (x, z), `size` m across (`len` m long along `yaw`; random turn when
   *  omitted), lying on the drawn ground. */
  add(x: number, z: number, size: number, kind: 0 | 1, time: number, len = size, yaw = Math.random() * Math.PI * 2): number {
    // Step 63: lie flat (shrink over bumps and bends) and stay out from under walls; -1 = not laid
    const k = fitDecal(x, z, size, len, surfaceAt, GroundDecals.clearAt)
    if (k <= 0) return -1
    size *= k
    len *= k
    const i = this.next % this.cap
    this.next = nextSlot(i, this.cap)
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

  /** Step 63: use a tier's share of the pool (marks past it fade out as usual and are not reused). */
  setTier(tier: DecalTier): void {
    this.cap = decalCap(this.max, tier)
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
    this.mesh.count = live ? this.max : 0
    if (this.shineMesh) this.shineMesh.count = this.mesh.count
    return live
  }

  clear(): void {
    this.birth.fill(-1000)
    this.live = 0
    this.mesh.count = 0
    if (this.shineMesh) this.shineMesh.count = 0
    this.fresh = false
    this.alpha.array.fill(0)
    this.alpha.needsUpdate = true
  }
}

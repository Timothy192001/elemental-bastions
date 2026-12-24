// Broken ground: where an Earth or Stone blow lands or a pillar comes up, the ground splits. The split
// runs out from the middle, gapes, and its far wall shows inside it (one step of parallax), its lips catch the sun,
// the plates of earth between the cracks stand at slightly different tilts and loose soil lies thrown round it. It
// closes and fades like every mark (earth-fx.ts EARTH.mark). One instanced draw, only while something shows; the
// pictures are fracture-map.ts, the placing rules decals.ts.
import * as THREE from 'three'
import { decalCap, fitDecal, nextSlot, type DecalTier } from './decals.ts'
import { EARTH } from './earth-fx.ts'
import { FRACTURE, fractureMap } from './fracture-map.ts'
import { GroundDecals } from './ground-decals.ts'
import { surfaceAt } from './terrain.ts'
import { WATER_LIGHT } from './water-visuals.ts'

/** Seconds the break takes to run from the middle to its tips. */
const RUN = 0.26

export class GroundFractures {
  readonly mesh: THREE.InstancedMesh
  private readonly mark: THREE.InstancedBufferAttribute
  private readonly tint: THREE.InstancedBufferAttribute
  private readonly birth: Float32Array
  private readonly u = { uTime: { value: 0 }, uFine: { value: 1 } }
  private next = 0
  private cap: number
  private until = -1
  private now = 0
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly n = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly c = new THREE.Color()

  constructor(scene: THREE.Scene, readonly max: number) {
    this.cap = max
    const map = new THREE.DataTexture(fractureMap(), FRACTURE.size * 2, FRACTURE.size, THREE.RGBAFormat)
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.magFilter = THREE.LinearFilter
    map.generateMipmaps = true
    map.anisotropy = 4
    map.needsUpdate = true
    const geo = new THREE.PlaneGeometry(1, 1)
    geo.rotateX(-Math.PI / 2)
    this.birth = new Float32Array(max).fill(-1000)
    this.mark = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3)
    geo.setAttribute('iMark', this.mark)
    geo.setAttribute('iTint', this.tint)
    for (let i = 0; i < max; i++) this.mark.setX(i, -1000)
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uMap: { value: map }, ...WATER_LIGHT },
      vertexShader: /* glsl */ `
        attribute vec4 iMark; // born, kind, size (m), seed
        attribute vec3 iTint;
        uniform float uTime;
        varying vec2 vP;
        varying vec4 vM;
        varying vec3 vT;
        varying vec3 vEye; // to the eye, in the mark's own frame (x across, y up, z along)
        varying vec3 vSun;
        uniform vec3 uSunW;
        varying float vFar;
        void main() {
          float age = uTime - iMark.x;
          vP = position.xz * 2.0;
          vM = vec4(age, iMark.y, iMark.z, iMark.w);
          vT = iTint;
          vec4 w = instanceMatrix * vec4(position, 1.0);
          vec3 X = normalize(instanceMatrix[0].xyz), Y = normalize(instanceMatrix[1].xyz), Z = normalize(instanceMatrix[2].xyz);
          vec3 e = cameraPosition - w.xyz;
          vEye = vec3(dot(e, X), dot(e, Y), dot(e, Z));
          vSun = vec3(dot(uSunW, X), dot(uSunW, Y), dot(uSunW, Z));
          vFar = 1.0 - smoothstep(45.0, 80.0, length(e));
          gl_Position = projectionMatrix * viewMatrix * w;
          if (age < 0.0 || age > ${EARTH.mark.life.toFixed(1)}) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uFine;
        uniform vec3 uSunCol;
        uniform vec3 uSkyCol;
        varying vec2 vP;
        varying vec4 vM;
        varying vec3 vT;
        varying vec3 vEye;
        varying vec3 vSun;
        varying float vFar;
        vec4 at(vec2 p) {
          vec2 uv = clamp(p * 0.5 + 0.5, 0.004, 0.996);
          return texture2D(uMap, vec2((uv.x + vM.y) * 0.5, uv.y));
        }
        void main() {
          float age = vM.x;
          // the marks do not all wear the same face
          vec2 p = vM.w < 0.5 ? vP : -vP;
          float side = vM.w < 0.5 ? 1.0 : -1.0;
          vec4 t = at(p);
          float run = clamp((age / ${RUN.toFixed(2)} * 1.2 - t.g) * 5.0, 0.0, 1.0);
          // it gapes at first, then settles half shut
          float gape = run * (0.7 - 0.14 * smoothstep(0.3, 2.0, age));
          float th = 1.0 - gape;
          float soft = max(fwidth(t.r), 0.03);
          float open = smoothstep(th - soft, th + soft, t.r) * step(0.01, run);
          vec3 eye = normalize(vEye);
          vec3 sun = normalize(vSun);
          float body = 1.0 - smoothstep(0.5, 1.0, length(vP));
          float day = clamp(sun.y, 0.0, 1.0);
          vec3 soil = mix(vT, vec3(dot(vT, vec3(0.333))) * vec3(1.12, 0.96, 0.78), 0.65);
          vec3 light = uSkyCol * 0.4 + uSunCol * (0.2 + 0.7 * day);
          // down the split: black at the bottom, its far wall where the eye's line leaves the gap
          float wall = 0.0;
          if (uFine > 0.5) {
            vec2 slip = -eye.xz / max(eye.y, 0.3) * (0.09 / max(vM.z, 0.5)) * 2.0 * side;
            float beyond = smoothstep(th - soft, th + soft, at(p + slip).r);
            wall = 1.0 - beyond;
          }
          vec3 col = soil * light * mix(0.06, 0.42, wall);
          float a = open * 0.94;
          // the lips: how the ground bends down to the gap, lit or in shade
          float e = 0.022;
          vec2 slope = vec2(at(p + vec2(e, 0.0)).r - t.r, at(p + vec2(0.0, e)).r - t.r) * side;
          float lip = dot(slope, sun.xz) * 3.2 * run * (1.0 - open);
          // the plates stand at their own tilts, most near the middle
          float tip = (t.b - 0.5) * body * run;
          float shade = lip + tip * 0.42;
          vec3 lipCol = shade > 0.0 ? soil * light * 1.35 : vec3(0.0);
          float lipA = clamp(abs(shade), 0.0, 0.5) * (shade > 0.0 ? 0.9 : 0.8);
          // bared earth along the crack, crumbs of it thrown further
          float bare = clamp(smoothstep(0.05, 0.5, t.r) * 0.55 * run + t.a * 0.75 * smoothstep(0.05, 0.3, age), 0.0, 0.85) * (1.0 - open);
          vec3 bareCol = soil * light * (0.5 + 0.35 * t.b + 0.25 * dot(slope, sun.xz) * 8.0);
          col = mix(mix(bareCol, lipCol, lipA / max(lipA + bare, 1e-3)), col, open);
          a = max(a, 1.0 - (1.0 - bare) * (1.0 - lipA));
          // A brief amber flash travels along each branch as it opens.
          float pulse = 1.0 - smoothstep(0.0, 0.17, abs(age * 1.2 / ${RUN.toFixed(2)} - t.g - 0.16));
          col += vec3(1.55, 0.59, 0.105) * pulse * open * (0.5 + t.b);
          float u = clamp((age - ${EARTH.mark.full.toFixed(1)}) / ${(EARTH.mark.life - EARTH.mark.full).toFixed(1)}, 0.0, 1.0);
          a *= (1.0 - u * u * (3.0 - 2.0 * u)) * vFar;
          if (a < 0.01) discard;
          gl_FragColor = vec4(max(col, 0.0), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    })
    mat.customProgramCacheKey = () => 'eb-fracture'
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.m.makeScale(0, 0, 0)
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, this.m)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.userData.noAO = true
    this.mesh.visible = false
    scene.add(this.mesh)
  }

  setTier(tier: DecalTier): void {
    this.cap = decalCap(this.max, tier)
    this.u.uFine.value = tier === 'low' ? 0 : 1
  }

  /** Break the ground at (x, z), `size` m across (`len` along `yaw`); `ground` is the painted ground's colour there. */
  add(x: number, z: number, size: number, kind: 0 | 1, time: number, ground: number, len = size, yaw = Math.random() * Math.PI * 2): void {
    const k = fitDecal(x, z, size, len, surfaceAt, GroundDecals.clearAt)
    if (k <= 0) return
    const i = this.next % this.cap
    this.next = nextSlot(i, this.cap)
    const e = 0.8
    this.n.set(surfaceAt(x - e, z) - surfaceAt(x + e, z), 2 * e, surfaceAt(x, z - e) - surfaceAt(x, z + e)).normalize()
    this.q.setFromUnitVectors(this.up, this.n)
    this.q.multiply(this.q2.setFromAxisAngle(this.up, yaw))
    this.m.compose(this.p.set(x, surfaceAt(x, z) + 0.035, z), this.q, this.s.set(size * k, 1, len * k))
    this.mesh.setMatrixAt(i, this.m)
    this.mesh.instanceMatrix.needsUpdate = true
    this.birth[i] = time
    this.mark.setXYZW(i, time, kind, size * k, Math.random())
    this.mark.needsUpdate = true
    this.c.setHex(ground)
    this.tint.setXYZ(i, this.c.r, this.c.g, this.c.b)
    this.tint.needsUpdate = true
    this.until = Math.max(this.until, time + EARTH.mark.life)
    this.mesh.visible = true
  }

  update(time: number): void {
    this.now = time
    this.u.uTime.value = time
    this.mesh.visible = time < this.until
  }

  live(): number {
    let n = 0
    for (const b of this.birth) if (this.now - b < EARTH.mark.life) n++
    return n
  }

  clear(): void {
    this.birth.fill(-1000)
    for (let i = 0; i < this.max; i++) this.mark.setX(i, -1000)
    this.mark.needsUpdate = true
    this.until = -1
    this.mesh.visible = false
  }
}

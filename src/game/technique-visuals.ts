// Element technique shapes in the world (MASTER_PLAN 8.5): the Fire Wheel's ring of flame, the Fire
// Volley's white-hot fireball cores, the Ice Daggers, the Geyser's column of water, the tossed
// boulders, the Earth Wave's slabs of rock, the Wind Blade's crescent and the Air Cannon's ball of bent
// air. Everything is pooled and built at the start (no meshes or shaders made mid-fight); particles,
// lights and marks come from the element visuals in techniques-run.ts. Rules and numbers are in
// techniques.ts.
import * as THREE from 'three'
import { TECH } from './techniques.ts'
import { waterMaterial } from './water-visuals.ts'
import { rockGeometry, rockMaterial } from './earth-visuals.ts'
import { airShotLook } from './air-visuals.ts'
import { ImpactVisuals, setImpacts } from './impact-visuals.ts'
import { constructOn, tall, wide } from './construct-look.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'

const WHEELS = 6
const BALLS = 20
const DAGGERS = 49
const GEYSERS = 4
const BOULDERS = 6
const SLABS = 120
const BLADES = 6
const CANNONS = 6

// Living flame on a surface: tongues racing along `uv.x`, licking out across `uv.y`, white where hottest, orange, then
// crimson at the torn edges, with gaps between them. Laid over what is behind (OVER_AND_GLOW), so it is fire by day too.
function flameMaterial(speed: number, turns: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 1 }, uRun: { value: new THREE.Vector2(speed, turns) }, uNoise: noiseUniform() },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFace;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vFace = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      uniform vec2 uRun; // how fast the tongues race, how often the noise goes round
      varying vec2 vUv;
      varying float vFace;
      ${FLOW_GLSL}
      void main() {
        float run = vUv.x * uRun.y - uTime * uRun.x;
        vec2 warp = ebNoise(vec2(run, vUv.y + uTime * 0.3)).rg - 0.5;
        float n = ebNoise(vec2(run + warp.y * 0.1, vUv.y + warp.x * 0.25 + uTime * 0.5)).r;
        float n2 = ebNoise(vec2(run * 2.0, vUv.y * 2.0 - uTime * 0.8) + warp * 0.2).g;
        float body = 0.2 + vFace * 0.62 + (n - 0.5) * 1.35 + (n2 - 0.5) * 0.45;
        float a = smoothstep(0.12, 0.46, body) * clamp(uLevel * 1.15, 0.0, 1.0);
        if (a < 0.01) discard;
        gl_FragColor = vec4(ebFire(clamp(body * 0.78 + (n2 - 0.5) * 0.3, 0.0, 1.0)) * a, a * 0.85);
      }`,
    side: THREE.DoubleSide,
    ...OVER_AND_GLOW,
  })
}

// The fire shot in flight: a boiling ball whose surface rolls with 3D noise, white-hot where you look straight in,
// through yellow and orange to crimson at the torn rim, and a thinner shell of flame (`shell`) licking off it.
// Every fireball shares one clock (`fireballClock`, set from the game each frame) and one program.
const FIREBALL_TIME = { value: 0 }
export function fireballClock(t: number): void {
  FIREBALL_TIME.value = t
}
export function fireballMaterial(level: number, shell: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: FIREBALL_TIME, uLevel: { value: level }, uShell: { value: shell ? 1 : 0 }, uNoise: noiseUniform() },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uShell;
      varying float vFace;
      varying vec3 vP;
      float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n3(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 dir = normalize(position);
        vP = dir;
        vec3 q = dir * 3.0 + vec3(0.0, -uTime * 2.2, uTime * 0.7);
        float bulge = n3(q) * 0.35 + n3(q * 2.1) * 0.15;
        vec3 p = position * (mix(0.9, 0.85, uShell) + bulge * (1.0 + uShell * 0.7));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      uniform float uShell;
      varying float vFace;
      varying vec3 vP;
      ${FLOW_GLSL}
      void main() {
        vec2 c = vP.xz * 0.21 + vP.yy * vec2(0.14, 0.24);
        vec2 warp = ebNoise(c - uTime * 0.3).rg - 0.5;
        float n = ebNoise(c * 1.6 + warp * 0.3 - vec2(0.0, uTime * 0.8)).r;
        float n2 = ebNoise(c * 3.3 - warp * 0.3 + uTime * 0.4).g;
        float body = vFace * mix(1.15, 0.75, uShell) + (n - 0.5) * mix(0.9, 1.6, uShell) + (n2 - 0.5) * 0.45;
        float a = smoothstep(mix(0.08, 0.3, uShell), mix(0.42, 0.7, uShell), body) * mix(1.0, 0.8, uShell) * min(1.0, uLevel * mix(1.0, 1.8, uShell));
        if (a < 0.01) discard;
        gl_FragColor = vec4(ebFire(clamp(body * mix(0.85, 0.55, uShell), 0.0, 1.0)) * a, a * 0.85);
      }`,
    ...OVER_AND_GLOW,
  })
}

/** One pooled shape: `obj` is in the scene, hidden when free. */
interface Pooled {
  obj: THREE.Object3D
  used: boolean
}

export interface DaggerView {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
}

export interface SlabView {
  x: number
  y: number
  z: number
  yaw: number
  /** 0..1 of full height */
  rise: number
  tilt: number
  size: number
}

export class TechniqueVisuals {
  private readonly pools: Record<'wheel' | 'ball' | 'geyser' | 'boulder' | 'blade' | 'cannon', Pooled[]>
  private readonly wheelMat = flameMaterial(1.1, 3)
  private readonly wheelInner = flameMaterial(1.7, 2)
  private readonly coreMat = fireballMaterial(1, false)
  private readonly geyserMat = waterMaterial('jet', true, false, 0.55)
  private readonly iceMat = waterMaterial('ice', false, false, 0.7)
  private readonly daggers: THREE.InstancedMesh
  private readonly slabs: THREE.InstancedMesh
  /** how far the slab rock reaches above / below its middle before scaling (m) */
  private readonly slabHalf: number
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  // the fire shot's two materials (drawn by game.ts bendLook), shown only while warming so they compile
  private readonly warmers: THREE.Mesh[] = []
  /** the element blasts every move sets off (impact-visuals.ts; Tim 13 Dec) */
  readonly impacts: ImpactVisuals
  private lastTime = -1

  constructor(scene: THREE.Scene) {
    this.impacts = new ImpactVisuals(scene)
    setImpacts(this.impacts)
    for (const [lv, shell] of [[1, false], [0.55, true]] as const) {
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), fireballMaterial(lv, shell))
      w.visible = false
      w.frustumCulled = false
      scene.add(w)
      this.warmers.push(w)
    }
    const make = (n: number, build: (i: number) => THREE.Object3D): Pooled[] =>
      Array.from({ length: n }, (_, i) => {
        const obj = build(i)
        obj.visible = false
        obj.frustumCulled = false
        scene.add(obj)
        return { obj, used: false }
      })
    const W = TECH.wheel
    // Tim, 13 Dec: every shape drawn bigger and heavier than its hit size (move-power.ts has the blasts)
    this.pools = {
      // the wheel: a thick ring of flame standing on edge, a thinner hot ring inside, a hot hub
      wheel: make(WHEELS, () => {
        const g = new THREE.Group()
        const spin = new THREE.Group()
        spin.name = 'spin'
        spin.add(new THREE.Mesh(new THREE.TorusGeometry(W.radius, 0.34, 12, 48), this.wheelMat))
        spin.add(new THREE.Mesh(new THREE.TorusGeometry(W.radius * 0.88, 0.16, 6, 40), this.wheelInner))
        g.add(spin)
        return g
      }),
      ball: make(BALLS, () => new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), this.coreMat)),
      // the geyser: a tall open column, wider at the foot, with a dome of water boiling over the top
      geyser: make(GEYSERS, () => {
        const g = new THREE.Group()
        const col = new THREE.CylinderGeometry(1.0, 1.55, 1, 20, 6, true)
        col.translate(0, 0.5, 0)
        const body = new THREE.Mesh(col, this.geyserMat)
        body.name = 'col'
        g.add(body)
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1.7, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), this.geyserMat)
        cap.name = 'cap'
        g.add(cap)
        return g
      }),
      boulder: make(BOULDERS, (i) => new THREE.Mesh(rockGeometry(TECH.boulder.size * 1.25, 7 + i * 5), rockMaterial())),
      blade: make(BLADES, () => airShotLook(true, TECH.blade.width * 0.8)),
      cannon: make(CANNONS, () => airShotLook(false, TECH.cannon.hit * 0.65)),
    }
    // ice daggers: long cut crystals, point first
    const dagger = new THREE.OctahedronGeometry(1, 0)
    dagger.scale(0.09, 0.09, 0.95)
    this.daggers = new THREE.InstancedMesh(dagger, this.iceMat, DAGGERS)
    this.daggers.count = 0
    this.daggers.frustumCulled = false
    scene.add(this.daggers)
    // earth wave slabs: jagged rock pushed up out of the ground
    this.slabs = new THREE.InstancedMesh(rockGeometry(0.9, 3), rockMaterial(), SLABS)
    this.slabs.geometry.computeBoundingBox()
    const box = this.slabs.geometry.boundingBox!
    this.slabHalf = Math.max(box.max.y, -box.min.y)
    this.slabs.userData.construct = 'earth-wave'
    this.slabs.count = 0
    this.slabs.frustumCulled = false
    this.slabs.castShadow = true
    scene.add(this.slabs)
  }

  /** A free shape of a kind (null if every one is busy: the move still works, it just is not drawn). */
  take(kind: keyof TechniqueVisuals['pools']): THREE.Object3D | null {
    for (const p of this.pools[kind]) {
      if (!p.used) {
        p.used = true
        p.obj.visible = true
        p.obj.scale.setScalar(1)
        p.obj.rotation.set(0, 0, 0)
        return p.obj
      }
    }
    return null
  }

  give(obj: THREE.Object3D | null): void {
    if (!obj) return
    for (const list of Object.values(this.pools)) {
      for (const p of list) {
        if (p.obj === obj) {
          p.used = false
          obj.visible = false
        }
      }
    }
  }

  /** Place a wheel standing on edge facing `yaw`, rolled `spin` radians, at `level` brightness. */
  wheel(obj: THREE.Object3D, x: number, y: number, z: number, yaw: number, spin: number, level: number): void {
    obj.position.set(x, y, z)
    obj.rotation.set(0, yaw + Math.PI / 2, 0)
    const s = obj.getObjectByName('spin')
    if (s) s.rotation.z = -spin
    this.wheelMat.uniforms.uLevel.value = level
    this.wheelInner.uniforms.uLevel.value = level * 0.8
  }

  /** The geyser column at full height `h` m (0 = flat), swaying a little. */
  geyser(obj: THREE.Object3D, x: number, y: number, z: number, h: number, time: number): void {
    obj.position.set(x, y, z)
    const col = obj.getObjectByName('col')
    const cap = obj.getObjectByName('cap')
    const k = Math.max(0.001, h)
    if (col) {
      col.scale.set(1, k, 1)
      col.rotation.set(Math.sin(time * 9) * 0.03, 0, Math.cos(time * 7) * 0.03)
    }
    if (cap) {
      cap.position.y = k - 0.25
      const b = 1 + Math.sin(time * 18) * 0.08
      cap.scale.set(b, 0.7 + 0.3 * Math.min(1, h / 3), b)
      cap.visible = h > 0.4
    }
  }

  /** Draw the flying ice daggers this frame. */
  setDaggers(list: readonly DaggerView[]): void {
    const n = Math.min(DAGGERS, list.length)
    for (let i = 0; i < n; i++) {
      const d = list[i]
      this.e.set(-d.pitch, d.yaw, 0)
      this.q.setFromEuler(this.e)
      this.m.compose(this.p.set(d.x, d.y, d.z), this.q, this.s.set(1, 1, 1))
      this.daggers.setMatrixAt(i, this.m)
    }
    this.daggers.count = n
    this.daggers.instanceMatrix.needsUpdate = true
  }

  /** Draw the Earth Wave's slabs this frame. */
  setSlabs(list: readonly SlabView[]): void {
    let n = 0
    const H = TECH.quake.height
    // a one-on-one (construct-look.ts): taller and wider, read here where the slabs are placed
    const big = constructOn()
    const kh = tall('slab')
    const kw = wide('slab')
    for (const sl of list) {
      if (n >= SLABS) break
      if (sl.rise <= 0.01) continue
      // jagged rock pushed up from under the ground, leaning out from the wave's line
      this.e.set(sl.tilt, sl.yaw, sl.tilt * 0.6)
      this.q.setFromEuler(this.e)
      if (big) {
        // the tall slab starts with its tip at ground level and stands, fully up, as high in proportion as the
        // usual one (its middle H x 0.2 above the ground): the usual start would show 1 m of rock at once
        const half = this.slabHalf * sl.size * 1.5 * kh
        this.p.set(sl.x, sl.y - half + sl.rise * (half + H * 0.2 * sl.size * kh), sl.z)
      } else {
        const h = H * sl.rise * sl.size
        this.p.set(sl.x, sl.y - H * 0.55 * sl.size + h * 0.75, sl.z)
      }
      this.m.compose(this.p, this.q, this.s.set(sl.size * 1.1 * kw, sl.size * 1.5 * kh, sl.size * kw))
      this.slabs.setMatrixAt(n++, this.m)
    }
    this.slabs.count = n
    this.slabs.instanceMatrix.needsUpdate = true
  }

  /**
   * Compile every shape's shaders ahead of the match (on the menu), so the first use of each move does
   * not stall a phone: everything is shown far below the map, compiled, then hidden again.
   */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const shown: Pooled[] = []
    for (const list of Object.values(this.pools)) {
      for (const p of list) {
        if (p.used) continue
        p.obj.visible = true
        p.obj.position.set(0, -400, 0)
        shown.push(p)
      }
    }
    const hideBlasts = this.impacts.warmShow()
    for (const w of this.warmers) {
      w.visible = true
      w.position.set(0, -400, 0)
    }
    this.m.makeTranslation(0, -400, 0)
    for (const im of [this.daggers, this.slabs]) {
      im.setMatrixAt(0, this.m)
      im.count = 1
      im.instanceMatrix.needsUpdate = true
    }
    try {
      await renderer.compileAsync(scene, camera)
    } finally {
      // (a match may have started meanwhile: leave anything a move has taken)
      for (const p of shown) if (!p.used) p.obj.visible = false
      for (const w of this.warmers) w.visible = false
      hideBlasts()
      if (this.daggers.count === 1) this.daggers.count = 0
      if (this.slabs.count === 1) this.slabs.count = 0
    }
  }

  update(time: number): void {
    // the blasts age on the runner's clock (it only runs while the sim does)
    const dt = this.lastTime < 0 || time < this.lastTime ? 0 : Math.min(0.1, time - this.lastTime)
    this.lastTime = time
    this.impacts.update(dt)
    this.wheelMat.uniforms.uTime.value = time
    this.wheelInner.uniforms.uTime.value = time
    this.coreMat.uniforms.uTime.value = time
    this.geyserMat.uniforms.uTime.value = time
    this.iceMat.uniforms.uTime.value = time
  }

  clear(): void {
    for (const list of Object.values(this.pools)) {
      for (const p of list) {
        p.used = false
        p.obj.visible = false
      }
    }
    this.daggers.count = 0
    this.slabs.count = 0
    this.impacts.clear()
  }
}

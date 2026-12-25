// Draws every piece there is with one InstancedMesh: one twenty-sided stone, one material, one draw call (none while nothing
// flies). What it is a piece of is told per instance; the shader pulls the stone into a crystal, a leaf or a puff of dust.
// It is lit by the scene's own sun and sky, read as uniforms, so it changes no light and no other material's program.
import * as THREE from 'three'
import { F, ROW, sizeNow, type DebrisPool } from './pool.ts'
import { ASH, DROP, DUST, ICE, KINDS, LEAF, ROCK, SPARK, STREAK } from './rules.ts'

const VERTEX = /* glsl */ `
attribute vec4 aTint; // colour, and how much it covers what is behind it (0: light only)
attribute vec4 aLook; // kind, chance, alpha, the ground's height
varying vec4 vTint;
varying vec3 vLook;
varying vec3 vAt;
varying vec3 vRound;
varying vec3 vOn;
varying vec2 vPuff; // its half width, and how high over the ground
void main() {
  vec3 p = position;
  vOn = p;
  float kind = aLook.x;
  if (kind == ${ROCK}.0 || kind == ${ICE}.0) p *= 0.74 + 0.42 * fract(sin(dot(p, vec3(12.9, 78.2, 37.7)) + aLook.y * 43.0) * 4375.5);
  else if (kind == ${LEAF}.0) {
    p.z *= 1.45 * (1.0 - abs(p.x) * 0.95);
    p.y += abs(p.z) * 2.2 - p.x * p.x * 1.4;
  }
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(p, 1.0);
  vec4 v = viewMatrix * w;
  vAt = v.xyz;
  vRound = mat3(viewMatrix) * (mat3(m) * position);
  vTint = aTint;
  vLook = aLook.xyz;
  vPuff = vec2(length(m[0].xyz), w.y - aLook.w);
  gl_Position = projectionMatrix * v;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uSunWay;
uniform vec3 uSky;
uniform vec3 uEarth;
varying vec4 vTint;
varying vec3 vLook;
varying vec3 vAt;
varying vec3 vRound;
varying vec3 vOn;
varying vec2 vPuff; // its half width, and how high over the ground
void main() {
  float kind = floor(vLook.x + 0.5);
  float alpha = vLook.z;
  vec3 c = vTint.rgb;
  if (kind == ${SPARK}.0 || kind == ${STREAK}.0) alpha *= clamp(1.15 - abs(vOn.y), 0.0, 1.0);
  else {
    vec3 n = kind == ${DUST}.0 ? normalize(vRound) : normalize(cross(dFdx(vAt), dFdy(vAt)));
    vec3 sun = normalize((viewMatrix * vec4(uSunWay, 0.0)).xyz);
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float lit = dot(n, sun);
    // (dust is lit through, a leaf shines through a little)
    if (kind == ${DUST}.0) lit = lit * 0.35 + 0.5;
    else if (kind == ${LEAF}.0) lit = lit < 0.0 ? -lit * 0.5 : lit;
    c *= uSun * max(lit, 0.0) + mix(uEarth, uSky, dot(n, up) * 0.5 + 0.5);
    if (kind == ${ICE}.0 || kind == ${DROP}.0) {
      vec3 eye = normalize(-vAt);
      c += uSun * 1.6 * pow(max(dot(n, normalize(sun + eye)), 0.0), 40.0) + uSky * 0.7 * pow(1.0 - max(dot(n, eye), 0.0), 3.0);
    }
    // a puff has no edge: it thins out with how far from its middle one looks through it, before the stone's flat sides
    // (0.79 of its half width) begin; and none where it meets the ground
    if (kind == ${DUST}.0) alpha *= (1.0 - smoothstep(0.0, 0.78, length(cross(normalize(vAt), vAt - vRound)) / vPuff.x)) * smoothstep(-0.02, 0.22, vPuff.y);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, vTint.a * alpha);
}`

/** Light that comes back off a white surface under it. */
const OFF = 1 / Math.PI
/** the sky's picture (environment map) lights the game's own materials beside its lamps; this stands for it */
const FILL = 0.12

interface Lamps { sun: THREE.DirectionalLight | null; sky: THREE.HemisphereLight | null }

function lampsOf(scene: THREE.Object3D): Lamps {
  const found: Lamps = { sun: null, sky: null }
  scene.traverse((o) => {
    if ((o as THREE.DirectionalLight).isDirectionalLight) {
      const l = o as THREE.DirectionalLight
      // (a scene may have a second one behind the fighters: the sun is the stronger)
      if (!found.sun || l.intensity > found.sun.intensity) found.sun = l
    } else if ((o as THREE.HemisphereLight).isHemisphereLight) found.sky ??= o as THREE.HemisphereLight
  })
  return found
}

/** r, g, b by a piece's own chance: stone, and leaves from green to rust. */
const ROCKS = [[0.24, 0.215, 0.185], [0.16, 0.15, 0.145], [0.3, 0.245, 0.18]] as const
const LEAVES = [[0.2, 0.36, 0.07], [0.42, 0.44, 0.08], [0.62, 0.34, 0.05], [0.5, 0.14, 0.04]] as const

export class DebrisMesh {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly pool: DebrisPool
  private readonly tint: THREE.InstancedBufferAttribute
  private readonly look: THREE.InstancedBufferAttribute
  private readonly lamps: Lamps

  constructor(pool: DebrisPool, scene: THREE.Object3D) {
    this.pool = pool
    const g = new THREE.IcosahedronGeometry(1, 0)
    g.deleteAttribute('normal')
    g.deleteAttribute('uv')
    const own = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(pool.max * 4), 4).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aTint', (this.tint = own()))
    g.setAttribute('aLook', (this.look = own()))
    const material = new THREE.ShaderMaterial({
      name: 'combat-hit-debris', vertexShader: VERTEX, fragmentShader: FRAGMENT,
      uniforms: { uSun: { value: new THREE.Color() }, uSunWay: { value: new THREE.Vector3(0, 1, 0) }, uSky: { value: new THREE.Color() }, uEarth: { value: new THREE.Color() } },
      // solid pieces cover, sparks only add their light: both in one draw
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    this.mesh = new THREE.InstancedMesh(g, material, pool.max)
    this.mesh.name = 'combat-hit-debris'
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.count = 0
    // (always in the scene, so its one shader is compiled with the first picture and not with the first blow)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.matrixAutoUpdate = false
    this.lamps = lampsOf(scene)
    scene.add(this.mesh)
  }

  private light(): void {
    const { uSun, uSunWay, uSky, uEarth } = this.mesh.material.uniforms
    const { sun, sky } = this.lamps
    if (sun) {
      uSun.value.copy(sun.color).multiplyScalar(sun.visible ? sun.intensity * OFF : 0)
      uSunWay.value.copy(sun.position).sub(sun.target.position).normalize()
    } else uSun.value.setScalar(0.6)
    if (sky) {
      const k = sky.intensity * OFF + FILL
      uSky.value.copy(sky.color).multiplyScalar(k)
      uEarth.value.copy(sky.groundColor).multiplyScalar(k)
    } else {
      uSky.value.setScalar(0.35)
      uEarth.value.setScalar(0.2)
    }
  }

  /** Once a frame, after the pool has moved. */
  draw(): void {
    const { mesh, pool } = this
    const n = pool.live
    if (!n && !mesh.count) return
    mesh.count = n
    if (!n) return
    this.light()
    for (let i = 0; i < n; i++) this.write(i)
    this.send(mesh.instanceMatrix)
    this.send(this.tint)
    this.send(this.look)
  }

  /** Only the rows in use go to the card. */
  private send(a: THREE.InstancedBufferAttribute): void {
    a.clearUpdateRanges()
    a.addUpdateRange(0, this.pool.live * a.itemSize)
    a.needsUpdate = true
  }

  private write(i: number): void {
    const d = this.pool.data
    const o = i * ROW
    const kind = d[o + F.KIND]
    const k = KINDS[kind]
    const age = d[o + F.AGE]
    const life = d[o + F.LIFE]
    const t = age / life
    const lies = d[o + F.LIES] === 1
    const size = d[o + F.SIZE]
    let x = size * k.shape[0]
    let y = size * k.shape[1]
    let z = size * k.shape[2]
    if (kind === DUST) x = y = z = size * (1 + 1.9 * (1 - (1 - t) * (1 - t)))
    else if (kind !== STREAK) {
      const s = sizeNow(kind, age, life)
      x *= s
      y *= s
      z *= s
    }
    const speed = Math.hypot(d[o + F.VX], d[o + F.VY], d[o + F.VZ])
    if (k.trail && speed > 0.05) {
      y += speed * k.trail
      this.along(i, o, speed, x, y, z)
    } else if (lies && (kind === DROP || kind === ASH || kind === LEAF)) {
      // flat on the ground (a drop has become a splash)
      if (kind === DROP) {
        x *= 2.6
        y *= 0.2
        z *= 2.6
      }
      this.turned(i, o, 0, 1, 0, d[o + F.ANGLE], x, y, z)
    } else this.turned(i, o, d[o + F.AX], d[o + F.AY], d[o + F.AZ], d[o + F.ANGLE], x, y, z)
    this.colour(i, o, kind, t)
  }

  private place(i: number, o: number, m: ArrayLike<number>, x: number, y: number, z: number): void {
    const d = this.pool.data
    const e = this.mesh.instanceMatrix.array
    const p = i * 16
    for (let c = 0; c < 3; c++) {
      e[p + c] = m[c] * x
      e[p + 4 + c] = m[3 + c] * y
      e[p + 8 + c] = m[6 + c] * z
      e[p + 12 + c] = d[o + c]
    }
    e[p + 3] = e[p + 7] = e[p + 11] = 0
    e[p + 15] = 1
  }

  /** Turned by `a` about a unit axis. */
  private turned(i: number, o: number, ax: number, ay: number, az: number, a: number, x: number, y: number, z: number): void {
    const s = Math.sin(a)
    const c = Math.cos(a)
    const r = 1 - c
    M[0] = r * ax * ax + c
    M[1] = r * ax * ay + s * az
    M[2] = r * ax * az - s * ay
    M[3] = r * ax * ay - s * az
    M[4] = r * ay * ay + c
    M[5] = r * ay * az + s * ax
    M[6] = r * ax * az + s * ay
    M[7] = r * ay * az - s * ax
    M[8] = r * az * az + c
    this.place(i, o, M, x, y, z)
  }

  /** Its long side along the way it flies. */
  private along(i: number, o: number, speed: number, x: number, y: number, z: number): void {
    const d = this.pool.data
    const ux = d[o + F.VX] / speed
    const uy = d[o + F.VY] / speed
    const uz = d[o + F.VZ] / speed
    // (any side will do for something as thin: across, or north for one that falls straight down)
    const flat = Math.hypot(ux, uz)
    const sx = flat > 1e-3 ? uz / flat : 1
    const sz = flat > 1e-3 ? -ux / flat : 0
    M[0] = sx
    M[1] = 0
    M[2] = sz
    M[3] = ux
    M[4] = uy
    M[5] = uz
    M[6] = -uy * sz
    M[7] = ux * sz - uz * sx
    M[8] = uy * sx
    this.place(i, o, M, x, y, z)
  }

  private colour(i: number, o: number, kind: number, t: number): void {
    const d = this.pool.data
    const chance = d[o + F.SEED]
    let r = 1
    let g = 1
    let b = 1
    let cover = 1
    let alpha = 1
    if (kind === SPARK) {
      // white-hot, then orange, then a dull red
      const hot = Math.max(0, 1 - t * 3.2)
      const warm = Math.max(0, 1 - t)
      r = 0.4 + 4.5 * warm + 2.5 * hot
      g = 0.03 + 1.5 * warm * warm + 4.4 * hot
      b = 0.01 + 0.15 * warm * warm + 3.2 * hot
      cover = 0
      alpha = 1 - t * t
    } else if (kind === ASH) {
      // charred, its edge glowing for a moment
      const ember = Math.max(0, 1 - t * 3.5) * (chance > 0.4 ? 1 : 0)
      r = 0.03 + 1.5 * ember
      g = 0.027 + 0.32 * ember
      b = 0.026 + 0.04 * ember
    } else if (kind === ICE) {
      r = 0.5 + 0.25 * chance
      g = 0.8 + 0.1 * chance
      cover = 0.9
      alpha = 0.86
    } else if (kind === DROP) {
      r = 0.32
      g = 0.62
      b = 0.85
      cover = 0.6
      alpha = 0.8
    } else if (kind === STREAK) {
      r = 1.5
      g = 1.9
      b = 1.85
      cover = 0
      alpha = 0.75 * Math.min(1, t * 6) * (1 - t)
    } else if (kind === DUST) {
      r = 0.5
      g = 0.42
      b = 0.32
      alpha = 0.6 * Math.min(1, t * 8) * (1 - t) * (1 - t)
    } else {
      const list = kind === ROCK ? ROCKS : LEAVES
      const c = list[Math.min(list.length - 1, Math.floor(chance * list.length))]
      r = c[0]
      g = c[1]
      b = c[2]
    }
    const p = i * 4
    const tint = this.tint.array
    tint[p] = r
    tint[p + 1] = g
    tint[p + 2] = b
    tint[p + 3] = cover
    const look = this.look.array
    look[p] = kind
    look[p + 1] = chance
    look[p + 2] = alpha
    look[p + 3] = d[o + F.C] + d[o + F.SX] * d[o + F.X] + d[o + F.SZ] * d[o + F.Z]
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}

const M = new Float32Array(9)

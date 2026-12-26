// Draws every piece there is with one InstancedMesh: one twenty-sided stone, one material, one draw call (none while nothing
// flies). What it is a piece of is told per instance; the shader pulls the stone into a crystal, a leaf or a puff of dust.
// It is lit by the scene's own sun and sky, read as uniforms, so it changes no light and no other material's program.
import * as THREE from 'three'
import { SEEN_GLSL, pixelsPerMetre } from './legible.ts'
import { F, ROW, sizeNow, type DebrisPool } from './pool.ts'
import { ASH, DROP, DUST, ICE, KINDS, LEAF, ROCK, SEEN, SPARK, STREAK } from './rules.ts'

const VERTEX = /* glsl */ `
attribute vec4 aTint; // colour, and how much it covers what is behind it (0: light only)
attribute vec4 aLook; // kind, chance, alpha, the ground's height
varying vec4 vTint;
varying vec3 vLook;
varying vec3 vAt;
varying vec3 vRound;
varying vec3 vOn;
varying vec2 vPuff; // its half width, and how high over the ground
uniform float uPx; // pixels a metre is, seen from one metre off
${SEEN_GLSL}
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
  // no smaller than can be seen on a phone; what flies as a streak only gets wider, and a puff is large enough
  float px = uPx / max(0.2, -(viewMatrix * m[3]).z);
  if (kind == ${SPARK}.0 || kind == ${STREAK}.0) p.xz *= ebSeen(length(m[0].xyz) * px, ${SEEN.thread.toFixed(1)});
  else if (kind != ${DUST}.0) p *= ebSeen(max(length(m[0].xyz), max(length(m[1].xyz), length(m[2].xyz))) * px, kind == ${DROP}.0 ? ${SEEN.drop.toFixed(1)} : kind == ${ASH}.0 ? ${SEEN.flake.toFixed(1)} : ${SEEN.chip.toFixed(1)});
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

/** r, g, b by a piece's own chance: stone (dark ones read against their dust and a pale robe, the freshly split one against the ground), and leaves from green to rust. */
const ROCKS = [[0.105, 0.09, 0.078], [0.17, 0.15, 0.135], [0.62, 0.53, 0.4]] as const
const LEAVES = [[0.28, 0.48, 0.1], [0.56, 0.58, 0.12], [0.78, 0.44, 0.08], [0.64, 0.2, 0.06]] as const

export class DebrisMesh {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly pool: DebrisPool
  private readonly tint: THREE.InstancedBufferAttribute
  private readonly look: THREE.InstancedBufferAttribute
  private readonly lamps: Lamps
  /** what goes to the card of each of the three: made once (three.js's own way makes one a frame each) */
  private readonly ranges = [0, 1, 2].map(() => ({ start: 0, count: 0 }))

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
      uniforms: { uSun: { value: new THREE.Color() }, uSunWay: { value: new THREE.Vector3(0, 1, 0) }, uSky: { value: new THREE.Color() }, uEarth: { value: new THREE.Color() }, uPx: { value: 600 } },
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
    this.mesh.onBeforeRender = (renderer, _scene, camera) => {
      material.uniforms.uPx.value = pixelsPerMetre(renderer, camera)
    }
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
    this.send(mesh.instanceMatrix, 0)
    this.send(this.tint, 1)
    this.send(this.look, 2)
  }

  /** Only the rows in use go to the card. */
  private send(a: THREE.InstancedBufferAttribute, which: number): void {
    const range = this.ranges[which]
    range.start = 0
    range.count = this.pool.live * a.itemSize
    a.updateRanges[0] = range
    a.updateRanges.length = 1
    a.needsUpdate = true
  }

  // (Every number of a piece is read from the pool or left in `M` and `S`, never handed on: a fraction given to another
  // function may be put on the heap, and with a full pool that was 3 kB a frame.)
  private write(i: number): void {
    const d = this.pool.data
    const o = i * ROW
    const kind = d[o + F.KIND]
    const k = KINDS[kind]
    const size = d[o + F.SIZE]
    let s = size
    if (kind === DUST) {
      const left = 1 - d[o + F.AGE] / d[o + F.LIFE]
      s *= 1 + 1.9 * (1 - left * left)
    } else if (kind !== STREAK) s *= sizeNow(kind, d[o + F.AGE], d[o + F.LIFE])
    S[0] = s * (kind === DUST ? 1 : k.shape[0])
    S[1] = s * (kind === DUST ? 1 : k.shape[1])
    S[2] = s * (kind === DUST ? 1 : k.shape[2])
    const vx = d[o + F.VX]
    const vy = d[o + F.VY]
    const vz = d[o + F.VZ]
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz)
    if (k.trail && speed > 0.05) {
      S[1] += speed * k.trail
      this.along(o)
    } else {
      const flat = d[o + F.LIES] === 1 && (kind === DROP || kind === ASH || kind === LEAF)
      if (flat && kind === DROP) {
        // (flat on the ground, a drop has become a splash)
        S[0] *= 2.6
        S[1] *= 0.2
        S[2] *= 2.6
      }
      this.turned(o, flat)
    }
    const e = this.mesh.instanceMatrix.array
    const p = i * 16
    for (let c = 0; c < 3; c++) {
      e[p + c] = M[c] * S[0]
      e[p + 4 + c] = M[3 + c] * S[1]
      e[p + 8 + c] = M[6 + c] * S[2]
      e[p + 12 + c] = d[o + c]
    }
    e[p + 3] = e[p + 7] = e[p + 11] = 0
    e[p + 15] = 1
    this.colour(i, o, kind)
  }

  /** `M`: turned about its own axis, or, lying `flat`, about the upright. */
  private turned(o: number, flat: boolean): void {
    const d = this.pool.data
    const ax = flat ? 0 : d[o + F.AX]
    const ay = flat ? 1 : d[o + F.AY]
    const az = flat ? 0 : d[o + F.AZ]
    const s = Math.sin(d[o + F.ANGLE])
    const c = Math.cos(d[o + F.ANGLE])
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
  }

  /** `M`: its long side along the way it flies. */
  private along(o: number): void {
    const d = this.pool.data
    let ux = d[o + F.VX]
    let uy = d[o + F.VY]
    let uz = d[o + F.VZ]
    const speed = Math.sqrt(ux * ux + uy * uy + uz * uz)
    ux /= speed
    uy /= speed
    uz /= speed
    // (any side will do for something as thin: across, or north for one that falls straight down)
    const flat = Math.sqrt(ux * ux + uz * uz)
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
  }

  private colour(i: number, o: number, kind: number): void {
    const d = this.pool.data
    const t = d[o + F.AGE] / d[o + F.LIFE]
    const chance = d[o + F.SEED]
    let r = 1
    let g = 1
    let b = 1
    let cover = 1
    let alpha = 1
    if (kind === SPARK) {
      // white-hot for a moment, then orange (white is lost on a pale robe), then a dull red
      const hot = Math.max(0, 1 - t * 9)
      const warm = Math.max(0, 1 - t)
      r = 0.4 + 4.5 * warm + 2.5 * hot
      g = 0.03 + 1.2 * warm * warm + 4.4 * hot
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

/** a piece's turn, and its three half sides, while it is written */
const M = new Float32Array(9)
const S = new Float32Array(3)

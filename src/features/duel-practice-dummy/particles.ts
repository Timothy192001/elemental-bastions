// The sparks, drops, chips and leaves of a bout: one pool of points in one draw call, made up front. Nothing is allocated
// while it runs, and no light is added.
import * as THREE from 'three'

export interface Grain {
  color: number
  /** metres across, and how much it grows or shrinks a second (m) */
  size: number
  grow: number
  life: number
  /** m/s², + = down */
  fall: number
  drag: number
  /** 0 covers what is behind it like dust, 1 adds light like an ember */
  glow: number
  /** 0 a hard chip, 1 a soft puff */
  soft: number
  alpha: number
}

const MOST = 160
const c = new THREE.Color()
const size = new THREE.Vector2()

export class Particles {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  live = 0
  private readonly pos = new Float32Array(MOST * 3)
  private readonly col = new Float32Array(MOST * 4)
  /** size, softness, glow */
  private readonly look = new Float32Array(MOST * 3)
  private readonly vel = new Float32Array(MOST * 3)
  /** age, life, growth, fall, drag, alpha */
  private readonly own = new Float32Array(MOST * 6)
  private readonly share: number

  /** `share`: how many of what is asked for are made (phones: fewer). */
  constructor(share: number) {
    this.share = share
    const g = new THREE.BufferGeometry()
    for (const [name, array, n] of [['position', this.pos, 3], ['aColor', this.col, 4], ['aLook', this.look, 3]] as const) g.setAttribute(name, new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage))
    g.setDrawRange(0, 0)
    const m = new THREE.ShaderMaterial({
      name: 'practice-dummy-particles',
      uniforms: { uScale: { value: 400 } },
      vertexShader: `
        attribute vec4 aColor; attribute vec3 aLook; uniform float uScale; varying vec4 vColor; varying vec2 vLook;
        void main() {
          vColor = aColor; vLook = aLook.yz;
          vec4 at = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * at;
          gl_PointSize = min(uScale * aLook.x / max(0.2, -at.z), 180.0);
        }`,
      fragmentShader: `
        varying vec4 vColor; varying vec2 vLook;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = vColor.a * (1.0 - smoothstep(mix(0.75, 0.0, vLook.x), 1.0, d));
          if (a < 0.004) discard;
          gl_FragColor = vec4(vColor.rgb, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vLook.y));
        }`,
      transparent: true, depthWrite: false, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    this.points = new THREE.Points(g, m)
    this.points.frustumCulled = false
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      m.uniforms.uScale.value = (renderer.getDrawingBufferSize(size).y * camera.projectionMatrix.elements[5]) / 2
    }
  }

  /** `n` grains from x, y, z, thrown along vx, vy, vz and each up to `spread` m/s off it. */
  burst(n: number, g: Grain, x: number, y: number, z: number, vx: number, vy: number, vz: number, spread: number, room = 0.08): void {
    const many = Math.max(1, Math.round(n * this.share))
    c.set(g.color)
    for (let k = 0; k < many && this.live < MOST; k++) {
      const i = this.live++
      const r = (): number => Math.random() * 2 - 1
      this.pos[i * 3] = x + r() * room
      this.pos[i * 3 + 1] = y + r() * room
      this.pos[i * 3 + 2] = z + r() * room
      this.vel[i * 3] = vx + r() * spread
      this.vel[i * 3 + 1] = vy + r() * spread
      this.vel[i * 3 + 2] = vz + r() * spread
      const shade = 0.8 + Math.random() * 0.3
      this.col[i * 4] = c.r * shade
      this.col[i * 4 + 1] = c.g * shade
      this.col[i * 4 + 2] = c.b * shade
      this.col[i * 4 + 3] = g.alpha
      const s = 0.7 + Math.random() * 0.6
      this.look[i * 3] = g.size * s
      this.look[i * 3 + 1] = g.soft
      this.look[i * 3 + 2] = g.glow
      const o = i * 6
      this.own[o] = 0
      this.own[o + 1] = g.life * (0.7 + Math.random() * 0.6)
      this.own[o + 2] = g.grow
      this.own[o + 3] = g.fall
      this.own[o + 4] = g.drag
      this.own[o + 5] = g.alpha
    }
  }

  update(dt: number): void {
    const { pos, vel, own, col, look } = this
    for (let i = 0; i < this.live; i++) {
      const o = i * 6
      own[o] += dt
      if (own[o] >= own[o + 1]) {
        const last = --this.live
        if (i !== last) {
          pos.copyWithin(i * 3, last * 3, last * 3 + 3)
          vel.copyWithin(i * 3, last * 3, last * 3 + 3)
          look.copyWithin(i * 3, last * 3, last * 3 + 3)
          col.copyWithin(i * 4, last * 4, last * 4 + 4)
          own.copyWithin(o, last * 6, last * 6 + 6)
        }
        i--
        continue
      }
      const keep = Math.exp(-own[o + 4] * dt)
      vel[i * 3] *= keep
      vel[i * 3 + 1] = vel[i * 3 + 1] * keep - own[o + 3] * dt
      vel[i * 3 + 2] *= keep
      for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 3 + k] * dt
      // (it lies where it falls)
      if (pos[i * 3 + 1] < 0.03) {
        pos[i * 3 + 1] = 0.03
        vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0
      }
      look[i * 3] = Math.max(0.004, look[i * 3] + own[o + 2] * dt)
      const u = own[o] / own[o + 1]
      col[i * 4 + 3] = own[o + 5] * Math.min(1, (1 - u) * 2.2)
    }
    const g = this.points.geometry
    this.points.visible = this.live > 0
    g.setDrawRange(0, this.live)
    if (this.live) for (const name of ['position', 'aColor', 'aLook'] as const) g.attributes[name].needsUpdate = true
  }

  dispose(): void {
    this.points.removeFromParent()
    this.points.geometry.dispose()
    this.points.material.dispose()
  }
}

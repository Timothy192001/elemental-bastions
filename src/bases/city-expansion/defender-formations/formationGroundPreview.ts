// What a player sees when an order is given: a light mark at every post, the formation's ground outlined, a ring running out
// from its heart and a banner that drops in over it. Marks go out as their men arrive. Four draw calls, no lights, nothing
// allocated a frame; everything is in one group in the base's own frame.
import * as THREE from 'three'
import { FORMATIONS, type FormationPlan, type FormationZone, type GarrisonFoe, type PostStance } from './formationPresets.ts'

export const PREVIEW = {
  /** most marks (posts, then engines), and most outlined grounds */
  posts: 96,
  engines: 8,
  zones: 6,
  lift: 0.07,
  /** seconds: bright, then faint until the men are there, and gone at the latest */
  bright: 3.2,
  gone: 20,
  faint: 0.35,
  /** the marks run out from the heart at this speed (m/s) */
  spread: 60,
  banner: { life: 3.6, drop: 0.32, height: 3.4, width: 1.5 },
} as const

const GRID = 10
const KIND: Readonly<Record<PostStance, number>> = { shoot: 0, shield: 1, charge: 2, rest: 3 }

// Covers a little and glows a little, so it reads on pale stone by day and does not burn out at night.
const BLEND = {
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
} as const
const OUT = /* glsl */ `
  gl_FragColor = vec4(uColor * a * 0.92, a * 0.86);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`

const MARK_VERT = /* glsl */ `
attribute vec3 aMark; // kind, strength, seconds since it lit
varying vec2 vP; varying vec3 vMark;
void main() {
  float pop = 1.0 + 0.7 * exp(-9.0 * aMark.z) * step(0.0, aMark.z);
  vP = position.xz * 2.0; vMark = aMark;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * pop, 1.0);
}`
const MARK_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uTime;
varying vec2 vP; varying vec3 vMark;
float line(float d, float w) { float e = fwidth(d) + 0.02; return 1.0 - smoothstep(w, w + e, abs(d)); }
float chevron(vec2 p, float at) { return line(p.y - at + abs(p.x) * 0.9, 0.07) * step(abs(p.x), 0.4); }
void main() {
  float r = length(vP), kind = floor(vMark.x + 0.5), a = 0.0;
  if (kind < 0.5) a = line(r - 0.72, 0.045) + chevron(vP, 0.32);
  else if (kind < 1.5) a = line(r - 0.78, 0.1) * step(0.35, vP.y) + 0.55 * line(r - 0.45, 0.04);
  else if (kind < 2.5) a = chevron(vP, 0.72) + chevron(vP, 0.32) * 0.75 + chevron(vP, -0.08) * 0.5;
  else if (kind < 3.5) a = line(r - 0.72, 0.045) + max(line(vP.x, 0.07) * step(abs(vP.y), 0.32), line(vP.y, 0.07) * step(abs(vP.x), 0.32));
  else {
    // an engine to shoot at: a turning broken ring and four ticks that close in
    float turn = atan(vP.y, vP.x) + uTime * 0.7;
    float tick = min(abs(vP.x), abs(vP.y));
    a = line(r - 0.8, 0.045) * step(0.25, abs(sin(turn * 2.0))) + line(tick, 0.035) * step(0.45, r) * step(r, 0.68 + 0.06 * sin(uTime * 4.0));
  }
  a += 0.16 * smoothstep(1.0, 0.2, r);
  a = clamp(a, 0.0, 1.0) * vMark.y * smoothstep(1.0, 0.94, r);
  if (a < 0.004) discard;
  ${OUT}
}`

const ZONE_VERT = /* glsl */ `
attribute vec2 aAt; attribute vec3 aHalf; // metres from its middle; half sizes and corner radius
varying vec2 vAt; varying vec3 vHalf;
void main() { vAt = aAt; vHalf = aHalf; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const ZONE_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uTime, uAlpha, uAge;
varying vec2 vAt; varying vec3 vHalf;
void main() {
  vec2 q = abs(vAt) - vHalf.xy + vHalf.z;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vHalf.z; // under 0 inside
  if (d > 0.0) discard;
  float e = fwidth(d) + 0.02;
  float edge = 1.0 - smoothstep(0.07, 0.07 + e, abs(d + 0.12));
  float dash = smoothstep(0.35, 0.42, abs(fract((vAt.x + vAt.y) * 0.45 - uTime * 0.35) - 0.5) + 0.16);
  float sweep = exp(-abs(length(vAt) - uAge * 26.0) * 0.8) * exp(-uAge * 1.6);
  float a = clamp(edge * mix(0.45, 1.0, dash) + 0.16 * exp(d * 1.6) + 0.04 + sweep * 0.5, 0.0, 1.0) * uAlpha;
  ${OUT}
}`

const RING_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uAlpha;
varying vec2 vUv;
void main() {
  float r = length(vUv * 2.0 - 1.0);
  float a = (smoothstep(0.55, 0.93, r) * (1.0 - smoothstep(0.93, 1.0, r))) * uAlpha;
  if (a < 0.004) discard;
  ${OUT}
}`

const ease = (x: number): number => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3

/** The banner's cloth: the formation's colour, a pale border and its sign, cut to two tails. */
function paintBanner(canvas: HTMLCanvasElement, plan: FormationPlan): void {
  const g = canvas.getContext('2d')
  if (!g) return
  const { width: w, height: h } = canvas
  const { tone, icon } = FORMATIONS[plan.id]
  const c = new THREE.Color(tone)
  const css = (k: number): string => `#${c.clone().multiplyScalar(k).getHexString()}`
  g.clearRect(0, 0, w, h)
  const cloth = (m: number): void => {
    g.beginPath()
    g.moveTo(m, m)
    g.lineTo(w - m, m)
    g.lineTo(w - m, h - m * 2)
    g.lineTo(w / 2, h * 0.84 - m)
    g.lineTo(m, h - m * 2)
    g.closePath()
  }
  const fall = g.createLinearGradient(0, 0, 0, h)
  fall.addColorStop(0, css(0.42))
  fall.addColorStop(1, css(0.16))
  g.fillStyle = fall
  cloth(4)
  g.fill()
  g.strokeStyle = css(1)
  g.lineWidth = 9
  cloth(12)
  g.stroke()
  g.save()
  const k = (w * 0.62) / 24
  g.translate(w / 2 - 12 * k, h * 0.4 - 12 * k)
  g.scale(k, k)
  g.strokeStyle = '#fff8e8'
  g.lineWidth = 2
  g.lineCap = g.lineJoin = 'round'
  for (const d of icon) g.stroke(new Path2D(d))
  g.restore()
}

export interface PreviewOptions {
  /** the drawn ground, where it is not flat */
  ground?: (x: number, z: number) => number
  /** Reduce Motion: nothing pops, drops or runs out; marks and banner fade in and out */
  calm?: boolean
}

export class FormationGroundPreview {
  readonly group = new THREE.Group()
  calm: boolean
  private readonly ground: (x: number, z: number) => number
  private readonly marks: THREE.InstancedMesh
  private readonly mark: THREE.InstancedBufferAttribute
  private readonly zones: THREE.Mesh
  private readonly ring: THREE.Mesh
  private readonly banner = new THREE.Group()
  private readonly cloth: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly canvas: HTMLCanvasElement
  private readonly texture: THREE.CanvasTexture
  private readonly markMat: THREE.ShaderMaterial
  private readonly zoneMat: THREE.ShaderMaterial
  private readonly ringMat: THREE.ShaderMaterial
  private readonly color = { value: new THREE.Color() }
  private readonly clock = { value: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly v = new THREE.Vector3()
  private plan: FormationPlan | null = null
  private age = 0
  /** how strongly each post's mark shines: it fades as its man comes */
  private readonly glow = new Float32Array(PREVIEW.posts)
  private readonly delay = new Float32Array(PREVIEW.posts)
  private count = 0

  constructor(o: PreviewOptions = {}) {
    this.ground = o.ground ?? (() => 0)
    this.calm = o.calm ?? false
    this.group.name = 'formation-preview'
    this.group.visible = false
    const add = (mesh: THREE.Mesh, order: number, parent: THREE.Object3D = this.group): void => {
      mesh.frustumCulled = false
      mesh.renderOrder = order
      parent.add(mesh)
    }
    const shared = { uColor: this.color, uTime: this.clock }

    this.markMat = new THREE.ShaderMaterial({ ...BLEND, uniforms: shared, vertexShader: MARK_VERT, fragmentShader: MARK_FRAG })
    const most = PREVIEW.posts + PREVIEW.engines
    // (flat, facing +z at yaw 0: its x and z are the mark's own)
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.mark = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage)
    flat.setAttribute('aMark', this.mark)
    this.marks = new THREE.InstancedMesh(flat, this.markMat, most)
    this.marks.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.marks.count = 0
    add(this.marks, 5)

    this.zoneMat = new THREE.ShaderMaterial({ ...BLEND, uniforms: { ...shared, uAlpha: { value: 0 }, uAge: { value: 0 } }, vertexShader: ZONE_VERT, fragmentShader: ZONE_FRAG })
    const zone = new THREE.BufferGeometry()
    const corners = PREVIEW.zones * (GRID + 1) ** 2
    for (const [name, n] of [['position', 3], ['aAt', 2], ['aHalf', 3]] as const) zone.setAttribute(name, new THREE.BufferAttribute(new Float32Array(corners * n), n))
    const index: number[] = []
    for (let k = 0; k < PREVIEW.zones; k++)
      for (let j = 0; j < GRID; j++)
        for (let i = 0; i < GRID; i++) {
          const a = k * (GRID + 1) ** 2 + j * (GRID + 1) + i
          index.push(a, a + GRID + 1, a + 1, a + 1, a + GRID + 1, a + GRID + 2)
        }
    zone.setIndex(index)
    zone.setDrawRange(0, 0)
    this.zones = new THREE.Mesh(zone, this.zoneMat)
    add(this.zones, 4)

    this.ringMat = new THREE.ShaderMaterial({ ...BLEND, uniforms: { uColor: this.color, uAlpha: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: RING_FRAG })
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.ringMat)
    add(this.ring, 6)

    this.canvas = document.createElement('canvas')
    this.canvas.width = 192
    this.canvas.height = 256
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    const B = PREVIEW.banner
    const tall = (B.width * 256) / 192
    // seen through walls: it says where, also from the far side of the gatehouse
    this.cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(B.width, tall, 6, 8).translate(0, -tall / 2, 0),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    )
    add(this.cloth, 20, this.banner)
    this.group.add(this.banner)
  }

  /** A new order. `again`: the same one with its gaps closed; the marks move quietly, no ring, no banner. */
  show(plan: FormationPlan, again = false): void {
    this.plan = plan
    this.age = again ? Math.max(this.age, PREVIEW.bright) : 0
    this.color.value.set(FORMATIONS[plan.id].tone)
    this.count = Math.min(plan.posts.length, PREVIEW.posts)
    for (let i = 0; i < this.count; i++) {
      const p = plan.posts[i]
      this.glow[i] = 1
      this.delay[i] = this.calm ? 0 : Math.hypot(p.x - plan.anchor.x, p.z - plan.anchor.z) / PREVIEW.spread
      this.place(i, p.x, p.y, p.z, p.yaw, p.stance === 'shield' ? 0.86 : 1.2)
    }
    this.layZones(plan.zones)
    if (!again) {
      paintBanner(this.canvas, plan)
      this.texture.needsUpdate = true
    }
    this.group.visible = true
  }

  hide(): void {
    this.plan = null
    this.group.visible = false
  }

  private place(i: number, x: number, y: number, z: number, yaw: number, size: number): void {
    this.m.makeRotationY(yaw).scale(this.v.setScalar(size)).setPosition(x, y + PREVIEW.lift, z)
    this.marks.setMatrixAt(i, this.m)
  }

  private layZones(zones: readonly FormationZone[]): void {
    const g = this.zones.geometry
    const at = g.getAttribute('position') as THREE.BufferAttribute
    const own = g.getAttribute('aAt') as THREE.BufferAttribute
    const half = g.getAttribute('aHalf') as THREE.BufferAttribute
    const n = Math.min(zones.length, PREVIEW.zones)
    let k = 0
    for (const o of zones.slice(0, n)) {
      const c = Math.cos(o.yaw)
      const s = Math.sin(o.yaw)
      const round = o.shape === 'disc' ? o.halfX : Math.min(0.8, o.halfX, o.halfZ)
      for (let j = 0; j <= GRID; j++)
        for (let i = 0; i <= GRID; i++, k++) {
          const a = ((i / GRID) * 2 - 1) * o.halfX
          const b = ((j / GRID) * 2 - 1) * o.halfZ
          const x = o.x + a * c + b * s
          const z = o.z - a * s + b * c
          // (the wall walk is level; the field and the yard follow the ground)
          at.setXYZ(k, x, (o.group === 'wall' ? o.y : this.ground(x, z)) + PREVIEW.lift * 0.6, z)
          own.setXY(k, a, b)
          half.setXYZ(k, o.halfX, o.halfZ, round)
        }
    }
    at.needsUpdate = own.needsUpdate = half.needsUpdate = true
    g.setDrawRange(0, n * GRID * GRID * 6)
  }

  /** Once a frame. `arrived`: the soldiers who stand at their posts (`GarrisonOrderBridge.arrived`); `foes`: for the marks on engines. */
  update(dt: number, camera: THREE.Camera, arrived: ReadonlySet<number>, foes: readonly GarrisonFoe[] = []): void {
    const plan = this.plan
    if (!plan) return
    const P = PREVIEW
    this.age += dt
    this.clock.value += this.calm ? 0 : dt
    const t = this.age
    const base = (t < P.bright ? 1 : P.faint + (1 - P.faint) * Math.exp(-(t - P.bright) * 2.5)) * Math.min(1, Math.max(0, (P.gone - t) / 1.5))
    let left = 0
    for (let i = 0; i < this.count; i++) {
      const lit = t - this.delay[i]
      // a man who stands there already is still shown where: the marks wait for the bright part to pass
      const want = t > 1 && arrived.has(plan.posts[i].soldier) ? 0 : 1
      this.glow[i] += (want - this.glow[i]) * (1 - Math.exp(-5 * dt))
      const a = base * this.glow[i] * Math.min(1, Math.max(0, lit / 0.12))
      left = Math.max(left, a)
      this.mark.setXYZ(i, KIND[plan.posts[i].stance], a, this.calm ? 9 : Math.max(0, lit))
    }
    let n = this.count
    if (plan.enginesFirst) {
      for (const f of foes) {
        if (!f.engine && !f.breacher) continue
        if (n >= this.count + P.engines) break
        this.place(n, f.x, f.y ?? this.ground(f.x, f.z), f.z, 0, 6)
        this.mark.setXYZ(n++, 4, 0.85 * Math.min(1, t / 0.3), 9)
      }
    }
    this.marks.count = n
    this.marks.instanceMatrix.needsUpdate = this.mark.needsUpdate = true

    // the rally's ground stays for as long as it heals
    const stay = plan.heal ? 0.4 : 0
    const zone = Math.max(stay, Math.min(base, t < P.bright ? 1 : left)) * Math.min(1, t / 0.15)
    this.zones.visible = zone > 0.01
    this.zoneMat.uniforms.uAlpha.value = zone * 0.8
    this.zoneMat.uniforms.uAge.value = this.calm ? 9 : t

    const run = t / 0.9
    this.ring.visible = !this.calm && run < 1
    if (this.ring.visible) {
      this.ring.position.set(plan.anchor.x, plan.anchor.y + P.lift * 1.5, plan.anchor.z)
      this.ring.scale.setScalar(1 + ease(run) * 8)
      this.ringMat.uniforms.uAlpha.value = (1 - run) ** 1.5
    }
    this.stepBanner(t, camera, plan)
    if (n === this.count && !this.zones.visible && !this.banner.visible && left < 0.01) this.group.visible = false
    else this.group.visible = true
  }

  private stepBanner(t: number, camera: THREE.Camera, plan: FormationPlan): void {
    const B = PREVIEW.banner
    this.banner.visible = t < B.life
    if (!this.banner.visible) return
    const { anchor } = plan
    // a bit larger from far off, so it is read from the other end of the wall
    const eye = this.group.worldToLocal(this.v.setFromMatrixPosition(camera.matrixWorld))
    const dx = eye.x - anchor.x
    const dz = eye.z - anchor.z
    const size = Math.min(3, Math.max(1, Math.hypot(dx, eye.y - anchor.y, dz) / 16))
    const drop = this.calm ? 1 : ease(t / B.drop)
    const bob = this.calm ? 0 : Math.sin(t * 2.4) * 0.07 + Math.exp(-6 * t) * Math.sin(t * 22) * 0.25
    this.banner.position.set(anchor.x, anchor.y + B.height + size + (1 - drop) * 3.5 + bob, anchor.z)
    this.banner.rotation.set(0, Math.atan2(dx, dz), this.calm ? 0 : Math.sin(t * 3.1) * 0.05 * (1 + 3 * Math.exp(-3 * t)))
    this.banner.scale.setScalar(size)
    this.cloth.material.opacity = Math.min(1, t / 0.12, (B.life - t) / 0.5)
  }

  /** Compiles its shaders ahead of a match, so the first order does not stall a phone. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const all = [this.group, this.zones, this.ring, this.banner]
    const was = all.map((o) => o.visible)
    for (const o of all) o.visible = true
    const done = renderer.compileAsync(this.group, camera, scene)
    all.forEach((o, i) => (o.visible = was[i]))
    await done
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.marks, this.zones, this.ring, this.cloth]) m.geometry.dispose()
    for (const m of [this.markMat, this.zoneMat, this.ringMat, this.cloth.material]) m.dispose()
    this.marks.dispose()
    this.texture.dispose()
  }
}

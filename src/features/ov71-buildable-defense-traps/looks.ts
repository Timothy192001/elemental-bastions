// The traps as they are seen: at most five draw calls, whatever lies out there. One is every mark on the ground, drawn to be
// read at noon: a dark plate and a dark line round a bright one, and each kind has a shape of its own (round, six-sided,
// square) besides its colour. One each are the three solid bodies, one the splinters. No light is made, nothing is allocated in
// a frame, and what has not changed is not sent to the card again. Fire, frost and dust are cards of the fight's own pool.
import * as THREE from 'three'
import type { Plumes } from '../../game/plume-visuals.ts'
import { store, store4 } from '../buildable-defense-traps/uploads.ts'
import { KINDS, RULES, lies, type Trap, type TrapField, type TrapKind } from './rules.ts'
import { solidOf, splinter } from './shapes.ts'

const TAU = Math.PI * 2
export const TONES: Readonly<Record<TrapKind, number>> = { 'ember-mine': 0xff5a14, 'frost-snare': 0x2cc0ff, 'stone-spikes': 0xffb31f }
const TRAPS_AT_MOST = KINDS.length * RULES.each
/** half a mark's side (m): the widest reach, and its line */
const HALF = 2.95
const SPLINTERS = 72
/** how far a body is out of the ground: laid, waiting, gone off, cooling */
const UP: Readonly<Record<TrapKind, { wait: number; open: number; cool: number }>> = {
  'ember-mine': { wait: 1, open: 0.12, cool: 0.4 },
  'frost-snare': { wait: 0.34, open: 1, cool: 0.14 },
  'stone-spikes': { wait: 0.2, open: 1, cool: 0.09 },
}
const kindAt = (kind: TrapKind): number => KINDS.indexOf(kind)
/** What the shader calls the phases; 0 and 1 are a trap in the hand, that may lie here or not. */
const LOOK = { free: 0, arming: 2, armed: 3, fuse: 4, active: 5, cooling: 6 } as const

const markMaterial = (time: { value: number }): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  name: 'ov71-trap-mark',
  uniforms: { uTime: time },
  vertexShader: /* glsl */ `
    attribute vec4 aLook; // kind, phase, how far through it, reach
    attribute vec3 aTone;
    varying vec4 vLook;
    varying vec3 vTone;
    varying vec2 vAt;
    void main() {
      vLook = aLook;
      vTone = aTone;
      vAt = position.xz;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    varying vec4 vLook;
    varying vec3 vTone;
    varying vec2 vAt;
    const float PAD = 1.14;
    float sides(vec2 p, float n) {
      float s = ${TAU.toFixed(5)} / n, a = atan(p.y, p.x);
      return cos(floor(0.5 + a / s) * s - a) * length(p);
    }
    void over(inout vec4 c, vec3 rgb, float a) {
      a = clamp(a, 0.0, 1.0);
      float o = a + c.a * (1.0 - a);
      c.rgb = o > 0.0 ? (rgb * a + c.rgb * c.a * (1.0 - a)) / o : rgb;
      c.a = o;
    }
    void main() {
      float kind = vLook.x, phase = vLook.y, k = vLook.z, reach = vLook.w;
      float r = length(vAt);
      float px = max(fwidth(r), 0.002);
      float ang = atan(vAt.x, vAt.y);
      float turn = fract(ang / ${TAU.toFixed(5)} + 1.0);
      // the pad's outline is the kind's own
      float n = kind < 0.5 ? 0.0 : kind < 1.5 ? 6.0 : 4.0;
      float d = n < 1.0 ? r : sides(vAt, n);
      float edge = PAD * (n < 1.0 ? 1.0 : n < 5.0 ? 0.86 : 0.96);
      bool no = phase > 0.5 && phase < 1.5, held = phase < 1.5, cooling = phase > 5.5;
      vec3 tone = no ? vec3(1.0, 0.05, 0.03) : vTone;
      const vec3 dark = vec3(0.012, 0.011, 0.014);
      float beat = 0.5 + 0.5 * sin(uTime * (held ? 6.0 : 2.4));
      vec4 c = vec4(0.0);

      // the plate
      over(c, dark, 0.66 * smoothstep(edge + px, edge - px, d));

      // its sign, in the ring round the body
      float m = n < 1.0 ? 8.0 : n;
      float s = ${TAU.toFixed(5)} / m, a = atan(vAt.y, vAt.x);
      float local = a - floor(0.5 + a / s) * s;
      float across = abs(sin(local)) * r, along = cos(local) * r;
      float sign1;
      if (kind < 0.5) sign1 = smoothstep(0.055 + px, 0.055 - px, across) * step(0.7, r) * step(r, 0.98);
      else if (kind < 1.5) sign1 = max(smoothstep(0.045 + px, 0.045 - px, across), smoothstep(0.045 + px, 0.045 - px, abs(across - (along - 0.72) * 0.8))) * step(0.55, r) * step(along, 0.98);
      else sign1 = smoothstep(px, -px, across - (along - 0.62) * 0.8) * step(along, 0.88);
      if (no) sign1 = max(smoothstep(0.1 + px, 0.1 - px, abs(vAt.x - vAt.y) * 0.707), smoothstep(0.1 + px, 0.1 - px, abs(vAt.x + vAt.y) * 0.707)) * step(r, 0.95);
      over(c, cooling ? vec3(0.34) : tone, sign1 * (phase > 1.5 && phase < 2.5 ? 0.35 + 0.65 * k : 1.0));

      // the ground it will strike: runs out from the middle while the fuse burns, then goes out
      if (phase > 3.5 && phase < 5.5) {
        bool lit = phase < 4.5;
        float far = lit ? reach * (0.35 + 0.65 * k) : reach;
        float stripe = step(0.5, fract((vAt.x + vAt.y) * 1.1 - uTime * 2.5));
        float gone = lit ? 1.0 : 1.0 - smoothstep(0.0, 0.8, k);
        over(c, tone * (0.75 + 0.5 * stripe), smoothstep(far + px, far - px, r) * (0.42 + 0.22 * stripe) * gone);
        over(c, dark, smoothstep(0.16 + px, 0.16 - px, abs(r - reach + 0.1)) * 0.85 * gone);
        over(c, lit ? vec3(1.6) : tone, smoothstep(0.075 + px, 0.075 - px, abs(r - reach + 0.1)) * gone);
      } else if (held) {
        // what it would reach, dashed
        float dash = step(0.45, fract(turn * 24.0 + uTime * 0.35));
        over(c, dark, smoothstep(0.1 + px, 0.1 - px, abs(r - reach + 0.1)) * dash * 0.7);
        over(c, tone, smoothstep(0.05 + px, 0.05 - px, abs(r - reach + 0.1)) * dash);
      }

      // the line round it, dark on both sides: drawn round as it arms and as it cools
      over(c, dark, smoothstep(0.17 + px, 0.17 - px, abs(d - edge)) * 0.92);
      float line = smoothstep(0.08 + px, 0.08 - px, abs(d - edge));
      if (phase > 1.5 && phase < 2.5 || cooling) {
        over(c, vec3(0.2), line);
        line *= step(turn, k);
      }
      over(c, tone * (cooling ? 0.8 : 1.0 + 0.35 * beat), line);
      if (c.a < 0.01) discard;
      gl_FragColor = c;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
})

/** One frame's own renderer, scene and camera: the city hands its own to nobody. */
interface View {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  target: THREE.WebGLRenderTarget | null
}

export interface LooksOptions {
  ground(x: number, z: number): number
  /** m a mark lies over that ground: a paved road is higher than its ground */
  lift: number
  cards: Plumes | null
  shadows: boolean
}

/** How one trap lies: where, and which way the ground leans under it. */
interface Bed {
  x: number
  z: number
  y: number
  readonly mark: THREE.Matrix4
}

// (chance for looks only, the same each time)
let seed = 71
const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
const off = (k: number): number => (rnd() - 0.5) * 2 * k

export class TrapLooks {
  readonly group = new THREE.Group()
  /** the camera the fight is seen through, once a frame has been drawn */
  camera: THREE.PerspectiveCamera | null = null
  canvas: HTMLCanvasElement | null = null
  private readonly o: LooksOptions
  private readonly time = { value: 0 }
  private readonly stuff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05, name: 'ov71-trap-solid' })
  private readonly mark: THREE.InstancedMesh
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array((TRAPS_AT_MOST + 1) * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly tone = new THREE.InstancedBufferAttribute(new Float32Array((TRAPS_AT_MOST + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage)
  private readonly solids: readonly THREE.InstancedMesh[]
  private readonly chips: THREE.InstancedMesh
  private readonly beds: readonly Bed[]
  private readonly up = new Float32Array(TRAPS_AT_MOST)
  private readonly tones: readonly THREE.Color[]
  // splinters: place, speed, turn, size, seconds left, ground
  private readonly bits = new Float32Array(SPLINTERS * 10)
  private flying = 0
  private nextBit = 0
  private readonly counts = new Int32Array(KINDS.length)
  private view: View | null = null
  private untie: (() => void) | null = null
  private state: 'waiting' | 'compiling' | 'shown' = 'waiting'
  private gone = false
  private readonly held: { kind: TrapKind; ok: boolean; reach: number; bed: Bed } = { kind: 'ember-mine', ok: false, reach: 0, bed: { x: NaN, z: NaN, y: 0, mark: new THREE.Matrix4() } }
  private holding = false
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly nx = new THREE.Vector3()
  private readonly ny = new THREE.Vector3()
  private readonly nz = new THREE.Vector3()

  constructor(parent: THREE.Object3D, o: LooksOptions) {
    this.o = o
    const { group } = this
    group.name = 'ov71-traps'
    group.userData.info = () => this.info()
    group.visible = false
    this.beds = Array.from({ length: TRAPS_AT_MOST }, (): Bed => ({ x: NaN, z: NaN, y: 0, mark: new THREE.Matrix4() }))
    this.tones = KINDS.map((k) => new THREE.Color(TONES[k]))
    const flat = new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-TAU / 4)
    flat.setAttribute('aLook', this.look)
    flat.setAttribute('aTone', this.tone)
    const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(g, m, n)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.count = 0
      group.add(mesh)
      return mesh
    }
    const tinted = (mesh: THREE.InstancedMesh, n: number): THREE.InstancedMesh => {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage)
      return mesh
    }
    this.mark = many(flat, markMaterial(this.time), TRAPS_AT_MOST + 1)
    this.solids = KINDS.map((k) => {
      const mesh = tinted(many(solidOf(k), this.stuff, RULES.each + 1), RULES.each + 1)
      mesh.castShadow = mesh.receiveShadow = o.shadows
      return mesh
    })
    this.chips = tinted(many(splinter(), this.stuff, SPLINTERS), SPLINTERS)
    this.chips.receiveShadow = o.shadows
    parent.add(group)
    this.findView(parent)
  }

  /** The renderer and its target are read off one drawn frame, and the scene's hook is given back at once. */
  private findView(from: THREE.Object3D): void {
    let top = from
    while (top.parent) top = top.parent
    const scene = (top as THREE.Scene).isScene ? (top as THREE.Scene) : null
    if (!scene) return
    const before = scene.onBeforeRender
    const seen = ((...args: [THREE.WebGLRenderer, THREE.Scene, THREE.Camera, THREE.WebGLRenderTarget | null]): void => {
      ;(before as (...a: unknown[]) => void).apply(scene, args)
      const camera = args[2] as THREE.PerspectiveCamera
      if (!camera.isPerspectiveCamera) return
      if (!this.gone && !this.camera) {
        this.camera = camera
        this.canvas = args[0].domElement
        this.view = { renderer: args[0], scene, camera, target: args[3] }
      }
      this.untie?.()
    }) as unknown as THREE.Scene['onBeforeRender']
    scene.onBeforeRender = seen
    this.untie = () => {
      // (somebody's laid over it since stays, and goes on through it)
      if (scene.onBeforeRender === seen) scene.onBeforeRender = before
      this.untie = null
    }
  }

  get shown(): boolean {
    return this.state === 'shown'
  }

  /** Asked for once, in the colours of the target that is drawn to, and then only looked after: nothing waits for it. */
  private compile(): void {
    const { view } = this
    if (!view) return
    const { renderer } = view
    if (this.state === 'waiting') {
      this.state = 'compiling'
      const was = renderer.getRenderTarget()
      this.group.visible = true
      try {
        renderer.setRenderTarget(view.target)
        renderer.compile(this.group, view.camera, view.scene)
      } catch (e) {
        console.warn('ov71-buildable-defense-traps: compiled when first drawn.', e)
        this.state = 'shown'
      } finally {
        renderer.setRenderTarget(was)
        this.group.visible = this.state === 'shown'
      }
      if (this.state === 'shown') return
    }
    for (const m of [this.stuff, this.mark.material as THREE.Material]) {
      const { currentProgram } = renderer.properties.get(m) as { currentProgram?: { isReady?(): boolean } }
      if (!(currentProgram?.isReady?.() ?? true)) return
    }
    this.state = 'shown'
    this.group.visible = true
    this.view = null
  }

  /** Lies flat on the ground's own slope, high enough that no hump comes through. */
  private settle(bed: Bed, x: number, z: number): void {
    if (bed.x === x && bed.z === z) return
    const { ground, lift } = this.o
    const h = ground(x, z)
    const w = RULES.pad
    const a = ground(x - w, z - w)
    const b = ground(x + w, z - w)
    const c = ground(x - w, z + w)
    const d = ground(x + w, z + w)
    const sx = (b + d - a - c) / (4 * w)
    const sz = (c + d - a - b) / (4 * w)
    // (the corners lie as far over their plane as under it: what stands out most, there or in the middle)
    const mean = (a + b + c + d) / 4
    const up = Math.max(0, mean - h + Math.abs(a + d - b - c) / 4)
    bed.x = x
    bed.z = z
    bed.y = h
    this.nx.set(1, sx, 0).normalize()
    this.nz.set(0, sz, 1).normalize()
    this.ny.crossVectors(this.nz, this.nx).normalize()
    this.nz.crossVectors(this.nx, this.ny)
    bed.mark.makeBasis(this.nx, this.ny, this.nz).setPosition(x, h + up + lift, z)
  }

  /** The trap in the defender's hand; null: there is none. Gives back how high the ground is there. */
  hold(kind: TrapKind | null, x = 0, z = 0, ok = false, reach = 0): number {
    if (this.holding !== (kind !== null)) {
      this.holding = kind !== null
      // (from the wall, the masonry stands between the eye and the road: they are seen through it while one is laid)
      ;(this.mark.material as THREE.Material).depthTest = !this.holding
      this.mark.renderOrder = this.holding ? 3 : 0
    }
    if (!kind) return 0
    this.held.kind = kind
    this.held.ok = ok
    this.held.reach = reach
    this.settle(this.held.bed, x, z)
    return this.held.bed.y
  }

  /** Once a frame; `dt`: seconds the fight went on. */
  update(field: TrapField, dt: number, real = dt): void {
    if (this.gone) return
    if (this.state !== 'shown') this.compile()
    this.time.value = (this.time.value + real) % 600
    let marks = 0
    this.counts.fill(0)
    for (let i = 0; i < field.traps.length; i++) {
      const t = field.traps[i]
      if (!lies(t)) {
        this.up[i] = 0
        continue
      }
      const bed = this.beds[i]
      if (bed.x !== t.x || bed.z !== t.z) {
        this.settle(bed, t.x, t.z)
        this.up[i] = 0
      }
      const kind = kindAt(t.kind)
      const k = field.share(t)
      this.sign(marks++, bed, kind, LOOK[t.phase], k, field.reach(t))
      this.body(i, t, kind, bed, k, dt)
    }
    if (this.holding) {
      const { kind, ok, reach, bed } = this.held
      const n = kindAt(kind)
      this.sign(marks++, bed, n, ok ? 0 : 1, 1, reach)
      if (ok) this.stand(n, bed, kind === 'ember-mine' ? 1 : 0.55, 1)
    }
    this.mark.count = marks
    for (let i = 0; i < this.solids.length; i++) this.solids[i].count = this.counts[i]
    this.fly(dt)
  }

  private sign(i: number, bed: Bed, kind: number, phase: number, k: number, reach: number): void {
    const c = this.tones[kind]
    store(this.mark.instanceMatrix, i, bed.mark.elements)
    store4(this.look, i, kind, phase, k, reach)
    store4(this.tone, i, c.r, c.g, c.b)
  }

  private body(i: number, t: Trap, kind: number, bed: Bed, k: number, dt: number): void {
    const u = UP[t.kind]
    const to = t.phase === 'arming' ? u.wait * k : t.phase === 'fuse' ? u.wait * (1 + (t.kind === 'ember-mine' ? 0.22 * k : 0.5 * k)) : t.phase === 'active' ? (k > 0.8 ? u.cool : u.open) : t.phase === 'cooling' ? u.cool : u.wait
    // (out in a tenth of a second, back in half of one)
    const now = this.up[i]
    this.up[i] = now < to ? Math.min(to, now + dt * 9) : Math.max(to, now - dt * 2.4)
    this.stand(kind, bed, this.up[i], t.phase === 'cooling' ? 0.42 : 1)
  }

  private stand(kind: number, bed: Bed, up: number, bright: number): void {
    const mesh = this.solids[kind]
    const i = this.counts[kind]++
    // (closed, the jaws stand in; everything else only rises)
    const wide = KINDS[kind] === 'frost-snare' ? 1.1 - 0.22 * up : 1
    this.m.makeScale(wide, Math.max(0.02, up), wide).setPosition(bed.x, bed.y + this.o.lift * 0.6, bed.z)
    store(mesh.instanceMatrix, i, this.m.elements)
    store4(mesh.instanceColor as THREE.InstancedBufferAttribute, i, bright, bright, bright)
  }

  // ---- what a blast throws up ----

  private throw(n: number, bed: Bed, from: number, speed: number, rise: number, size: number, r: number, g: number, b: number): void {
    const { bits } = this
    for (let j = 0; j < n; j++) {
      const i = this.nextBit
      this.nextBit = (i + 1) % SPLINTERS
      const a = rnd() * TAU
      const at = i * 10
      bits[at] = bed.x + Math.cos(a) * from * rnd()
      bits[at + 1] = bed.y + 0.25
      bits[at + 2] = bed.z + Math.sin(a) * from * rnd()
      bits[at + 3] = Math.cos(a) * speed * (0.4 + rnd())
      bits[at + 4] = rise * (0.5 + rnd() * 0.7)
      bits[at + 5] = Math.sin(a) * speed * (0.4 + rnd())
      bits[at + 6] = off(12)
      bits[at + 7] = size * (0.6 + rnd() * 0.8)
      bits[at + 8] = 0.75 + rnd() * 0.6
      bits[at + 9] = bed.y + 0.06
      const k = 0.75 + rnd() * 0.5
      store4(this.chips.instanceColor as THREE.InstancedBufferAttribute, i, r * k, g * k, b * k)
    }
    this.flying = SPLINTERS
  }

  private fly(dt: number): void {
    if (!this.flying) {
      this.chips.count = 0
      return
    }
    const { bits } = this
    let alive = 0
    for (let i = 0; i < SPLINTERS; i++) {
      const at = i * 10
      const left = (bits[at + 8] = Math.max(0, bits[at + 8] - dt))
      if (left > 0) {
        alive++
        bits[at + 4] -= 14 * dt
        for (let k = 0; k < 3; k++) bits[at + k] += bits[at + 3 + k] * dt
        if (bits[at + 1] < bits[at + 9] && bits[at + 4] < 0) {
          bits[at + 1] = bits[at + 9]
          bits[at + 4] *= -0.35
          bits[at + 3] *= 0.5
          bits[at + 5] *= 0.5
          bits[at + 6] *= 0.4
        }
      }
      const size = bits[at + 7] * Math.min(1, left * 4)
      this.e.set(left * bits[at + 6], i, left * bits[at + 6] * 0.7)
      this.m.compose(this.p.set(bits[at], bits[at + 1], bits[at + 2]), this.q.setFromEuler(this.e), this.s.setScalar(size))
      store(this.chips.instanceMatrix, i, this.m.elements)
    }
    this.flying = alive
    this.chips.count = alive ? SPLINTERS : 0
  }

  laid(t: Trap): void {
    const bed = this.beds[t.slot]
    this.settle(bed, t.x, t.z)
    this.up[t.slot] = 0
    const { cards } = this.o
    if (!cards || !this.shown) return
    for (let i = cards.count(9); i > 0; i--) cards.smoke(t.x + off(1), bed.y + 0.2, t.z + off(1), off(1.2), 0.6, off(1.2), 0.7, 0.7, bed.y, 0x9a8767, 0.45, 0)
  }

  fired(t: Trap): void {
    const bed = this.beds[t.slot]
    const { x, z, y } = bed
    if (t.kind === 'ember-mine') this.throw(18, bed, 0.5, 5, 7, 0.24, 0.3, 0.2, 0.14)
    else if (t.kind === 'frost-snare') this.throw(16, bed, 0.9, 3.2, 5.5, 0.26, 0.7, 0.93, 1.2)
    else this.throw(18, bed, 0.8, 3, 6.5, 0.28, 0.62, 0.52, 0.38)
    const { cards } = this.o
    if (!cards || !this.shown) return
    if (t.kind === 'ember-mine') {
      cards.fireball(x, y + 0.7, z, y, 1.15, false)
      for (let i = cards.count(10); i > 0; i--) cards.flame(x + off(1.4), y + 0.2, z + off(1.4), off(3), 2.5 + rnd() * 2, off(3), 0.45 + rnd() * 0.35, 0.8 + rnd() * 0.5, y)
      for (let i = cards.count(8); i > 0; i--) cards.smoke(x + off(1.2), y + 0.8, z + off(1.2), off(1.4), 2 + rnd() * 1.4, off(1.4), 1.3, 1.2, y, 0x3a322d, 0.5, 0.6)
    } else if (t.kind === 'frost-snare') {
      cards.glow(x, y + 0.7, z, 0.35, 3.8, 0x9fe2ff, 0.7)
      for (let i = cards.count(14); i > 0; i--) cards.smoke(x + off(1.5), y + 0.25, z + off(1.5), off(2.4), 0.7 + rnd(), off(2.4), 1, 0.85, y, 0xe6f6ff, 0.55, 0)
      for (let i = cards.count(8); i > 0; i--) cards.wisp(x + off(1.2), y + 0.3, z + off(1.2), off(1.2), 5 + rnd() * 3, off(1.2), 0.4, 0.12, 0, 6, 0xd4f3ff, 0.9)
    } else {
      cards.glow(x, y + 0.5, z, 0.2, 3, 0xffc65a, 0.55)
      for (let i = cards.count(16); i > 0; i--) cards.smoke(x + off(1.1), y + 0.2, z + off(1.1), off(1.7), 1.4 + rnd() * 2.2, off(1.7), 1 + rnd() * 0.5, 1, y, 0x94805f, 0.6, -0.8)
    }
  }

  /** Somebody was struck: seen on them, not only on the ground. */
  struck(t: Trap, x: number, z: number): void {
    const bed = this.beds[t.slot]
    const { cards } = this.o
    if (!cards || !this.shown) return
    const y = bed.y + 1
    cards.glow(x, y, z, 0.18, 1.7, TONES[t.kind], 0.8)
    if (t.kind === 'ember-mine') for (let i = cards.count(3); i > 0; i--) cards.flame(x + off(0.3), y - 0.5, z + off(0.3), 0, 1.6, 0, 0.5, 0.7, bed.y)
    else for (let i = cards.count(3); i > 0; i--) cards.wisp(x, y, z, off(3), 2 + rnd() * 2, off(3), 0.3, 0.1, 0, 5, t.kind === 'frost-snare' ? 0xd4f3ff : 0xe9d6ac, 0.9)
  }

  info(): Record<string, unknown> {
    return { shown: this.shown, marks: this.mark.count, bodies: this.solids.map((m) => m.count), splinters: this.flying }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.untie?.()
    this.view = null
    this.camera = null
    this.canvas = null
    this.group.removeFromParent()
    for (const m of [this.mark, this.chips, ...this.solids]) {
      m.geometry.dispose()
      m.dispose()
    }
    ;(this.mark.material as THREE.Material).dispose()
    this.stuff.dispose()
  }
}

// The gate traps as they are seen: only what is on the road is drawn, two calls a trap, one for all the marks on the
// ground and one for the shafts of light that show, through the masonry, where one was laid or has gone off. No light, nothing allocated in a frame. Frost, dust, fire and wind are cards of the raid's own pool. Shown once
// their shaders are there, so nothing stalls on a phone.
import * as THREE from 'three'
import { FACTION_COLORS } from '../../bases/core/index.ts'
import { noiseUniform } from '../../game/element-glsl.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { GROUND, KINDS, RISE, SINK, TRAPS, onRoad, type GateTrap, type GateTraps, type TrapEvent, type TrapKind } from './rules.ts'
import { baseOf, moverOf } from './shapes.ts'

const TAU = Math.PI * 2
/** The mark reaches this far past a trap's own ground (m), */
const RIM = 0.7
/** and lies over the road's paving, which is up to a hand high out there. */
const MARK = 0.16
const { hx, hz } = GROUND
const glf = (n: number): string => n.toFixed(3)

const markMaterial = (time: { value: number }): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  name: 'gate-defense-traps-mark',
  uniforms: { uTime: time, uNoise: noiseUniform() },
  vertexShader: /* glsl */ `
    attribute vec4 aLook; // which trap, how far up, how far on, stepped on
    attribute vec3 aTone;
    varying vec4 vLook;
    varying vec3 vTone;
    varying vec2 vAt;
    varying vec2 vWorld;
    void main() {
      vLook = aLook;
      vTone = aTone;
      vAt = position.xz;
      vec4 w = instanceMatrix * vec4(position, 1.0);
      vWorld = w.xz;
      gl_Position = projectionMatrix * modelViewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform sampler2D uNoise;
    varying vec4 vLook;
    varying vec3 vTone;
    varying vec2 vAt;
    varying vec2 vWorld;
    void main() {
      const vec2 halfs = vec2(${glf(hx)}, ${glf(hz)});
      float up = vLook.y, on = vLook.z, warn = vLook.w;
      vec2 q = abs(vAt) - halfs + 0.4;
      float box = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.4;
      vec2 u = vAt / halfs;
      float r = length(u);
      float in1 = smoothstep(0.08, -0.15, box);
      float n = texture2D(uNoise, vWorld * 0.19).r, f = texture2D(uNoise, vWorld * 0.53).g;
      vec4 c;
      if (vLook.x < 0.5) {
        // rime, that runs out over the edge as the jaws shut
        float rime = max(in1 * 0.6 * smoothstep(0.3, 0.7, f + 0.2), on * smoothstep(0.65, 0.2, box + (n - 0.5) * 0.6));
        c = vec4(mix(vec3(0.4, 0.66, 0.82), vec3(0.94, 0.98, 1.0), f), rime);
      } else if (vLook.x < 1.5) {
        // broken ground, light in the cracks
        float crack = 1.0 - smoothstep(0.0, 0.07, abs(n - 0.5));
        c = vec4(mix(vec3(0.11, 0.08, 0.05), vec3(0.26, 0.19, 0.12), f) + vec3(1.0, 0.6, 0.18) * crack * (0.2 + on), in1 * 0.92);
      } else if (vLook.x < 2.5) {
        // oil soaked into the road; the heat goes through it
        float d = texture2D(uNoise, vWorld * 0.27 + vec2(0.0, uTime * 0.05)).r;
        float seam = 1.0 - smoothstep(0.0, 0.15, abs(d - 0.5));
        c = vec4(vec3(0.02, 0.016, 0.014) * (0.6 + f) + on * (vec3(1.7, 0.42, 0.05) * seam + vec3(0.7, 0.14, 0.01) * n), in1 * (0.75 + 0.25 * f));
      } else {
        // wind going round, and out up the road (+z) as it pushes
        float a = atan(u.y, u.x);
        float arm = 0.5 + 0.5 * sin(a * 3.0 + r * 7.0 + uTime * (1.4 + 8.0 * on) + n * 2.0);
        float push = smoothstep(0.75, 1.0, sin((vAt.y - abs(vAt.x) * 0.5) * 3.2 - uTime * 11.0)) * on;
        float band = max(smoothstep(0.62, 0.95, arm) * smoothstep(1.05, 0.7, r), push);
        c = vec4(mix(vec3(0.05, 0.075, 0.075), vTone * 0.6 + 0.45, band), in1 * (0.35 + 0.6 * band));
      }
      c.a *= up;
      // the line round it: drawn as it comes up, breathing while it waits, bright once stepped on
      float turn = fract(atan(u.x, u.y) / ${glf(TAU)} + 1.0);
      float s = fwidth(box) + 1e-4;
      float ring = smoothstep(0.085 + s, 0.085, abs(box - 0.3)) * step(turn, up);
      vec3 line = vTone * (0.85 + 0.25 * sin(uTime * 2.6) + 2.4 * max(warn, on));
      c = mix(c, vec4(line, 1.0), ring * 0.95);
      if (c.a < 0.01) discard;
      gl_FragColor = c;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
})

/** The shaft of light over a trap: metres, and the seconds it stands. */
const SHAFT = { high: 11, wide: 0.9, laid: 2.6, fired: 1.4 } as const

const shaftMaterial = (): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  name: 'gate-defense-traps-shaft',
  vertexShader: /* glsl */ `
    attribute vec4 aLight; // its colour, how bright
    varying vec4 vLight;
    varying vec2 vUv;
    void main() {
      vLight = aLight;
      vUv = uv;
      // (upright, and turned to the camera)
      vec4 foot = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
      vec4 top = modelViewMatrix * vec4(instanceMatrix[3].xyz + vec3(0.0, ${glf(SHAFT.high)}, 0.0), 1.0);
      vec4 v = mix(foot, top, uv.y);
      v.x += position.x * ${glf(SHAFT.wide)};
      gl_Position = projectionMatrix * v;
    }`,
  fragmentShader: /* glsl */ `
    varying vec4 vLight;
    varying vec2 vUv;
    void main() {
      float d = abs(vUv.x * 2.0 - 1.0);
      float a = (0.45 * pow(1.0 - d, 1.5) + 0.55 * smoothstep(0.28, 0.08, d)) * pow(1.0 - vUv.y, 0.7) * smoothstep(0.0, 0.03, vUv.y) * vLight.a;
      if (a < 0.01) discard;
      gl_FragColor = vec4(vLight.rgb * 1.5, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  // (the gatehouse stands between the wall and the road: it is seen through it)
  transparent: true, depthWrite: false, depthTest: false,
})

interface Look {
  readonly base: THREE.Mesh
  readonly mover: THREE.Mesh
  readonly tone: THREE.Color
  /** 0-1: how far it is on, eased */
  on: number
  /** seconds its shaft of light has left */
  shaft: number
  /** cards owed */
  owed: number
}

interface View {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.Camera
}

const rnd = (k: number): number => (Math.random() - 0.5) * 2 * k

export class GateLooks {
  readonly group = new THREE.Group()
  private readonly cards: Plumes | null
  private readonly time = { value: 0 }
  private readonly solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.08, name: 'gate-defense-traps-solid' })
  private readonly mark: THREE.InstancedMesh
  private readonly shaft: THREE.InstancedMesh
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(KINDS.length * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly light = new THREE.InstancedBufferAttribute(new Float32Array(KINDS.length * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly tones = new THREE.InstancedBufferAttribute(new Float32Array(KINDS.length * 3), 3).setUsage(THREE.DynamicDrawUsage)
  private readonly looks: Readonly<Record<TrapKind, Look>>
  private readonly matrix = new THREE.Matrix4()
  private untie: (() => void) | null = null
  private view: View | null = null
  private state: 'waiting' | 'compiling' | 'shown' = 'waiting'
  private gone = false

  constructor(parent: THREE.Object3D, cards: Plumes | null, shadows: boolean) {
    this.cards = cards
    const { group } = this
    group.name = 'gate-defense-traps'
    group.visible = false
    const part = (g: THREE.BufferGeometry): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, this.solid)
      mesh.castShadow = mesh.receiveShadow = shadows
      mesh.visible = false
      group.add(mesh)
      return mesh
    }
    this.looks = Object.fromEntries(KINDS.map((k): [TrapKind, Look] =>
      [k, { base: part(baseOf(k)), mover: part(moverOf(k)), tone: new THREE.Color(FACTION_COLORS[TRAPS[k].faction].accent), on: 0, shaft: 0, owed: 0 }])) as Record<TrapKind, Look>
    const flat = new THREE.PlaneGeometry((hx + RIM) * 2, (hz + RIM) * 2).rotateX(-TAU / 4)
    flat.setAttribute('aLook', this.look)
    flat.setAttribute('aTone', this.tones)
    const card = new THREE.PlaneGeometry(1, 1)
    card.setAttribute('aLight', this.light)
    this.mark = new THREE.InstancedMesh(flat, markMaterial(this.time), KINDS.length)
    this.shaft = new THREE.InstancedMesh(card, shaftMaterial(), KINDS.length)
    this.shaft.renderOrder = 3
    for (const m of [this.mark, this.shaft]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.frustumCulled = false
      m.count = 0
      m.visible = false
      group.add(m)
    }
    parent.add(group)
    this.findView(parent)
  }

  /** The city hands its renderer to nobody: it is taken from one drawn frame, and the scene's hook given back at once. */
  private findView(from: THREE.Object3D): void {
    let top = from
    while (top.parent) top = top.parent
    const scene = (top as THREE.Scene).isScene ? (top as THREE.Scene) : null
    if (!scene) return
    const before = scene.onBeforeRender
    const seen: THREE.Scene['onBeforeRender'] = (...args) => {
      before.apply(scene, args)
      if (!this.gone && !this.view && this.state === 'waiting') this.view = { renderer: args[0], scene, camera: args[2] }
      this.untie?.()
    }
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

  /** The shaders are asked for once, and looked after without waiting: the raid may be over before they are there. */
  private compile(): void {
    const { view } = this
    if (!view) return
    if (this.state === 'waiting') {
      this.state = 'compiling'
      try {
        view.renderer.compile(this.group, view.camera, view.scene)
      } catch (e) {
        console.warn('gate-defense-traps: compiled when first drawn.', e)
        return this.show()
      }
    }
    for (const m of [this.solid, this.mark.material as THREE.Material, this.shaft.material as THREE.Material]) {
      const { currentProgram } = view.renderer.properties.get(m) as { currentProgram?: { isReady?(): boolean } }
      if (!(currentProgram?.isReady?.() ?? true)) return
    }
    this.show()
  }

  private show(): void {
    this.state = 'shown'
    this.view = null
    this.group.visible = true
  }

  /** Once a step of the raid. */
  update(all: GateTraps, dt: number): void {
    if (this.gone) return
    if (this.state !== 'shown') this.compile()
    this.time.value = (this.time.value + dt) % 600
    let marks = 0
    let shafts = 0
    for (let i = 0; i < KINDS.length; i++) {
      const t = all.traps[i]
      const l = this.looks[t.kind]
      const there = onRoad(t)
      if (l.base.visible !== there) l.base.visible = l.mover.visible = there
      if (!there) {
        l.on = l.owed = l.shaft = 0
        continue
      }
      const up = t.phase === 'rising' ? t.t / RISE : t.phase === 'sinking' ? Math.max(0, 1 - t.t / SINK) : 1
      l.on = t.phase === 'active' ? Math.min(1, l.on + dt / 0.12) : Math.max(0, l.on - dt / 0.5)
      this.pose(t, l, up)
      this.mark.setMatrixAt(marks, this.matrix.makeTranslation(t.x, MARK, t.z))
      if (l.shaft > 0) {
        l.shaft -= dt
        this.shaft.setMatrixAt(shafts, this.matrix)
        this.light.setXYZW(shafts++, l.tone.r, l.tone.g, l.tone.b, Math.min(1, Math.max(0, l.shaft) / 0.9))
      }
      this.look.setXYZW(marks, i, up, l.on, t.phase === 'fuse' ? 1 : 0)
      this.tones.setXYZ(marks++, l.tone.r, l.tone.g, l.tone.b)
      this.emit(t, l, dt)
    }
    this.mark.count = marks
    this.mark.visible = marks > 0
    this.shaft.count = shafts
    this.shaft.visible = shafts > 0
    if (shafts) this.shaft.instanceMatrix.needsUpdate = this.light.needsUpdate = true
    if (marks) this.mark.instanceMatrix.needsUpdate = this.look.needsUpdate = this.tones.needsUpdate = true
  }

  private pose(t: GateTrap, l: Look, up: number): void {
    const { base, mover } = l
    // (a little past its place as it comes up, then settled)
    const k = up + Math.sin(up * Math.PI) * 0.12
    base.position.set(t.x, -1.1 * (1 - k), t.z)
    base.scale.set(1, Math.max(0.05, k), 1)
    const rise = l.on * (2 - l.on)
    mover.position.set(t.x, 0, t.z)
    if (t.kind === 'frost-snare') {
      // open and low; shut, they stand tall and closer in
      const wide = 1.12 - 0.2 * rise
      mover.scale.set(wide, Math.max(0.02, up * (0.42 + 0.58 * rise)), wide)
    } else if (t.kind === 'stone-spikes') mover.position.y = -2.3 * (1 - up * (0.5 + 0.5 * rise)) + (t.phase === 'active' ? 0.03 * Math.sin(t.t * 40) * Math.max(0, 1 - t.t * 2) : 0)
    else if (t.kind === 'oil-trench') {
      // burnt down as it goes
      const left = t.phase === 'active' ? 1 - 0.75 * (t.t / TRAPS[t.kind].active) : t.phase === 'sinking' ? 0.25 : 1
      mover.scale.y = Math.max(0.05, up * left)
    } else {
      mover.position.y = up * (1.25 + 0.08 * Math.sin(this.time.value * 2.2)) + 0.25 * rise
      mover.rotation.y = this.time.value * 1.1 + (t.phase === 'active' ? t.t * 15 : 0)
      mover.scale.setScalar(Math.max(0.05, up * (1 + 0.45 * rise)))
    }
  }

  // ---- frost, dust, fire and wind (cards; chance is for looks only) ----

  event(what: TrapEvent, t: GateTrap): void {
    if (what === 'laid') this.looks[t.kind].shaft = SHAFT.laid
    else if (what === 'fired') this.looks[t.kind].shaft = SHAFT.fired
    const { cards } = this
    if (!cards || !this.shown) return
    const tone = FACTION_COLORS[TRAPS[t.kind].faction].accent
    if (what === 'laid') {
      cards.glow(t.x, 1, t.z, 0.6, 4, tone, 0.7)
      for (let i = cards.count(14); i > 0; i--) cards.smoke(t.x + rnd(hx), 0.2, t.z + rnd(hz), rnd(1), 0.7, rnd(1), 0.9, 0.8, 0, 0x8a7556, 0.45, 0)
    } else if (what === 'stepped') cards.glow(t.x, 0.6, t.z, 0.3, 2.6, tone, 0.8)
    else if (what === 'fired') this.burst(cards, t)
    else if (what === 'beat' && t.kind === 'push-ward') this.push(cards, t)
  }

  private burst(cards: Plumes, t: GateTrap): void {
    if (t.kind === 'frost-snare') {
      cards.glow(t.x, 0.9, t.z, 0.45, 5, 0x9fdcff, 0.8)
      for (let i = cards.count(20); i > 0; i--) cards.smoke(t.x + rnd(hx), 0.25, t.z + rnd(hz), rnd(2.2), 0.8 + Math.random() * 1.2, rnd(2.2), 1.1, 0.9, 0, 0xe4f3fb, 0.5, 0)
      for (let i = cards.count(10); i > 0; i--) cards.wisp(t.x + rnd(hx), 0.3, t.z + rnd(hz), rnd(1.5), 5 + Math.random() * 3, rnd(1.5), 0.45, 0.12, 0, 6, 0xc8efff, 0.9)
    } else if (t.kind === 'stone-spikes') {
      cards.glow(t.x, 0.5, t.z, 0.25, 4, 0xe0a850, 0.6)
      for (let i = cards.count(22); i > 0; i--) cards.smoke(t.x + rnd(hx), 0.2, t.z + rnd(hz), rnd(1.6), 1.4 + Math.random() * 2.4, rnd(1.6), 1 + Math.random() * 0.6, 1.1, 0, 0x8a7556, 0.6, -0.8)
    } else if (t.kind === 'oil-trench') for (const x of [-1.5, 0, 1.5]) cards.fireball(t.x + x, 0.6, t.z, 0, 0.65, true)
  }

  /** One push: a ring of air, and streaks of it up the road. */
  private push(cards: Plumes, t: GateTrap): void {
    cards.glow(t.x, 1.4, t.z, 0.3, 3.4, 0xd6fff2, 0.55)
    for (const r of [0.8, 1.6]) cards.coil(t.x, 0.5, t.z, r, 10, 2.5, 0.6, 0.5, 0, 3.6, 0xeaf4f6, 0.65)
    for (let i = cards.count(12); i > 0; i--) cards.wisp(t.x + rnd(hx), 0.4 + Math.random() * 1.3, t.z, rnd(2.5), 0.5, 13 + Math.random() * 6, 0.55, 0.4, 0, 6, 0xeaf4f6, 0.75)
    for (let i = cards.count(6); i > 0; i--) cards.smoke(t.x + rnd(hx), 0.2, t.z + hz, rnd(2), 0.5, 6 + Math.random() * 3, 0.8, 0.9, 0, 0xa39878, 0.35, 0)
  }

  /** Fire while the oil burns, cold off the ice while it holds. */
  private emit(t: GateTrap, l: Look, dt: number): void {
    const { cards } = this
    if (!cards || !this.shown || l.on <= 0 || (t.kind !== 'oil-trench' && t.kind !== 'frost-snare')) {
      l.owed = 0
      return
    }
    const fire = t.kind === 'oil-trench'
    for (l.owed = Math.min(4, l.owed + (fire ? 32 : 10) * l.on * dt); l.owed >= 1; l.owed--) {
      if (cards.count(1) === 0) continue
      const x = t.x + rnd(hx * 0.95)
      const z = t.z + rnd(hz * 0.75)
      if (!fire) cards.smoke(x, 0.3, z, rnd(0.5), 0.3, rnd(0.5), 1.2, 0.8, 0, 0xdcf0fa, 0.35, 0)
      else if (Math.random() < 0.14) cards.smoke(x, 1.4, z, 0, 1.6, 0, 1.6, 1.2, 0, 0x2a2522, 0.4, 0.8)
      else cards.flame(x, 0.2, z, 0, 1.3 + Math.random() * 1.4, 0, 0.5 + Math.random() * 0.4, 0.95 + Math.random() * 0.6, 0, 2, 2.4)
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.untie?.()
    this.view = null
    this.group.removeFromParent()
    for (const k of KINDS) for (const m of [this.looks[k].base, this.looks[k].mover]) m.geometry.dispose()
    this.solid.dispose()
    for (const m of [this.mark, this.shaft]) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
      m.dispose()
    }
  }
}

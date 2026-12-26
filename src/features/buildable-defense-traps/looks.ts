// The outer traps as they are seen: at most five draw calls for all six, no light, nothing allocated in a frame. Solid parts
// (shapes.ts), a sheet on the ground with the trap's bed and the line that fills as it is armed again, a round gauge over
// the trap for whoever looks down from the wall, and one sign over the nearest free place. Fire, frost, dust and wind are
// cards of the raid's own pool. They come into the picture once their shaders are there, so nothing stalls on a phone.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { noiseUniform } from '../../game/element-glsl.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { GROUND, SOCKETS, nearestFree, type Builder, type LaneTrap, type LaneTraps, type TrapEvent } from './rules.ts'
import { frameOf, moverOf } from './shapes.ts'
import { store, store4 } from './uploads.ts'

const MOST = SOCKETS.length
const TAU = Math.PI * 2
/** The sheet reaches this far past a trap's own ground (m). */
const RIM = 0.6
/** and lies over the road's paving, which is up to a hand high out there (district-composer) */
const SHEET = 0.15
const { hx, hz } = GROUND
const glf = (n: number): string => n.toFixed(3)

function sheetMaterial(kind: number, time: { value: number }, tone: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'lane-traps-sheet',
    defines: { KIND: kind },
    uniforms: { uTime: time, uTone: { value: tone }, uNoise: noiseUniform() },
    vertexShader: /* glsl */ `
      attribute vec4 aLook; // how far on, ready, built, flash
      varying vec4 vLook;
      varying vec2 vAt;
      varying vec2 vWorld;
      void main() {
        vLook = aLook;
        vAt = position.xz;
        vec4 w = instanceMatrix * vec4(position, 1.0);
        vWorld = w.xz;
        gl_Position = projectionMatrix * modelViewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTone;
      uniform sampler2D uNoise;
      varying vec4 vLook;
      varying vec2 vAt;
      varying vec2 vWorld;
      float line(float d, float w) { float s = fwidth(d) + 1e-4; return smoothstep(w + s, w, abs(d)); }
      void main() {
        const vec2 halfs = vec2(${glf(hx)}, ${glf(hz)});
        float on = vLook.x, ready = vLook.y, built = vLook.z, flash = vLook.w;
        vec2 q = abs(vAt) - halfs + 0.35;
        float box = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.35;
        vec2 u = vAt / halfs;
        float in1 = smoothstep(0.06, -0.12, box);
        float n = texture2D(uNoise, vWorld * 0.19).r, f = texture2D(uNoise, vWorld * 0.53).g;
        vec4 c = vec4(0.0);
        #if KIND == 0
          // a bed of ash; the seams in it glow as the heat comes back
          float d = texture2D(uNoise, vWorld * 0.27 + vec2(0.0, uTime * 0.03)).r;
          float seam = 1.0 - smoothstep(0.0, 0.13, abs(d - 0.5));
          vec3 hot = vec3(1.7, 0.42, 0.06);
          c = vec4(vec3(0.028, 0.02, 0.016) * (0.6 + f) + hot * seam * (0.1 + 0.75 * ready) + vec3(0.85, 0.17, 0.015) * on * (0.25 + 0.75 * n), in1);
        #elif KIND == 1
          // rime; as they come up it runs out over the edge
          float r = length(u) + (n - 0.5) * 0.7;
          float rime = max(in1 * (0.35 + 0.35 * ready) * smoothstep(0.35, 0.65, f + 0.15), on * smoothstep(0.55, 0.2, box + (n - 0.5) * 0.5));
          c = vec4(mix(vec3(0.42, 0.66, 0.8), vec3(0.93, 0.98, 1.0), f) + uTone * 0.25 * on * smoothstep(1.2, 0.2, r), rime);
        #elif KIND == 2
          // broken earth, a dull gold in the cracks
          float crack = 1.0 - smoothstep(0.0, 0.07, abs(n - 0.5));
          c = vec4(mix(vec3(0.12, 0.085, 0.055), vec3(0.26, 0.19, 0.12), f) + vec3(1.0, 0.62, 0.2) * crack * (0.12 + 0.35 * ready + on), in1 * 0.92);
        #else
          // wind going round and in
          float r = length(u), a = atan(u.y, u.x);
          float arm = 0.5 + 0.5 * sin(a * 3.0 + r * 7.0 + uTime * (1.2 + 9.0 * on) + n * 2.0);
          float band = smoothstep(0.62, 0.95, arm) * smoothstep(1.05, 0.7, r) * smoothstep(0.05, 0.3, r);
          c = vec4(mix(vec3(0.05, 0.075, 0.075), uTone * 0.6 + 0.45, band), in1 * (0.55 + 0.45 * band * (0.3 + 0.7 * ready + on)));
        #endif
        // (0.995: between corners that are all 1, a pixel may read a hair less)
        c.a *= step(0.995, built);

        // the line round it: how far it is armed again, once round, with a bright head
        float turn = fract(atan(u.x, u.y) / ${glf(TAU)} + 1.0);
        float full = step(turn, ready);
        float head = ready > 0.0 && ready < 1.0 ? smoothstep(0.05, 0.0, abs(turn - ready)) : 0.0;
        float ring = line(box - 0.28, 0.075);
        vec4 rim = vec4(uTone * (0.35 + 0.85 * full + 2.2 * head + 2.5 * flash), ring * mix(0.3, 0.95, full));
        if (built < 0.995) {
          // free ground: broken lines that breathe, and fill as somebody builds there
          float dash = step(0.42, fract((abs(vAt.x) > halfs.x ? vAt.y : vAt.x) * 1.35 + 0.2));
          float breath = 0.55 + 0.35 * sin(uTime * 3.0);
          float done = step(vAt.y / (halfs.y * 2.0) + 0.5, built) * in1;
          rim = vec4(uTone * (0.7 + 0.6 * done), max(ring * dash * breath, max(done * 0.55, in1 * 0.1)));
        }
        c = mix(c, vec4(rim.rgb, 1.0), rim.a);
        // armed again: a wave of light runs out over it
        c.rgb += uTone * flash * in1 * 1.4 * smoothstep(0.25, 0.0, abs(length(u) - (1.0 - flash) * 1.3));
        if (c.a < 0.01) discard;
        gl_FragColor = c;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  })
}

/** Turned to the camera, and never smaller than can be read from the wall. */
const FACING = /* glsl */ `
  vec4 facing(vec3 at, vec2 corner, float near) {
    vec4 v = modelViewMatrix * vec4(at, 1.0);
    float k = clamp(-v.z / near, 1.0, 2.4);
    v.xy += corner * k + vec2(0.0, 0.5 * (k - 1.0));
    return projectionMatrix * v;
  }`

function gaugeMaterial(tone: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'lane-traps-gauge',
    uniforms: { uTone: { value: tone } },
    vertexShader: /* glsl */ `
      attribute vec2 aFill; // how full, how plain
      varying vec2 vFill;
      varying vec2 vAt;
      ${FACING}
      void main() {
        vFill = aFill;
        vAt = position.xy * 2.0;
        gl_Position = facing(instanceMatrix[3].xyz, position.xy, 22.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTone;
      varying vec2 vFill;
      varying vec2 vAt;
      void main() {
        float r = length(vAt), s = fwidth(r) + 1e-4;
        float turn = fract(atan(vAt.x, vAt.y) / ${glf(TAU)} + 1.0);
        float ring = smoothstep(0.62 - s, 0.62, r) * smoothstep(0.94, 0.94 - s, r);
        float full = step(turn, vFill.x);
        float core = smoothstep(0.4 * vFill.x + s, 0.4 * vFill.x, r);
        vec4 c = vec4(vec3(0.02), 0.5 * smoothstep(1.0, 1.0 - s, r));
        c = mix(c, vec4(mix(vec3(0.035), uTone * 1.5, full), 1.0), max(ring, core));
        c.a *= vFill.y;
        if (c.a < 0.01) discard;
        gl_FragColor = c;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  })
}

/** Words in the world, not on the page. Null where there is no page to paint them with (node). */
function signTexture(name: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined' || !document.createElement) return null
  const c = document.createElement('canvas')
  ;[c.width, c.height] = [512, 160]
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = 'rgba(15,13,11,.8)'
  g.beginPath()
  g.roundRect(4, 4, 504, 152, 26)
  g.fill()
  g.textAlign = 'center'
  g.fillStyle = '#f3e6c8'
  g.font = '600 60px Georgia,serif'
  g.fillText(name, 256, 72, 470)
  g.fillStyle = '#ffd98a'
  g.font = '600 42px system-ui,sans-serif'
  g.fillText('Stand here to build', 256, 128, 470)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function signMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'lane-traps-sign',
    uniforms: { uMap: { value: map } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      ${FACING}
      void main() {
        vUv = uv;
        gl_Position = facing(vec3(0.0), position.xy * vec2(3.2, 1.0), 13.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      void main() {
        gl_FragColor = texture2D(uMap, vUv);
        if (gl_FragColor.a < 0.01) discard;
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  })
}

/** Looks somewhere for the renderer, once: the city hands it to nobody. */
interface View {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.Camera
}

interface Ease {
  on: number
  flash: number
  spin: number
  /** cards owed */
  owed: number
}

const rnd = (k: number): number => (Math.random() - 0.5) * 2 * k

export class LaneLooks {
  readonly group = new THREE.Group()
  readonly sign: THREE.Mesh | null = null
  private readonly faction: FactionId
  private readonly lanes: LaneTraps
  private readonly cards: Plumes | null
  private readonly time = { value: 0 }
  private readonly solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08, name: 'lane-traps-solid' })
  private readonly frame: THREE.InstancedMesh
  private readonly mover: THREE.InstancedMesh
  private readonly sheet: THREE.InstancedMesh
  private readonly gauge: THREE.InstancedMesh
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)
  private readonly fill = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 2).setUsage(THREE.DynamicDrawUsage)
  private readonly ease: readonly Ease[]
  private readonly scene: THREE.Scene | null
  private readonly before: THREE.Scene['onBeforeRender'] | null = null
  private view: View | null = null
  private state: 'waiting' | 'compiling' | 'shown' = 'waiting'
  private gone = false
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor(parent: THREE.Object3D, faction: FactionId, lanes: LaneTraps, cards: Plumes | null, shadows: boolean) {
    this.faction = faction
    this.lanes = lanes
    this.cards = cards
    this.ease = lanes.traps.map(() => ({ on: 0, flash: 0, spin: 0, owed: 0 }))
    const { group } = this
    group.name = 'buildable-defense-traps'
    group.visible = false
    const tone = new THREE.Color(FACTION_COLORS[faction].accent)
    const flat = new THREE.PlaneGeometry((hx + RIM) * 2, (hz + RIM) * 2).rotateX(-TAU / 4)
    flat.setAttribute('aLook', this.look)
    const round = new THREE.PlaneGeometry(1, 1)
    round.setAttribute('aFill', this.fill)
    const part = (g: THREE.BufferGeometry, m: THREE.Material, solid: boolean): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(g, m, MOST)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.castShadow = mesh.receiveShadow = solid && shadows
      group.add(mesh)
      return mesh
    }
    this.frame = part(frameOf(faction), this.solid, true)
    this.mover = part(moverOf(faction), this.solid, true)
    this.sheet = part(flat, sheetMaterial(['flame', 'tide', 'stone', 'gale'].indexOf(faction), this.time, tone), false)
    this.gauge = part(round, gaugeMaterial(tone), false)
    this.gauge.renderOrder = 3
    const map = signTexture(lanes.spec.name)
    if (map) {
      this.sign = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), signMaterial(map))
      this.sign.frustumCulled = false
      this.sign.renderOrder = 4
      group.add(this.sign)
    }
    parent.add(group)
    let top: THREE.Object3D = parent
    while (top.parent) top = top.parent
    this.scene = (top as THREE.Scene).isScene ? (top as THREE.Scene) : null
    if (this.scene) {
      this.before = this.scene.onBeforeRender
      this.scene.onBeforeRender = this.seen
    }
  }

  private readonly seen: THREE.Scene['onBeforeRender'] = (...args) => {
    this.before?.apply(this.scene!, args)
    if (this.state === 'waiting' && !this.view) this.view = { renderer: args[0], scene: args[1], camera: args[2] }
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
        console.warn('buildable-defense-traps: compiled when first drawn.', e)
        return this.show()
      }
    }
    for (const o of this.group.children) {
      const { currentProgram } = view.renderer.properties.get((o as THREE.Mesh).material as THREE.Material) as { currentProgram?: { isReady?(): boolean } }
      if (!(currentProgram?.isReady?.() ?? true)) return
    }
    this.show()
  }

  private show(): void {
    this.state = 'shown'
    this.view = null
    this.group.visible = true
  }

  /** Once a step of the raid. `builder`: the hero while there is quiet to build in. */
  update(dt: number, quiet: boolean, builder: Builder | null): void {
    if (this.gone) return
    if (this.state !== 'shown') this.compile()
    this.time.value = (this.time.value + dt) % 600
    const { traps, spec } = this.lanes
    let solids = 0
    let sheets = 0
    let gauges = 0
    for (let i = 0; i < traps.length; i++) {
      const t = traps[i]
      const e = this.ease[i]
      const ready = this.lanes.readiness(t)
      const lit = t.phase === 'active' && t.t < spec.active - 0.3
      e.on = lit ? Math.min(1, e.on + dt / 0.12) : Math.max(0, e.on - dt / 0.6)
      e.flash = Math.max(0, e.flash - dt / 0.8)
      // (nobody builds in a wave: free ground is marked only while it can be used)
      if (t.phase === 'empty' && !quiet && t.built === 0) continue
      store(this.sheet.instanceMatrix, sheets, this.at(t, SHEET).elements)
      store4(this.look, sheets++, e.on, ready, t.phase === 'empty' ? Math.min(t.built, 0.99) : 1, e.flash)
      if (t.phase === 'empty' ? t.built > 0 : t.phase === 'recharge') {
        store(this.gauge.instanceMatrix, gauges, this.at(t, 2.3).elements)
        store4(this.fill, gauges++, t.phase === 'empty' ? t.built : ready, t.phase === 'empty' ? 1 : Math.min(1, t.t * 2))
      }
      if (t.phase === 'empty') continue
      store(this.frame.instanceMatrix, solids, this.at(t, 0).elements)
      store(this.mover.instanceMatrix, solids++, this.move(t, e, ready, dt).elements)
      this.emit(t, e, ready, dt)
    }
    this.end(this.frame, solids)
    this.end(this.mover, solids)
    this.end(this.sheet, sheets)
    this.end(this.gauge, gauges)
    if (this.sign) {
      const free = quiet ? nearestFree(traps, builder?.x ?? 0, builder?.z ?? 0) : null
      this.sign.visible = !!free && free.built === 0
      if (free) this.sign.position.set(free.x, 1.9, free.z)
    }
  }

  private end(mesh: THREE.InstancedMesh, n: number): void {
    mesh.count = n
    mesh.visible = n > 0
  }

  private at(t: LaneTrap, y: number, turn = 0, tall = 1, wide = 1): THREE.Matrix4 {
    return this.m.compose(this.p.set(t.x, y, t.z), this.q.setFromAxisAngle(this.up, turn), this.s.set(wide, tall, wide))
  }

  /** What goes off sinks away spent, and comes back as it is armed again. */
  private move(t: LaneTrap, e: Ease, ready: number, dt: number): THREE.Matrix4 {
    const { on } = e
    const back = t.phase === 'fuse' ? 1 : ready
    const rise = on * (2 - on)
    if (this.faction === 'flame') return this.at(t, -0.3 * (1 - Math.max(back, rise)), 0, 0.6 + 0.4 * Math.max(back, rise))
    if (this.faction === 'tide') return this.at(t, 0, 0, Math.max(0.02, 0.3 * back, rise))
    if (this.faction === 'stone') return this.at(t, -0.75 * (1 - Math.max(back, rise)) + rise * (0.12 + 0.05 * Math.sin(t.t * 34)), 0, 1 + 0.55 * rise)
    e.spin = (e.spin + dt * (0.3 + 1.2 * back + 17 * on)) % TAU
    return this.at(t, 0.18 + 0.14 * back + rise * 1.9, e.spin, 1, 1 + rise * 0.25)
  }

  // ---- fire, frost, dust and wind (cards; chance is for looks only) ----

  event(what: TrapEvent, t: LaneTrap): void {
    const { cards } = this
    const tone = FACTION_COLORS[this.faction].accent
    if (what === 'armed' || what === 'built') this.ease[this.lanes.traps.indexOf(t)].flash = 1
    if (!cards || !this.shown) return
    if (what === 'armed') cards.glow(t.x, 0.7, t.z, 0.5, 2.6, tone, 0.5)
    else if (what === 'built') for (let i = cards.count(10); i > 0; i--) cards.smoke(t.x + rnd(hx), 0.2, t.z + rnd(hz), rnd(0.8), 0.6, rnd(0.8), 0.8, 0.8, 0, 0x8a7556, 0.45, 0)
    else if (what === 'fired') this.burst(cards, t)
  }

  private burst(cards: Plumes, t: LaneTrap): void {
    const { faction } = this
    if (faction === 'flame') for (const x of [-1.4, 0, 1.4]) cards.fireball(t.x + x, 0.5, t.z, 0, 0.55, true)
    else if (faction === 'tide') {
      cards.glow(t.x, 0.8, t.z, 0.35, 3.6, 0x9fdcff, 0.6)
      for (let i = cards.count(16); i > 0; i--) cards.smoke(t.x + rnd(hx), 0.2, t.z + rnd(hz), rnd(1.8), 0.8 + Math.random(), rnd(1.8), 1, 0.9, 0, 0xe4f1f8, 0.45, 0)
    } else if (faction === 'stone') {
      for (let i = cards.count(16); i > 0; i--) cards.smoke(t.x + rnd(hx), 0.2, t.z + rnd(hz), rnd(1), 1.2 + Math.random() * 1.6, rnd(1), 0.9 + Math.random() * 0.5, 1, 0, 0x8a7556, 0.55, -0.6)
    } else {
      for (const r of [0.6, 1.2, 1.8]) cards.coil(t.x, 0.3, t.z, r, 9, 6, 0.8, 0.6, 0, 3.4, 0xeaf4f6, 0.6)
      for (let i = cards.count(12); i > 0; i--) cards.wisp(t.x + rnd(hx), 0.2, t.z + rnd(hz), 0, 8 + Math.random() * 4, 0, 0.6, 0.5, 0, 5, 0xeaf4f6, 0.7)
    }
  }

  /** Burning while it is on; drawn in from all round while it is armed again. */
  private emit(t: LaneTrap, e: Ease, ready: number, dt: number): void {
    const { cards, faction } = this
    const burns = faction === 'flame' && e.on > 0
    const comes = t.phase === 'recharge'
    if (!cards || !this.shown || (!burns && !comes)) {
      e.owed = 0
      return
    }
    for (e.owed = Math.min(4, e.owed + (burns ? 30 * e.on : 3 + 5 * ready) * dt); e.owed >= 1; e.owed--) {
      if (cards.count(1) === 0) continue
      if (burns) {
        cards.flame(t.x + rnd(hx), 0.15, t.z + rnd(hz * 0.8), 0, 1.2 + Math.random() * 1.2, 0, 0.5 + Math.random() * 0.4, 0.9 + Math.random() * 0.5, 0, 1.9, 2.4)
        continue
      }
      const a = Math.random() * TAU
      const x = Math.sin(a)
      const z = Math.cos(a)
      if (faction === 'flame') cards.flame(t.x + rnd(hx), 0.1, t.z + rnd(hz), 0, 0.5, 0, 0.5, 0.2 + 0.3 * ready, 0, 1.6, 1.4, 0.7)
      else if (faction === 'gale') cards.wisp(t.x + x * hx * 1.5, 0.5, t.z + z * hz * 1.7, -x * 3, 0.2, -z * 2.4, 0.7, 0.3, 0, 5, 0xeaf4f6, 0.5)
      else cards.smoke(t.x + x * hx * 1.3, 0.25, t.z + z * hz * 1.5, -x * 1.7, 0.1, -z * 1.3, 1, 0.5, 0, faction === 'tide' ? 0xd6eefa : 0xa38a60, 0.4, 0)
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    // (somebody's laid over ours stays, and goes on through it)
    if (this.scene && this.scene.onBeforeRender === this.seen && this.before) this.scene.onBeforeRender = this.before
    this.view = null
    this.group.removeFromParent()
    for (const o of this.group.children) {
      const mesh = o as THREE.Mesh
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose()
    }
    ;(this.sign?.material as THREE.ShaderMaterial | undefined)?.uniforms.uMap.value.dispose()
  }
}

// The siege traps as they are seen on the road. One instanced mesh a part for all six pads (at most eight draw calls with
// every kind laid), no light; fire, frost, dust and wind are cards from the raid's own pool. They come into the picture once
// their shaders are there, so nothing stalls on a phone.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, makeRng } from '../../bases/core/index.ts'
import { rockGeometry, rockMaterial, spikeGeometry } from '../../game/earth-visuals.ts'
import { noiseUniform } from '../../game/element-glsl.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { PADS, TRAPS, TRAP_KINDS, readiness, type LaidTrap, type SiegeTrapKind } from './rules.ts'

const MOST = PADS.length
const TAU = Math.PI * 2
const LIE = Math.PI / 2
const SLATS = 5
/** The sheet on the ground reaches this far past a trap's own ground (m). */
const RIM = 0.35

type V3 = readonly [number, number, number]
const NONE: V3 = [0, 0, 0]
const m4 = new THREE.Matrix4()
const set = (g: THREE.BufferGeometry, at: V3, turn: V3 = NONE, size: V3 = [1, 1, 1]): THREE.BufferGeometry =>
  g.applyMatrix4(m4.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...size)))

function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(list, false)
  if (!g) throw new Error('siege-tower-traps: parts do not merge')
  for (const p of list) p.dispose()
  return g
}

/** Timber, iron and bronze: plain colours at the corners, a little uneven so that no face is flat. */
class Works {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly rnd = makeRng(71)

  add(g: THREE.BufferGeometry, hex: number, at: V3, turn?: V3): this {
    const n = g.index ? g.toNonIndexed() : g
    n.deleteAttribute('uv')
    const base = new THREE.Color(hex)
    const c = new THREE.Color()
    const color = new Float32Array(n.attributes.position.count * 3)
    for (let i = 0; i < n.attributes.position.count; i++) {
      if (i % 3 === 0) c.copy(base).multiplyScalar(0.82 + this.rnd() * 0.36)
      c.toArray(color, i * 3)
    }
    n.setAttribute('color', new THREE.BufferAttribute(color, 3))
    this.list.push(set(n, at, turn))
    return this
  }

  box(w: number, h: number, d: number, hex: number, at: V3, turn?: V3): this {
    return this.add(new THREE.BoxGeometry(w, h, d), hex, at, turn)
  }

  rod(r0: number, r1: number, h: number, hex: number, at: V3, turn?: V3, sides = 8): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, sides), hex, at, turn)
  }

  done(): THREE.BufferGeometry {
    return join(this.list)
  }
}

const OAK = 0x6e4c2c
const CHAR = 0x2c231c
const IRON = 0x4a4c52
const BRONZE = 0x94703e
const ROPE = 0xa88f62
const CLAY = 0x7d3f26
const PALE = 0xa09c8e
const SILVER = 0x9fb0ba

/** A long trough of charred planks bound in iron, and the jars its oil came in. */
function trough(): THREE.BufferGeometry {
  const { hx, hz } = TRAPS['oil-trough']
  const w = new Works()
  for (const s of [-1, 1]) {
    w.box(hx * 2, 0.34, 0.12, CHAR, [0, 0.14, s * hz], [s * 0.22, 0, 0])
    w.box(0.12, 0.34, hz * 2, CHAR, [s * hx, 0.14, 0], [0, 0, -s * 0.22])
    // a fire basket at each end, that lights it
    w.rod(0.05, 0.05, 0.8, IRON, [s * (hx + 0.3), 0.4, 0]).rod(0.1, 0.2, 0.22, IRON, [s * (hx + 0.3), 0.86, 0])
    w.add(new THREE.IcosahedronGeometry(0.15, 0), 0xff7a2a, [s * (hx + 0.3), 0.99, 0])
  }
  for (const x of [-1.7, -0.55, 0.55, 1.7]) for (const s of [-1, 1]) w.box(0.09, 0.4, 0.16, IRON, [x, 0.14, s * hz], [s * 0.22, 0, 0])
  for (const [x, z, k] of [[-1.9, 1.15, 1], [-1.5, 1.25, 0.8], [2, 1.2, 0.9]] as const) {
    w.rod(0.13 * k, 0.21 * k, 0.22 * k, CLAY, [x, 0.11 * k, z]).rod(0.21 * k, 0.09 * k, 0.22 * k, CLAY, [x, 0.33 * k, z]).rod(0.11 * k, 0.11 * k, 0.06 * k, ROPE, [x, 0.46 * k, z])
  }
  return w.done()
}

/** Eight low standing slabs round the rune, silver bands on them. */
function runeStones(): THREE.BufferGeometry {
  const w = new Works()
  const r = TRAPS['snare-rune'].hx + 0.1
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + TAU / 16
    const h = i % 2 ? 0.3 : 0.48
    w.box(0.34, h, 0.2, PALE, [Math.sin(a) * r, h / 2 - 0.03, Math.cos(a) * r], [0, a, 0])
    w.box(0.36, 0.05, 0.22, SILVER, [Math.sin(a) * r, h * 0.62, Math.cos(a) * r], [0, a, 0])
  }
  w.rod(0.3, 0.24, 0.12, PALE, [0, 0.05, 0], NONE, 6)
  return w.done()
}

/** Leaning stone stakes in rubble, towards the raiders (+z). */
function stakes(): THREE.BufferGeometry {
  const rnd = makeRng(17)
  const list: THREE.BufferGeometry[] = []
  for (let i = 0; i < 9; i++) list.push(set(rockGeometry(0.26 + rnd() * 0.12, i + 60, 1), [-2.3 + i * 0.57, 0.08, -0.35 + rnd() * 0.3], [rnd(), rnd() * 6, 0], [1.2, 0.85, 1.1]))
  for (let i = 0; i < 8; i++) list.push(set(spikeGeometry(), [-2.2 + i * 0.63, 0, -0.45], [0.8 + rnd() * 0.15, 0, (rnd() - 0.5) * 0.2], [0.18, 1.7 + rnd() * 0.35, 0.18]))
  return join(list)
}

function rails(): THREE.BufferGeometry {
  const w = new Works()
  w.rod(0.09, 0.07, 5.1, OAK, [0, 0.62, -0.02], [0, 0, LIE]).rod(0.07, 0.06, 4.9, OAK, [0, 0.28, -0.62], [0, 0, LIE])
  for (const x of [-2.1, 0, 2.1]) w.rod(0.08, 0.06, 1.3, OAK, [x, 0.42, -0.5], [0.85, 0, 0.06])
  for (let i = 0; i < 8; i++) w.rod(0.12, 0.12, 0.14, ROPE, [-2.2 + i * 0.63, 0.62, -0.02], [0, 0, LIE], 7)
  return w.done()
}

/** What comes up through them. */
function hidden(): THREE.BufferGeometry {
  const rnd = makeRng(23)
  const list: THREE.BufferGeometry[] = []
  for (let i = 0; i < 9; i++) list.push(set(spikeGeometry(), [-2.3 + i * 0.57, 0, 0.55 + (i % 2) * 0.3], [0.15 + rnd() * 0.2, 0, (rnd() - 0.5) * 0.3], [0.16, 1.5 + rnd() * 0.5, 0.16]))
  return join(list)
}

/** A pale stone frame over a wind shaft, with a bronze lip behind that turns the wind up the road. */
function vent(): THREE.BufferGeometry {
  const { hx, hz } = TRAPS['gust-vent']
  const w = new Works()
  for (const s of [-1, 1]) {
    w.box(hx * 2 + 0.3, 0.2, 0.3, PALE, [0, 0.07, s * hz]).box(0.3, 0.2, hz * 2 - 0.3, PALE, [s * hx, 0.07, 0])
    for (const e of [-1, 1]) w.rod(0.1, 0.07, 0.12, BRONZE, [s * hx, 0.22, e * hz])
  }
  for (let i = 0; i < 4; i++) w.box(hx * 2, 0.24, 0.05, BRONZE, [0, 0.24 + i * 0.17, -hz - 0.02 + i * i * 0.05], [0.15 + i * 0.27, 0, 0])
  return w.done()
}

const slat = (): THREE.BufferGeometry => new Works().box(TRAPS['gust-vent'].hx * 2 - 0.4, 0.04, 0.44, SILVER, NONE).done()

/** What lies flat: the oil, the rune, the shaft, and round every trap a line that fills as it is armed again. */
function sheetMaterial(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'siege-traps-sheet',
    uniforms: { uTime: time, uNoise: noiseUniform() },
    vertexShader: /* glsl */ `
      attribute vec4 aLook; // kind, how far on, ready, half its length along the road
      attribute vec4 aTone; // colour, half its width
      varying vec4 vLook;
      varying vec4 vTone;
      varying vec2 vAt;
      void main() {
        vLook = aLook;
        vTone = aTone;
        vAt = position.xz * (vec2(aTone.w, aLook.w) + ${RIM.toFixed(2)});
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(vAt.x, 0.0, vAt.y, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uNoise;
      varying vec4 vLook;
      varying vec4 vTone;
      varying vec2 vAt;
      float line(float d, float w) { float s = fwidth(d) + 1e-4; return smoothstep(w + s, w, abs(d)); }
      void main() {
        vec2 halfs = vec2(vTone.w, vLook.w);
        float on = vLook.y, ready = vLook.z;
        vec2 w = vec2(uTime * 0.02, -uTime * 0.015);
        float n = texture2D(uNoise, vAt * 0.21 + w).r, f = texture2D(uNoise, vAt * 0.47 - w).g;
        vec4 c = vec4(0.0);
        vec2 q = abs(vAt) - halfs;
        float box = max(q.x, q.y);
        float r = length(vAt);
        float edge = box;
        if (vLook.x < 0.5) {
          // thick black oil, embers under it; alight it is all flame colours
          float in1 = smoothstep(0.0, -0.05, box);
          float seam = 1.0 - smoothstep(0.0, 0.12, abs(n - 0.5));
          vec3 oil = vec3(0.016, 0.012, 0.01) + vec3(0.05, 0.035, 0.05) * pow(f, 3.0) + vec3(1.0, 0.25, 0.04) * seam * f * 0.3 * ready;
          c = vec4(mix(oil, vec3(1.0, 0.36, 0.06) * (0.5 + 1.5 * n), on), in1);
        } else if (vLook.x < 1.5) {
          // rings and a frost crystal of cold light; as it goes off, rime runs out over it
          float R = halfs.x;
          edge = r - R;
          float a = atan(vAt.x, vAt.y) + uTime * 0.12;
          float k = 3.14159265 / 6.0;
          // one arm folded over all six: along it, off it, and three pairs of barbs
          float b = abs(mod(a + k, 2.0 * k) - k);
          vec2 arm = r * vec2(cos(b), sin(b)) / R;
          // (the fold jumps from arm to arm, so how soft an edge is comes from the ground)
          float barbs = 1.0, soft = fwidth(r) + 1e-4;
          for (int i = 0; i < 3; i++) {
            float at = 0.38 + 0.15 * float(i);
            if (arm.y < 0.17 - 0.03 * float(i)) barbs = min(barbs, abs(arm.x - at - arm.y * 0.7));
          }
          float g = max(line(r - R * 0.86, 0.035), line(r - R * 0.3, 0.03));
          g = max(g, max(line(arm.y * R, 0.035) * step(0.3, arm.x), smoothstep(0.03 + soft, 0.03, barbs * R)) * step(r, R * 0.86));
          g = max(g, line(sin(a * 12.0) * 0.5, 0.16) * step(R * 0.9, r) * step(r, R * 0.97));
          float pulse = (0.35 + 0.65 * ready) * (0.8 + 0.2 * sin(uTime * 2.4));
          float rime = on * smoothstep(on * (R + 0.3), on * (R + 0.3) - 0.5, r + (n - 0.5) * 0.8);
          c = vec4(vTone.rgb * pulse, g * (0.35 + 0.6 * ready));
          c = mix(c, vec4(mix(vec3(0.45, 0.68, 0.8), vec3(0.95), f), 0.9), rime);
          c.a = max(c.a, 0.28 * step(r, R));
        } else if (vLook.x > 2.5) {
          // the shaft, and arrows the way it throws
          float in1 = smoothstep(0.0, -0.05, box);
          float way = fract(vAt.y * 0.9 - abs(vAt.x) * 0.6 - uTime * (0.35 + on * 3.0));
          c = vec4(vec3(0.03, 0.04, 0.045) + vTone.rgb * smoothstep(0.75, 1.0, way) * (0.12 + 0.3 * ready + on), in1);
        }
        // the line round it: how far it is armed again, from the left to the right
        float full = step((vAt.x / (halfs.x + ${RIM.toFixed(2)})) * 0.5 + 0.5, ready);
        float ring = line(edge - 0.2, 0.05) * mix(0.22, 0.9, full);
        c = mix(c, vec4(vTone.rgb, 1.0), ring);
        if (c.a < 0.01) discard;
        gl_FragColor = c;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  })
}

class Part {
  readonly mesh: THREE.InstancedMesh
  private n = 0

  constructor(root: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, shadows: boolean, max: number = MOST) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = shadows
    this.mesh.count = 0
    root.add(this.mesh)
  }

  put(m: THREE.Matrix4): number {
    this.mesh.setMatrixAt(this.n, m)
    return this.n++
  }

  end(): void {
    if (this.n) this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.count = this.n
    // (nobody asks the renderer to draw none)
    this.mesh.visible = this.n > 0
    this.n = 0
  }
}

type Parts = Record<'trough' | 'rune' | 'stakes' | 'rails' | 'hidden' | 'vent' | 'slats' | 'sheet', Part>

/** Looks somewhere for the renderer, once: the city hands it to nobody. */
interface View {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.Camera
}

export class TrapLooks {
  readonly group = new THREE.Group()
  private readonly parts: Parts
  private readonly works = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.12, name: 'siege-traps-works' })
  private readonly sheet: THREE.ShaderMaterial
  private readonly look: THREE.InstancedBufferAttribute
  private readonly tone: THREE.InstancedBufferAttribute
  private readonly tones = {} as Record<SiegeTrapKind, THREE.Color>
  private readonly time = { value: 0 }
  private readonly cards: Plumes | null
  private readonly scene: THREE.Scene | null
  private readonly before: THREE.Scene['onBeforeRender'] | null = null
  private view: View | null = null
  private state: 'waiting' | 'compiling' | 'shown' = 'waiting'
  private gone = false
  /** how far each pad's trap is on, 0-1, eased; and the cards it is owed */
  private readonly on = new Map<string, { on: number; owed: number }>()
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3(1, 1, 1)

  constructor(parent: THREE.Object3D, cards: Plumes | null, shadows: boolean) {
    this.cards = cards
    this.group.name = 'siege-tower-traps'
    this.group.visible = false
    this.sheet = sheetMaterial(this.time)
    const rock = rockMaterial()
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-LIE)
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.tone = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)
    flat.setAttribute('aLook', this.look)
    flat.setAttribute('aTone', this.tone)
    const { group, works } = this
    this.parts = {
      trough: new Part(group, trough(), works, shadows), rune: new Part(group, runeStones(), works, shadows),
      stakes: new Part(group, stakes(), rock, shadows), rails: new Part(group, rails(), works, shadows), hidden: new Part(group, hidden(), rock, shadows),
      vent: new Part(group, vent(), works, shadows), slats: new Part(group, slat(), works, shadows, MOST * SLATS), sheet: new Part(group, flat, this.sheet, false),
    }
    for (const k of TRAP_KINDS) this.tones[k] = new THREE.Color(FACTION_COLORS[TRAPS[k].faction].accent)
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
        console.warn('siege-tower-traps: compiled when first drawn.', e)
        return this.show()
      }
    }
    for (const m of [this.works, this.sheet]) {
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

  /** Once a frame of the raid. */
  update(traps: readonly LaidTrap[], dt: number): void {
    if (this.gone) return
    if (this.state !== 'shown') this.compile()
    this.time.value = (this.time.value + dt) % 600
    const { parts, look, tone } = this
    for (const t of traps) {
      const s = TRAPS[t.kind]
      let l = this.on.get(t.id)
      if (!l) this.on.set(t.id, (l = { on: 0, owed: 0 }))
      const lit = t.phase === 'active' && t.t < s.active - (t.kind === 'oil-trough' ? 0.4 : 0.2)
      l.on = lit ? Math.min(1, l.on + dt / 0.12) : Math.max(0, l.on - dt / 0.7)
      const ready = readiness(t)
      const i = parts.sheet.put(this.at(t, 0.05))
      const c = this.tones[t.kind]
      look.setXYZW(i, TRAP_KINDS.indexOf(t.kind), l.on, ready, s.hz)
      tone.setXYZW(i, c.r, c.g, c.b, s.hx)
      if (t.kind === 'oil-trough') parts.trough.put(this.at(t, 0))
      else if (t.kind === 'snare-rune') parts.rune.put(this.at(t, 0))
      else if (t.kind === 'spike-barricade') {
        parts.stakes.put(this.at(t, 0))
        parts.rails.put(this.at(t, 0))
        if (l.on > 0) parts.hidden.put(this.at(t, (l.on * (2 - l.on) - 1) * 2.1))
      } else {
        parts.vent.put(this.at(t, 0))
        for (let k = 0; k < SLATS; k++) parts.slats.put(this.at(t, 0.13 + l.on * 0.08, -1 + k * 0.5, -l.on * (0.95 + 0.08 * Math.sin(this.time.value * 40 + k * 2))))
      }
      if (t.phase === 'active') this.burn(t, l, dt)
      else l.owed = 0
    }
    if (traps.length) look.needsUpdate = tone.needsUpdate = true
    for (const k in parts) parts[k as keyof Parts].end()
  }

  private at(t: LaidTrap, y: number, z = 0, tilt = 0): THREE.Matrix4 {
    this.q.setFromEuler(this.e.set(tilt, 0, 0))
    return this.m.compose(this.p.set(t.x, y, t.z + z), this.q, this.s)
  }

  // ---- fire, frost, dust and wind (cards; chance is for looks only) ----

  /** The moment it goes off. */
  burst(t: LaidTrap): void {
    const { cards } = this
    if (!cards || !this.shown) return
    const { hx, hz } = TRAPS[t.kind]
    const rnd = (k: number): number => (Math.random() - 0.5) * 2 * k
    if (t.kind === 'oil-trough') for (const x of [-1.6, 0, 1.6]) cards.fireball(t.x + x, 0.5, t.z, 0, 0.5, true)
    else if (t.kind === 'snare-rune') {
      cards.glow(t.x, 0.5, t.z, 0.35, 3.4, 0x9fdcff, 0.6)
      for (let i = cards.count(16); i > 0; i--) {
        const a = Math.random() * TAU
        const v = 2 + Math.random() * 1.6
        cards.smoke(t.x + Math.sin(a) * 0.6, 0.2, t.z + Math.cos(a) * 0.6, Math.sin(a) * v, 0.3, Math.cos(a) * v, 0.9 + Math.random() * 0.6, 0.8, 0, 0xe4f1f8, 0.45, 0)
      }
    } else if (t.kind === 'spike-barricade') {
      for (let i = cards.count(12); i > 0; i--) cards.smoke(t.x + rnd(hx), 0.2, t.z + 0.7 + rnd(0.3), rnd(0.8), 1 + Math.random() * 1.4, 1 + rnd(0.6), 0.8 + Math.random() * 0.5, 0.9, 0, 0x8a7556, 0.55, -0.6)
    } else {
      cards.coil(t.x, 0.3, t.z, 0.9, 9, 5, 0.6, 0.6, 0, 3.4, 0xeaf4f6, 0.6)
      for (let i = cards.count(12); i > 0; i--) cards.wisp(t.x + rnd(hx), 0.3, t.z + rnd(hz), 0, 3 + Math.random() * 3, 5 + Math.random() * 4, 0.5, 0.5, 0, 5, 0xeaf4f6, 0.75)
      for (let i = cards.count(6); i > 0; i--) cards.smoke(t.x + rnd(hx), 0.2, t.z + hz, rnd(1), 0.7, 3.5, 0.8, 0.8, 0, 0xa89a80, 0.4, 0)
    }
  }

  private burn(t: LaidTrap, l: { owed: number }, dt: number): void {
    const { cards } = this
    if (!cards || !this.shown) return
    const s = TRAPS[t.kind]
    const rate = t.kind === 'oil-trough' ? 30 * Math.min(1, (s.active - t.t) / 0.8 + 0.2) : t.kind === 'gust-vent' ? 14 : 0
    for (l.owed = Math.min(5, l.owed + rate * dt); l.owed >= 1; l.owed--) {
      if (cards.count(1) === 0) continue
      const x = (Math.random() - 0.5) * 2 * s.hx
      const z = (Math.random() - 0.5) * 2 * s.hz
      if (t.kind === 'gust-vent') cards.wisp(t.x + x, 0.3, t.z + z, 0, 4, 7, 0.4, 0.4, 0, 5, 0xeaf4f6, 0.6)
      else {
        cards.flame(t.x + x, 0.15, t.z + z, 0, 1 + Math.random() * 1.2, 0, 0.5 + Math.random() * 0.4, 0.8 + Math.random() * 0.5, 0, 1.9, 2.4)
        if (Math.random() < 0.14) cards.smoke(t.x + x, 1.8, t.z + z, 0.3, 1.5, 0.1, 1.8, 1.4, 0, 0x37302b, 0.4, 0.8)
      }
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    // (somebody's laid over ours stays, and goes on through it)
    if (this.scene && this.scene.onBeforeRender === this.seen && this.before) this.scene.onBeforeRender = this.before
    this.view = null
    this.group.removeFromParent()
    for (const k in this.parts) {
      const { mesh } = this.parts[k as keyof Parts]
      mesh.geometry.dispose()
      mesh.dispose()
    }
    // (the rock is the game's own and stays)
    this.works.dispose()
    this.sheet.dispose()
  }
}

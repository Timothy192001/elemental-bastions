/**
 * Draws the element behind every punch and kick (the rules are strike-fx.ts): trails that follow fists and feet, the
 * marks where a blow lands, and the particles thrown with them. Two draw calls for every fighter on the field together,
 * two programs, both compiled in the menu warm-up; nothing is made during a match, no lights are added.
 */
import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import { FIST, burstFor, coneDir, share } from './punch-fx.ts'
import type { KitFx } from './kit-run.ts'
import { EL_ID, MARK_ID, STRIKE, markFade, markRadius, strikeMarks, strikeSize, trailAlpha, type MarkSpec } from './strike-fx.ts'
import { surfaceAt } from './terrain.ts'
import { FLOW_GLSL, noiseUniform } from './element-glsl.ts'
import { BOLTLIGHT } from './fire-visuals.ts'
import { SHOCK_AIR, SHOCK_SPARK } from './shock-rings.ts'

export interface StrikeBlow {
  el: ElementId
  /** the second side is out: Stone, Ice, Lightning, Sky */
  second: boolean
  step: number
  kick: boolean
  finisher: boolean
  /** the fist or the foot (world), the ground under it, the way of the blow, the turn of its arc */
  x: number
  y: number
  z: number
  ground: number
  yaw: number
  roll: number
  /** the player's own: all of its particles */
  mine: boolean
}

interface Mark {
  m: MarkSpec
  el: number
  t: number
  seed: number
  x: number
  y: number
  z: number
  vx: number
  vz: number
  r: [number, number, number]
  u: [number, number, number]
}

interface Trail {
  id: number
  el: number
  kick: boolean
  /** newest first: the inner edge, the tip, its time */
  at: { bx: number; by: number; bz: number; tx: number; ty: number; tz: number; t: number }[]
  told: number
}

const NOISE = /* glsl */ `
  ${FLOW_GLSL}
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.1 + 3.7) * 0.3 + vn(p * 4.3 + 7.1) * 0.15; }
  // colour by heat, and how much of what is behind it hides (dust hides, flame only glows)
  vec4 paint(float el, float heat, float a) {
    vec3 c;
    float solid;
    if (el < 0.5) { c = mix(vec3(0.15, 0.11, 0.075), vec3(0.6, 0.5, 0.38), heat) * uLit; solid = 0.95; }
    else if (el < 1.5) { c = mix(vec3(0.012, 0.15, 0.2), vec3(0.8, 0.92, 0.94), heat) * uLit; solid = 0.85; }
    else if (el < 2.5) { c = ebFire(heat * 0.95); solid = 0.72; }
    else { c = ebWind(heat) * uLit; solid = 0.6; }
    return vec4(c * a, a * solid);
  }
`

const MARK_VERT = /* glsl */ `
  attribute vec3 iPos; attribute vec3 iR; attribute vec3 iU; attribute vec4 iA; attribute float iB;
  varying vec2 vP; varying vec4 vA; varying float vB;
  void main() {
    vP = position.xy * 1.15;
    vA = iA; vB = iB;
    gl_Position = projectionMatrix * viewMatrix * vec4(iPos + (iR * position.x + iU * position.y) * 1.15, 1.0);
  }`

// vA: kind, element, age 0..1, seed
const MARK_FRAG = /* glsl */ `
  uniform float uTime; uniform float uLit;
  varying vec2 vP; varying vec4 vA; varying float vB;
  ${NOISE}
  void main() {
    float d = length(vP);
    if (d > 1.12) discard;
    float ang = atan(vP.x, vP.y); // 0 = the way the arc bulges
    float el = vA.y, age = vA.z, sd = vA.w * 37.0;
    float a = 0.0, heat = 0.0;
    vec4 col;
    if (vA.x < 0.5) {
      // the arc: a crescent, thick in the middle, sharp at its ends; it sweeps in from one side
      float half_ = 1.75;
      float s = clamp(ang / half_, -1.0, 1.0);
      float thick = 0.40 * (1.0 - s * s) + 0.03;
      float outer = 1.0, inner = 1.0 - thick;
      float n = fbm(vec2(ang * 2.6 + sd, d * 3.5 - uTime * (el > 1.5 && el < 2.5 ? 5.0 : 2.0)));
      float body = smoothstep(inner - 0.04, inner + 0.10, d) * (1.0 - smoothstep(outer - 0.05, outer + 0.03, d - n * 0.05));
      float sweep = smoothstep(-0.2, 0.25, age * 5.0 - (s + 1.0) * 0.5);
      float v = clamp((d - inner) / max(0.03, thick), 0.0, 1.0);
      if (el < 0.5) { a = body * smoothstep(0.22, 0.6, n + v * 0.35); heat = n * 0.8 + step(0.80, h21(floor(vP * 34.0) + sd)) * 0.45; }
      else if (el < 1.5) { a = body * (0.5 + 0.5 * v) + body * smoothstep(0.78, 0.98, v) * 0.6; float w = fbm(vec2(ang * 9.0 - sd, d * 11.0 - uTime * 3.0)); a *= 0.55 + 0.6 * smoothstep(0.25, 0.6, w + v * 0.3); heat = clamp(smoothstep(0.62, 0.8, v * 0.75 + (w - 0.5) * 0.9 + (n - 0.5) * 0.4) + pow(w, 6.0) * 3.0 + 0.1 * v, 0.0, 1.0); }
      else if (el < 2.5) { a = body * smoothstep(0.25, 0.75, n + v * 0.45); heat = clamp(v * 0.9 + (n - 0.45) * 0.9, 0.0, 1.0); }
      else {
        // wind: thin lines slicing side by side, clear between them
        float lines = smoothstep(0.42, 0.78, vn(vec2(ang * 1.6 - uTime * 6.0 + sd, v * 6.0 + n * 1.6)));
        a = body * (0.08 + 0.5 * lines + 0.35 * smoothstep(0.86, 0.98, v) * smoothstep(0.3, 0.6, n)) * smoothstep(0.0, 0.2, v);
        heat = lines;
      }
      a *= sweep * smoothstep(1.0, 0.8, abs(s));
      col = paint(el, clamp(heat, 0.0, 1.0), clamp(a * vB, 0.0, 1.0));
    } else if (vA.x < 1.5) {
      // the ring running out
      float swirl = el > 2.5 ? ang * 1.0 + d * 3.0 - uTime * 9.0 : ang;
      float n = fbm(vec2(cos(swirl), sin(swirl)) * 2.2 + vec2(sd, d * 2.0 - uTime));
      float w = 0.34 * (1.0 - age * 0.6);
      float band = smoothstep(1.0 - w, 1.0 - w * 0.3, d + (n - 0.5) * 0.22) * (1.0 - smoothstep(0.94, 1.02, d + (n - 0.5) * 0.14));
      if (el < 0.5) { a = (band * 0.9 + (1.0 - smoothstep(0.1, 1.0, d)) * 0.22) * smoothstep(0.25, 0.6, n + 0.15); heat = n; }
      else if (el < 1.5) {
        // spray: the ring breaks into beads thrown outward
        float bead = smoothstep(0.35, 0.75, sin(ang * 13.0 + sd) * 0.5 + 0.5);
        a = band * (0.35 + 0.65 * bead); heat = 0.35 + 0.65 * bead;
      } else if (el < 2.5) { a = band * smoothstep(0.3, 0.7, n + 0.1); heat = n * 1.1; }
      else { a = band * smoothstep(0.42, 0.62, n) * 0.9; heat = n; }
      col = paint(el, clamp(heat, 0.0, 1.0), clamp(a * vB, 0.0, 1.0));
    } else if (vA.x < 2.5) {
      // the burst off the knuckles: ragged rays from the middle
      float n = fbm(vec2(cos(ang), sin(ang)) * 3.0 + sd);
      float r = 0.35 + 0.65 * n;
      a = 1.0 - smoothstep(r * 0.55, r, d);
      heat = 1.0 - d / r;
      // water and air burst in drops and rags (the particles), not in rays: only a breath of light is left of them
      if ((el > 0.5 && el < 1.5) || el > 2.5) a *= 0.3 * n;
      col = paint(el, clamp(heat * 1.2, 0.0, 1.0), clamp(a * vB, 0.0, 1.0));
    } else if (vA.x < 3.5) {
      // lightning: a few forks from the middle, another way every few frames
      float beat = floor(uTime * 26.0);
      float lit = 0.0;
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        float dir = (fi + h21(vec2(fi, sd + beat)) * 0.8) * 1.2566;
        float jag = (vn(vec2(d * 7.0 + fi * 9.0, beat + sd)) - 0.5) * 1.1 * d;
        float off = abs(sin(ang - dir - jag)) * d;
        float ahead_ = step(0.0, cos(ang - dir - jag));
        float reach = 0.55 + 0.45 * h21(vec2(fi + 3.0, beat));
        lit += ahead_ * (1.0 - smoothstep(0.0, reach, d)) * (0.012 / (off + 0.012) + 0.10 * (1.0 - smoothstep(0.0, 0.16, off)));
      }
      lit = min(lit, 1.6) * vB;
      col = vec4(ebBolt(clamp(lit, 0.0, 1.0)) * lit, min(lit, 1.0) * 0.45);
    } else {
      // frost: a six-pointed star, with little feathers on its arms
      float six = abs(mod(ang + 0.5236, 1.0472) - 0.5236);
      float off = d * sin(six);
      float along = d * cos(six);
      float arm = (1.0 - smoothstep(0.0, 0.055 * (1.2 - along), off)) * (1.0 - smoothstep(0.75, 1.0, along));
      float barb = 1.0 - smoothstep(0.0, 0.03, abs(off - abs(fract(along * 4.0) - 0.0) * 0.16));
      a = clamp(arm + barb * step(off, 0.16) * (1.0 - smoothstep(0.5, 0.9, along)) * 0.8 + (1.0 - smoothstep(0.0, 0.28, d)) * 0.8, 0.0, 1.0) * vB;
      col = vec4(mix(vec3(0.45, 0.85, 1.15), vec3(1.25, 1.35, 1.4), clamp(arm, 0.0, 1.0)) * a, a * 0.35);
    }
    if (max(col.a, max(col.r, col.b)) < 0.004) discard;
    gl_FragColor = col;
  }`

const TRAIL_VERT = /* glsl */ `
  attribute vec4 aT; // along 0..1 (0 = at the limb), across 0..1 (1 = the tip's side), alpha, element
  varying vec4 vT;
  void main() { vT = aT; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`

const TRAIL_FRAG = /* glsl */ `
  uniform float uTime; uniform float uLit;
  varying vec4 vT;
  ${NOISE}
  void main() {
    float u = vT.x, v = vT.y, el = vT.w;
    float edge = smoothstep(0.0, 0.35, v);
    float n = fbm(vec2(u * 7.0 - uTime * 3.0, v * 3.0 + uTime));
    float a, heat;
    if (el < 0.5) { a = edge * smoothstep(0.3, 0.7, n + v * 0.25); heat = n; }
    else if (el < 1.5) { a = edge * (0.45 + 0.55 * v); heat = smoothstep(0.7, 1.0, v + (n - 0.5) * 0.4); }
    else if (el < 2.5) { a = edge * smoothstep(0.2, 0.8, n + v * 0.5 - u * 0.25); heat = v * (1.0 - u * 0.7) + (n - 0.5) * 0.5; }
    else { float l = smoothstep(0.42, 0.78, vn(vec2(u * 4.0 - uTime * 7.0, v * 6.0 + n * 1.5))); a = edge * (1.0 - smoothstep(0.75, 1.0, v)) * (0.06 + 0.6 * l); heat = l; }
    vec4 col = paint(el, clamp(heat, 0.0, 1.0), clamp(a * vT.z, 0.0, 1.0));
    if (max(col.a, max(col.r, col.b)) < 0.004) discard;
    gl_FragColor = col;
  }`

function material(vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    // premultiplied: one program both glows (flame) and hides (dust)
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
  })
}

const rnd = (a: number): number => (Math.random() - 0.5) * 2 * a

export class StrikeVisuals {
  private marks: Mark[] = []
  private trails: Trail[] = []
  private time = 0
  private tier: 'low' | 'medium' | 'high' = 'high'
  private others = 0
  private readonly uniforms = { uTime: { value: 0 }, uLit: { value: 1 }, uNoise: noiseUniform() }
  private readonly markMesh: THREE.Mesh
  private readonly markGeo = new THREE.InstancedBufferGeometry()
  private readonly trailMesh: THREE.Mesh
  private readonly trailGeo = new THREE.BufferGeometry()
  private readonly iPos: THREE.InstancedBufferAttribute
  private readonly iR: THREE.InstancedBufferAttribute
  private readonly iU: THREE.InstancedBufferAttribute
  private readonly iA: THREE.InstancedBufferAttribute
  private readonly iB: THREE.InstancedBufferAttribute
  private readonly tPos: THREE.BufferAttribute
  private readonly tT: THREE.BufferAttribute
  /** since the start: blows shown per element, marks made, trails begun, blows shown for others than the player */
  readonly made = { blows: { earth: 0, water: 0, fire: 0, air: 0 } as Record<ElementId, number>, kicks: 0, finishers: 0, marks: 0, trails: 0, others: 0 }

  constructor(scene: THREE.Scene, private readonly fxs: KitFx) {
    const inst = (n: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(STRIKE.marks * n), n)
      a.setUsage(THREE.DynamicDrawUsage)
      return a
    }
    const g = this.markGeo
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('iPos', (this.iPos = inst(3)))
    g.setAttribute('iR', (this.iR = inst(3)))
    g.setAttribute('iU', (this.iU = inst(3)))
    g.setAttribute('iA', (this.iA = inst(4)))
    g.setAttribute('iB', (this.iB = inst(1)))
    g.instanceCount = 0
    this.markMesh = new THREE.Mesh(g, material(MARK_VERT, MARK_FRAG, this.uniforms))
    const N = STRIKE.trails.high * STRIKE.samples
    this.tPos = new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3)
    this.tT = new THREE.BufferAttribute(new Float32Array(N * 2 * 4), 4)
    this.tPos.setUsage(THREE.DynamicDrawUsage)
    this.tT.setUsage(THREE.DynamicDrawUsage)
    const idx: number[] = []
    for (let t = 0; t < STRIKE.trails.high; t++) for (let i = 0; i < STRIKE.samples - 1; i++) {
      const k = (t * STRIKE.samples + i) * 2
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
    this.trailGeo.setAttribute('position', this.tPos)
    this.trailGeo.setAttribute('aT', this.tT)
    this.trailGeo.setIndex(idx)
    this.trailMesh = new THREE.Mesh(this.trailGeo, material(TRAIL_VERT, TRAIL_FRAG, this.uniforms))
    for (const m of [this.trailMesh, this.markMesh]) {
      m.visible = false
      m.frustumCulled = false
      m.renderOrder = 7
      scene.add(m)
    }
    this.trailMesh.userData.strike = 'trails'
    this.markMesh.userData.strike = 'marks'
  }

  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.tier = tier
  }

  /** The scene's own light (0..1): dust, water and wind are only as bright as the day. */
  setLight(lit: number): void {
    this.uniforms.uLit.value = Math.min(1, Math.max(0.28, lit))
  }

  /** The striking limb is here now (`base`: its elbow or knee): the trail goes on from where it was. */
  trail(id: number, el: ElementId, kick: boolean, base: THREE.Vector3, tip: THREE.Vector3): void {
    let t = this.trails.find((q) => q.id === id)
    if (t && (t.kick !== kick || this.time - t.told > 0.12)) {
      this.trails.splice(this.trails.indexOf(t), 1)
      t = undefined
    }
    if (!t) {
      if (this.trails.length >= STRIKE.trails[this.tier]) return
      this.trails.push((t = { id, el: EL_ID[el], kick, at: [], told: this.time }))
      this.made.trails++
    }
    t.el = EL_ID[el]
    t.told = this.time
    const last = t.at[0]
    if (last && Math.hypot(tip.x - last.tx, tip.y - last.ty, tip.z - last.tz) < 0.015) return
    const c = kick ? STRIKE.trailCover.foot : STRIKE.trailCover.fist
    t.at.unshift({
      bx: tip.x + (base.x - tip.x) * c, by: tip.y + (base.y - tip.y) * c, bz: tip.z + (base.z - tip.z) * c,
      tx: tip.x + (tip.x - base.x) * 0.12, ty: tip.y + (tip.y - base.y) * 0.12, tz: tip.z + (tip.z - base.z) * 0.12, t: this.time,
    })
    if (t.at.length > STRIKE.samples) t.at.length = STRIKE.samples
  }

  /** A blow goes home (or cuts the air: the element is behind it all the same). `near`: worth its particles. */
  blow(o: StrikeBlow, near: boolean): void {
    this.made.blows[o.el]++
    if (o.kick) this.made.kicks++
    if (o.finisher) this.made.finishers++
    if (!o.mine) this.made.others++
    const f: [number, number, number] = [Math.sin(o.yaw), 0, Math.cos(o.yaw)]
    // to the right as one looks along the blow
    const r: [number, number, number] = [-f[2], 0, f[0]]
    for (const m of strikeMarks(o.el, o.kick, o.finisher, o.second)) {
      if (this.marks.length >= STRIKE.marks) this.marks.shift()
      const flat = m.plane === 'flat'
      const x = o.x + f[0] * m.ahead
      const z = o.z + f[2] * m.ahead
      // the arc leans: a kick's lies nearly level, a fist's stands nearly upright; both still show their face from behind
      const lean = m.plane === 'face' ? 0.15 : o.kick ? 0.95 : 0.5
      const roll = m.kind === 'arc' ? o.roll : Math.random() * 6.28
      const up: [number, number, number] = flat ? f : [f[0] * Math.sin(lean), Math.cos(lean), f[2] * Math.sin(lean)]
      const c = Math.cos(roll)
      const s = Math.sin(roll)
      this.marks.push({
        m, el: EL_ID[o.el], t: 0, seed: Math.random(), x, y: flat ? surfaceAt(x, z) + 0.06 : o.y, z, vx: f[0] * m.drift, vz: f[2] * m.drift,
        r: [r[0] * c - up[0] * s, r[1] * c - up[1] * s, r[2] * c - up[2] * s],
        u: [up[0] * c + r[0] * s, up[1] * c + r[1] * s, up[2] * c + r[2] * s],
      })
      this.made.marks++
    }
    if (near && (o.mine || this.others++ < STRIKE.perTick)) this.throwOut(o, f)
  }

  /** The particles: chips and dust, spray and frost, flame and sparks, wind and leaves. */
  private throwOut(o: StrikeBlow, f: readonly number[]): void {
    const { fx, smoke, fire, water, earth, air } = this.fxs
    const { x, y, z, ground: g } = o
    const b = burstFor(o.el, o.step)
    const k = (o.mine ? 1 : STRIKE.others) * (o.kick ? 1.2 : 1)
    const size = strikeSize(o.kick, o.finisher)
    const few = (n: number): number => Math.max(1, Math.round(n * k))
    const tier = this.tier === 'low' ? 0 : this.tier === 'medium' ? 1 : 2
    const ex = x + f[0] * FIST.reach
    const ez = z + f[2] * FIST.reach
    // (flame and spray add up to white in front of the one who strikes: fewer and smaller, the arcs carry the shape)
    const thin = o.el === 'fire' ? 0.45 : o.el === 'water' ? 0.6 : 1
    for (let i = few(share(b.n, tier) * thin); i > 0; i--) {
      const [dx, dy, dz] = coneDir(o.yaw, b.spread, Math.random(), Math.random())
      const sp = b.speed * (0.7 + 0.5 * Math.random())
      const life = b.life * (0.7 + 0.6 * Math.random())
      const s = b.size * (0.7 + 0.6 * Math.random())
      if (o.el === 'fire') fx.jet(x + dx * 0.25, y + dy * 0.25, z + dz * 0.25, dx * sp, dy * sp + 0.4, dz * sp, life, s * 0.75)
      else if (o.el === 'earth') fx.grit(x, y, z, dx * sp, dy * sp + 1.5, dz * sp, g)
      else if (o.el === 'air') smoke.mist(x, y, z, dx * sp, dy * sp, dz * sp, life, s)
      else if (i % 4) fx.droplet(x, y, z, dx * sp * 0.6, dy * sp + 1.2, dz * sp * 0.6, g)
      else fx.spray(x, y, z, dx * sp, dy * sp + 0.4, dz * sp, life, s * 0.6)
    }
    if (o.el === 'fire') {
      if (o.mine) fire.flash(x + f[0] * 0.6, y, z + f[2] * 0.6, 4 + 2 * size, 5, o.second ? BOLTLIGHT : undefined)
      if (o.second) {
        // Lightning: it jumps on from the knuckles and runs away over the ground
        const s = Math.random() < 0.5 ? 1 : -1
        fire.arcs.corona(x + f[0] * 0.4, y, z + f[2] * 0.4, 0.55 * size, 0.18)
        fire.arcs.strike(x, y, z, x + f[0] * 1.5 * size + f[2] * 0.5 * s, y + rnd(0.5), z + f[2] * 1.5 * size - f[0] * 0.5 * s, { thick: 0.022, branches: 3, micro: 1, life: 0.24, stray: 1.4 })
        if (o.kick || o.finisher) fire.arcs.crackle(ex, ez, 1.4 * size, 4)
        if (o.finisher) air.shocks.ground(SHOCK_SPARK, ex, ez, 2.2, 0.9, 0.32)
        for (let i = few(fire.count(6 * size)); i > 0; i--) fx.spark(x, y, z, f[0] * 4 + rnd(4), 0.8 + Math.random() * 3.5, f[2] * 4 + rnd(4), g, 0x9fe4ff)
      }
      for (let i = few(fire.count(5 * size)); i > 0; i--) fx.spark(x, y, z, f[0] * 3 + rnd(3), 0.8 + Math.random() * 3, f[2] * 3 + rnd(3), g)
      for (let i = few(fire.count(3 * size)); i > 0; i--) fx.emberFall(x, y, z, f[0] * 1.6 + rnd(1.4), 0.6 + Math.random() * 1.6, f[2] * 1.6 + rnd(1.4), g)
      if (o.kick) smoke.smoke(x + f[0] * 0.5, y, z + f[2] * 0.5, f[0] * 1.5, 0.6, f[2] * 1.5, 0.9, 16, 0.35)
    } else if (o.el === 'water') {
      water.splash(x + f[0] * 0.5, y, z + f[2] * 0.5, 0.17 * size, g, y - g < 0.5)
      for (let i = few(water.count((o.second ? 7 : 2) * size)); i > 0; i--) fx.glint(x + rnd(0.3), y + rnd(0.3), z + rnd(0.3), f[0] * 1.5 + rnd(1), rnd(0.8), f[2] * 1.5 + rnd(1), 0.3 + Math.random() * 0.25, 7 + Math.random() * 6)
      if (o.second || o.finisher) water.shatter(x + f[0] * 0.2, y, z + f[2] * 0.2, 0.22 * size, g)
    } else if (o.el === 'earth') {
      earth.chunksAt(x, y, z, few((o.finisher ? 6 : 3) + (o.kick ? 1 : 0)), (o.second ? 0.2 : 0.15) * size ** 0.5, 6, 1.8, f[0], f[2])
      earth.puff(x + f[0] * 0.3, y - 0.05, z + f[2] * 0.3, f[0] * 2, 0.4, f[2] * 2, 0.55 * size)
      earth.puff(x + f[0] * 0.8, y - 0.2, z + f[2] * 0.8, f[0] * 2.4, 0.5, f[2] * 2.4, 0.6 * size)
      earth.dustBurst(x + f[0] * 0.5, z + f[2] * 0.5, few(4 * size), 0.9 * size, 0.6)
      if (o.mine) earth.grit(x + f[0] * 0.5, g + 0.08, z + f[2] * 0.5, Math.round(4 * size), 1.6, 1.6)
    } else {
      air.ripple(x + f[0] * 0.5, y, z + f[2] * 0.5, 'gust', Math.min(1, 0.5 * size))
      this.press(ex, ez, Math.min(1, 0.6 * size))
      air.shocks.facing(SHOCK_AIR, x + f[0] * 0.6, y, z + f[2] * 0.6, o.yaw, 0.75 * size, o.finisher ? 1 : 0.7, 0.26)
      for (let i = few(air.count(3 * size, 'dust')); i > 0; i--) air.dust(ex + rnd(0.5), ez + rnd(0.5), f[0] * 4, f[2] * 4, 0.8)
      for (let i = few(air.count(2 * size, 'leaves')); i > 0; i--) air.leaf(x + rnd(0.3), g + 0.4, z + rnd(0.3), f[0] * 5 + rnd(1.5), 1 + Math.random() * 1.6, f[2] * 5 + rnd(1.5))
    }
  }

  /** the grass ahead bends (set by game.ts) */
  press: (x: number, z: number, k: number) => void = () => {}

  /** Once a tick, on the fight's own time. */
  update(dt: number): void {
    this.time += dt
    this.others = 0
    let n = 0
    for (const m of this.marks) {
      m.t += dt
      if (m.t >= m.m.life) continue
      m.x += m.vx * dt
      m.z += m.vz * dt
      this.marks[n++] = m
    }
    this.marks.length = n
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const at = this.trails[i].at
      while (at.length && this.time - at[at.length - 1].t > STRIKE.trailLife) at.pop()
      if (!at.length && this.time - this.trails[i].told > 0.05) this.trails.splice(i, 1)
    }
  }

  /** Once a frame. */
  draw(): void {
    this.uniforms.uTime.value = this.time % 1000
    let n = 0
    for (const q of this.marks) {
      const u = q.t / q.m.life
      const r = markRadius(q.m, u)
      this.iPos.setXYZ(n, q.x, q.y, q.z)
      this.iR.setXYZ(n, q.r[0] * r, q.r[1] * r, q.r[2] * r)
      this.iU.setXYZ(n, q.u[0] * r, q.u[1] * r, q.u[2] * r)
      this.iA.setXYZW(n, MARK_ID[q.m.kind], q.el, u, q.seed)
      this.iB.setX(n, markFade(q.m, u))
      n++
    }
    this.markGeo.instanceCount = n
    this.markMesh.visible = n > 0
    if (n) for (const a of [this.iPos, this.iR, this.iU, this.iA, this.iB]) a.needsUpdate = true
    const T = this.trails.length
    this.trailMesh.visible = T > 0
    if (!T) return
    const S = STRIKE.samples
    this.trails.forEach((t, i) => {
      for (let j = 0; j < S; j++) {
        // (places not used yet lie on the last one: nothing to see there)
        const p = t.at[Math.min(j, t.at.length - 1)]
        const k = (i * S + j) * 2
        const a = p && j < t.at.length && t.at.length > 1 ? trailAlpha(this.time - p.t) : 0
        const u = Math.min(1, p ? (this.time - p.t) / STRIKE.trailLife : 1)
        this.tPos.setXYZ(k, p?.bx ?? 0, p?.by ?? -99, p?.bz ?? 0)
        this.tPos.setXYZ(k + 1, p?.tx ?? 0, p?.ty ?? -99, p?.tz ?? 0)
        this.tT.setXYZW(k, u, 0, a, t.el)
        this.tT.setXYZW(k + 1, u, 1, a, t.el)
      }
    })
    this.trailGeo.setDrawRange(0, T * (S - 1) * 6)
    this.tPos.needsUpdate = this.tT.needsUpdate = true
  }

  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    this.markMesh.visible = this.trailMesh.visible = true
    await renderer.compileAsync(scene, camera)
    this.markMesh.visible = this.trailMesh.visible = false
  }

  clear(): void {
    this.marks.length = this.trails.length = 0
    this.markGeo.instanceCount = 0
    this.markMesh.visible = this.trailMesh.visible = false
  }

  info(): { marks: number; trails: number; lit: number; made: StrikeVisuals['made'] } {
    return { marks: this.marks.length, trails: this.trails.length, lit: +this.uniforms.uLit.value.toFixed(2), made: { ...this.made, blows: { ...this.made.blows } } }
  }
}

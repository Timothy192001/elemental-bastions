// The cauldrons as they are seen: two cranes, two pots, what is in them, what runs out and what lies on the ground. Five draw
// calls, two materials, no light. All of it is in the scene from the fight's start, so nothing is compiled as it is poured,
// and nothing is allocated in a frame. Decides nothing. Steam and fire are cards of the game's own pool.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { noiseUniform } from '../../game/element-glsl.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { HANG, LIP, VATS, type Cauldrons, type Gate } from './rules.ts'
import { cranes, pot } from './shapes.ts'

/** What it looks like: in the shade, where it seethes, how much it glows, how clear it is; its steam. */
const LOOK: Readonly<Record<FactionId, { deep: number; hot: number; glow: number; clear: number; steam: number }>> = {
  stone: { deep: 0x3a2106, hot: 0xb06a14, glow: 0.75, clear: 0.93, steam: 0xcfc4ae },
  flame: { deep: 0x4a0d02, hot: 0xff7a18, glow: 2, clear: 1, steam: 0x4a423e },
  tide: { deep: 0x1d6d86, hot: 0xd9f6ff, glow: 0.8, clear: 0.82, steam: 0xeef8fb },
  gale: { deep: 0x2c2a33, hot: 0xffe28a, glow: 1.1, clear: 0.96, steam: 0xdcdad0 },
}
/** The pool goes on fading so long after its last beat (s). */
const FADE = 3
const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}
const rnd = (k: number): number => (Math.random() - 0.5) * 2 * k
const glf = (n: number): string => n.toFixed(3)

// one shader for all three: what is in the pot (0), what falls (1), what lies there (2)
const liquid = (f: FactionId): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  name: 'gate-cauldrons-liquid',
  uniforms: {
    uNoise: noiseUniform(), uTime: { value: 0 }, uDeep: { value: new THREE.Color(LOOK[f].deep) }, uHot: { value: new THREE.Color(LOOK[f].hot) },
    uGlow: { value: LOOK[f].glow }, uClear: { value: LOOK[f].clear },
    /** seconds since the first and the last of it left the lip */
    uRun: { value: new THREE.Vector2() },
    /** how far it has run on the ground, how hot it still is, what is left of it */
    uPool: { value: new THREE.Vector3() },
  },
  vertexShader: /* glsl */ `
    uniform float uTime;
    uniform vec2 uRun;
    uniform sampler2D uNoise;
    attribute float aKind;
    varying float vKind;
    varying vec2 vAt;
    varying float vEdge;
    void main() {
      vKind = aKind;
      vec3 p = position;
      vEdge = 0.0;
      if (aKind > 0.5 && aKind < 1.5) {
        // a rope of it: x, z go round, y is how far along, from the last drop to the first
        float a = mix(uRun.y, uRun.x, p.y);
        float w = texture2D(uNoise, vec2(p.x * 0.13 + instanceMatrix[3].x * 0.07, a * 0.55 - uTime * 0.9)).r - 0.5;
        float thin = smoothstep(0.0, 0.12, p.y) * smoothstep(0.0, 0.05, 1.0 - p.y);
        float wide = (0.26 + 0.62 * a + 0.5 * w * a) * mix(0.35, 1.0, thin);
        // (from the side it is seen on: going round it there would be a seam)
        vAt = vec2(p.x * 1.1 + p.z * 0.7, a * 2.2 - uTime * 1.6);
        vEdge = a;
        // (a little toward the middle of the way: that is where they stand)
        float side = sign(instanceMatrix[3].x);
        p = vec3(p.x * wide - side * 0.9 * a * a, -4.905 * a * a, p.z * (0.13 + 0.26 * a + 0.2 * w * a) + ${glf(LIP.out)} * a);
      } else vAt = p.xz;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uNoise;
    uniform float uTime, uGlow, uClear;
    uniform vec3 uDeep, uHot, uPool;
    varying float vKind;
    varying vec2 vAt;
    varying float vEdge;
    void main() {
      float heat, a = uClear;
      if (vKind > 0.5 && vKind < 1.5) {
        float n = texture2D(uNoise, vec2(vAt.x * 0.3, vAt.y * 0.22)).r;
        heat = smoothstep(0.35, 0.85, n) * 0.75;
        a *= 1.0 - smoothstep(0.55, 0.95, n) * smoothstep(0.5, 1.3, vEdge) * 0.7;
      } else {
        float n = texture2D(uNoise, vAt * 0.21 + vec2(uTime * 0.021, -uTime * 0.017)).r;
        float m = texture2D(uNoise, vAt * 0.47 - vec2(uTime * 0.05, uTime * 0.034)).g;
        // skin on top, parting over what seethes under it
        float fine = texture2D(uNoise, vAt * 1.1 + vec2(uTime * 0.06, uTime * 0.045)).b;
        float vein = 1.0 - min(1.0, abs(n * 0.5 + m * 0.5 - 0.5) * 5.5);
        heat = vein * vein * vein * 0.75 + m * fine * 0.55;
        if (vKind > 1.5) {
          vec2 q = vAt / vec2(${glf(VATS.half + 0.3)}, ${glf((VATS.reach + VATS.under) / 2)});
          float r = length(pow(abs(q), vec2(2.6))) + (n - 0.5) * 0.55 + (m - 0.5) * 0.2;
          float edge = uPool.x * 0.98 - r;
          a *= smoothstep(0.0, 0.1, edge) * uPool.z;
          heat = max(heat, smoothstep(0.16, 0.02, edge) * 0.55) * uPool.y;
        }
      }
      if (a < 0.02) discard;
      vec3 c = mix(uDeep, uHot * (0.55 + uGlow * heat), heat);
      gl_FragColor = vec4(c, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
})

function kindOf(g: THREE.BufferGeometry, kind: number): THREE.BufferGeometry {
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(kind), 1))
  return g
}

export interface LookOptions {
  /** height of the drawn ground in the world */
  ground: (x: number, z: number) => number
  /** what lies on that ground reaches so high (a road's paving) */
  lift: number
  shadows: boolean
  cards: () => Plumes | null
}

export class CauldronLooks {
  readonly group = new THREE.Group()
  private readonly vats: Cauldrons
  private readonly gate: Gate
  private readonly faction: FactionId
  private readonly o: LookOptions
  private readonly solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.15, name: 'gate-cauldrons' })
  private readonly wet: THREE.ShaderMaterial
  private readonly pots: THREE.InstancedMesh
  private readonly fill: THREE.InstancedMesh
  private readonly fallen: THREE.InstancedMesh
  private readonly pool: THREE.InstancedMesh
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3(1, 1, 1)
  private readonly axis = new THREE.Vector3(1, 0, 0)
  private tilt = -1
  private full = -1
  private time = 0
  private owed = 0
  private landed = 0

  constructor(vats: Cauldrons, o: LookOptions) {
    this.vats = vats
    this.o = o
    const gate = (this.gate = vats.front.gate)
    this.faction = vats.front.faction
    this.wet = liquid(this.faction)
    const { group } = this
    group.name = 'siege-gate-oil-cauldrons'
    group.position.set(gate.x, gate.deck, gate.z)
    if (gate.out < 0) group.rotation.y = Math.PI
    const still = new THREE.Mesh(cranes(this.faction), this.solid)
    still.castShadow = still.receiveShadow = o.shadows
    group.add(still)
    this.pots = this.put(new THREE.InstancedMesh(pot(), this.solid, 2))
    this.pots.castShadow = this.pots.receiveShadow = o.shadows
    this.fill = this.put(new THREE.InstancedMesh(kindOf(new THREE.CircleGeometry(HANG.radius * 0.88, 20).rotateX(-Math.PI / 2), 0), this.wet, 2))
    this.fallen = this.put(new THREE.InstancedMesh(kindOf(new THREE.CylinderGeometry(1, 1, 1, 10, 18, true).translate(0, 0.5, 0), 1), this.wet, 2))
    this.pool = this.put(new THREE.InstancedMesh(kindOf(this.sheet(), 2), this.wet, 1))
    this.pool.renderOrder = 1
    this.fill.renderOrder = 2
    this.fallen.renderOrder = 3
    this.fallen.count = this.pool.count = 0
    for (const i of [0, 1]) this.fallen.setMatrixAt(i, this.m.makeTranslation((i ? 1 : -1) * HANG.x, LIP.y, LIP.z))
    this.pool.setMatrixAt(0, this.m.makeTranslation(0, 0, (VATS.reach - VATS.under) / 2))
    this.landed = vats.pours
    this.pose(0, 1)
  }

  private put(mesh: THREE.InstancedMesh): THREE.InstancedMesh {
    // (the shader moves what falls: three cannot tell where it is)
    mesh.frustumCulled = false
    this.group.add(mesh)
    return mesh
  }

  /** The ground before the gate, laid on what is drawn there. */
  private sheet(): THREE.BufferGeometry {
    const { gate, o } = this
    const g = new THREE.PlaneGeometry((VATS.half + 0.6) * 2, VATS.reach + VATS.under + 0.4, 12, 6).rotateX(-Math.PI / 2)
    const at = g.getAttribute('position')
    const mid = (VATS.reach - VATS.under) / 2
    for (let i = 0; i < at.count; i++) at.setY(i, o.ground(gate.x + at.getX(i) * gate.out, gate.z + (at.getZ(i) + mid) * gate.out) + o.lift - gate.deck)
    return g
  }

  private pose(tilt: number, full: number): void {
    if (tilt === this.tilt && full === this.full) return
    this.tilt = tilt
    this.full = full
    const a = tilt * HANG.tilt
    this.q.setFromAxisAngle(this.axis, a)
    for (let i = 0; i < 2; i++) {
      const x = (i ? 1 : -1) * HANG.x
      this.pots.setMatrixAt(i, this.m.compose(this.p.set(x, HANG.y, HANG.z), this.q, this.s.setScalar(1)))
      // (it sinks, and is out of sight in a pot that hangs over)
      const up = -0.55 + 0.83 * full
      this.p.set(x, HANG.y + up * Math.cos(a), HANG.z + up * Math.sin(a))
      this.fill.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(full > 0.02 ? 0.72 + 0.28 * full : 0)))
    }
    this.pots.instanceMatrix.needsUpdate = this.fill.instanceMatrix.needsUpdate = true
  }

  /** Once a frame. `standing`: what they hang from is there. */
  draw(standing: boolean): void {
    const { vats, wet } = this
    if (this.group.visible !== standing) this.group.visible = standing
    const dt = Math.min(0.1, Math.max(0, vats.time - this.time))
    this.time = vats.time
    if (!standing || dt === 0) return
    const { since, lands, brew } = vats
    const ready = since === Infinity
    const { tip, runs, cooldown } = VATS
    const air = ready ? 0 : since - tip
    const tilt = ready ? 0 : air < 0 ? smooth(since / tip) : 1 - smooth((air - runs - 0.2) / 1.6)
    const full = ready ? 1 : air < 0 ? 1 : air < runs ? 1 - air / runs : smooth((since - cooldown * 0.55) / (cooldown * 0.4))
    this.pose(tilt, full)
    const u = wet.uniforms
    u.uTime.value = vats.time % 600
    const falls = !ready && air > 0 && air < runs + vats.fall
    if (falls) (u.uRun.value as THREE.Vector2).set(Math.min(air, vats.fall + 0.04), Math.max(0, air - runs))
    this.fallen.count = falls ? 2 : 0
    const lain = ready ? -1 : since - lands
    const time = brew.beats * VATS.every
    const lies = lain > 0 && lain < time + FADE
    if (lies) (u.uPool.value as THREE.Vector3).set(0.35 + 0.65 * smooth(lain / 0.9), 1 - 0.85 * smooth((lain - time + 0.8) / 1.6), 1 - smooth((lain - time) / FADE))
    this.pool.count = lies ? 1 : 0
    this.steam(dt, full, falls && air > vats.fall, lies && lain < time)
  }

  /** Cards, by chance: for looks only. */
  private steam(dt: number, full: number, splash: boolean, lies: boolean): void {
    const cards = this.o.cards()
    if (!cards) return
    const { gate, faction, vats } = this
    const { steam, hot } = LOOK[faction]
    const lie = this.o.ground(gate.x, gate.z + gate.out * 2.5)
    if (vats.pours !== this.landed && vats.since >= vats.lands) {
      this.landed = vats.pours
      for (const k of [-1, 1]) {
        cards.glow(gate.x + k * 2.9, lie + 0.8, gate.z + gate.out * 2.4, 0.4, 3.6, hot, 0.5)
        if (faction === 'flame') cards.fireball(gate.x + k * 2.9, lie + 0.5, gate.z + gate.out * 2.4, lie, 0.7, true)
      }
    }
    for (this.owed = Math.min(5, this.owed + (0.8 * full + (splash ? 34 : lies ? 15 : 0)) * dt); this.owed >= 1; this.owed--) {
      if (cards.count(1) === 0) continue
      if (splash || lies) {
        const x = gate.x + rnd(splash ? 3.9 : VATS.half * 0.95)
        const z = gate.z + gate.out * (splash ? 2.4 + rnd(0.7) : 2.4 + rnd(2.2))
        if (faction === 'flame' && Math.random() < 0.72) cards.flame(x, lie + 0.2, z, 0, 1.2 + Math.random() * 1.2, 0, 0.5 + Math.random() * 0.4, 0.8 + Math.random() * 0.5, lie, 2, 2.2)
        else cards.smoke(x, lie + 0.3, z, rnd(splash ? 1.8 : 0.4), splash ? 1.6 + Math.random() : 0.9, rnd(splash ? 1.8 : 0.4), 1.1 + Math.random() * 0.8, (splash ? 1.3 : 1.1) + Math.random() * 1.1, lie, steam, splash ? 0.34 : 0.2, 0.7)
      } else {
        const x = gate.x + (Math.random() < 0.5 ? -1 : 1) * HANG.x
        cards.smoke(x, gate.deck + HANG.y + 0.5, gate.z + gate.out * HANG.z, rnd(0.2), 0.8, rnd(0.2), 1.6 + Math.random(), 0.7 + Math.random() * 0.5, gate.deck, steam, 0.16, 0.6)
      }
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.group.children as THREE.Mesh[]) {
      o.geometry.dispose()
      if (o instanceof THREE.InstancedMesh) o.dispose()
    }
    this.solid.dispose()
    this.wet.dispose()
  }
}

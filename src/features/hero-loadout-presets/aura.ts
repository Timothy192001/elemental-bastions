// How an aura looks: motes round the hero and a ring of light on the ground, in the faction's element. Two draw calls at
// most and two small programs for all twelve; everything moves on the graphics card, a frame here only sets three numbers.
import * as THREE from 'three'
import { FACTION_IDS, makeRng, type FactionId } from '../../bases/core/index.ts'
import type { AuraId } from './rules.ts'

export const AURA = {
  motes: { full: 56, low: 28 },
  /** the ring's square on the ground, metres across, and how far over the boots' ground it lies */
  ring: { size: 2.3, up: 0.035 },
  /** seconds to come and to go */
  ease: 0.45,
  /** the pace with Reduce Motion */
  calm: 0.25,
} as const

/** The pale and the deep colour of each faction's light. */
const COLORS: Readonly<Record<FactionId, readonly [number, number]>> = {
  flame: [0xffd890, 0xff5a1c],
  tide: [0xd8f6ff, 0x2f9be0],
  stone: [0xd9ae68, 0x8a5a26],
  gale: [0xffffff, 0xa9d8dc],
}

// kinds: 0 flame, 1 tide, 2 stone, 3 gale
const MOTE_VERT = `
attribute vec4 aSeed;
uniform float uTime, uKind, uH;
varying float vA;
varying float vMix;
void main() {
  float t = fract(aSeed.x + uTime * (0.22 + 0.12 * aSeed.w));
  float a = aSeed.y * 6.2832;
  float r, y, s;
  if (uKind < 0.5) {
    a += uTime * 0.5 + t;
    r = mix(0.62, 0.36, t); y = 0.05 + t * 1.95; s = 0.075 * (1.0 - 0.7 * t);
    vA = smoothstep(0.0, 0.12, t) * (1.0 - t);
  } else if (uKind < 1.5) {
    a += uTime * 1.1 + t * 2.0;
    r = 0.62 + 0.07 * sin(uTime * 2.0 + aSeed.z * 9.0); y = 0.1 + 1.15 * aSeed.z + 0.12 * sin(uTime * 1.7 + aSeed.x * 6.2832); s = 0.062;
    vA = 0.9;
  } else if (uKind < 2.5) {
    a += uTime * 0.28;
    r = 0.6 + 0.24 * aSeed.z; y = 0.08 + 0.75 * aSeed.w * aSeed.w + 0.05 * sin(uTime * 1.2 + aSeed.x * 6.2832); s = 0.055;
    vA = 0.75;
  } else {
    a -= uTime * (1.9 + aSeed.w);
    r = 0.5 + 0.34 * aSeed.z; y = 0.15 + 1.65 * fract(aSeed.x + uTime * 0.09); s = 0.17;
    vA = 0.7 * smoothstep(0.15, 0.4, y) * (1.0 - smoothstep(1.4, 1.8, y));
  }
  s *= 0.65 + 0.7 * aSeed.w;
  vMix = aSeed.z;
  vec4 mv = modelViewMatrix * vec4(sin(a) * r, y, cos(a) * r, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(64.0, s * uH * 0.5 * projectionMatrix[1][1] / max(0.2, -mv.z));
}`
const MOTE_FRAG = `
uniform float uKind, uLevel;
uniform vec3 uPale, uDeep;
varying float vA;
varying float vMix;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float a;
  if (uKind > 2.5) a = max(0.0, 1.0 - length(p * vec2(1.0, 9.0)));
  else if (uKind > 1.5) a = 1.0 - smoothstep(0.55, 0.75, max(abs(p.x * 0.9 + p.y * 0.35), abs(p.y - p.x * 0.3)));
  else a = max(0.0, 1.0 - length(p));
  float core = a * a;
  a = clamp(a * 1.5, 0.0, 1.0) * vA * uLevel;
  if (a < 0.01) discard;
  vec3 c = mix(uDeep, uPale, clamp(core + vMix * 0.35, 0.0, 1.0));
  // (covers part of what is behind it, so that it also reads by day)
  gl_FragColor = vec4(c * a * (uKind > 1.5 && uKind < 2.5 ? 0.8 : 1.25), a * 0.7);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const RING_VERT = `
varying vec2 vP;
void main() {
  vP = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const RING_FRAG = `
uniform float uTime, uKind, uLevel;
uniform vec3 uPale, uDeep;
varying vec2 vP;
void main() {
  float r = length(vP);
  float w = atan(vP.y, vP.x);
  float line, glow = smoothstep(0.35, 0.72, r) * (1.0 - smoothstep(0.72, 1.0, r));
  if (uKind < 0.5) {
    float lick = 0.05 * sin(w * 9.0 + uTime * 2.6) + 0.035 * sin(w * 17.0 - uTime * 3.7);
    line = 1.0 - smoothstep(0.0, 0.075, abs(r - 0.76 - lick));
  } else if (uKind < 1.5) {
    float f = fract(uTime * 0.35);
    line = (1.0 - smoothstep(0.0, 0.035, abs(r - 0.78 + 0.015 * sin(w * 6.0 + uTime * 1.5))))
      + 0.7 * (1.0 - f) * (1.0 - smoothstep(0.0, 0.045, abs(r - 0.3 - f * 0.55)));
  } else if (uKind < 2.5) {
    float s = abs(fract((w + uTime * 0.12) * 1.90986) - 0.5);
    line = (1.0 - smoothstep(0.055, 0.075, abs(r - 0.76))) * (1.0 - smoothstep(0.36, 0.39, s));
  } else {
    float s = fract((w + uTime * 1.3) * 0.47746 + r * 0.6);
    line = s * s * (1.0 - smoothstep(0.0, 0.05, abs(r - 0.78))) + 0.6 * s * s * (1.0 - smoothstep(0.0, 0.035, abs(r - 0.6)));
  }
  float a = clamp(line * 0.85 + glow * 0.28, 0.0, 1.0) * uLevel;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uDeep, uPale, clamp(line * 0.7, 0.0, 1.0)) * a * 1.15, a * 0.6);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class HeroAura {
  readonly group = new THREE.Group()
  private readonly uniforms
  private readonly motes: THREE.Points
  private readonly ring: THREE.Mesh
  /** what is on, and what comes once that has gone */
  private shown: AuraId = 'none'
  private wanted: AuraId = 'none'
  private pace = 1

  constructor(faction: FactionId) {
    const [pale, deep] = COLORS[faction]
    this.uniforms = {
      uTime: { value: 0 }, uLevel: { value: 0 }, uH: { value: 720 }, uKind: { value: ['flame', 'tide', 'stone', 'gale'].indexOf(faction) },
      uPale: { value: new THREE.Color(pale) }, uDeep: { value: new THREE.Color(deep) },
    }
    const look = {
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    } as const
    const n = AURA.motes.full
    const rng = makeRng(7100 + FACTION_IDS.indexOf(faction))
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, () => rng()), 4))
    this.motes = new THREE.Points(geo, new THREE.ShaderMaterial({ ...look, vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG }))
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(AURA.ring.size, AURA.ring.size).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ ...look, vertexShader: RING_VERT, fragmentShader: RING_FRAG, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    )
    this.ring.position.y = AURA.ring.up
    this.motes.name = 'hero_aura_motes'
    this.ring.name = 'hero_aura_ring'
    const view = new THREE.Vector4()
    this.motes.onBeforeRender = (r) => {
      this.uniforms.uH.value = r.getCurrentViewport(view).w
    }
    // (the motes' real places are only known to the graphics card)
    this.motes.frustumCulled = false
    this.motes.renderOrder = 4
    this.ring.renderOrder = 3
    this.group.name = 'hero_aura'
    this.group.add(this.ring, this.motes)
    this.group.visible = false
  }

  /** `low`: fewer motes. `calm`: slow. */
  wear(aura: AuraId, low: boolean, calm: boolean): void {
    this.wanted = aura
    this.pace = calm ? AURA.calm : 1
    this.motes.geometry.setDrawRange(0, low ? AURA.motes.low : AURA.motes.full)
  }

  /** `seen`: is the hero drawn at all? */
  update(dt: number, seen: boolean): void {
    const { uLevel, uTime } = this.uniforms
    const on = this.shown === this.wanted && this.wanted !== 'none'
    const level = Math.min(1, Math.max(0, uLevel.value + (on ? dt : -dt) / AURA.ease))
    if (level === 0 && this.shown !== this.wanted) {
      this.shown = this.wanted
      this.motes.visible = this.shown === 'drift' || this.shown === 'mantle'
      this.ring.visible = this.shown === 'ring' || this.shown === 'mantle'
    }
    uLevel.value = level
    // (wraps after a good hour, before a phone's half floats would tell)
    uTime.value = (uTime.value + dt * this.pace) % 4096
    this.group.visible = seen && level > 0
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of [this.motes, this.ring]) {
      o.geometry.dispose()
      ;(o.material as THREE.Material).dispose()
    }
  }
}

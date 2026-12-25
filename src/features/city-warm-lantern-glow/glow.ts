// Everything that shines, in one additive draw call: flames, the halos round them, their light on the ground, the rooms
// behind the window glass and the light that falls out of them. No light source and no texture; what is lit, and how
// brightly, the shader works out from the city's hour and a handful of shared flickers.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { flameDrop } from './ironwork.ts'
import type { Pane } from './panes.ts'
import { CHANNELS, LIGHTING, LOOKS, markOf, type LanternPlan } from './rules.ts'

/** 0 flame, 1 halo, 2 light on the ground: cards round a point. 3 the glass itself. 4 a window's halo. */
const KIND = { flame: 0, halo: 1, ground: 2, glass: 3, spill: 4 } as const

const VERTEX = /* glsl */ `
attribute vec2 aCorner; // -1..1 over the card or the glass
attribute vec4 aCard;   // kind, half width, half height, seed (the glass has no size: 1 there for a house's)
attribute vec2 aBurn;   // which flicker, the level at which it is lit
uniform float uLamps, uFogK;
uniform float uFlicker[${CHANNELS}];
varying vec2 vP;
varying vec4 vCard; // kind, level, seed, flicker
void main() {
  vP = aCorner;
  float kind = aCard.x;
  float lit = smoothstep(0.0, 1.0, (uLamps - aBurn.y) / ${LIGHTING.over.toFixed(3)});
  float waver = uFlicker[int(aBurn.x + 0.5)];
  vec2 s = aCard.yz * step(0.004, lit);
  vec4 mv = viewMatrix * vec4(position, 1.0);
  if (kind < 0.5) {
    // stands upright whatever the eye does, and stretches as it burns up
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    vec3 across = normalize(cross(up, normalize(-mv.xyz)));
    float h = aCorner.y * 0.5 + 0.5;
    mv.xyz += across * (aCorner.x * s.x + (waver - 1.0) * 0.16 * h) + up * (h * 2.0 * waver - 0.6) * s.y;
  } else if (kind < 1.5) {
    // (towards the eye, or half of it would be cut off by its own lantern)
    mv.xyz += vec3(aCorner * s, 0.0) + normalize(-mv.xyz) * 0.26;
  } else if (kind < 2.5) {
    mv = viewMatrix * vec4(position + vec3(aCorner.x * s.x, 0.0, aCorner.y * s.y), 1.0);
  } else {
    if (kind > 3.5) mv.xyz += vec3(aCorner * s, 0.0);
    // off the glass; far houses are drawn flat, with their panes before the wall
    float away = length(mv.xyz);
    mv.xyz *= 1.0 - (0.012 + 0.45 * smoothstep(9.0, 22.0, away) * step(0.5, aCard.y + kind - 3.0)) / max(away, 1.0);
    if (lit < 0.004) mv.xyz = vec3(0.0, 0.0, 1.0);
  }
  float d = uFogK * length(mv.xyz);
  // (the towers are far off and behind the haze: more lamps burn there)
  float many = kind > 2.5 && kind < 3.5 && aCard.y < 0.5 ? 2.4 : 1.0;
  vCard = vec4(kind, many * lit * mix(waver, 1.0, kind > 2.5 ? 0.45 : 0.0) * exp(-d * d), aCard.w, waver);
  gl_Position = projectionMatrix * mv;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uFire, uRoom;
varying vec2 vP;
varying vec4 vCard;
void main() {
  float kind = vCard.x;
  float seed = vCard.z;
  vec3 c = uFire;
  float a;
  if (kind < 0.5) {
    float h = vP.y * 0.5 + 0.5;
    float wide = mix(0.95, 0.04, pow(h, 0.8)) * smoothstep(-0.02, 0.2, h);
    float heat = 1.0 - abs(vP.x) / max(wide, 0.02);
    a = smoothstep(0.0, 0.45, heat) * smoothstep(1.0, 0.7, h) * 1.7;
    c = mix(uFire, vec3(1.0, 0.86, 0.62), smoothstep(0.25, 0.9, heat) * (1.0 - h * 0.6));
  } else if (kind < 1.5) {
    float r = max(0.0, 1.0 - length(vP));
    // a tight glow in the cage, and a wide faint one in the air
    a = pow(r, 6.0) * 0.8 + r * r * 0.13;
  } else if (kind < 2.5) {
    float r = max(0.0, 1.0 - length(vP));
    c = mix(uFire, vec3(1.0, 0.8, 0.55), 0.35);
    a = r * r * (3.0 - 2.0 * r) * 0.17;
  } else if (kind < 3.5) {
    // a lamp stands somewhere in the room; the recess keeps the edges of the glass darker
    vec2 lamp = vec2(fract(seed * 7.13) - 0.5, -0.25 + 0.4 * fract(seed * 3.71));
    vec2 to = vP - lamp;
    vec2 edge = smoothstep(vec2(1.0), vec2(0.55), abs(vP));
    c = mix(uRoom, uFire, 0.35 * fract(seed * 5.3));
    a = (0.16 + 0.6 * exp(-dot(to, to) * 1.7)) * (0.35 + 0.65 * edge.x * edge.y) * (0.65 + 0.5 * fract(seed * 11.9));
  } else {
    float r = max(0.0, 1.0 - length(vP));
    c = uRoom;
    a = r * r * 0.17 * (0.6 + 0.6 * fract(seed * 11.9));
  }
  a *= vCard.y;
  if (a < 0.002) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= a;
}`

export interface GlowUniforms {
  uLamps: { value: number }
  uFogK: { value: number }
  uFlicker: { value: Float32Array }
  uFire: { value: THREE.Color }
  uRoom: { value: THREE.Color }
  [name: string]: THREE.IUniform
}

export function glowMaterial(faction: FactionId, flicker: Float32Array): { material: THREE.ShaderMaterial; uniforms: GlowUniforms } {
  const uniforms: GlowUniforms = {
    uLamps: { value: 0 }, uFogK: { value: 0 }, uFlicker: { value: flicker },
    uFire: { value: new THREE.Color(LOOKS[faction].fire) }, uRoom: { value: new THREE.Color(LOOKS[faction].room) },
  }
  const material = new THREE.ShaderMaterial({
    name: 'warm-lantern-glow', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  })
  return { material, uniforms }
}

/** The shining geometry of one district. `groundAt`: how high the street under a lantern is drawn. */
export function glowGeometry(faction: FactionId, plan: LanternPlan, panes: readonly Pane[], seed: number, groundAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const position: number[] = []
  const corner: number[] = []
  const card: number[] = []
  const burn: number[] = []
  const index: number[] = []
  const quad = (kind: number, x: number, y: number, z: number, w: number, h: number, salt: number, channel: number, mark: number): void => {
    const first = position.length / 3
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      position.push(x, y, z)
      corner.push(a, b)
      card.push(kind, w, h, salt)
      burn.push(channel, mark)
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  const rnd = makeRng(seed * 4409 + 13)
  const drop = flameDrop(LOOKS[faction])
  for (const { x, y, z, channel, mark } of plan.lanterns) {
    const fire = y - drop
    quad(KIND.flame, x, fire, z, 0.05, 0.1, 0, channel, mark)
    quad(KIND.halo, x, fire, z, 1.05, 1.05, 0, channel, mark)
    quad(KIND.ground, x, groundAt(x, z) + 0.05, z, 2.5, 2.5, 0, channel, mark)
  }
  for (const p of panes) {
    const salt = rnd()
    const channel = Math.floor(rnd() * CHANNELS)
    const mark = markOf(rnd())
    const first = position.length / 3
    const n = p.corners.length / 3
    for (let i = 0; i < n; i++) {
      position.push(p.corners[i * 3], p.corners[i * 3 + 1], p.corners[i * 3 + 2])
      corner.push(p.across[i * 2], p.across[i * 2 + 1])
      card.push(KIND.glass, p.house ? 1 : 0, 0, salt)
      burn.push(channel, mark)
      if (i > 1) index.push(first, first + i - 1, first + i)
    }
    // what falls out of it hangs in the air just before the wall
    const out = 0.3
    quad(KIND.spill, p.middle.x + p.normal.x * out, p.middle.y, p.middle.z + p.normal.z * out, p.half.w + 0.75, p.half.h + 0.75, salt, channel, mark)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2))
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 4))
  g.setAttribute('aBurn', new THREE.Float32BufferAttribute(burn, 2))
  g.setIndex(index)
  return g
}

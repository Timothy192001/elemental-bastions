// The creatures' surfaces. PBR throughout, with the wing beats, folded wings and swimming added in the vertex shader, so the
// game's lights, shadows, fog and sky reflections hold for them. Shared by every city; freed when the last one goes.
import * as THREE from 'three'
import { featherSurface, scaleSurface, wingSurface, type Surface } from './textures.ts'

/**
 * What `aAnim` means:
 *   bird    shoulder angle, wrist angle, wings shut 0..1, head dropped 0..1 (in the air: the tail's twist)
 *   insect  fore wing angle, hind wing angle, glow
 *   fish    the tail's phase, how wide it swings, the body's bend
 */
type Rig = 'bird' | 'insect' | 'fish' | 'plain'

const TURN = /* glsl */ `
vec2 ebwTurn(vec2 p, float a) { float s = sin(a), c = cos(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
`

const MOVE: Readonly<Record<Rig, { pars: string; body: string }>> = {
  plain: { pars: '', body: '' },
  bird: {
    pars: 'attribute vec3 aShut;\nattribute vec3 aShutN;\nuniform vec2 uHinge;\nuniform vec2 uNeck;',
    body: /* glsl */ `
      float ebwOut = abs(aRig.x);
      if (ebwOut > 0.0) {
        float side = sign(aRig.x);
        vec2 q = vec2(transformed.x * side - uHinge.x, transformed.y);
        vec2 n = vec2(objectNormal.x * side, objectNormal.y);
        // Up to the wrist the arm turns; past it the hand turns further.
        float hand = smoothstep(uHinge.y - 0.05, uHinge.y + 0.05, q.x);
        vec2 w = q - vec2(uHinge.y, 0.0);
        q = mix(q, vec2(uHinge.y, 0.0) + ebwTurn(w, aAnim.y), hand);
        n = ebwTurn(n, aAnim.x + aAnim.y * hand);
        q = ebwTurn(q, aAnim.x);
        vec3 open = vec3((q.x + uHinge.x) * side, q.y, transformed.z);
        transformed = mix(open, aShut, aAnim.z);
        objectNormal = normalize(mix(vec3(n.x * side, n.y, objectNormal.z), aShutN, aAnim.z) + 1e-5);
      } else if (aRig.y > 0.0) {
        // Down to the ground for a crumb; the neck stretches.
        float a = -aAnim.w * aAnim.z * 1.5 * aRig.y;
        vec2 q = ebwTurn(vec2(transformed.z, transformed.y) - uNeck, a);
        transformed.zy = q + uNeck;
        objectNormal.zy = ebwTurn(objectNormal.zy, a);
      } else if (aRig.z > 0.0) {
        // Legs drawn up into the belly in the air.
        transformed.y = mix(uNeck.y * 0.72, transformed.y, aAnim.z);
        transformed.z = mix(transformed.z - 0.08, transformed.z, aAnim.z);
      } else if (transformed.z < -0.36) {
        transformed.y += transformed.x * aAnim.w * (1.0 - aAnim.z) * 0.6;
      }`,
  },
  insect: {
    pars: 'varying float vGlow;',
    body: /* glsl */ `
      vGlow = aAnim.z;
      if (aRig.z > 0.0) {
        float side = aRig.x;
        float a = mix(aAnim.x, aAnim.y, aRig.y);
        vec2 q = vec2(transformed.x * side, transformed.y);
        // The wing gives a little toward its edge as it is pulled through the air.
        a -= 0.35 * cos(a) * a * smoothstep(0.1, 1.0, q.x) * 0.4;
        q = ebwTurn(q, a);
        transformed.xy = vec2(q.x * side, q.y);
        vec2 n = ebwTurn(vec2(objectNormal.x * side, objectNormal.y), a);
        objectNormal.xy = vec2(n.x * side, n.y);
      }`,
  },
  fish: {
    pars: '',
    body: /* glsl */ `
      float k = aRig.x;
      float reach = aAnim.y * (0.012 + 0.11 * k * k);
      float at = aAnim.x - k * 4.6;
      transformed.x += sin(at) * reach + aAnim.z * 0.22 * (k - 0.4) * (k - 0.4);
      objectNormal = normalize(objectNormal + vec3(0.0, 0.0, 1.0) * objectNormal.x * (cos(at) * reach * -4.6));`,
  },
}

/** Puts the movement in before three.js reads the corner, the same in the shadow's own material. */
function animate(mat: THREE.Material, rig: Rig, uniforms: Record<string, THREE.IUniform>, depth: boolean): void {
  const { pars, body } = MOVE[rig]
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aAnim;\nattribute vec3 aRig;\n${pars}\n${TURN}`)
    if (depth) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 objectNormal = normal;\n${body}`)
    else
      // The normal is wanted first, so the corner is moved there and handed on.
      s.vertexShader = s.vertexShader
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvec3 transformed = position;\n${body}`)
        .replace('#include <begin_vertex>', '')
    if (rig === 'insect' && !depth)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGlow;')
  }
  mat.customProgramCacheKey = () => `eb-wildlife-${rig}${depth ? '-depth' : ''}`
}

const CARD_VERT = /* glsl */ `
attribute vec4 aAnim;
varying vec2 vP;
varying vec4 vAnim;
varying float vNear;
#ifdef USE_INSTANCING_COLOR
varying vec3 vTint;
#endif
void main() {
  vP = uv * 2.0 - 1.0;
  vAnim = aAnim;
#ifdef USE_INSTANCING_COLOR
  vTint = instanceColor;
#endif
#ifdef FLAT
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
#else
  vec4 mv = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
  mv.xy += position.xy * length(instanceMatrix[0].xyz) * vec2(1.0, 1.0 + 0.5 * aAnim.z);
#endif
  // Gone well before the city's haze, so it needs no fog of its own.
  vNear = 1.0 - smoothstep(45.0, 85.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`
const CARD_END = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const CARD_FRAG = {
  /** A spark: a hot middle in a soft halo. */
  ember: /* glsl */ `
varying vec2 vP; varying vec4 vAnim; varying float vNear; varying vec3 vTint;
void main() {
  float d = length(vP);
  float hot = exp(-d * d * 26.0);
  float halo = max(0.0, exp(-d * d * 5.0) - 0.0067);
  vec3 c = vTint * halo * 0.55 + mix(vTint, vec3(1.0, 0.86, 0.6), 0.7) * hot * 2.6;
  gl_FragColor = vec4(c * vAnim.x * vNear, 1.0);${CARD_END}`,
  /** Frost hanging in the air: torn veils round a small bright heart, thinning out below. */
  wisp: /* glsl */ `
varying vec2 vP; varying vec4 vAnim; varying float vNear; varying vec3 vTint;
uniform float uTime;
float h(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float t = uTime * 0.35 + vAnim.y * 7.0;
  vec2 p = vP;
  float low = smoothstep(0.35, -1.0, p.y);
  p.x += (n(vec2(p.y * 2.2 - t * 1.4, vAnim.y)) - 0.5) * (0.35 + low * 0.9);
  vec2 heart = p - vec2(0.0, 0.32);
  heart.y *= heart.y < 0.0 ? 0.62 : 1.25;
  float d = length(heart);
  float veil = n(vec2(p.x * 3.4, p.y * 2.6 + t * 1.2) + vAnim.y * 11.0) * 0.6 + n(vec2(p.x * 8.0, p.y * 6.0 + t * 1.9) + vAnim.y * 5.0) * 0.4;
  float mist = smoothstep(0.92, 0.08, d + (veil - 0.5) * 0.75);
  float frame = smoothstep(1.0, 0.72, length(vP));
  vec3 c = vTint * mist * veil * veil * 0.5 + vTint * exp(-d * d * 14.0) * 0.16 + vec3(0.88, 0.97, 1.0) * exp(-d * d * 420.0) * 0.9;
  gl_FragColor = vec4(c * frame * vAnim.x * vNear, 1.0);${CARD_END}`,
  /** Rings running out over the water: light on their near side, dark on the far one, foam at the first. */
  ring: /* glsl */ `
varying vec2 vP; varying vec4 vAnim; varying float vNear;
void main() {
  float d = length(vP);
  float front = 0.12 + 0.82 * sqrt(vAnim.x);
  float wave = 0.0;
  for (int i = 0; i < 3; i++) {
    float x = (d - front + float(i) * 0.17) / 0.045;
    wave += exp(-x * x) * (1.0 - float(i) * 0.28) * step(float(i) * 0.17, front);
  }
  float foam = exp(-d * d * 14.0) * smoothstep(0.35, 0.0, vAnim.x);
  float a = (wave * 0.42 + foam * 0.7) * (1.0 - vAnim.x) * (1.0 - smoothstep(0.88, 1.0, d)) * vAnim.y * vNear;
  float lit = 0.62 + 0.38 * dot(normalize(vP + 1e-4), vec2(-0.6, 0.8));
  gl_FragColor = vec4(mix(vec3(0.3, 0.4, 0.46), vec3(0.86, 0.93, 0.96), clamp(lit + foam, 0.0, 1.0)) * vAnim.z, a);${CARD_END}`,
  /** The dark under a bird on the ground; it thins and spreads as the bird goes up. */
  shade: /* glsl */ `
varying vec2 vP; varying vec4 vAnim; varying float vNear;
void main() {
  float d = length(vP);
  gl_FragColor = vec4(vec3(0.0), vAnim.x * smoothstep(1.0, 0.1, d) * vNear);${CARD_END}`,
} as const

export type CardKind = keyof typeof CARD_FRAG

function card(kind: CardKind, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  const flat = kind === 'ring' || kind === 'shade'
  const m = new THREE.ShaderMaterial({
    uniforms, vertexShader: CARD_VERT, fragmentShader: CARD_FRAG[kind], defines: flat ? { FLAT: '' } : {},
    transparent: true, depthWrite: false, blending: flat ? THREE.NormalBlending : THREE.AdditiveBlending,
  })
  if (flat) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  return m
}

export type SkinKind = 'kite' | 'swift' | 'dove' | 'moth' | 'butterfly' | 'fish' | 'petal' | 'shard' | 'drop'
export interface Skin { material: THREE.Material; /** for its shadow, where it can throw one */ depth?: THREE.Material }

const TEXTURES = {
  feather: featherSurface,
  scale: scaleSurface,
  butterfly: () => wingSurface('butterfly'),
  moth: () => wingSurface('moth'),
}

/** One set for all cities. Whoever `take`s must `give` back. */
class Wardrobe {
  private readonly made = new Map<string, { item: unknown; free: () => void }>()
  private users = 0

  take(): this {
    this.users++
    return this
  }

  give(): void {
    if (this.users > 0 && --this.users === 0) {
      for (const { free } of this.made.values()) free()
      this.made.clear()
    }
  }

  get size(): number {
    return this.made.size
  }

  private once<T>(key: string, make: () => T, free: (t: T) => void): T {
    let it = this.made.get(key)
    if (!it) {
      const item = make()
      it = { item, free: () => free(item) }
      this.made.set(key, it)
    }
    return it.item as T
  }

  private surface(name: keyof typeof TEXTURES): Surface {
    return this.once(`tex-${name}`, TEXTURES[name], (s) => {
      for (const t of Object.values(s) as THREE.Texture[]) t.dispose()
    })
  }

  skin(kind: SkinKind, bird?: { hinge: [number, number]; neck: [number, number] }): Skin {
    return this.once(`skin-${kind}`, () => this.makeSkin(kind, bird), (s) => {
      s.material.dispose()
      s.depth?.dispose()
    })
  }

  private makeSkin(kind: SkinKind, bird?: { hinge: [number, number]; neck: [number, number] }): Skin {
    const both = { vertexColors: true, side: THREE.DoubleSide }
    if (bird) {
      const u = { uHinge: { value: new THREE.Vector2(...bird.hinge) }, uNeck: { value: new THREE.Vector2(...bird.neck) } }
      const material = new THREE.MeshStandardMaterial({ ...both, ...this.surface('feather'), roughness: 0.78, normalScale: new THREE.Vector2(0.55, 0.55) })
      animate(material, 'bird', u, false)
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
      animate(depth, 'bird', u, true)
      return { material, depth }
    }
    switch (kind) {
      case 'moth': {
        const material = new THREE.MeshStandardMaterial({ ...both, ...this.surface('moth'), roughness: 0.88, emissive: 0xffffff, emissiveIntensity: 1.15 })
        animate(material, 'insect', {}, false)
        return { material }
      }
      case 'butterfly': {
        const material = new THREE.MeshStandardMaterial({ ...both, ...this.surface('butterfly'), roughness: 0.62 })
        animate(material, 'insect', {}, false)
        return { material }
      }
      case 'fish': {
        const material = new THREE.MeshStandardMaterial({ ...both, ...this.surface('scale'), roughness: 0.42, metalness: 0.12, normalScale: new THREE.Vector2(0.7, 0.7) })
        animate(material, 'fish', {}, false)
        return { material }
      }
      case 'petal':
        return { material: new THREE.MeshStandardMaterial({ ...both, roughness: 0.68 }) }
      case 'shard':
        return { material: new THREE.MeshStandardMaterial({ color: 0xcfeaf6, roughness: 0.12, emissive: 0x4fb4dc, emissiveIntensity: 0.35, transparent: true, opacity: 0.82 }) }
      default:
        return { material: new THREE.MeshStandardMaterial({ color: 0xdcebf2, roughness: 0.06, transparent: true, opacity: 0.78 }) }
    }
  }

  card(kind: CardKind, uniforms: Record<string, THREE.IUniform> = {}): THREE.ShaderMaterial {
    return this.once(`card-${kind}`, () => card(kind, uniforms), (m) => m.dispose())
  }
}

export const wardrobe = new Wardrobe()

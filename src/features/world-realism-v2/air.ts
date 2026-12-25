// What hangs in a city's air and lies under its people, three draw calls in all: `Haze`, three rings of banded haze
// between the hills and before the sky; `Drift`, one pool of embers, frost mist, sunlit dust and leaves round the camera,
// moved on the card; `Contacts`, a soft dark patch under everybody who stands on the ground.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { MOTES, MOTE_KINDS, type MoteKind } from './looks.ts'

const PAINT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor.rgb *= gl_FragColor.a;
`
const premultiplied = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
} as const

/** The city's fog, sun and hour, read as they stand while the scene is drawn. */
export interface AirNow { fog: THREE.Color; sun: THREE.Color; toSun: THREE.Vector3; day: number }

// ---------- haze ----------

/** Radius and height of each ring (m), and how thick it is. They stand between the three rings of hills (`CitySky`). */
export const RINGS = [
  { r: 345, high: 96, thick: 0.62 },
  { r: 236, high: 52, thick: 0.44 },
  { r: 168, high: 26, thick: 0.34 },
] as const

export class Haze {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>

  constructor() {
    const around = 64
    const at: number[] = []
    const band: number[] = []
    const index: number[] = []
    // (the farthest first: they are drawn in this order)
    for (const { r, high, thick } of RINGS) for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2
      const n = at.length / 3
      for (const v of [0, 1]) {
        at.push(Math.sin(a) * r, -3 + v * high, 20 + Math.cos(a) * r)
        band.push(a, v, thick)
      }
      if (i < around) index.push(n, n + 2, n + 1, n + 1, n + 2, n + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
    g.setAttribute('aBand', new THREE.Float32BufferAttribute(band, 3))
    g.setIndex(index)
    const m = new THREE.ShaderMaterial({
      name: 'world-realism-haze', side: THREE.DoubleSide, ...premultiplied, forceSinglePass: true,
      uniforms: { uFog: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uTo: { value: new THREE.Vector3() }, uK: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec3 aBand;
        varying vec3 vBand;
        varying vec3 vDir;
        void main() {
          vBand = aBand;
          vDir = position - cameraPosition;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uFog, uSun, uTo;
        uniform float uK;
        varying vec3 vBand;
        varying vec3 vDir;
        void main() {
          float a = vBand.x, h = vBand.y;
          // it lies thick on the ground and thins upward, in long level layers that wander a little
          float lift = 0.05 * sin(a * 3.0 + vBand.z * 40.0) + 0.03 * sin(a * 7.0 + 1.7) + 0.015 * sin(a * 17.0 + vBand.z * 9.0);
          float body = exp(-max(0.0, h + lift) * 3.4);
          float layers = 0.5 + 0.5 * sin((h + lift) * 26.0 + sin(a * 5.0) * 1.3);
          float thick = vBand.z * body * (0.8 + 0.32 * layers) * smoothstep(1.0, 0.7, h) * uK;
          // towards the sun it is lit from behind
          float glow = pow(max(0.0, dot(normalize(vDir.xz), normalize(uTo.xz + 1e-4))), 6.0);
          gl_FragColor = vec4(uFog * (0.97 + 0.12 * layers) + uSun * glow * 0.11, clamp(thick, 0.0, 0.85));
          ${PAINT}
        }`,
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.name = 'world-realism-haze'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -5
  }

  update(now: AirNow): void {
    const u = this.mesh.material.uniforms
    u.uFog.value.copy(now.fog)
    u.uSun.value.copy(now.sun).multiplyScalar(now.day)
    u.uTo.value.copy(now.toSun)
    u.uK.value = 0.6 + 0.4 * now.day
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

// ---------- drift ----------

/** The box of air round the camera (m). */
export const BOX = { x: 26, y: 8, z: 26 } as const

/** The kinds of `n` motes, dealt out by a faction's shares. */
export function dealMotes(faction: FactionId, n: number): MoteKind[] {
  const { mix } = MOTES[faction]
  const out: MoteKind[] = []
  const owed = { ember: 0, mist: 0, dust: 0, leaf: 0 }
  // (evenly, so that any first part of them has the same shares)
  while (out.length < n) {
    let next: MoteKind = 'dust'
    for (const k of MOTE_KINDS) owed[k] += mix[k]
    for (const k of MOTE_KINDS) if (owed[k] > owed[next]) next = k
    owed[next] -= 1
    out.push(next)
  }
  return out
}

export class Drift {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly full: number
  private readonly still: number

  /** `calm`: 1 for people who asked for less motion. */
  constructor(faction: FactionId, count: number, seed: number, calm: number) {
    this.full = count
    this.still = 1 - 0.7 * calm
    const rnd = makeRng(seed * 131 + 17)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const place = new Float32Array(count * 4)
    const tint = new Float32Array(count * 4)
    const c = new THREE.Color()
    dealMotes(faction, count).forEach((kind, i) => {
      place.set([rnd(), rnd(), rnd(), rnd()], i * 4)
      c.set(MOTES[faction].colour[kind]).multiplyScalar(0.8 + 0.4 * rnd())
      tint.set([c.r, c.g, c.b, MOTE_KINDS.indexOf(kind)], i * 4)
    })
    g.setAttribute('aPlace', new THREE.InstancedBufferAttribute(place, 4))
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4))
    g.instanceCount = count
    const m = new THREE.ShaderMaterial({
      name: 'world-realism-drift', ...premultiplied,
      uniforms: { uTime: { value: 0 }, uWind: { value: new THREE.Vector2() }, uLit: { value: new THREE.Color() }, uFog: { value: new THREE.Color() } },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace, aTint;
        uniform float uTime;
        uniform vec2 uWind;
        varying vec2 vAt;
        varying vec4 vTint;
        varying float vAlpha;
        const vec3 BOX = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
        void main() {
          float kind = aTint.w, w = aPlace.w * 6.283;
          bool ember = kind < 0.5, mist = kind > 0.5 && kind < 1.5, leaf = kind > 2.5;
          float rise = ember ? 0.55 : mist ? 0.0 : leaf ? -0.42 : 0.05;
          vec3 p = aPlace.xyz * BOX;
          p.xz += uWind * (leaf ? 1.0 : mist ? 0.35 : 0.6);
          p.y += uTime * rise * (0.7 + 0.6 * aPlace.w);
          p += vec3(sin(uTime * 0.7 + w), 0.4 * sin(uTime * 0.9 + w * 3.0), cos(uTime * 0.6 + w * 2.0)) * (leaf ? 0.7 : 0.35);
          // round the camera, wrapped at the box: it is always as full, wherever one walks
          vec3 corner = cameraPosition - BOX * vec3(0.5, 0.4, 0.5);
          p = corner + mod(p - corner, BOX);
          // (mist lies on the ground, wherever the eye is)
          if (mist) p.y = 0.35 + 0.8 * aPlace.y;
          vec3 off = abs(p - (corner + BOX * 0.5)) / (BOX * 0.5);
          float edge = 1.0 - smoothstep(0.7, 1.0, max(off.x, mist ? off.z : max(off.y, off.z)));
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float far = -mv.z;
          float size = ember ? 0.016 + 0.014 * aPlace.w : mist ? 1.3 + 1.2 * aPlace.w : leaf ? 0.05 + 0.035 * aPlace.w : 0.009 + 0.007 * aPlace.w;
          // never finer than a pixel or so: it fades instead of flickering
          float drawn = max(size, far * 0.0014);
          vAlpha = edge * (size / drawn) * smoothstep(mist ? 1.6 : 0.4, mist ? 5.0 : 1.2, far) * smoothstep(0.0, 0.15, p.y);
          vAlpha *= ember ? 0.55 + 0.45 * sin(uTime * 5.0 + w * 7.0) : mist ? 0.075 : leaf ? 0.95 : 0.5 + 0.4 * sin(uTime * 1.3 + w * 5.0);
          vec2 q = position.xy;
          if (leaf) {
            float turn = w + uTime * (0.8 + aPlace.x), tip = sin(uTime * 2.1 + w * 4.0);
            q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * (q * vec2(1.0, 0.25 + 0.75 * abs(tip)));
          } else if (mist) q.y *= 0.34;
          mv.xy += q * drawn;
          vAt = position.xy;
          vTint = aTint;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLit, uFog;
        varying vec2 vAt;
        varying vec4 vTint;
        varying float vAlpha;
        void main() {
          float r = length(vAt), a;
          vec3 c = vTint.rgb * uLit;
          float glow = 0.0;
          if (vTint.w < 0.5) { a = 1.0 - smoothstep(0.2, 1.0, r); c = vTint.rgb * 3.2; glow = 0.7; }
          else if (vTint.w < 1.5) { a = (1.0 - r) * (1.0 - r) * step(r, 1.0); c = mix(c, uFog, 0.5); }
          else if (vTint.w > 2.5) {
            float half_ = 0.46 * (1.0 - vAt.x * vAt.x);
            a = 1.0 - smoothstep(half_ - 0.08, half_, abs(vAt.y));
            c *= 0.75 + 0.5 * smoothstep(0.0, 0.08, abs(vAt.y));
          } else { a = 1.0 - smoothstep(0.1, 1.0, r); glow = 0.35; }
          a *= vAlpha;
          if (a < 0.003) discard;
          gl_FragColor = vec4(c, a);
          ${PAINT}
          gl_FragColor.a *= 1.0 - glow;
        }`,
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.name = 'world-realism-drift'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 8
  }

  /** The player's share of the particles, 0..1 (the settings drawer). */
  share(k: number): void {
    this.mesh.geometry.instanceCount = Math.round(this.full * Math.min(1, Math.max(0, k)))
  }

  step(dt: number, wind: number): void {
    const u = this.mesh.material.uniforms
    // (wrapped where nobody can tell: the sines' and the box's common period is far off, an hour is not)
    u.uTime.value = (u.uTime.value + dt * this.still) % 3600
    const w = u.uWind.value as THREE.Vector2
    w.set((w.x + dt * wind * 0.78 * this.still) % (BOX.x * 100), (w.y + dt * wind * 0.62 * this.still) % (BOX.z * 100))
  }

  update(now: AirNow): void {
    const u = this.mesh.material.uniforms
    u.uFog.value.copy(now.fog)
    u.uLit.value.copy(now.sun).multiplyScalar(0.3).lerp(now.fog, 0.35)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

// ---------- contacts ----------

export class Contacts {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly most: number
  private n = 0

  constructor(most: number) {
    this.most = most
    const m = new THREE.ShaderMaterial({
      name: 'world-realism-contacts', ...premultiplied, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      // dark right under the soles, and a wide faint shade round them
      fragmentShader: 'varying vec2 vAt; void main() { float r = length(vAt); float d = max(0.0, 1.0 - r); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.4 * d * d + 0.42 * (1.0 - smoothstep(0.12, 0.5, r))); }',
    })
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), m, most)
    this.mesh.name = 'world-realism-contacts'
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.count = 0
    this.mesh.visible = false
  }

  begin(): void { this.n = 0 }

  add(x: number, y: number, z: number, r: number): void {
    if (this.n >= this.most) return
    const a = this.mesh.instanceMatrix.array
    const i = this.n++ * 16
    a[i] = a[i + 5] = a[i + 10] = r
    a[i + 1] = a[i + 2] = a[i + 3] = a[i + 4] = a[i + 6] = a[i + 7] = a[i + 8] = a[i + 9] = a[i + 11] = 0
    a[i + 12] = x
    a[i + 13] = y + 0.012
    a[i + 14] = z
    a[i + 15] = 1
  }

  end(): void {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (!this.n) return
    this.mesh.instanceMatrix.clearUpdateRanges()
    this.mesh.instanceMatrix.addUpdateRange(0, this.n * 16)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}

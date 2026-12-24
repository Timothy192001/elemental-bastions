// The dust a landing knocks out of the ground: a low ring of soft puffs that runs out from the foot, and a few that hang.
// One draw call and one small shader; every puff is moved on the graphics card, so a burst costs nothing but its own upload.

import * as THREE from 'three'

export const DUST = {
  /** the most puffs alive at once; a new burst takes the place of the oldest */
  pool: 96,
  /** puffs of a burst at full strength, by quality */
  count: { low: 10, medium: 18, high: 26 },
  /** the longest a puff lives (s) */
  life: 0.75,
} as const
export type DustQuality = keyof typeof DUST.count

export interface DustBurst {
  /** the point on the ground (world) */
  x: number
  y: number
  z: number
  /** 0..1 */
  strength?: number
  /** the way the body was going (a unit): the dust runs a little further that way */
  dirX?: number
  dirZ?: number
  color?: THREE.ColorRepresentation
}

const VERT = /* glsl */ `
uniform float uTime;
uniform float uHeight;
attribute vec4 aVel; // out, up, out; drag
attribute vec4 aLook; // born, life, size (m), seed
attribute vec3 aColor;
varying vec3 vColor;
varying float vAlpha;
varying float vSeed;
void main() {
  float age = uTime - aLook.x;
  float u = age / max(aLook.y, 0.001);
  vec3 p = position + aVel.xyz * (1.0 - exp(-aVel.w * age)) / aVel.w;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  bool on = u >= 0.0 && u < 1.0;
  float size = aLook.z * (0.45 + 0.9 * sqrt(clamp(u, 0.0, 1.0)));
  gl_PointSize = on ? min(size * uHeight * 0.5 * projectionMatrix[1][1] / max(-mv.z, 0.1), uHeight * 0.25) : 0.0;
  if (!on) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vColor = aColor;
  vAlpha = smoothstep(0.0, 0.08, u) * (1.0 - u) * (1.0 - u);
  vSeed = aLook.w;
}`

const FRAG = /* glsl */ `
uniform float uLight;
uniform float uAlpha;
varying vec3 vColor;
varying float vAlpha;
varying float vSeed;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float a = atan(p.y, p.x);
  // a lumpy edge, another one for each puff
  float edge = 0.82 + 0.1 * sin(a * 3.0 + vSeed * 6.28) + 0.07 * sin(a * 5.0 - vSeed * 17.0);
  float cover = 1.0 - smoothstep(edge * 0.25, edge, length(p));
  float alpha = cover * vAlpha * uAlpha;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(vColor * uLight * (1.0 - 0.22 * p.y), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class LandingDust {
  /** put this in the scene, not in the fighter: it is in world space. Always there, so its shader is ready for the first landing. */
  readonly object: THREE.Points
  private readonly material: THREE.ShaderMaterial
  private readonly place = new Float32Array(DUST.pool * 3)
  private readonly speed = new Float32Array(DUST.pool * 4)
  private readonly look = new Float32Array(DUST.pool * 4)
  private readonly color = new Float32Array(DUST.pool * 3)
  private next = 0
  private time = 0
  private until = 0
  private seed = 1
  quality: DustQuality
  /** the ground's dust, for bursts that name no colour */
  readonly tint: THREE.Color

  constructor({ quality = 'high', color = 0xb8a488 }: { quality?: DustQuality; color?: THREE.ColorRepresentation } = {}) {
    this.quality = quality
    this.tint = new THREE.Color(color)
    for (let i = 0; i < DUST.pool; i++) this.look[i * 4] = -1e3
    const g = new THREE.BufferGeometry()
    const put = (name: string, a: Float32Array, n: number): void => {
      g.setAttribute(name, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage))
    }
    put('position', this.place, 3)
    put('aVel', this.speed, 4)
    put('aLook', this.look, 4)
    put('aColor', this.color, 3)
    g.setDrawRange(0, 0)
    this.material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uHeight: { value: 720 }, uLight: { value: 1 }, uAlpha: { value: 0.6 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
    })
    this.object = new THREE.Points(g, this.material)
    this.object.name = 'karate-flip-dust'
    this.object.frustumCulled = false
    const size = new THREE.Vector2()
    this.object.onBeforeRender = (r) => {
      this.material.uniforms.uHeight.value = r.getRenderTarget()?.height ?? r.getDrawingBufferSize(size).y
    }
  }

  /** Puffs alive now (at most). */
  get live(): boolean {
    return this.time < this.until
  }

  /** How bright the light on it is (1 = day). */
  set light(k: number) {
    this.material.uniforms.uLight.value = k
  }

  private random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  burst({ x, y, z, strength = 1, dirX = 0, dirZ = 0, color }: DustBurst): void {
    const k = Math.max(0, Math.min(1, strength))
    const n = Math.round(DUST.count[this.quality] * k)
    if (n === 0) return
    const c = color === undefined ? this.tint : new THREE.Color(color)
    const from = this.random() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const j = this.next
      this.next = (this.next + 1) % DUST.pool
      const a = from + ((i + this.random() * 0.8) / n) * Math.PI * 2
      // three of four run out low over the ground, the rest hang where they were kicked up
      const low = i % 4 !== 0
      const out = (low ? 2.2 + this.random() * 1.6 : 0.7 + this.random() * 0.6) * (0.5 + 0.5 * k)
      const sx = Math.cos(a)
      const sz = Math.sin(a)
      this.place.set([x + sx * 0.08, y + 0.04, z + sz * 0.08], j * 3)
      this.speed.set([sx * out + dirX * 0.7, (low ? 0.35 : 1.1) * (0.6 + this.random() * 0.6) * (0.5 + 0.5 * k), sz * out + dirZ * 0.7, 4.5], j * 4)
      this.look.set([this.time, DUST.life * (0.6 + this.random() * 0.4), (0.2 + this.random() * 0.16) * (0.7 + 0.3 * k), this.random()], j * 4)
      this.color.set([c.r, c.g, c.b], j * 3)
    }
    this.until = this.time + DUST.life
    for (const a of Object.values(this.object.geometry.attributes)) a.needsUpdate = true
    this.object.geometry.setDrawRange(0, DUST.pool)
  }

  /** Once a frame. */
  update(dt: number): void {
    if (!this.live) {
      // (the clock starts again between bursts: a float on the card keeps its fine steps)
      if (this.time > 0) {
        this.time = this.until = 0
        for (let i = 0; i < DUST.pool; i++) this.look[i * 4] = -1e3
        this.object.geometry.setDrawRange(0, 0)
      }
      return
    }
    this.time += Math.max(0, dt)
    this.material.uniforms.uTime.value = this.time
  }

  dispose(): void {
    this.object.removeFromParent()
    this.object.geometry.dispose()
    this.material.dispose()
  }
}

// Where a heavy skill meets the ground: a glowing ring that runs out and fades, and a short burst of chunky pieces and
// sparks. Both are fixed pools with one draw call each, none while nothing is alive; everything moves on the graphics card
// from the moment it was born, so a frame only turns the clock. No light, no texture of its own.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/types.ts'
import { makeRng } from '../../bases/core/util.ts'
import { fitDecal } from '../../game/decals.ts'
import { FLOW_GLSL, noiseUniform } from '../../game/element-glsl.ts'
import { SlotPool } from './pool.ts'
import { DRESS, IMPACT, ORDER, pieces, ringRadius, type Tier } from './rules.ts'

/** The ground an impact lies on. */
export interface Floor {
  heightAt: (x: number, z: number) => number
  /** metres to the nearest wall */
  clearAt: (x: number, z: number) => number
}

const list = (pick: (f: FactionId) => readonly number[]): THREE.Vector3[] => ORDER.map((f) => new THREE.Vector3().fromArray(pick(f) as number[]))
const table = { uRim: { value: list((f) => DRESS[f].rim) }, uHeart: { value: list((f) => DRESS[f].heart) }, uRock: { value: list((f) => DRESS[f].rock) }, uSpark: { value: list((f) => DRESS[f].spark) } }

const RING_VERTEX = /* glsl */ `
attribute vec4 aAt; // middle, radius
attribute vec4 aHow; // slope to x, slope to z, born, faction + chance
uniform float uNow;
varying vec2 vP;
varying vec3 vHow; // age 0-1, faction, chance
void main() {
  float age = (uNow - aHow.z) / ${IMPACT.ring.toFixed(3)};
  vP = position.xz;
  vHow = vec3(age, floor(aHow.w), fract(aHow.w));
  vec2 at = position.xz * aAt.w;
  vec3 p = vec3(aAt.x + at.x, aAt.y + at.x * aHow.x + at.y * aHow.y + 0.05, aAt.z + at.y);
  gl_Position = age < 0.0 || age >= 1.0 || aAt.w <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const RING_FRAGMENT = /* glsl */ `
uniform vec3 uRim[4];
uniform vec3 uHeart[4];
uniform float uCalm;
varying vec2 vP;
varying vec3 vHow;
${FLOW_GLSL}
void main() {
  float age = clamp(vHow.x, 0.0, 1.0), f = vHow.y, c = vHow.z;
  float r = length(vP);
  if (r > 1.0) discard;
  float turn = atan(vP.y, vP.x) * 0.1591549;
  float ran = mix(0.3 + 0.62 * (1.0 - pow(1.0 - age, 3.5)), 0.88, uCalm);
  float left = 1.0 - smoothstep(0.35, 1.0, age);
  // whole turns of the noise, so the ring has no seam
  float n = ebNoise(vec2(turn * 4.0 + c, r * 0.7 - age * 0.35)).r;
  float edge = ran, thin = mix(0.1, 0.035, age);
  float mark = 0.0;
  if (f < 0.5) {
    // tongues of flame lick outward from the rim
    edge += (n - 0.5) * 0.1;
    mark = smoothstep(0.55, 0.8, n) * smoothstep(ran - 0.34, ran, r);
  } else if (f < 1.5) {
    // a second and a third ripple follow the first
    mark = exp(-abs(r - ran * 0.72) * 34.0) * 0.8 + exp(-abs(r - ran * 0.46) * 38.0) * 0.5;
  } else if (f < 2.5) {
    // cut stone: twelve plates with gaps between them, a spoke of light in every third
    float at = fract(turn * 12.0 + c), plate = floor(turn * 12.0 + c);
    float gap = smoothstep(0.0, 0.06, at) * (1.0 - smoothstep(0.94, 1.0, at));
    edge += (mod(plate, 2.0) - 0.5) * 0.035;
    mark = (1.0 - smoothstep(0.02, 0.06, abs(at - 0.5))) * step(mod(plate, 3.0), 0.5) * smoothstep(0.2, 0.4, r) * 0.9;
    thin *= 1.25 * gap + 0.001;
  } else {
    // three arms of wind wind in to the middle
    float arm = fract(turn * 3.0 - r * 1.3 + age * 1.4 * (1.0 - uCalm) + c);
    mark = (1.0 - smoothstep(0.0, 0.13, abs(arm - 0.5))) * smoothstep(0.12, 0.5, r) * 0.75;
  }
  mark *= step(r, edge);
  float rim = 1.0 - smoothstep(0.0, thin, abs(r - edge));
  float halo = exp(-abs(r - edge) * 13.0) * 0.42;
  float heart = (1.0 - smoothstep(0.0, edge, r)) * exp(-age * 8.0);
  float inside = (1.0 - smoothstep(edge - 0.05, edge, r)) * 0.07;
  float glow = (rim + halo + mark * 0.8 + heart * 0.7 + inside) * left * (1.0 - smoothstep(0.93, 1.0, r));
  int k = int(f + 0.5);
  vec3 col = mix(uRim[k], uHeart[k], clamp(rim * 0.4 + heart * 0.8, 0.0, 1.0));
  // it glows on top, and covers enough of a sunlit floor to be read by day
  float cover = clamp(glow * 0.85, 0.0, 0.88);
  gl_FragColor = vec4(col * (cover + glow * 0.22), cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const CHUNK_VERTEX = /* glsl */ `
attribute vec4 aFrom; // where from, born
attribute vec4 aWay; // its speed, the floor's height
attribute vec4 aSort; // size, faction, chance, 1 = a spark
uniform float uNow;
varying vec3 vN;
varying vec4 vSort; // age, faction, chance, spark
vec3 turned(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
void main() {
  float t = uNow - aFrom.w, age = t / ${IMPACT.debris.toFixed(3)}, g = 15.0;
  // up and down once, a low hop, then it lies
  float up = max(aFrom.y - aWay.w, 0.0), lands = (aWay.y + sqrt(aWay.y * aWay.y + 2.0 * g * up)) / g;
  float hop = 0.3 * lands, was = min(t, lands), on = clamp(t - lands, 0.0, hop);
  float y = aFrom.y + aWay.y * was - 0.5 * g * was * was + on * (0.5 * g * hop) - 0.5 * g * on * on;
  vec2 go = aFrom.xz + aWay.xz * (was + on * 0.4);
  float size = aSort.x * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.62, 1.0, age));
  float spin = (was + on * 0.4) * (5.0 + 9.0 * aSort.z) + aSort.z * 40.0;
  vec3 axis = normalize(vec3(aSort.z - 0.5, 0.35, fract(aSort.z * 7.3) - 0.5));
  float f = aSort.y;
  vec3 shape = position * (f > 0.5 && f < 1.5 ? vec3(0.62, ${DRESS.tide.long.toFixed(2)}, 0.62) : vec3(1.0, 0.82, 1.0));
  vN = turned(normal, axis, spin);
  vSort = vec4(clamp(age, 0.0, 1.0), f, aSort.z, aSort.w);
  vec3 p = vec3(go.x, max(y, aWay.w + size * 0.45), go.y) + turned(shape, axis, spin) * size;
  gl_Position = t < 0.0 || age >= 1.0 || aSort.x <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const CHUNK_FRAGMENT = /* glsl */ `
uniform vec3 uRock[4];
uniform vec3 uSpark[4];
uniform vec3 uSunTo, uSunLight, uSkyLight, uLowLight;
varying vec3 vN;
varying vec4 vSort;
void main() {
  int k = int(vSort.y + 0.5);
  vec3 n = normalize(vN);
  vec3 light = uSunLight * max(dot(n, uSunTo), 0.0) + mix(uLowLight, uSkyLight, 0.5 + 0.5 * n.y);
  vec3 col = uRock[k] * (0.75 + 0.5 * vSort.z) * light * 0.3183;
  float hot = 1.0 - smoothstep(0.1, 0.75, vSort.x);
  // a lit seam on some faces of a chunk; a spark is all light
  col += uSpark[k] * mix(0.35 * step(0.55, fract(dot(floor(n * 2.3 + 0.5), vec3(0.37, 0.61, 0.17)) + vSort.z)), 1.2, vSort.w) * hot;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** One chunky stone: an icosahedron whose corners were knocked about, each face flat. */
export function chunkShape(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    // (the same corner of every face moves alike, so the skin stays closed)
    const k = 0.78 + 0.32 * Math.abs(Math.sin(p.getX(i) * 12.7 + p.getY(i) * 41.3 + p.getZ(i) * 27.1))
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k)
  }
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  return g
}

/** An attribute of the pool. Only what was written goes to the card, and the range told of is one object, used again and again. */
class Row {
  readonly data: Float32Array
  readonly buffer: THREE.InstancedBufferAttribute
  private readonly range = { start: 0, count: 0 }
  constructor(n: number) {
    this.data = new Float32Array(n * 4)
    this.buffer = new THREE.InstancedBufferAttribute(this.data, 4)
    this.buffer.setUsage(THREE.DynamicDrawUsage)
  }
  set(i: number, a: number, b: number, c: number, d: number): void {
    const o = i * 4
    this.data[o] = a
    this.data[o + 1] = b
    this.data[o + 2] = c
    this.data[o + 3] = d
  }
  sent(from: number, n: number): void {
    const { range, buffer } = this
    let start = from * 4
    let end = start + n * 4
    // (what has not been fetched yet goes along)
    if (buffer.updateRanges.length) {
      start = Math.min(start, range.start)
      end = Math.max(end, range.start + range.count)
    }
    range.start = start
    range.count = end - start
    buffer.updateRanges[0] = range
    buffer.updateRanges.length = 1
    buffer.needsUpdate = true
  }
}

/** Pictures the empty meshes are drawn in once a fight is set up: their two programs are made then, not at the first hit. */
const PRIME = 3

export class ImpactField {
  readonly group = new THREE.Group()
  readonly ring: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly debris: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly pool = new SlotPool(IMPACT.slots)
  private readonly at = new Row(IMPACT.slots)
  private readonly how = new Row(IMPACT.slots)
  private readonly from = new Row(IMPACT.slots * IMPACT.chunks)
  private readonly way = new Row(IMPACT.slots * IMPACT.chunks)
  private readonly sort = new Row(IMPACT.slots * IMPACT.chunks)
  private readonly rng = makeRng(4711)
  private readonly clock = { value: 0 }
  private readonly calm = { value: 0 }
  private readonly sunTo = new THREE.Vector3(0.5, 0.8, 0.3)
  private readonly sunLight = new THREE.Vector3(3, 3, 2.7)
  private readonly skyLight = new THREE.Vector3(1, 1, 1)
  private readonly lowLight = new THREE.Vector3(0.6, 0.6, 0.5)
  private sun: THREE.DirectionalLight | null = null
  private sky: THREE.HemisphereLight | null = null
  private prime = 0
  tier: Tier = 'medium'
  /** impacts shown, for checks */
  made = 0

  constructor(parent: THREE.Object3D) {
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    const rings = new THREE.InstancedBufferGeometry()
    rings.index = flat.index
    rings.setAttribute('position', flat.attributes.position)
    rings.setAttribute('aAt', this.at.buffer)
    rings.setAttribute('aHow', this.how.buffer)
    this.ring = new THREE.Mesh(rings, new THREE.ShaderMaterial({
      name: 'vibrant-impact-ring',
      uniforms: { ...table, uNow: this.clock, uCalm: this.calm, uNoise: noiseUniform() },
      vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
    }))
    const chunk = chunkShape()
    const chunks = new THREE.InstancedBufferGeometry()
    chunks.setAttribute('position', chunk.attributes.position)
    chunks.setAttribute('normal', chunk.attributes.normal)
    chunks.setAttribute('aFrom', this.from.buffer)
    chunks.setAttribute('aWay', this.way.buffer)
    chunks.setAttribute('aSort', this.sort.buffer)
    this.debris = new THREE.Mesh(chunks, new THREE.ShaderMaterial({
      name: 'vibrant-impact-debris',
      uniforms: { ...table, uNow: this.clock, uSunTo: { value: this.sunTo }, uSunLight: { value: this.sunLight }, uSkyLight: { value: this.skyLight }, uLowLight: { value: this.lowLight } },
      vertexShader: CHUNK_VERTEX, fragmentShader: CHUNK_FRAGMENT,
    }))
    this.group.name = 'vibrant-impacts'
    for (const m of [this.ring, this.debris]) {
      m.frustumCulled = false
      m.visible = false
      m.geometry.instanceCount = 0
      m.raycast = () => undefined
      this.group.add(m)
    }
    this.ring.renderOrder = 4
    parent.add(this.group)
  }

  /** A fight begins here: whose light the pieces lie in, and the programs. */
  begin(tier: Tier): void {
    this.clear()
    this.tier = tier
    this.prime = PRIME
    this.sun = this.sky = null
    let top: THREE.Object3D = this.group
    while (top.parent) top = top.parent
    top.traverse((o) => {
      if (o instanceof THREE.DirectionalLight && o.intensity > (this.sun?.intensity ?? 0)) this.sun = o
      else if (o instanceof THREE.HemisphereLight) this.sky ??= o
    })
    this.draw()
  }

  /** False: it is one that is shown already. */
  add(faction: FactionId, x: number, z: number, size: number, floor: Floor, load: number, calm: boolean): boolean {
    const now = this.clock.value
    const want = ringRadius(size)
    const slot = this.pool.take(now, IMPACT.ring, x, z, want, IMPACT.same, IMPACT.near)
    if (slot < 0) return false
    this.made++
    const { rng } = this
    const f = ORDER.indexOf(faction)
    const y = floor.heightAt(x, z)
    const r = want * fitDecal(x, z, want * 2, want * 2, floor.heightAt, floor.clearAt)
    const sx = (floor.heightAt(x + 0.8, z) - floor.heightAt(x - 0.8, z)) / 1.6
    const sz = (floor.heightAt(x, z + 0.8) - floor.heightAt(x, z - 0.8)) / 1.6
    this.at.set(slot, x, y, z, r > 0.6 ? r : 0)
    this.how.set(slot, sx, sz, now, f + rng() * 0.98)
    this.at.sent(slot, 1)
    this.how.sent(slot, 1)
    this.calm.value = calm ? 1 : 0

    const n = pieces(this.tier, load, calm, size)
    const base = slot * IMPACT.chunks
    const big = 0.7 + Math.min(2.4, size) * 0.35
    for (let i = 0; i < IMPACT.chunks; i++) {
      if (i >= n) {
        this.sort.set(base + i, 0, 0, 0, 0)
        continue
      }
      // every third is a spark: smaller, quicker, higher
      const spark = i % 3 === 2 ? 1 : 0
      const a = (i + rng() * 0.8) * 2.399963
      const out = (1.6 + 2.2 * rng()) * big * (spark ? 1.35 : 1)
      const dx = Math.sin(a)
      const dz = Math.cos(a)
      const off = r * 0.22 * rng()
      this.from.set(base + i, x + dx * off, y + 0.12, z + dz * off, now)
      this.way.set(base + i, dx * out, (3.1 + 2.3 * rng()) * Math.sqrt(big) * (spark ? 1.2 : 1), dz * out, y + (sx * dx + sz * dz) * out * 0.5)
      this.sort.set(base + i, (spark ? 0.05 + 0.03 * rng() : 0.14 + 0.16 * rng()) * big, f, rng(), spark)
    }
    this.from.sent(base, IMPACT.chunks)
    this.way.sent(base, IMPACT.chunks)
    this.sort.sent(base, IMPACT.chunks)
    this.draw()
    return true
  }

  /** A frame. */
  step(dt: number): void {
    this.clock.value += dt
    if (this.prime > 0) this.prime--
    this.draw()
    // (nothing alive: the clock starts over, so it stays small enough for the card's numbers)
    if (this.clock.value > 0 && !this.live) {
      this.pool.clear()
      this.clock.value = 0
    }
  }

  get live(): number {
    return this.pool.high(this.clock.value)
  }

  private draw(): void {
    const n = this.live
    const on = n > 0 || this.prime > 0
    this.ring.visible = this.debris.visible = on
    this.ring.geometry.instanceCount = n
    this.debris.geometry.instanceCount = n * IMPACT.chunks
    if (!n) return
    const { sun, sky } = this
    if (sun) {
      const e = sun.matrixWorld.elements
      const t = sun.target.matrixWorld.elements
      this.sunTo.set(e[12] - t[12], e[13] - t[13], e[14] - t[14]).normalize()
      this.sunLight.set(sun.color.r * sun.intensity, sun.color.g * sun.intensity, sun.color.b * sun.intensity)
    }
    if (sky) {
      this.skyLight.set(sky.color.r * sky.intensity, sky.color.g * sky.intensity, sky.color.b * sky.intensity)
      this.lowLight.set(sky.groundColor.r * sky.intensity, sky.groundColor.g * sky.intensity, sky.groundColor.b * sky.intensity)
    }
  }

  clear(): void {
    this.pool.clear()
    this.clock.value = 0
    this.prime = 0
    this.draw()
  }

  dispose(): void {
    this.clear()
    this.group.removeFromParent()
    for (const m of [this.ring, this.debris]) {
      m.geometry.dispose()
      m.material.dispose()
    }
    this.sun = this.sky = null
  }
}

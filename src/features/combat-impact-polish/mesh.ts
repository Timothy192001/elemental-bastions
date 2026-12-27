// Draws every hit there is with one mesh: one material, one draw call (none while nothing lives), no light and no texture of
// its own (the noise is the one the game's fire and wind share). A hit is one instance of a shape that holds all its parts,
// the sparks, the shock ring, the flash and the tongues of a burst; what a hit does not have is folded away in the vertex
// shader. Everything moves there too, from the time since the blow.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import { SPARKS, STRIDE, type HitPool } from './pool.ts'

const RING = 40
const TONGUES = 7
const FLASH = 0.085

const VERTEX = /* glsl */ `
attribute vec2 aPart; // which part of a hit, and which piece of it
attribute vec4 aAt; // where, and since when
attribute vec4 aWay; // the way it went, and how long it lives
attribute vec4 aHow; // faction, chance, flash (m), height of the ground
attribute vec4 aSize; // share of the sparks, how far they get, the ring, the tongues (m)
uniform float uNow;
uniform float uPx; // half a thread's least width (m), seen from one metre off
varying vec2 vP;
varying vec4 vHow; // part, faction, age 0-1, the piece's chance
float chance(float n) { return fract(sin(n * 12.9898 + aHow.y * 78.233) * 43758.5453); }
// (a little nearer to the eye than it is: it is not lost in the chest it lands on)
vec3 nearer(vec3 eye, float by) { return eye * (1.0 - min(0.5, by / max(length(eye), 0.01))); }
// broadside to the eye, from tail to head
vec3 thread(vec3 tail, vec3 head, float wide) {
  vec3 a = (viewMatrix * vec4(tail, 1.0)).xyz, b = (viewMatrix * vec4(head, 1.0)).xyz;
  vec3 at = mix(a, b, position.y), side = cross(b - a, at);
  return at + side / max(length(side), 1e-5) * max(wide, -at.z * uPx) * position.x;
}
void main() {
  float t = uNow - aAt.w, life = max(aWay.w, 0.001), age = t / life, f = aHow.x, i = aPart.y;
  float c1 = chance(i + 1.0), c2 = chance(i * 3.1 + 5.0), c3 = chance(i * 7.7 + 11.0);
  vP = position.xy;
  vHow = vec4(aPart.x, f, age, c1);
  bool gone = aWay.w <= 0.0 || age < 0.0 || age >= 1.0;
  vec3 n = aWay.xyz;
  vec3 u = normalize(cross(n, abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 v = cross(u, n);
  vec3 eye = vec3(0.0);
  float turn = 6.2832 * (i * 0.618034 + aHow.y);
  if (aPart.x < 0.5) {
    // sparks: out to all sides of the blow and a little on with it, fast at first; the tail catches up with the head
    gone = gone || (i + 0.5) / ${SPARKS}.0 > aSize.x;
    if (f > 2.5) turn += 1.7 * (1.0 - exp(-5.0 * age));
    vec3 d = normalize(u * cos(turn) + v * sin(turn) + n * mix(-0.1, 0.75, c2));
    float far = aSize.y * mix(0.5, 1.0, c3), fall = f < 0.5 ? 1.0 : f < 1.5 ? 5.0 : f < 2.5 ? 7.0 : 0.0;
    float before = max(0.0, age - 0.32), was = before * life;
    vec3 head = aAt.xyz + d * far * (0.12 + 0.88 * (1.0 - exp(-3.4 * age))) - vec3(0.0, 0.5 * fall * t * t, 0.0);
    vec3 tail = aAt.xyz + d * far * (1.0 - exp(-3.4 * before)) - vec3(0.0, 0.5 * fall * was * was, 0.0);
    float wide = (f < 0.5 ? 0.019 : f < 1.5 ? 0.026 : f < 2.5 ? 0.034 : 0.015) * (0.6 + 0.8 * c1) * (1.0 - 0.7 * age * age);
    eye = nearer(thread(tail, head, wide), 0.3);
  } else if (aPart.x < 1.5) {
    // the shock: most of its way is behind it in a third of its time, and it gets thinner as it runs
    gone = gone || aSize.z <= 0.0;
    float a = position.x * 6.2832, ran = 1.0 - pow(1.0 - min(age, 1.0), 3.0), r = aSize.z * mix(0.2, 1.0, ran);
    float own = aHow.y * 6.2832;
    if (f < 0.5) r *= 1.0 + 0.035 * (sin(a * 7.0 + own) + sin(a * 12.0 - own * 2.0)) * ran;
    else if (f < 1.5) r *= 1.0 + 0.045 * sin(a * 9.0 + own) * ran;
    else if (f < 2.5) r *= 0.84 + 0.2 * chance(floor(position.x * 13.0 + 0.001));
    float wide = mix(0.75, 0.34, ran);
    // (its inner edge runs ahead: a bell, not a disc)
    vec3 at = aAt.xyz + (u * cos(a) + v * sin(a)) * r * mix(1.0 - wide, 1.0, position.y) + n * 0.24 * r * (1.0 - position.y);
    if (f > 0.5 && f < 1.5) at.y -= 2.2 * t * t;
    if (at.y < aHow.w + 0.06) at.y = aHow.w + 0.06;
    eye = nearer((viewMatrix * vec4(at, 1.0)).xyz, 0.16);
  } else if (aPart.x < 2.5) {
    float s = t / ${FLASH.toFixed(3)};
    gone = gone || aHow.z <= 0.0 || s >= 1.0;
    vHow.z = s;
    float a = aHow.y * 6.2832;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
    // (it goes out by shrinking: a light that only got fainter would be grey)
    eye = nearer((viewMatrix * vec4(aAt.xyz, 1.0)).xyz, 0.34) + vec3(p * aHow.z * (s < 0.35 ? mix(0.6, 1.0, s / 0.35) : mix(1.0, 0.12, (s - 0.35) / 0.65)), 0.0);
  } else {
    // tongues of what burst: back out of where it struck, then each as its element will: up, down, or round
    gone = gone || aSize.w <= 0.0;
    if (f > 2.5) turn += 1.5 * (1.0 - exp(-4.0 * age));
    vec3 d = normalize((u * cos(turn) + v * sin(turn)) * mix(0.55, 1.0, c2) + n * mix(0.3, 1.0, c3));
    float l = aSize.w * mix(0.6, 1.1, c1), go = 1.0 - exp(-3.4 * age);
    float lift = f < 0.5 ? 1.6 : f < 1.5 ? -3.4 : f < 2.5 ? -0.5 : 0.4;
    vec3 way = vec3(0.0, lift * t * t, 0.0);
    vec3 tail = aAt.xyz + d * l * 0.5 * go * go + way * 0.6, head = aAt.xyz + d * l * (0.22 + 0.95 * go) + way;
    tail.y = max(tail.y, aHow.w + 0.03);
    head.y = max(head.y, aHow.w + 0.05);
    float wide = l * (f < 0.5 ? 0.3 : f < 1.5 ? 0.24 : f < 2.5 ? 0.42 : 0.2) * mix(0.55, 1.0, go);
    eye = nearer(thread(tail, head, wide), 0.24);
  }
  gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(eye, 1.0);
}`

const FRAGMENT = /* glsl */ `
uniform float uLit;
varying vec2 vP;
varying vec4 vHow;
${FLOW_GLSL}
void main() {
  // (held within its edges: multisampling reads a little past them, and one root of less than nothing blacks out the bloom)
  float f = vHow.y, age = clamp(vHow.z, 0.0, 1.0), c1 = vHow.w, a, cover;
  vec3 c;
  if (vHow.x < 0.5) {
    float y = clamp(vP.y, 0.0, 1.0), w = min(1.0, abs(vP.x)) / max(0.12, sqrt(y));
    a = (1.0 - smoothstep(0.5, 1.0, w)) * smoothstep(0.0, 0.7, y) * (1.0 - smoothstep(0.84, 1.0, y)) * (1.0 - age * age * age);
    float hot = clamp((1.0 - w * 0.7) * y * (1.35 - 1.5 * age), 0.0, 1.0);
    if (f < 0.5) { c = ebFire(0.42 + 0.58 * hot); cover = 0.4; }
    else if (f < 1.5) { c = mix(vec3(0.1, 0.5, 0.86), vec3(1.05, 1.25, 1.35), hot) * mix(uLit, 1.0, 0.45); cover = 0.75; }
    else if (f < 2.5) { c = mix(vec3(0.3, 0.21, 0.12) * uLit, vec3(1.35, 1.0, 0.55), hot * hot); cover = 0.9; }
    else { c = mix(vec3(0.42, 0.72, 0.82), vec3(1.1, 1.28, 1.3), hot) * mix(uLit, 1.0, 0.4); cover = 0.5; }
  } else if (vHow.x < 1.5) {
    float y = clamp(vP.y, 0.0, 1.0), x = vP.x;
    // a hard edge in front, what it drags along behind; it does not fade evenly but is torn to pieces
    float edge = 1.0 - smoothstep(0.95, 1.0, y), front = smoothstep(0.7, 0.93, y) * edge, veil = y * y * edge;
    vec4 n = ebNoise(vec2(x * 3.0 + c1, y * 0.3 - age * 0.45));
    float left = smoothstep(age * 1.3 - 0.32, age * 1.3 + 0.08, n.r * 0.7 + n.a * 0.3 + front * 0.12) * (1.0 - smoothstep(0.6, 1.0, age));
    if (f < 0.5) {
      float k = clamp(front * 0.85 + veil * (n.r * 1.7 - 0.5) - age * 0.3, 0.0, 1.0);
      a = smoothstep(0.08, 0.4, k) * left;
      c = ebFire(k);
      cover = 0.6;
    } else if (f < 1.5) {
      float foam = clamp(front * (0.5 + 0.7 * n.a) + smoothstep(0.62, 0.8, n.b) * veil * 0.6, 0.0, 1.0);
      a = (veil * 0.45 + foam * 0.7) * left;
      c = mix(vec3(0.05, 0.4, 0.66), vec3(1.0, 1.2, 1.28), foam) * mix(uLit, 1.0, 0.25);
      cover = 0.85;
    } else if (f < 2.5) {
      // (a wave of grit, broken where the ground is)
      float gap = smoothstep(0.24, 0.4, ebNoise(vec2(x * 2.0 + c1 * 3.0, 0.37)).r);
      a = (front * 0.8 + veil * (0.25 + 0.7 * n.g)) * gap * left;
      c = mix(vec3(0.4, 0.32, 0.22), vec3(1.0, 0.88, 0.62), front * (0.35 + 0.65 * n.a)) * uLit;
      cover = 1.0;
    } else {
      float second = smoothstep(0.32, 0.42, y) * (1.0 - smoothstep(0.46, 0.6, y));
      float drawn = smoothstep(0.48, 0.84, ebNoise(vec2(x * 2.0 - age * 0.7, y * 0.5 + c1)).b) * veil;
      a = (front * 0.75 + second * 0.28 + drawn * 0.45) * left;
      c = ebWind(clamp(front + drawn * 0.7, 0.0, 1.0)) * mix(uLit, 1.0, 0.45);
      cover = 0.5;
    }
  } else if (vHow.x < 2.5) {
    float r = length(vP), out1 = max(0.0, 1.0 - r);
    if (r > 1.0) discard;
    float ray = pow(abs(cos(atan(vP.y, vP.x + 1e-5) * 2.0)), 22.0) * out1 * out1;
    float core = exp(-r * r * 13.0) * (1.0 - smoothstep(0.8, 1.0, r));
    a = clamp(core + ray, 0.0, 1.0) * (1.0 - age * age * age);
    vec3 tint = f < 0.5 ? vec3(1.6, 0.62, 0.12) : f < 1.5 ? vec3(0.3, 0.85, 1.25) : f < 2.5 ? vec3(1.1, 0.85, 0.5) : vec3(0.75, 1.1, 1.15);
    c = mix(tint, vec3(1.6, 1.5, 1.35), clamp(core * 1.4 - age * 1.1, 0.0, 1.0));
    cover = 0.5;
  } else {
    float x = min(1.0, abs(vP.x)), y = clamp(vP.y, 0.0, 1.0);
    float n = ebNoise(vec2(vP.x * 0.16 + c1, y * 0.3 - age * 0.5 + c1 * 3.0)).r;
    float fine = ebNoise(vec2(vP.x * 0.4 - c1, y * 0.7 - age * 0.8)).g;
    // (full in the middle, round at both ends)
    float body = (1.0 - x * x) * smoothstep(0.0, 0.22, y) * (1.0 - smoothstep(0.62, 1.0, y));
    if (f < 0.5) {
      float k = clamp(body * 1.25 + (n - 0.5) * 0.9 + (fine - 0.5) * 0.4 - age * 1.05 - 0.05, 0.0, 1.0);
      a = smoothstep(0.06, 0.34, k) * smoothstep(0.0, 0.12, body);
      c = ebFire(k);
      cover = 0.8;
    } else if (f < 1.5) {
      // a sheet of water that tears into holes
      float left = body + (n - 0.5) * 1.1 + (fine - 0.5) * 0.45 - age * 0.95;
      float foam = clamp(smoothstep(0.3, 0.0, left) * 0.75 + smoothstep(0.58, 0.8, fine) * 0.6, 0.0, 1.0);
      a = smoothstep(0.0, 0.2, left) * (0.45 + 0.4 * foam) * smoothstep(0.0, 0.25, body);
      c = mix(vec3(0.07, 0.44, 0.7), vec3(1.0, 1.18, 1.25), foam) * mix(uLit, 1.0, 0.2);
      cover = 0.9;
    } else if (f < 2.5) {
      a = body * smoothstep(0.22, 0.75, n + 0.25 - age * 0.35) * (1.0 - age) * 0.75;
      c = mix(vec3(0.36, 0.29, 0.2), vec3(0.8, 0.69, 0.5), fine) * uLit;
      cover = 1.0;
    } else {
      float line = smoothstep(0.5, 0.88, ebNoise(vec2(vP.x * 0.5 + c1, y * 0.18 - age * 0.35)).b);
      a = body * (0.2 + 0.8 * line) * (1.0 - age) * 0.8;
      c = ebWind(line) * mix(uLit, 1.0, 0.4);
      cover = 0.5;
    }
  }
  if (a < 0.004) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`

/** All parts of a hit in one: x across (or round), y from tail to head (or from the inner edge to the outer). */
function shape(): THREE.InstancedBufferGeometry {
  const at: number[] = []
  const part: number[] = []
  const index: number[] = []
  const strip = (kind: number, piece: number, across: number, from: number): void => {
    // `across` + 1 rows of two
    const first = at.length / 3
    for (let k = 0; k <= across; k++) {
      const row = across > 1 ? [[k / across, from], [k / across, 1]] : [[k ? 1 : -1, from], [k ? 1 : -1, 1]]
      for (const [x, y] of row) {
        at.push(x, y, 0)
        part.push(kind, piece)
      }
      if (k) index.push(first + k * 2 - 2, first + k * 2 - 1, first + k * 2, first + k * 2 - 1, first + k * 2 + 1, first + k * 2)
    }
  }
  for (let i = 0; i < SPARKS; i++) strip(0, i, 1, 0)
  strip(1, 0, RING, 0)
  strip(2, 0, 1, -1)
  for (let i = 0; i < TONGUES; i++) strip(3, i, 1, 0)
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2))
  g.setIndex(index)
  return g
}

export class HitMesh {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly pool: HitPool
  private readonly buffer: THREE.InstancedInterleavedBuffer
  /** the rows that go to the card (three.js would make a new one each time) */
  private readonly range = { start: 0, count: 0 }
  private readonly lamps: THREE.Light[] = []
  private readonly size = new THREE.Vector2()
  private drawn = false

  constructor(scene: THREE.Object3D, pool: HitPool) {
    this.pool = pool
    const g = shape()
    this.buffer = new THREE.InstancedInterleavedBuffer(pool.data, STRIDE)
    this.buffer.setUsage(THREE.DynamicDrawUsage)
    ;['aAt', 'aWay', 'aHow', 'aSize'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)))
    g.instanceCount = 0
    const material = new THREE.ShaderMaterial({
      name: 'combat-impacts', vertexShader: VERTEX, fragmentShader: FRAGMENT,
      uniforms: { uNow: { value: 0 }, uPx: { value: 0.001 }, uLit: { value: 1 }, uNoise: noiseUniform() },
      side: THREE.DoubleSide, forceSinglePass: true, ...OVER_AND_GLOW,
    })
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.name = 'combat-impacts'
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.renderOrder = 6
    // (in the first picture, with nothing in it: its one shader is made then and not at the first blow)
    this.mesh.onBeforeRender = (renderer, _scene, camera) => {
      this.drawn = true
      if (!pool.top) this.mesh.visible = false
      const high = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(this.size).y
      material.uniforms.uPx.value = 1.2 / Math.max(1, high * camera.projectionMatrix.elements[5])
    }
    scene.traverse((o) => {
      if ((o as THREE.DirectionalLight).isDirectionalLight || (o as THREE.HemisphereLight).isHemisphereLight) this.lamps.push(o as THREE.Light)
    })
    scene.add(this.mesh)
  }

  /** How bright the day is, 0.28-1: grit, water and wind are no brighter than it. */
  look(): void {
    let sun = 0
    let sky = 0
    for (const l of this.lamps) {
      if ((l as THREE.DirectionalLight).isDirectionalLight) sun = Math.max(sun, l.visible ? l.intensity : 0)
      else sky = Math.max(sky, l.intensity)
    }
    this.mesh.material.uniforms.uLit.value = sun + sky > 0 ? Math.min(1, Math.max(0.28, sun * 0.26 + sky * 0.3)) : 1
  }

  /** Once a frame, and from the blow itself: it is in the picture of the moment it lands. */
  sync(): void {
    const { pool, mesh, buffer, range } = this
    // (until its first picture it stays in the scene, empty)
    mesh.visible = pool.top > 0 || !this.drawn
    mesh.geometry.instanceCount = pool.top
    if (!pool.top) return
    mesh.material.uniforms.uNow.value = pool.now
    if (pool.to < pool.from) return
    range.start = pool.from * STRIDE
    range.count = (pool.to - pool.from + 1) * STRIDE
    buffer.updateRanges[0] = range
    buffer.updateRanges.length = 1
    buffer.needsUpdate = true
    pool.from = Infinity
    pool.to = -1
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

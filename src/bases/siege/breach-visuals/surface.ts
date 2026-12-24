// What is drawn on and round a standing part: one skin over every part's faces (cracks, fire creeping over it, frost)
// and the wind's whirl. One draw call each, whatever the number of parts; the light is the scene's own.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { FRACTURE, fractureMap } from '../../../game/fracture-map.ts'
import { WATER_LIGHT } from '../../../game/water-visuals.ts'

/** How far the skin stands off the wall's own faces (m). */
const OFF = 0.05

/** Outer face, inner face and top of a part: x -1..1 along it, y 0..1 up, z +-1 across; `aFace` the way it faces. */
function skinShape(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry()
  const pos: number[] = [], face: number[] = []
  const quad = (f: number[], ...c: number[][]): void => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...c[i])
      face.push(...f)
    }
  }
  quad([0, 0, 1], [-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1])
  quad([0, 0, -1], [1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1])
  quad([0, 1, 0], [-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1])
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 3))
  return g
}

const SKIN_VERT = /* glsl */ `
  attribute vec3 aFace;
  attribute vec4 iAt;    // foot of its middle, which way it faces (rad)
  attribute vec4 iSize;  // half length, height, half thickness, half the gap
  attribute vec4 iLook;  // crack, char, heat, frost
  attribute vec2 iSeat;  // where it began (m along), seed
  varying vec2 vP;
  varying vec3 vN, vW;
  varying vec4 vLook, vSize;
  varying vec2 vSeat;
  void main() {
    float s = sin(iAt.w), c = cos(iAt.w);
    vec3 p = position * vec3(iSize.x, iSize.y, iSize.z) + aFace * ${OFF.toFixed(3)};
    // (cracks run on over the top as if it were folded up)
    vP = vec2(p.x, p.y + (iSize.z - p.z) * aFace.y);
    vW = iAt.xyz + vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
    vN = vec3(aFace.z * s, aFace.y, aFace.z * c);
    vLook = iLook;
    vSize = iSize;
    vSeat = iSeat;
    gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    // an untouched part costs nothing
    if (iLook.x + iLook.y + iLook.z + iLook.w < 0.002) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
  }`

const SKIN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uCrack;
  uniform vec3 uSunW, uSunCol, uSkyCol;
  varying vec2 vP;
  varying vec3 vN, vW;
  varying vec4 vLook, vSize;
  varying vec2 vSeat;
  ${FLOW_GLSL}
  // one star of cracks at \`at\`, \`r\` m out: x how deep, y its pale broken lips
  vec2 star(vec2 p, vec2 at, float r, float turn, float open) {
    vec2 q = (p - at) / r;
    float s = sin(turn), c = cos(turn);
    q = mat2(c, s, -s, c) * q;
    if (open <= 0.0 || max(abs(q.x), abs(q.y)) > 1.0) return vec2(0.0);
    vec4 m = texture2D(uCrack, vec2(0.5 + (q.x * 0.5 + 0.5) * 0.5, q.y * 0.5 + 0.5));
    // it reaches its tips as it opens, and gapes from the middle
    float here = open * 1.25 - m.g * 0.9;
    float w = m.r - mix(0.84, 0.36, clamp(here, 0.0, 1.0));
    return vec2(smoothstep(0.0, 0.1, w), smoothstep(-0.2, 0.02, w)) * smoothstep(0.0, 0.12, here);
  }
  // light over what is there already (premultiplied)
  void over(inout vec4 c, vec3 col, float a) { c = vec4(col * a + c.rgb * (1.0 - a), a + c.a * (1.0 - a)); }
  void main() {
    if (abs(vP.x) < vSize.w) discard;
    float crack = vLook.x, burnt = vLook.y, heat = vLook.z, frost = vLook.w, seed = vSeat.y;
    vec3 light = uSkyCol * 0.5 + uSunCol * max(dot(vN, uSunW), 0.0) * 0.85;
    vec2 seat = vec2(vSeat.x, vSize.y * 0.42);
    vec4 grain = ebNoise(vP * 0.11 + seed);
    vec4 fine = ebNoise(vP * 0.37 - seed);
    vec4 c = vec4(0.0);
    // it frays out where the next part begins
    float rim = smoothstep(0.0, 0.5, vSize.x - abs(vP.x) - 0.1 + (ebNoise(vP * 0.07 - seed).g - 0.6) * 1.4);
    // the breaks jag as they run
    vec2 jag = vP + (ebNoise(vP * 0.045 + seed * 3.0).rg - 0.5) * 1.7;

    // ---- cracks: a great star where it was struck, then two more, until they meet
    vec2 k = star(jag, seat, 6.4, seed * 6.0, crack * 1.05);
    k = max(k, star(jag, vec2(seat.x - vSize.x * 0.62, vSize.y * 0.66), 4.6, seed * 9.0 + 2.0, crack * 1.5 - 0.55));
    k = max(k, star(jag, vec2(seat.x + vSize.x * 0.6, vSize.y * 0.36), 4.6, seed * 13.0 + 4.0, crack * 1.5 - 0.7));
    k *= rim;

    // ---- fire creeps out from where it caught, climbing faster than it goes sideways
    vec2 d = (vP - vec2(seat.x, 0.0)) / vec2(vSize.x * 1.5, vSize.y * 1.35);
    float dist = length(d) + (grain.r - 0.5) * 0.42 + (fine.g - 0.5) * 0.14;
    float in1 = burnt * 1.35 - dist;
    float soot = smoothstep(0.0, 0.14, in1) * step(0.001, burnt) * rim;
    over(c, vec3(0.035, 0.026, 0.022) * (0.6 + light), soot * (0.62 + 0.3 * grain.g));

    // ---- the cracks lie over the soot
    over(c, light * vec3(0.62, 0.58, 0.52), (k.y - k.x) * 0.36 * (1.0 - soot * 0.8));
    over(c, vec3(0.012, 0.011, 0.012), k.x * 0.94);

    if (heat > 0.0 && burnt > 0.0) {
      // embers in the cracks and in the burnt face, a bright line where it is eating its way on
      float edge = smoothstep(0.1, 0.0, abs(in1 - 0.03)) * step(-0.09, in1) * rim;
      float ember = soot * smoothstep(0.6, 0.95, fine.b * 0.6 + 0.5 * ebNoise(vP * 0.2 + vec2(0.0, uTime * 0.03)).a);
      float glow = max(edge, max(ember * 0.75, k.x * soot * 0.9)) * (0.75 + 0.25 * sin(uTime * 7.0 + vP.x * 3.0 + grain.r * 9.0));
      c.rgb += ebFire(clamp(glow * 0.8, 0.0, 1.0)) * glow * heat * 1.1;
      // flames licking up the face, thickest on the young fire
      vec2 q = vP * vec2(0.13, 0.065) + vec2(seed * 3.0, -uTime * 0.42);
      vec2 w = ebNoise(q * 0.6).rg - 0.5;
      float f = ebNoise(q + w * 0.22).r * 0.62 + ebNoise(q * 2.7 - vec2(0.0, uTime * 0.5) + w * 0.3).g * 0.46;
      float up = vP.y / vSize.y;
      float body = f - 0.42 - up * 0.2 + smoothstep(-0.18, 0.12, in1) * 0.3 - smoothstep(0.2, 0.8, in1) * 0.24;
      body *= step(-0.2, in1) * rim;
      float a = smoothstep(0.2, 0.42, body) * heat;
      over(c, ebFire(clamp(body * 1.5, 0.0, 1.0)), min(a, 1.0) * 0.92);
    }

    if (frost > 0.0) {
      // frost creeps the same way: a white, feathered front, clear blue ice behind it, veins of white in the cracks
      vec2 e = (vP - seat) / vec2(vSize.x * 1.25, vSize.y * 1.1);
      float in2 = frost * 1.7 - length(e) - (grain.g - 0.5) * 0.5 - (fine.b - 0.5) * 0.3;
      float ice = smoothstep(0.0, 0.1, in2) * rim;
      float rime = smoothstep(0.45, 0.0, in2) * ice;
      float vein = smoothstep(0.62, 0.95, ebNoise(vP * 0.16 + seed * 5.0).b) + 0.6 * smoothstep(0.7, 1.0, fine.b);
      vec3 eye = normalize(cameraPosition - vW);
      float glint = pow(max(dot(reflect(-eye, normalize(vN + vec3(grain.r - 0.5, fine.r - 0.5, grain.g - 0.5) * 0.9)), uSunW), 0.0), 40.0);
      vec3 deep = mix(vec3(0.2, 0.5, 0.72), vec3(0.62, 0.84, 0.95), fine.r * 0.6 + grain.b * 0.4);
      vec3 col = mix(deep, vec3(0.93, 0.98, 1.0), clamp(rime + vein * 0.7 + k.x * 0.9, 0.0, 1.0)) * (0.35 + light * 0.75);
      over(c, col + uSunCol * glint * 0.8, ice * clamp(0.66 + 0.3 * rime + 0.25 * vein, 0.0, 0.95));
    }
    float far = 1.0 - smoothstep(170.0, 230.0, length(cameraPosition - vW));
    if (c.a + c.r < 0.01) discard;
    gl_FragColor = c * far;
  }`

const attr = (n: number, size: number): THREE.InstancedBufferAttribute => {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size)
  a.setUsage(THREE.DynamicDrawUsage)
  return a
}

export class WallSkin {
  readonly at: THREE.InstancedBufferAttribute
  readonly size: THREE.InstancedBufferAttribute
  readonly look: THREE.InstancedBufferAttribute
  readonly seat: THREE.InstancedBufferAttribute
  readonly mesh: THREE.Mesh
  readonly geo = skinShape()
  private readonly map: THREE.DataTexture
  readonly mat: THREE.ShaderMaterial

  constructor(max: number, time: { value: number }) {
    this.at = attr(max, 4)
    this.size = attr(max, 4)
    this.look = attr(max, 4)
    this.seat = attr(max, 2)
    this.geo.setAttribute('iAt', this.at)
    this.geo.setAttribute('iSize', this.size)
    this.geo.setAttribute('iLook', this.look)
    this.geo.setAttribute('iSeat', this.seat)
    this.geo.instanceCount = 0
    this.map = new THREE.DataTexture(fractureMap(), FRACTURE.size * 2, FRACTURE.size, THREE.RGBAFormat)
    this.map.generateMipmaps = true
    this.map.minFilter = THREE.LinearMipmapLinearFilter
    this.map.magFilter = THREE.LinearFilter
    this.map.anisotropy = 4
    this.map.needsUpdate = true
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uCrack: { value: this.map }, uNoise: noiseUniform(), ...WATER_LIGHT },
      vertexShader: SKIN_VERT,
      fragmentShader: SKIN_FRAG,
      ...OVER_AND_GLOW,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    this.mat.customProgramCacheKey = () => 'eb-breach-skin'
    this.mesh = new THREE.Mesh(this.geo, this.mat)
    this.mesh.name = 'breach-skin'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.mesh.userData.noAO = true
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
    this.map.dispose()
  }
}

const WHIRL_RINGS = 16

/** The whirls: an outer and an inner funnel in one mesh, instanced. */
export class Whirls {
  readonly at: THREE.InstancedBufferAttribute
  readonly look: THREE.InstancedBufferAttribute
  readonly geo = new THREE.InstancedBufferGeometry()
  readonly mat: THREE.ShaderMaterial
  readonly mesh: THREE.Mesh

  constructor(max: number, time: { value: number }) {
    const pos: number[] = [], index: number[] = []
    const sides = 24
    for (const inner of [0, 1]) {
      const base = pos.length / 3
      for (let j = 0; j <= WHIRL_RINGS; j++) for (let i = 0; i <= sides; i++) pos.push(i / sides, j / WHIRL_RINGS, inner)
      for (let j = 0; j < WHIRL_RINGS; j++)
        for (let i = 0; i < sides; i++) {
          const a = base + j * (sides + 1) + i, b = a + sides + 1
          index.push(a, a + 1, b, a + 1, b + 1, b)
        }
    }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    this.geo.setIndex(index)
    this.at = attr(max, 4)
    this.look = attr(max, 4)
    this.geo.setAttribute('iAt', this.at)
    this.geo.setAttribute('iLook', this.look)
    this.geo.instanceCount = 0
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uNoise: noiseUniform(), ...WATER_LIGHT },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec4 iAt;   // foot, height
        attribute vec4 iLook; // level, seed, fire in it, widest radius
        varying vec3 vQ;
        varying vec4 vLook;
        varying float vRim;
        void main() {
          float h = position.y, a = position.x * 6.28318, inner = position.z;
          float r = iLook.w * (0.24 + 0.26 * h + 0.5 * h * h) * mix(1.0, 0.6, inner) * (0.45 + 0.55 * iLook.x);
          vec3 p = vec3(sin(a) * r, h * iAt.w * (0.4 + 0.6 * iLook.x), cos(a) * r);
          p.x += sin(h * 3.0 + uTime * 2.3 + iLook.y * 9.0) * 0.5 * h;
          p.z += cos(h * 2.6 + uTime * 1.9 + iLook.y * 9.0) * 0.5 * h;
          vec4 mv = viewMatrix * vec4(iAt.xyz + p, 1.0);
          vec3 n = mat3(viewMatrix) * normalize(vec3(sin(a), -0.35, cos(a)));
          vRim = 1.0 - abs(dot(n, normalize(-mv.xyz)));
          vQ = position;
          vLook = iLook;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunCol, uSkyCol;
        varying vec3 vQ;
        varying vec4 vLook;
        varying float vRim;
        ${FLOW_GLSL}
        void main() {
          float h = vQ.y, inner = vQ.z, seed = vLook.y;
          // (only what goes round moves, so the streaks are true helices)
          float q = vQ.x * (1.0 + inner) - h * 1.3 - uTime * mix(0.6, 0.95, inner) + seed;
          float band = smoothstep(0.38, 0.76, ebNoise(vec2(q, h * 0.4 + seed)).r);
          float line = smoothstep(0.62, 0.95, ebNoise(vec2(q * 2.0 + 0.3, h * 0.6 - uTime * 0.1)).b);
          float cloud = ebNoise(vec2(vQ.x * 2.0 - uTime * 0.5, h * 1.1 - uTime * 0.35)).r;
          float ends = smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.55 + 0.3 * cloud, 1.0, h));
          float dust = smoothstep(0.85, 0.1, h + (cloud - 0.5) * 0.35);
          float k = clamp(line * 0.6 + band * 0.55, 0.0, 1.0);
          float a = 0.2 + line * 0.35 + band * 0.62 + vRim * vRim * 0.5 + dust * smoothstep(0.2, 0.65, cloud) * 0.75;
          a = clamp(a, 0.0, 1.0) * ends * vLook.x * (gl_FrontFacing ? 0.92 : 0.45);
          if (a < 0.01) discard;
          vec3 lit = uSkyCol * 0.55 + uSunCol * 0.4;
          vec3 c = mix(ebWind(k), vec3(0.56, 0.46, 0.33) * (0.45 + 0.85 * max(k, cloud)), dust * 0.85) * lit;
          c = mix(c, ebFire(clamp(0.25 + k * 0.6 - h * 0.35, 0.0, 1.0)), vLook.z * smoothstep(1.0, 0.3, h));
          gl_FragColor = vec4(c * a, a * 0.92);
        }`,
      ...OVER_AND_GLOW,
      side: THREE.DoubleSide,
    })
    this.mat.customProgramCacheKey = () => 'eb-breach-whirl'
    this.mesh = new THREE.Mesh(this.geo, this.mat)
    this.mesh.name = 'breach-whirls'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
    this.mesh.userData.noAO = true
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}

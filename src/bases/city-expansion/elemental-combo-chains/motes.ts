// Everything small the finishers throw: embers, drops, grit and soft puffs. Each is written once when it is let go and moved
// by the graphics card from then on. One pool, one mesh, one draw call; nothing is allocated after it is made.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'

/**
 * The end of every shader here. The game draws into a picture that is toned later (these lines then do nothing); a page that
 * draws straight to the screen, like the walkable city, needs it done now, and on the colour before its cover was laid in.
 */
export const TO_SCREEN = /* glsl */ `
    float ebCover = clamp(max(gl_FragColor.a, max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b))), 1e-3, 1.0);
    gl_FragColor.rgb /= ebCover;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb *= ebCover;`

export const MOTE = { ember: 0, drop: 1, grit: 2, puff: 3 } as const
export type MoteKind = keyof typeof MOTE

const VERT = /* glsl */ `
  uniform float uTime, uPixels;
  attribute vec4 aThrow; // way (m/s), life (s)
  attribute vec4 aLook;  // born, size (m), kind, floor
  attribute vec3 aCol;
  varying vec3 vCol;
  varying vec3 vK; // age 0..1, kind, seed
  void main() {
    float t = uTime - aLook.x, k = t / max(aThrow.w, 1e-3), kind = aLook.z;
    vK = vec3(k, kind, fract(aLook.x * 7.31 + aThrow.x * 3.7));
    vCol = aCol;
    if (t < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
    float drag = kind < 0.5 ? 2.2 : kind < 1.5 ? 0.5 : kind < 2.5 ? 0.4 : 2.8;
    float fall = kind < 0.5 ? 1.2 : kind < 1.5 ? -9.8 : kind < 2.5 ? -13.0 : 0.5;
    vec3 p = position + aThrow.xyz * (1.0 - exp(-drag * t)) / drag;
    p.y += 0.5 * fall * t * t;
    if (kind < 0.5) p += 0.12 * k * vec3(sin(t * 9.0 + vK.z * 40.0), 0.0, cos(t * 8.0 + vK.z * 30.0));
    float size = aLook.y * (kind < 0.5 ? 1.0 - 0.7 * k : kind < 1.5 ? 1.0 - 0.4 * k : kind < 2.5 ? 1.0 - smoothstep(0.75, 1.0, k) : 0.55 + 1.1 * sqrt(k));
    p.y = max(p.y, aLook.w + size * (kind < 2.5 ? 0.4 : 0.42));
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(size * uPixels * projectionMatrix[1][1] / max(-mv.z, 0.3), uPixels * 0.5);
  }`

const FRAG = /* glsl */ `
  varying vec3 vCol;
  varying vec3 vK;
  ${FLOW_GLSL}
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    q.y = -q.y;
    float d = length(q), k = vK.x;
    vec4 c;
    if (vK.y < 0.5) {
      float a = smoothstep(1.0, 0.1, d);
      c = vec4(ebFire(0.8 - 0.6 * k) * a * a * 1.2, a * 0.3) * (1.0 - k * k);
    } else if (vK.y < 1.5) {
      // a bead of water: dark at its middle, a light on its shoulder
      float a = smoothstep(1.0, 0.75, d);
      float shine = smoothstep(0.5, 0.0, length(q - vec2(-0.25, 0.35)));
      c = vec4(vCol * (0.5 + 0.6 * d) + shine, 1.0) * a * 0.85 * (1.0 - k * k);
    } else if (vK.y < 2.5) {
      float s = vK.z * 6.2832 + k * 9.0;
      vec2 r = mat2(cos(s), sin(s), -sin(s), cos(s)) * q;
      float e = max(abs(r.x) * 1.25 + abs(r.y) * 0.45, abs(r.y) * 1.3);
      float a = smoothstep(1.0, 0.9, e);
      c = vec4(vCol * (0.65 + 0.5 * step(0.0, r.x + r.y * 0.4)), 1.0) * a;
    } else {
      vec2 n = q * 0.13 + vK.zz * vec2(3.1, 1.7);
      float cloud = ebNoise(n + vec2(0.0, -k * 0.08)).r * 0.65 + ebNoise(n * 2.3 + k * 0.06).g * 0.35;
      float a = smoothstep(1.0, 0.25, d + (0.5 - cloud) * 1.5) * smoothstep(0.0, 0.08, k) * (1.0 - k) * smoothstep(1.0, 0.8, d);
      c = vec4(vCol * (0.72 + 0.4 * cloud + 0.18 * q.y), 1.0) * a * 0.42;
    }
    if (c.a + c.r < 0.004) discard;
    gl_FragColor = c;
    ${TO_SCREEN}
  }`

const SIZE = new THREE.Vector2()

export class Motes {
  readonly mesh: THREE.Points
  /** let go so far */
  made = 0
  private readonly geo = new THREE.BufferGeometry()
  private readonly mat: THREE.ShaderMaterial
  private readonly attrs: THREE.BufferAttribute[]
  private readonly tint = new THREE.Color()
  private next = 0
  private lastEnds = 0

  constructor(readonly max: number, private readonly time: { value: number }) {
    const attr = (name: string, n: number): THREE.BufferAttribute => {
      const a = new THREE.BufferAttribute(new Float32Array(max * n), n)
      a.setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(name, a)
      return a
    }
    this.attrs = [attr('position', 3), attr('aThrow', 4), attr('aLook', 4), attr('aCol', 3)]
    const pixels = { value: 700 }
    this.mat = new THREE.ShaderMaterial({ uniforms: { uTime: time, uPixels: pixels, uNoise: noiseUniform() }, vertexShader: VERT, fragmentShader: FRAG, ...OVER_AND_GLOW })
    this.mat.customProgramCacheKey = () => 'eb-chain-motes'
    this.mesh = new THREE.Points(this.geo, this.mat)
    this.mesh.name = 'chain-motes'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
    this.mesh.visible = false
    this.mesh.userData.noAO = true
    this.mesh.onBeforeRender = (r) => {
      const target = r.getRenderTarget()
      // (half the picture's height, in its own pixels: a point's size is told in those)
      pixels.value = (target ? target.height : r.getDrawingBufferSize(SIZE).y) / 2
    }
  }

  throw(kind: MoteKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number, hex = 0xffffff): void {
    const i = this.next
    this.next = (i + 1) % this.max
    const [at, way, look, col] = this.attrs
    at.setXYZ(i, x, y, z)
    way.setXYZW(i, vx, vy, vz, life)
    look.setXYZW(i, this.time.value, size, MOTE[kind], floor)
    this.tint.setHex(hex)
    col.setXYZ(i, this.tint.r, this.tint.g, this.tint.b)
    for (const a of this.attrs) a.needsUpdate = true
    this.lastEnds = Math.max(this.lastEnds, this.time.value + life)
    this.made++
    this.mesh.visible = true
  }

  update(): void {
    this.mesh.visible = this.time.value < this.lastEnds
  }

  clear(): void {
    this.attrs[1].array.fill(0)
    this.attrs[1].needsUpdate = true
    this.lastEnds = 0
    this.mesh.visible = false
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}

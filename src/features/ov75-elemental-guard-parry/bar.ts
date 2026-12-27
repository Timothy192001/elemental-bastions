// How a press on Block was timed, as it is seen: a short bar at the player's feet, for less than a second (over the head
// stand the damage numbers, PARRY and the foe's OPEN). Time runs from left to right up to the blow (the white line): the
// coloured part is the parry, its gold end the perfect one, and the notch is where the press was. Left of the colour it was
// too early, right of the line too late, and a word says so.
// One mesh in the field, one program, one draw call while it shows; no light, nothing on the page.
import * as THREE from 'three'
import { READ, type Reading } from './timing.ts'

export const BAR = {
  /** metres over the feet, and its size (m) as seen from up to `near` m away; from farther off it keeps its size on the page */
  over: 0.16,
  width: 1.6,
  height: 0.62,
  near: 6.5,
  /** coming and going (s) */
  rise: 0.07,
  fade: 0.25,
} as const
const GOLD = 0xffd24a
const WORDS = ['EARLY', 'LATE'] as const

const VERT = /* glsl */ `
uniform vec3 uAt;
uniform vec2 uSize;
uniform float uNear;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 at = viewMatrix * vec4(uAt, 1.0);
  at.xy += position.xy * uSize * max(1.0, -at.z / uNear);
  gl_Position = projectionMatrix * at;
}`

// uTime: seconds left of the blow and right of it that the bar spans, the window, its perfect part. uPress: the press (s
// before the blow), the word (-1: none, 0, 1), how much of it all shows, and how lit the part is that was met.
const FRAG = /* glsl */ `
uniform vec4 uTime;
uniform vec4 uPress;
uniform vec3 uColor;
uniform vec3 uGold;
uniform sampler2D uWords;
varying vec2 vUv;
float box(vec2 p, vec2 half_, float r) {
  vec2 q = abs(p) - half_ + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float in_(float d) {
  return 1.0 - smoothstep(-fwidth(d), fwidth(d), d);
}
void main() {
  // (in metres of the bar, its middle in the lower part of the quad)
  vec2 p = (vUv - vec2(0.5, 0.2)) * vec2(${BAR.width.toFixed(2)}, ${BAR.height.toFixed(2)});
  float half_ = ${(BAR.width / 2 - 0.06).toFixed(3)};
  float span = uTime.x + uTime.y;
  // seconds from the blow: below 0 before it
  float t = (p.x / (2.0 * half_) + 0.5) * span - uTime.x;
  float perSecond = 2.0 * half_ / span;
  vec4 c = vec4(0.012, 0.014, 0.022, 0.9) * in_(box(p, vec2(half_ + 0.03, 0.075), 0.04));
  c.rgb *= c.a;
  float row = in_(abs(p.y) - 0.04);
  float open = in_(max(-uTime.z - t, t) * perSecond) * row;
  float best = in_(max(-uTime.w - t, t) * perSecond) * in_(abs(p.y) - 0.055) * step(0.001, uTime.w);
  float met = 0.62 + 0.38 * uPress.w;
  c = mix(c, vec4(uColor * met, 1.0), open);
  c = mix(c, vec4(uGold * met, 1.0), best);
  c = mix(c, vec4(1.0), in_(abs(t) * perSecond - 0.011) * in_(abs(p.y) - 0.075));
  // the press: a white notch with a dark rim, taller than the bar
  float at = abs(t + uPress.x) * perSecond;
  float tall = abs(p.y);
  c = mix(c, vec4(0.012, 0.014, 0.022, 1.0), in_(max(at - 0.042, tall - 0.112)));
  c = mix(c, vec4(1.0), in_(max(at - 0.022, tall - 0.095)));
  if (uPress.y > -0.5) {
    vec2 w = vec2(p.x / 1.24 + 0.5, (p.y - 0.12) / 0.31);
    if (w.x > 0.0 && w.x < 1.0 && w.y > 0.0 && w.y < 1.0) {
      vec4 word = texture2D(uWords, vec2(w.x, (w.y + 1.0 - uPress.y) * 0.5));
      c = c * (1.0 - word.a) + vec4(word.rgb, word.a);
    }
  }
  c *= uPress.z;
  if (c.a < 0.004) discard;
  gl_FragColor = c;
  #include <colorspace_fragment>
}`

/** The two words, white on a dark rim, one over the other. */
function words(): THREE.Texture {
  if (typeof document === 'undefined') return new THREE.DataTexture(new Uint8Array(4), 1, 1)
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const g = canvas.getContext('2d')
  if (g) {
    g.font = '800 44px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    g.lineWidth = 11
    g.strokeStyle = '#080a10'
    g.fillStyle = '#fff'
    WORDS.forEach((word, i) => {
      g.strokeText(word, 128, 32 + i * 64)
      g.fillText(word, 128, 32 + i * 64)
    })
  }
  const t = new THREE.CanvasTexture(canvas)
  t.premultiplyAlpha = true
  return t
}

export class TimingBar {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly at = new THREE.Vector3()
  private readonly size = new THREE.Vector2(BAR.width, BAR.height)
  private readonly time = new THREE.Vector4()
  private readonly press = new THREE.Vector4()
  private readonly color = new THREE.Color()
  private readonly texture = words()
  private age = -1

  constructor(scene: THREE.Object3D) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uAt: { value: this.at }, uSize: { value: this.size }, uNear: { value: BAR.near }, uTime: { value: this.time }, uPress: { value: this.press },
        uColor: { value: this.color }, uGold: { value: new THREE.Color(GOLD) }, uWords: { value: this.texture },
      },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    })
    const m = (this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material))
    m.name = 'guard-timing'
    m.frustumCulled = false
    m.renderOrder = 30
    m.visible = false // (its program is made with the field's all the same)
    scene.add(m)
  }

  get live(): boolean {
    return this.age >= 0
  }

  show(r: Reading, color: number): void {
    this.age = 0
    this.color.setHex(color)
    // (as far to the left as "too early" reaches, so that the notch is always on it)
    this.time.set(r.window + READ.early, READ.late, r.window, r.perfect)
    this.press.set(r.lead, r.grade === 'early' ? 0 : r.grade === 'late' ? 1 : -1, 0, r.grade === 'perfect' || r.grade === 'parry' ? 1 : 0)
  }

  /** A frame; (x, y, z): the player's feet. `calm`: Reduce Motion (it only fades). */
  update(dt: number, x: number, y: number, z: number, calm: boolean): void {
    if (this.age < 0) return
    this.age += dt
    if (this.age >= READ.life) return this.clear()
    const come = Math.min(1, this.age / BAR.rise)
    this.press.z = Math.min(come, (READ.life - this.age) / BAR.fade)
    const k = calm ? 1 : 1.25 - 0.25 * come
    this.size.set(BAR.width * k, BAR.height * k)
    this.at.set(x, y + BAR.over, z)
    this.mesh.visible = true
  }

  clear(): void {
    this.age = -1
    this.mesh.visible = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.texture.dispose()
  }
}

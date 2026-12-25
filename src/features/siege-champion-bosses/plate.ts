// The bar over a champion's head, out in the world: crest, name and rank, health with the last blow's bite, and under it
// the blow being wound up. One quad and one draw call; the bars are drawn in the shader, sharp at any size, the words once
// a champion. When it falls the same quad says what the bounty was.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { paintCrest } from './crest.ts'
import { NAMES, bountyLine, trail, type Rank } from './rules.ts'
import type { ChampionFight } from './fight.ts'

export const PLATE = {
  /** metres; and never lower than this on the page (CSS pixels), so that it can be read from the walls on a phone */
  wide: 3.6,
  high: 1.26,
  least: 54,
  /** the words' picture */
  px: [1024, 358],
  /** s the bounty stands, and how far it rises */
  bounty: 4.2,
  rise: 1.3,
} as const

const VERT = /* glsl */ `
uniform float uLeast, uShow;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 at = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float k = max(0.8, uLeast * -at.z * 2.0 / (projectionMatrix[1][1] * ${PLATE.high.toFixed(3)})) * step(0.001, uShow);
  at.xy += vec2(position.x, position.y + ${(PLATE.high / 2).toFixed(3)}) * k;
  gl_Position = projectionMatrix * at;
}`
const FRAG = /* glsl */ `
uniform sampler2D uWords;
uniform float uShow, uBars, uHp, uLate, uWind, uBroken;
uniform vec3 uGlow;
varying vec2 vUv;
const vec2 SIZE = vec2(${PLATE.wide.toFixed(2)}, ${PLATE.high.toFixed(2)});
float box(vec2 p, vec2 at, vec2 half_, float r) {
  vec2 d = abs(p - at) - half_ + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}
void over(inout vec4 to, vec3 c, float a) {
  float all = a + to.a * (1.0 - a);
  to = vec4((c * a + to.rgb * to.a * (1.0 - a)) / max(all, 1e-4), all);
}
void main() {
  vec2 p = vUv * SIZE;
  float px = max(fwidth(p.x), 1e-4);
  #define FILL(d) clamp(0.5 - (d) / px, 0.0, 1.0)
  vec4 c = vec4(0.0);
  vec2 mid = vec2(SIZE.x * 0.5, 0.31);
  vec2 half_ = vec2(1.68, 0.13);
  float d = box(p, mid, half_, 0.06);
  float along = (p.x - mid.x + half_.x) / (2.0 * half_.x);
  over(c, vec3(0.86, 0.72, 0.46), FILL(d - 0.05) * uBars);
  over(c, vec3(0.012, 0.01, 0.012), FILL(d - 0.02) * uBars);
  float soft = px / (2.0 * half_.x);
  float bar = FILL(d) * uBars;
  over(c, vec3(1.0, 0.92, 0.72), bar * smoothstep(soft, -soft, along - uLate));
  vec3 hp = mix(uGlow, vec3(1.0, 0.82, 0.3), uBroken) * (0.62 + 0.5 * smoothstep(-half_.y, half_.y, p.y - mid.y));
  over(c, hp, bar * smoothstep(soft, -soft, along - uHp));
  // the halves: at the middle its rage begins
  over(c, vec3(0.012, 0.01, 0.012), bar * clamp(1.0 - abs(p.x - mid.x) / max(0.014, px), 0.0, 1.0) * 0.8);
  float w = box(p, vec2(mid.x, 0.075), vec2(half_.x, 0.05), 0.03);
  float winding = step(0.001, uWind) * uBars;
  over(c, vec3(0.012, 0.01, 0.012), FILL(w - 0.018) * winding);
  // (from both ends to the middle: when they meet, the blow lands)
  over(c, mix(vec3(1.0, 0.42, 0.05), vec3(1.0, 0.95, 0.8), smoothstep(0.8, 1.0, uWind)), FILL(w) * winding * step(1.0 - uWind, abs(p.x - mid.x) / half_.x));
  vec4 t = texture2D(uWords, vUv);
  over(c, t.rgb, t.a);
  gl_FragColor = vec4(c.rgb, c.a * uShow);
  if (gl_FragColor.a < 0.004) discard;
  #include <colorspace_fragment>
}`

export class Plate {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  /** what it says now */
  words: readonly [string, string] = ['', '']
  private readonly faction: FactionId
  private readonly canvas: HTMLCanvasElement | null
  private readonly picture: THREE.Texture
  private readonly size = new THREE.Vector2()
  /** whose picture it is in: known once it has been drawn, if only with nothing on it */
  view: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera } | null = null
  private late = 1
  private paid = -1

  constructor(faction: FactionId) {
    this.faction = faction
    this.canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
    if (this.canvas) [this.canvas.width, this.canvas.height] = PLATE.px
    this.picture = this.canvas ? new THREE.CanvasTexture(this.canvas) : new THREE.DataTexture(new Uint8Array(4), 1, 1)
    this.picture.colorSpace = THREE.SRGBColorSpace
    this.picture.anisotropy = 4
    const v = (value: unknown): { value: unknown } => ({ value })
    const material = new THREE.ShaderMaterial({
      name: 'champion-plate', vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        uWords: v(this.picture), uLeast: v(0), uShow: v(0), uBars: v(1), uHp: v(1), uLate: v(1), uWind: v(0), uBroken: v(0),
        uGlow: v(new THREE.Color(SIEGE_BOSSES[faction].glow)),
      },
    })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PLATE.wide, PLATE.high), material)
    this.mesh.name = 'champion-plate'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 40
    this.mesh.onBeforeRender = (renderer, scene, camera) => {
      this.view ??= { renderer, scene, camera }
      this.set('uLeast', PLATE.least / Math.max(1, renderer.getSize(this.size).y))
    }
  }

  private set(name: string, value: number): void {
    this.mesh.material.uniforms[name].value = value
  }

  /** A new champion. */
  name(rank: Rank): void {
    this.late = 1
    this.paid = -1
    this.set('uBars', 1)
    this.write(NAMES[this.faction][rank - 1], '', rank, '#f3e6c8')
  }

  /** It has fallen, and this was paid. */
  bounty(rank: Rank, coins: number): void {
    this.paid = 0
    this.set('uBars', 0)
    this.write(bountyLine(coins), `${NAMES[this.faction][rank - 1]} defeated`, 0, coins > 0 ? '#ffd76a' : '#d8c9a6')
  }

  private write(big: string, small: string, pips: number, color: string): void {
    this.words = [big, small]
    const g = this.canvas?.getContext('2d')
    if (!g) return
    const [w, h] = PLATE.px
    // (where the bars are not, there is room for more)
    const y = pips ? 165 : 215
    g.clearRect(0, 0, w, h)
    g.lineJoin = 'round'
    g.textBaseline = 'alphabetic'
    g.strokeStyle = 'rgba(10,8,8,.92)'
    const text = (s: string, font: string, x: number, at: number, fill: string, edge: number): void => {
      g.font = font
      g.lineWidth = edge
      g.strokeText(s, x, at)
      g.fillStyle = fill
      g.fillText(s, x, at)
    }
    const serif = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
    let size = 124
    g.font = `700 ${size}px ${serif}`
    const room = w - 205
    const wide = g.measureText(big).width
    if (wide > room) size = Math.floor((size * room) / wide)
    if (small) text(small, `600 58px system-ui,-apple-system,sans-serif`, 190, y - 112, '#e9dcbc', 13)
    text(big, `700 ${size}px ${serif}`, 188, y + 8, color, 15)
    paintCrest(g, this.faction, 96, y - 42, 70)
    g.lineWidth = 16
    g.stroke()
    g.fillStyle = `#${SIEGE_BOSSES[this.faction].glow.toString(16).padStart(6, '0')}`
    g.fill()
    for (let i = 0; i < pips; i++) {
      g.beginPath()
      g.rect(194 + i * 52, y - 146, 32, 32)
      g.lineWidth = 11
      g.stroke()
      g.fillStyle = '#ffd76a'
      g.fill()
    }
    this.picture.needsUpdate = true
  }

  /** Once a frame. `top`: metres from the ground to over its crest; `still`: nothing rises. */
  update(dt: number, f: ChampionFight, top: number, still: boolean): void {
    const { mesh } = this
    if (this.paid >= 0) {
      this.paid += dt
      const k = Math.min(1, this.paid / PLATE.bounty)
      this.set('uShow', Math.min(1, this.paid * 6 + 0.01) * (1 - Math.max(0, k - 0.75) * 4))
      mesh.position.set(f.x, top * 0.62 + (still ? 0 : PLATE.rise * (1 - (1 - k) ** 3)), f.z)
      return
    }
    const hp = Math.max(0, f.hp / f.maxHp)
    this.late = trail(this.late, hp, dt)
    this.set('uShow', f.state === 'enter' ? Math.min(1, f.t * 1.5) : 1)
    this.set('uHp', hp)
    this.set('uLate', this.late)
    this.set('uWind', f.charge)
    this.set('uBroken', f.state === 'broken' ? 1 : 0)
    mesh.position.set(f.x, f.y + top + 0.25, f.z)
  }

  hide(): void {
    this.set('uShow', 0)
    this.mesh.visible = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.picture.dispose()
  }
}

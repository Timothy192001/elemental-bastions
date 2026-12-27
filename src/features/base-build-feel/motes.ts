// What is in the air round the buildings: embers, low mist, glints and leaves, each faction its own. Two pools of cards, one
// that drifts round whatever stands and one for what is thrown up as something is built; both of one shader, which moves
// them, so a frame has nothing to do. A new building only writes its cards' numbers anew.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { plots, type Building } from '../../bases/integration/city-details/construction.ts'
import { OVER_AND_GLOW } from '../../game/element-glsl.ts'
import type { Air } from './air.ts'
import { AIR, BUDGET, CALM, CARD, CARDS, dustMote, idleMote, popMote, thrown, type Mote, type Quality, type Room } from './rules.ts'

const VERTEX = /* glsl */ `
attribute vec4 aFrom;  // where it sets out, and which card it is
attribute vec4 aGo;    // its way in a whole life, and how long that is (s; 0: none)
attribute vec4 aSalt;  // half its size, its own number, when it was let go
uniform float uTime;
uniform float uPace;
uniform float uOnce;
uniform float uWind;
uniform float uFogK;
uniform vec2 uWindDir;
uniform vec4 uHue[${CARDS.length}];
varying vec2 vP;
varying vec4 vLook;    // cover, which card, its own number, how far through its life
varying vec4 vHue;
varying float vClear;
varying float vHigh;
void main() {
  int card = int(aFrom.w + 0.5);
  float own = aSalt.y;
  float t = uTime * uPace;
  float age = uTime - aSalt.z;
  float lasts = max(aGo.w, 0.01);
  float life = uOnce > 0.5 ? age / lasts : fract(t / lasts + own * 7.31);
  bool there = aGo.w > 0.0 && (uOnce < 0.5 || (age >= 0.0 && life < 1.0));
  float slows = 1.0 - (1.0 - life) * (1.0 - life);
  float quarter = own * 6.283;
  vec3 p = aFrom.xyz;
  vec2 size = vec2(aSalt.x);
  float cover;
  float turn = 0.0;
  if (uOnce > 0.5) {
    p += aGo.xyz * slows;
    p.xz += uWindDir * uWind * lasts * 0.3 * life * life;
    if (card == ${CARD.mist}) {
      cover = smoothstep(0.0, 0.12, life) * (1.0 - life) * (1.0 - life) * 2.1;
      size *= 0.55 + 0.7 * slows;
    } else {
      // up, and down again
      p.y = max(0.04, p.y - aGo.y * 1.7 * life * life);
      cover = smoothstep(0.0, 0.05, life) * (1.0 - smoothstep(0.6, 1.0, life));
      turn = quarter + life * 9.0;
    }
  } else if (card == ${CARD.ember}) {
    // fast off the coals, then slower, wandering wider until it is ash
    p += aGo.xyz * vec3(life * life, 1.0 - pow(1.0 - life, 1.5), life * life);
    float a = quarter + life * (3.0 + own * 4.0);
    p.xz += vec2(sin(a), cos(a)) * (0.05 + life * 0.3);
    cover = smoothstep(0.0, 0.08, life) * pow(1.0 - life, 0.8) * (0.72 + 0.28 * sin(t * (7.0 + own * 6.0) + own * 40.0));
  } else if (card == ${CARD.mist}) {
    p += aGo.xyz * life;
    cover = smoothstep(0.0, 0.32, life) * (1.0 - smoothstep(0.62, 1.0, life));
    size *= 0.8 + 0.4 * life;
  } else if (card == ${CARD.glint}) {
    p += aGo.xyz * life + vec3(sin(t * 0.7 + own * 40.0), 0.0, cos(t * 0.6 + own * 23.0)) * 0.16;
    // each catches the light by itself
    cover = smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.75, 1.0, life)) * (0.15 + 0.85 * pow(0.5 + 0.5 * sin(t * (1.5 + own * 2.2) + own * 60.0), 4.0));
  } else {
    // rocked from side to side as it comes down, turning over
    float a = quarter + life * (10.0 + own * 6.0);
    p += aGo.xyz * vec3(life, life, life) + vec3(sin(a), 0.1 * sin(a * 2.0), cos(a * 0.8)) * 0.26;
    cover = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.88, 1.0, life));
    turn = a * 0.7;
    size.y *= 0.3 + 0.7 * abs(cos(a * 1.3));
  }
  // (one whose building has just come up fades in; the city's clock starts over every two hours)
  if (uOnce < 0.5 && age > 0.0) cover *= smoothstep(0.0, 1.2, age);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float d = length(mv.xyz);
  // never thinner than about a pixel; one that has to grow for it grows paler. No bank of mist right before the eye.
  float least = -mv.z * 0.0019;
  vec2 drawn = max(size, vec2(least));
  cover *= sqrt(min(1.0, size.x / drawn.x));
  cover *= card == ${CARD.mist} ? smoothstep(1.4, 4.5, d) : smoothstep(0.4, 1.2, d);
  vec2 corner = position.xy * drawn;
  corner = vec2(corner.x * cos(turn) - corner.y * sin(turn), corner.x * sin(turn) + corner.y * cos(turn));
  mv.xy += corner;
  vHigh = p.y + dot(viewMatrix[1].xy, corner);
  vP = position.xy;
  vLook = vec4(cover, aFrom.w, own, life);
  vHue = uHue[card];
  vClear = exp(-uFogK * uFogK * d * d);
  gl_Position = there && cover > 0.003 ? projectionMatrix * mv : vec4(0.0, 0.0, 2.0, 1.0);
}`

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uFog;
uniform vec3 uSunCol;
uniform vec3 uSky;
varying vec2 vP;
varying vec4 vLook;
varying vec4 vHue;
varying float vClear;
varying float vHigh;
void main() {
  int card = int(vLook.y + 0.5);
  float r = length(vP);
  float a;
  vec3 c = vHue.rgb * mix(uSunCol * 0.3 + uSky * 0.6, vec3(1.0), vHue.a);
  if (card == ${CARD.ember}) {
    // a bright grain in its own glow, that cools as it climbs
    float grain = 1.0 - smoothstep(0.1, 0.42, r);
    float glow = max(0.0, 1.0 - r);
    a = max(grain, glow * glow * 0.5);
    c = mix(c, c * vec3(1.5, 3.0, 5.0), grain) * mix(1.3, 0.5, vLook.w);
  } else if (card == ${CARD.mist}) {
    float torn = texture2D(uNoise, vP * vec2(0.15, 0.21) + vLook.z * 7.0 + vec2(vLook.w * 0.12, 0.0)).r;
    // (gone before the ground cuts it off in a straight line)
    a = (1.0 - smoothstep(0.1, 1.0, r)) * smoothstep(0.22, 0.62, torn) * smoothstep(0.03, 0.6, vHigh) * 0.6;
  } else if (card == ${CARD.glint}) {
    float ray = 1.0 - smoothstep(0.02, 0.2, min(abs(vP.x), abs(vP.y)));
    a = (1.0 - smoothstep(0.0, 0.5, r)) + ray * (1.0 - smoothstep(0.2, 1.0, r)) * 0.6;
  } else {
    // pointed at both ends, a rib down the middle
    float leaf = abs(vP.y) - 0.62 * (1.0 - vP.x * vP.x);
    a = 1.0 - smoothstep(-0.08, 0.06, leaf);
    c *= 0.8 + 0.35 * smoothstep(0.0, 0.12, abs(vP.y));
  }
  a = min(1.0, a) * vLook.x;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uFog, c, mix(vClear, 1.0, vHue.a)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  a *= mix(1.0, vClear, vHue.a);
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vHue.a));
}`

class Cards {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly count: number
  private readonly from: THREE.InstancedBufferAttribute
  private readonly go: THREE.InstancedBufferAttribute
  private readonly salt: THREE.InstancedBufferAttribute

  constructor(name: string, count: number, uniforms: Record<string, THREE.IUniform>, order: number) {
    this.count = count
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const four = (key: string): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)
      g.setAttribute(key, a)
      return a
    }
    this.from = four('aFrom')
    this.go = four('aGo')
    this.salt = four('aSalt')
    g.instanceCount = count
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'build-motes', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, ...OVER_AND_GLOW }))
    this.mesh.name = name
    // (laid out in the shader: its bounds say nothing, and nobody's ray should meet the card at the origin)
    this.mesh.frustumCulled = false
    this.mesh.raycast = () => undefined
    this.mesh.renderOrder = order
  }

  put(i: number, m: Mote | null, own: number, born: number): void {
    if (!m) return void this.go.setW(i, 0)
    this.from.setXYZW(i, m.x, m.y, m.z, CARD[m.card])
    this.go.setXYZW(i, m.gx, m.gy, m.gz, m.life)
    this.salt.setXYZW(i, m.size, own, born, 0)
  }

  written(): void {
    this.from.needsUpdate = this.go.needsUpdate = this.salt.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

export class Motes {
  /**
   * Called `city-motes`, as the city's own drift is: whoever thins that (the Particles setting in `faction-atmosphere`, the
   * frame guard in `performance-guard`) thins this too, by drawing only the first so many. So every plot has its cards all
   * over the row, and each loses the same share.
   */
  readonly idle: Cards
  readonly pool: Cards
  private readonly air: Air
  private readonly faction: FactionId
  private readonly quality: Quality
  private readonly each: number
  private readonly pace = { value: 1 }
  private readonly rnd: () => number
  private readonly seed: number
  private next = 0
  /** when the last of what was thrown up is gone, on the city's clock */
  private until = -1

  constructor(air: Air, faction: FactionId, quality: Quality, seed: number, calm: boolean) {
    this.air = air
    this.faction = faction
    this.quality = quality
    this.seed = seed
    this.each = Math.round(BUDGET[quality].idle * (calm ? CALM.share : 1))
    this.rnd = makeRng(seed + 4001)
    const hues = CARDS.map((c) => new THREE.Vector4(...AIR[faction].hues[c].color, AIR[faction].hues[c].glow))
    const shared = { ...air, uHue: { value: hues } }
    this.idle = new Cards('city-motes', this.each * plots.length, { ...shared, uPace: this.pace, uOnce: { value: 0 } }, 7)
    this.pool = new Cards('build-thrown', BUDGET[quality].pool, { ...shared, uPace: { value: 1 }, uOnce: { value: 1 } }, 8)
    this.pool.mesh.visible = false
    this.still(calm)
  }

  still(calm: boolean): void {
    this.pace.value = calm ? CALM.pace : 1
  }

  /** The cards round one plot; null: none. `fresh`: they fade in, for it has only just come up. */
  dress(plot: number, b: Building | null, room: Room, fresh: boolean): void {
    const rnd = makeRng(this.seed + plot * 97 + 13)
    const wind = this.air.uWindDir.value
    const at = { x: wind.x, z: wind.y }
    const born = fresh ? this.air.uTime.value : -10
    for (let k = 0; k < this.each; k++) {
      this.idle.put(k * plots.length + plot, b && idleMote(this.faction, b.kind, room, k, rnd, at), rnd(), born)
    }
    this.idle.written()
  }

  /** Of what is thrown up as many as the drift is allowed by whoever thins it. */
  private get share(): number {
    const { instanceCount } = this.idle.mesh.geometry
    return Math.min(1, instanceCount / this.idle.count)
  }

  /** Dust at a building's foot, let go over `seconds`; or, `pop`, what flies as it stands. */
  throwUp(pop: boolean, room: Room, seconds: number): void {
    const { dust, pop: flown } = thrown(this.quality, room)
    const n = Math.round((pop ? flown : dust) * this.share)
    const now = this.air.uTime.value
    for (let k = 0; k < n; k++) {
      const m = pop ? popMote(this.faction, room, this.rnd) : dustMote(this.faction, room, this.rnd)
      const born = now + (k / n) * seconds
      this.pool.put(this.next, m, this.rnd(), born)
      this.next = (this.next + 1) % this.pool.count
      this.until = Math.max(this.until, born + m.life)
    }
    this.pool.written()
    this.pool.mesh.visible = true
  }

  /** The pool is only drawn while something is in it. */
  update(): void {
    if (!this.pool.mesh.visible) return
    const left = this.until - this.air.uTime.value
    // (longer than anything lasts: the city's clock has started over)
    if (left < 0 || left > 60) {
      this.pool.mesh.visible = false
      this.until = -1
    }
  }

  dispose(): void {
    this.idle.dispose()
    this.pool.dispose()
  }
}

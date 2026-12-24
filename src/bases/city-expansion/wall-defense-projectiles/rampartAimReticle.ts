// The glowing reticle on the ground and the faint arc to it. The reticle is laid on the ground corner by corner, so it lies
// on a slope as on a floor (and against a wall where a wall is struck). Behind a merlon both still show, faintly.
// Every state has its own shape as well as its colour: ready turns and draws in, locked has brackets, out of reach is broken
// with a cross in the middle, loading fills its rim round.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { KIND } from './looks.ts'
import { type Arc, type World, arcAt } from './plungingArcSolver.ts'

export interface AimLook {
  arc: Arc
  /** Of the splash (m): the rim of the reticle. */
  radius: number
  /** 0 empty .. 1 loaded. */
  charge?: number
  /** Drawn to an enemy. */
  locked?: boolean
}

export const RETICLE = {
  rings: 10,
  around: 56,
  arc: 56,
  /** The drawing goes this far past the rim, and lies this high over the ground (m). */
  past: 1.3,
  lift: 0.07,
  /** How much of it shows through masonry. */
  hidden: 0.25,
} as const

const DISC_VERT = /* glsl */ `
  attribute vec2 aQ;
  varying vec2 vQ;
  void main() {
    vQ = aQ;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

const DISC_FRAG = /* glsl */ `
  uniform float uTime, uDim, uCharge, uBad, uLock, uKind, uShow;
  uniform vec3 uColor;
  varying vec2 vQ;
  ${FLOW_GLSL}
  float band(float d, float at, float w, float px) { return 1.0 - smoothstep(w, w + px, abs(d - at)); }
  void main() {
    // it closes on its place as it appears
    vec2 q = vQ / mix(1.25, 1.0, uShow);
    float d = length(q);
    float px = fwidth(d) * 1.4 + 1e-4;
    float turn = atan(q.x, q.y) / 6.28318 + 0.5;
    float ready = (1.0 - uBad) * step(0.999, uCharge);

    // ---- the element, faint, inside the rim
    float n;
    if (uKind < 0.5) n = ebNoise(q * 0.22 + vec2(0.0, -uTime * 0.09)).b;
    else if (uKind < 1.5) n = 0.5 + 0.5 * sin(d * 26.0 - uTime * 4.0 + ebNoise(q * 0.12).r * 7.0);
    else if (uKind < 2.5) n = smoothstep(0.55, 0.8, ebNoise(q * 0.3 + 0.37).b);
    else n = ebNoise(vec2(turn * 2.0 + d * 0.5 - uTime * 0.25, d * 0.5)).r;
    float inside = 1.0 - smoothstep(0.96, 1.0, d);
    float fill = inside * (0.1 + 0.3 * n * smoothstep(0.1, 1.0, d)) * (1.0 - 0.6 * uBad);

    // ---- the rim, filled round as it loads, broken where it cannot be reached
    float lit = mix(0.28, 1.0, step(turn, uCharge));
    float gaps = mix(1.0, step(0.42, fract(turn * 16.0)), uBad);
    float rim = band(d, 1.0, 0.026, px) * lit * gaps;
    // ---- a broken ring that turns, and one that draws in
    float inner = band(d, 0.64, 0.014, px) * step(0.45, fract(turn * 12.0 + uTime * 0.12)) * (1.0 - uBad);
    float in1 = fract(uTime * 0.75);
    float pulse = band(d, 1.0 - in1 * 0.92, 0.012, px) * in1 * (1.0 - in1) * 3.0 * ready;
    // ---- its middle: a dot with four strokes; a cross where it cannot be reached
    vec2 m = abs(q);
    float strokes = (1.0 - smoothstep(0.013, 0.013 + px, min(m.x, m.y))) * step(0.13, d) * step(d, 0.3);
    vec2 c = abs(vec2(q.x + q.y, q.x - q.y)) * 0.7071;
    float cross = (1.0 - smoothstep(0.022, 0.022 + px, min(c.x, c.y))) * step(d, 0.24);
    float middle = mix(max(1.0 - smoothstep(0.045, 0.045 + px, d), strokes), cross, uBad);
    // ---- brackets round a mark it holds
    float corner = abs(fract(turn * 4.0) - 0.5);
    float hold = band(d, 1.14 + 0.02 * sin(uTime * 7.0), 0.03, px) * step(0.36, corner) * uLock;

    float line = clamp(max(max(rim, inner * 0.8), max(max(pulse, middle), hold)), 0.0, 1.0);
    float halo = (exp(-abs(d - 1.0) * 15.0) * 0.4 * lit + exp(-d * 11.0) * 0.45) * (1.0 - 0.7 * uBad);
    halo *= 1.0 - smoothstep(1.12, 1.3, d);
    // (a dark bed, so it also reads on pale ground at noon)
    float bed = max(band(d, 1.0, 0.05, 0.05) * gaps, max(middle, hold)) * 0.4;
    vec3 col = uColor * (fill + halo) + mix(uColor, vec3(1.0), 0.14) * line * 1.4;
    float a = clamp(line * 0.75 + fill * 0.5 + bed, 0.0, 0.92);
    float k = uDim * uShow;
    if (a + halo < 0.01) discard;
    gl_FragColor = vec4(col * k, a * k);
  }`

const ARC_VERT = /* glsl */ `
  uniform vec3 uFrom, uV;
  uniform float uG, uT;
  varying vec2 vAt; // metres flown, side
  varying float vK;
  vec3 at(float t) { return uFrom + uV * t - vec3(0.0, 0.5 * uG * t * t, 0.0); }
  void main() {
    float t = position.x * uT;
    vec3 p = at(t);
    vec3 tan = uV - vec3(0.0, uG * t, 0.0);
    vec3 eye = cameraPosition - p;
    float far = length(eye);
    // (one that comes straight at the eye still has a side)
    vec3 side = normalize(cross(tan, eye) + vec3(1e-4, 0.0, 1e-4));
    p += side * position.y * (0.03 + 0.0024 * far);
    vAt = vec2(length(tan) * t, position.y);
    vK = position.x;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`

const ARC_FRAG = /* glsl */ `
  uniform float uTime, uDim, uBad, uShow;
  uniform vec3 uColor;
  varying vec2 vAt;
  varying float vK;
  void main() {
    float across = 1.0 - vAt.y * vAt.y;
    // light runs along it to the mark; it starts from nothing, so it never stands in front of the hands
    float run = 0.5 + 0.5 * sin(vK * 60.0 - uTime * 9.0);
    float dash = mix(0.5 + 0.5 * run, step(0.5, fract(vK * 14.0)), uBad);
    float a = across * dash * smoothstep(0.03, 0.22, vK) * (0.3 + 0.35 * vK) * uDim * uShow;
    if (a < 0.004) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.16) * a * 1.3, a * 0.45);
  }`

function discShape(): THREE.BufferGeometry {
  const { rings, around, past } = RETICLE
  const q: number[] = []
  const index: number[] = []
  for (let r = 0; r <= rings; r++)
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2
      const d = (r / rings) * past
      q.push(Math.sin(a) * d, Math.cos(a) * d)
      if (r === rings || i === around) continue
      const o = r * (around + 1) + i
      index.push(o, o + around + 1, o + 1, o + 1, o + around + 1, o + around + 2)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((q.length / 2) * 3), 3).setUsage(THREE.DynamicDrawUsage))
  g.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 2))
  g.setIndex(index)
  return g
}

function arcShape(): THREE.BufferGeometry {
  const pos: number[] = []
  const index: number[] = []
  for (let i = 0; i <= RETICLE.arc; i++) {
    pos.push(i / RETICLE.arc, -1, 0, i / RETICLE.arc, 1, 0)
    if (i < RETICLE.arc) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  return g
}

export class RampartAimReticle {
  readonly group = new THREE.Group()
  private readonly world: World
  private readonly disc = discShape()
  private readonly line = arcShape()
  private readonly mats: THREE.ShaderMaterial[] = []
  private readonly good = new THREE.Color()
  private readonly bad = new THREE.Color(0xd8b48a)
  private readonly gold = new THREE.Color(0xffd45e)
  private readonly u = {
    uTime: { value: 0 }, uCharge: { value: 1 }, uBad: { value: 0 }, uLock: { value: 0 }, uKind: { value: 0 }, uShow: { value: 0 },
    uColor: { value: new THREE.Color() }, uNoise: noiseUniform(),
    uFrom: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uG: { value: 1 }, uT: { value: 1 },
  }
  /** What the disc was last laid for. */
  private laid = ''
  private on = false

  constructor(scene: THREE.Object3D, faction: FactionId, world: World) {
    this.world = world
    this.group.name = 'rampart-aim'
    this.group.visible = false
    this.setFaction(faction)
    const make = (g: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, key: string, order: number): void => {
      for (const hidden of [false, true]) {
        const m = new THREE.ShaderMaterial({
          uniforms: { ...this.u, uDim: { value: hidden ? RETICLE.hidden : 1 } },
          vertexShader, fragmentShader, side: THREE.DoubleSide, ...OVER_AND_GLOW,
          depthFunc: hidden ? THREE.GreaterDepth : THREE.LessEqualDepth,
          polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
        })
        m.customProgramCacheKey = () => key
        const mesh = new THREE.Mesh(g, m)
        mesh.frustumCulled = false
        mesh.renderOrder = order
        mesh.userData.noAO = true
        this.mats.push(m)
        this.group.add(mesh)
      }
    }
    make(this.disc, DISC_VERT, DISC_FRAG, 'eb-rampart-reticle', 4)
    make(this.line, ARC_VERT, ARC_FRAG, 'eb-rampart-arc', 6)
    scene.add(this.group)
  }

  setFaction(f: FactionId): void {
    this.good.setHex(FACTION_COLORS[f].accent)
    this.u.uKind.value = KIND[f]
  }

  /** Lays it out for this aim: call it each frame while aiming, with what the solver gave. */
  show(look: AimLook): void {
    const { arc, radius, charge = 1, locked = false } = look
    const { u } = this
    if (!this.on) u.uShow.value = 0
    this.on = this.group.visible = arc.hit !== 'none'
    if (!this.on) return
    const bad = arc.state !== 'clear'
    u.uBad.value = bad ? 1 : 0
    u.uLock.value = locked && !bad ? 1 : 0
    u.uCharge.value = Math.max(0, Math.min(1, charge))
    u.uColor.value.copy(bad ? this.bad : locked ? this.gold : this.good)
    u.uFrom.value.copy(arc.from)
    u.uV.value.copy(arc.v)
    u.uG.value = arc.gravity
    u.uT.value = arc.time
    this.lay(arc, radius)
  }

  hide(): void {
    this.on = this.group.visible = false
  }

  update(dt: number): void {
    if (!this.on) return
    this.u.uTime.value = (this.u.uTime.value + dt) % 600
    this.u.uShow.value = Math.min(1, this.u.uShow.value + dt / 0.14)
  }

  private lay(arc: Arc, radius: number): void {
    const { point: p, normal: n } = arc
    const key = `${arc.hit} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${n.x.toFixed(2)} ${n.z.toFixed(2)} ${radius}`
    if (key === this.laid) return
    this.laid = key
    const pos = this.disc.attributes.position as THREE.BufferAttribute
    const q = this.disc.attributes.aQ as THREE.BufferAttribute
    const { ground } = this.world
    const wall = arc.hit === 'masonry'
    // against a wall it is small: the mark of a blow, not of a splash on the ground
    const r = wall ? Math.min(radius, 1.2) : radius
    for (let i = 0; i < pos.count; i++) {
      const a = q.getX(i) * r
      const b = q.getY(i) * r
      if (wall) pos.setXYZ(i, p.x + n.x * 0.06 + n.z * a, p.y + b, p.z + n.z * 0.06 - n.x * a)
      else pos.setXYZ(i, p.x + a, ground(p.x + a, p.z + b) + RETICLE.lift, p.z + b)
    }
    pos.needsUpdate = true
  }

  /** The way as points, for a host that draws its own. */
  static points(arc: Arc, n = 24): { x: number; y: number; z: number }[] {
    return Array.from({ length: n + 1 }, (_, i) => arcAt(arc, (arc.time * i) / n))
  }

  dispose(): void {
    this.group.removeFromParent()
    this.disc.dispose()
    this.line.dispose()
    for (const m of this.mats) m.dispose()
  }
}

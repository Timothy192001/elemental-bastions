// The drawing: one instanced mesh of soft shapes laid on the ground's slope, one draw call, one program, no texture.
// A fixed shortlist of bodies is filled during a frame and written out at its end; nothing is made after the start.
import * as THREE from 'three'
import { GROUNDING } from '../../game/grounding.ts'
import { SHADE, blobDark, bodyLook, budgetFor, overUnder, pressure, reachFade, soleLift, type BodyLook } from './rules.ts'

/** where a body is drawn: on the field (beside the game's crisp soles and blob), in the Base (the hero: beside crisp
 *  soles, no blob), a townsperson (nothing else under them) */
export const FIELD = 0
export const YARD = 1
export const FOLK = 2

/** shapes a body may take: a crisp core and a penumbra a sole, and the body's own */
const PER = 5

const VERT = /* glsl */ `
attribute vec4 aShape; // half width, half length, how far out it fades (m), how far inside the edge the fade begins (share of the half width)
attribute vec2 aDark;  // at the back end, at the front end
varying vec2 vP;
varying vec4 vShape;
varying vec2 vDark;
void main() {
  vShape = aShape;
  vDark = aDark;
  vP = position.xz * 2.0 * (aShape.xy + aShape.z);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(vP.x, 0.0, vP.y, 1.0);
}
`

const FRAG = /* glsl */ `
varying vec2 vP;
varying vec4 vShape;
varying vec2 vDark;
void main() {
  // a capsule along z; the light comes back in smoothly from a little inside its edge to \`soft\` m out
  float run = max(0.0, vShape.y - vShape.x);
  float d = length(vec2(vP.x, vP.y - clamp(vP.y, -run, run))) - vShape.x;
  float inner = vShape.w * vShape.x;
  float u = clamp((d + inner) / (vShape.z + inner), 0.0, 1.0);
  float k = 1.0 - u;
  k = k * k * (3.0 - 2.0 * k);
  // a longer, fainter tail: skylight is cut off less and less further out
  k *= 0.72 + 0.28 * k;
  float a = k * mix(vDark.x, vDark.y, smoothstep(-0.6, 0.6, vP.y / max(0.001, vShape.y)));
  if (a < 0.003) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}
`

/** One sole as it was measured: the middle of the sole on the ground, which way it points, heel / toe pressure, lift. */
export class Sole {
  x = 0.5
  y = 0.5
  z = 0.5
  dx = 0.5
  dz = 0.5
  heel = 0.5
  toe = 0.5
  lift = 0.5
  /** half its length (m) */
  long = 0.5

  /** From `SOLE_IN`. */
  read(): void {
    const I = SOLE_IN
    const ax = I[0]
    const az = I[1]
    const bx = I[2]
    const bz = I[3]
    const ga = I[4]
    const gb = I[5]
    const heel = I[6]
    const toe = I[7]
    const size = I[8]
    let dx = bx - ax
    let dz = bz - az
    const l = Math.sqrt(dx * dx + dz * dz)
    if (l > 0.001) {
      dx /= l
      dz /= l
    } else {
      dx = 0
      dz = 1
    }
    // the sole goes on behind the ankle and past the ball, as the game's own sole shadow does
    const from = -GROUNDING.boot.behind * size
    const to = l + GROUNDING.boot.past * size
    const mid = (from + to) * 0.5
    this.long = (to - from) * 0.5
    this.x = ax + dx * mid
    this.z = az + dz * mid
    this.y = ga + (gb - ga) * (l > 0.001 ? Math.min(1, mid / l) : 0)
    this.dx = dx
    this.dz = dz
    this.heel = pressure(heel)
    this.toe = pressure(toe)
    this.lift = soleLift(heel, toe)
  }
}

/** One body this frame. */
export class Body {
  readonly soles = [new Sole(), new Sole()]
  n = 0
  /** where the body's middle is, the ground under it, the ground's rise per metre */
  x = 0.5
  y = 0.5
  z = 0.5
  riseX = 0.5
  riseZ = 0.5
  size = 1.5
  kind = FIELD
  /** squared distance to the eye on the ground (m²) */
  d2 = 0.5
  /** the middle is known (true) or is to be taken between the soles */
  placed = false

  open(x: number, z: number, size: number, kind: number, placed: boolean): void {
    this.n = 0
    this.x = x
    this.z = z
    this.size = size
    this.kind = kind
    this.placed = placed
    this.riseX = 0
    this.riseZ = 0
  }

  slope(riseX: number, riseZ: number): void {
    this.riseX = riseX
    this.riseZ = riseZ
  }

  /** The next sole; null once both are in. */
  sole(): Sole | null {
    return this.n < 2 ? this.soles[this.n++] : null
  }

  /** Puts the middle on the ground's plane through the soles. False: nothing to draw. */
  settle(): boolean {
    if (this.n === 0) return false
    const a = this.soles[0]
    const b = this.soles[this.n - 1]
    const mx = (a.x + b.x) * 0.5
    const mz = (a.z + b.z) * 0.5
    const my = (a.y + b.y) * 0.5
    if (!this.placed) {
      this.x = mx
      this.z = mz
    }
    this.y = my + this.riseX * (this.x - mx) + this.riseZ * (this.z - mz)
    return true
  }
}

const _look: BodyLook = { dark: 0, half: 0, long: 0, soft: 0 }

/** What a sole is measured from, filled by the caller before `Sole.read` (a typed array: numbers passed to a method that
 *  is not inlined would each be boxed, every frame): ankle x, z, ball x, z, the ground under each, the heel's and the
 *  toes' lift off a flat stance (m, rules.ts `heelLift` / `toeLift`), size. */
export const SOLE_IN = new Float64Array(9)

/** A prop's footprint for `Field.prop`, filled by the caller: middle x, z, the ground there and its rise along x and z,
 *  the footprint's long way (dx, dz), half width and half length (m). */
export const PROP_IN = new Float64Array(9)
/** numbers kept for a prop: those of `PROP_IN` and its squared distance to the eye */
const PROP = 10

/** The shape `put` writes next: middle x, y, z, way dx, dz, half width, half length, soft, inner, back, front, and the
 *  ground's rise along x and z. */
const Q = new Float64Array(13)

export class Field {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly shape: THREE.InstancedBufferAttribute
  private readonly dark: THREE.InstancedBufferAttribute
  private readonly matrices: Float32Array
  private readonly shapes: Float32Array
  private readonly darks: Float32Array
  private readonly people: Body[] = []
  private count = 0
  private readonly cap: number
  private limit: number = SHADE.cap
  /** the shadow map is drawn: the blob under a field body is the small contact one */
  blobContact = true
  private eyeX = 0.5
  private eyeZ = 0.5
  /** props this frame: `PROP` numbers each, nearest kept */
  private readonly props = new Float64Array(SHADE.prop.cap * PROP)
  private propN = 0
  /** the body being measured now; it takes a place in `take` or is reused */
  next = new Body()

  constructor(scene: THREE.Scene, name: string) {
    for (let i = 0; i < SHADE.cap; i++) this.people.push(new Body())
    const cap = (this.cap = SHADE.cap * PER + SHADE.prop.cap)
    const g = new THREE.PlaneGeometry(1, 1)
    g.rotateX(-Math.PI / 2)
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)
    this.dark = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2)
    this.shape.setUsage(THREE.DynamicDrawUsage)
    this.dark.setUsage(THREE.DynamicDrawUsage)
    this.shapes = this.shape.array as Float32Array
    this.darks = this.dark.array as Float32Array
    g.setAttribute('aShape', this.shape)
    g.setAttribute('aDark', this.dark)
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      // a hair toward the camera, so the ground between its vertices never cuts it
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    })
    const mesh = (this.mesh = new THREE.InstancedMesh(g, material, cap))
    mesh.name = name
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.matrices = mesh.instanceMatrix.array as Float32Array
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.receiveShadow = false
    // after the game's own contact shadows and blobs (renderOrder 1, added earlier)
    mesh.renderOrder = 1
    mesh.count = 0
    scene.add(mesh)
  }

  /** Bodies drawn at this quality. */
  budget(quality: string, shadowsDrawn: boolean): void {
    this.limit = budgetFor(quality, shadowsDrawn)
    this.blobContact = shadowsDrawn
  }

  /** Bodies kept this frame (for tests). */
  get kept(): number {
    return this.count
  }

  /** Where the eye is this frame (the shortlist is kept round it). */
  look(x: number, z: number): void {
    this.eyeX = x
    this.eyeZ = z
  }

  /** The body in `next` is measured: keep it if it is among the nearest to the eye (`first`: always, before any other). */
  take(first = false): void {
    const p = this.next
    if (!p.settle()) return
    const dx = p.x - this.eyeX
    const dz = p.z - this.eyeZ
    p.d2 = first ? 0 : dx * dx + dz * dz
    if (p.d2 >= SHADE.reach * SHADE.reach) return
    let slot = this.count
    if (slot < this.limit) this.count++
    else {
      slot = 0
      for (let i = 1; i < this.limit; i++) if (this.people[i].d2 > this.people[slot].d2) slot = i
      if (p.d2 >= this.people[slot].d2) return
    }
    this.next = this.people[slot]
    this.people[slot] = p
  }

  /** The prop in `PROP_IN`: kept if it is among the nearest to the eye. */
  prop(): void {
    const I = PROP_IN
    const dx = I[0] - this.eyeX
    const dz = I[1] - this.eyeZ
    const d2 = dx * dx + dz * dz
    const P = SHADE.prop
    if (d2 >= P.reach * P.reach) return
    let slot = this.propN
    if (slot < P.cap) this.propN++
    else {
      slot = 0
      for (let i = 1; i < P.cap; i++) if (this.props[i * PROP + 9] > this.props[slot * PROP + 9]) slot = i
      if (d2 >= this.props[slot * PROP + 9]) return
    }
    const o = slot * PROP
    for (let k = 0; k < 9; k++) this.props[o + k] = I[k]
    this.props[o + 9] = d2
  }

  private drawProps(): void {
    const P = SHADE.prop
    const v = this.props
    for (let i = 0; i < this.propN; i++) {
      const o = i * PROP
      const d = Math.sqrt(v[o + 9])
      const fade = d >= P.reach ? 0 : (P.reach - d) / P.band > 1 ? 1 : (P.reach - d) / P.band
      if (fade <= 0) continue
      const half = v[o + 7]
      const dark = P.dark * fade
      Q[0] = v[o]
      Q[1] = v[o + 2]
      Q[2] = v[o + 1]
      Q[3] = v[o + 5]
      Q[4] = v[o + 6]
      Q[5] = half
      Q[6] = v[o + 8]
      Q[7] = P.soft + P.softPer * (half < 1 ? half : 1)
      Q[8] = 0
      Q[9] = dark
      Q[10] = dark
      Q[11] = v[o + 3]
      Q[12] = v[o + 4]
      this.putOn()
    }
    this.propN = 0
  }

  /** One shape from `Q`, on `p`'s slope. */
  private put(p: Body): void {
    Q[11] = p.riseX
    Q[12] = p.riseZ
    this.putOn()
  }

  /** One shape from `Q`, on a slope rising `Q[11]`, `Q[12]` a metre along x and z. */
  private putOn(): void {
    const rx = Q[11]
    const rz = Q[12]
    const back = Q[9]
    const front = Q[10]
    if (back < 0.004 && front < 0.004) return
    const x = Q[0]
    const y = Q[1]
    const z = Q[2]
    const dx = Q[3]
    const dz = Q[4]
    if (this.mesh.count >= this.cap) return
    const i = this.mesh.count++
    // the plane's two ways on the slope: across (dz, -dx) and along (dx, dz), each rising with the ground
    const e = this.matrices
    const o = i * 16
    e[o] = dz
    e[o + 1] = dz * rx - dx * rz
    e[o + 2] = -dx
    e[o + 3] = 0
    e[o + 4] = 0
    e[o + 5] = 1
    e[o + 6] = 0
    e[o + 7] = 0
    e[o + 8] = dx
    e[o + 9] = dx * rx + dz * rz
    e[o + 10] = dz
    e[o + 11] = 0
    e[o + 12] = x
    e[o + 13] = y + SHADE.lift
    e[o + 14] = z
    e[o + 15] = 1
    const sh = this.shapes
    sh[i * 4] = Q[5]
    sh[i * 4 + 1] = Q[6]
    sh[i * 4 + 2] = Q[7]
    sh[i * 4 + 3] = Q[8]
    const dk = this.darks
    dk[i * 2] = back
    dk[i * 2 + 1] = front
  }

  finish(): void {
    this.mesh.count = 0
    for (let i = 0; i < this.count; i++) this.draw(this.people[i])
    this.drawProps()
    this.count = 0
    if (this.mesh.count > 0) {
      this.mesh.instanceMatrix.needsUpdate = true
      this.shape.needsUpdate = true
      this.dark.needsUpdate = true
    }
  }

  /** A sole's place and way into `Q`. */
  private at(s: Sole): void {
    Q[0] = s.x
    Q[1] = s.y
    Q[2] = s.z
    Q[3] = s.dx
    Q[4] = s.dz
  }

  private draw(p: Body): void {
    const fade = reachFade(p.d2)
    if (fade <= 0) return
    const S = SHADE.sole
    const C = SHADE.core
    const B = SHADE.body
    const size = p.size
    let fx = 0
    let fz = 0
    let low = Infinity
    for (let j = 0; j < p.n; j++) {
      const s = p.soles[j]
      fx += s.dx
      fz += s.dz
      if (s.lift < low) low = s.lift
      if (p.kind === FOLK) {
        this.at(s)
        Q[5] = C.half * size
        Q[6] = s.long
        Q[7] = C.soft * size
        Q[8] = 0
        Q[9] = s.heel * C.dark * fade
        Q[10] = s.toe * C.dark * fade
        this.put(p)
      }
      // the penumbra opens and pales as the sole lifts, heel and toe apart
      const most = s.heel > s.toe ? s.heel : s.toe
      this.at(s)
      Q[5] = S.half * size
      Q[6] = s.long + S.long * size
      Q[7] = S.soft * size * (1 + S.open * (1 - most))
      Q[8] = 0.35
      Q[9] = s.heel * S.dark * fade
      Q[10] = s.toe * S.dark * fade
      this.put(p)
    }
    const l = Math.sqrt(fx * fx + fz * fz)
    if (l > 0.001) {
      fx /= l
      fz /= l
    } else {
      fx = 0
      fz = 1
    }
    // how far apart the feet are, across the facing
    let spread = 0
    if (p.n === 2) {
      const a = p.soles[0]
      const b = p.soles[1]
      const across = (b.x - a.x) * fz - (b.z - a.z) * fx
      spread = across < 0 ? -across : across
    }
    const standing = p.kind === FIELD ? B.field : p.kind === YARD ? B.yard : B.folk
    const look = bodyLook(low, size, spread, standing, _look)
    // on the field the game's disc lies under it already; lay only what it lacks
    const dark = (p.kind === FIELD ? overUnder(look.dark, blobDark(low, this.blobContact)) : look.dark) * fade
    Q[0] = p.x
    Q[1] = p.y
    Q[2] = p.z
    Q[3] = fx
    Q[4] = fz
    Q[5] = look.half
    Q[6] = look.long
    Q[7] = look.soft
    Q[8] = 0.9
    Q[9] = dark
    Q[10] = dark
    this.put(p)
  }

  clear(): void {
    this.count = 0
    this.propN = 0
    this.mesh.count = 0
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}

// What stands at the stations: anvil, hearth, stalls. Each station's props are one mesh and one draw call; cloth, hanging
// lanterns, bellows and coals move in the shader.
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix4, Mesh, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, SphereGeometry, Vector3,
  type IUniform, type WebGLProgramParametersWithUniforms,
} from 'three'
import { FIRE_GLSL, type FireLight } from './figure.ts'
import type { TownLook } from './looks.ts'
import { bar, block, move, ramp, rings, scale, sheet, turnX, turnY, turnZ } from './shapes.ts'
import type { Place } from './site.ts'

/** How a point moves: not at all, as cloth in the wind, hanging from its pivot, as a coal bed, as the bellows' top. */
const MOVE = { still: 0, cloth: 1, hang: 2, coal: 3, bellows: 4 } as const
const STUFF = { wood: 0, stone: 1, iron: 2, cloth: 3, smooth: 4 } as const

interface Piece {
  color: number
  stuff: keyof typeof STUFF
  move?: keyof typeof MOVE
  /** How freely it moves, 0-1. */
  free?: (p: Vector3) => number
  /** What it hangs from, in the prop's own frame. */
  pivot?: readonly [number, number, number]
  /** How much light it gives. */
  glow?: number
  shade?: (p: Vector3) => number
  /** Colour by where it is (stripes). */
  paint?: (p: Vector3) => number
}

export class PropKit {
  private pos: number[] = []
  private nor: number[] = []
  private col: number[] = []
  private how: number[] = []
  private pin: number[] = []
  private own: number[] = []
  private index: number[] = []
  private place = new Matrix4()

  /** Everything added from now on stands here. */
  at(p: Place, y: number): this {
    this.place = move(p.x, y, p.z).multiply(turnY(p.yaw))
    return this
  }

  add(g: BufferGeometry, o: Piece, where?: Matrix4): this {
    if (where) g.applyMatrix4(where)
    const flip = where !== undefined && where.determinant() < 0
    const base = this.pos.length / 3
    const [p, n, c] = [new Vector3(), new Vector3(), new Color()]
    const pivot = new Vector3(...(o.pivot ?? [0, 0, 0])).applyMatrix4(this.place)
    const [position, normal] = [g.getAttribute('position'), g.getAttribute('normal')]
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i)
      n.fromBufferAttribute(normal, i).normalize().transformDirection(this.place)
      const k = o.shade?.(p) ?? 1
      c.set(o.paint?.(p) ?? o.color)
      this.col.push(c.r * k, c.g * k, c.b * k)
      this.how.push(MOVE[o.move ?? 'still'], o.free?.(p) ?? 1, o.glow ?? 0, STUFF[o.stuff])
      this.own.push(p.x, p.y, p.z)
      p.applyMatrix4(this.place)
      this.pos.push(p.x, p.y, p.z)
      this.nor.push(n.x, n.y, n.z)
      this.pin.push(pivot.x, pivot.y, pivot.z)
    }
    const ix = g.getIndex()
    const count = ix ? ix.count : position.count
    for (let i = 0; i < count; i += 3) {
      const [a, b, d] = [0, 1, 2].map((k) => base + (ix ? ix.getX(i + k) : i + k))
      this.index.push(a, flip ? d : b, flip ? b : d)
    }
    g.dispose()
    return this
  }

  get empty(): boolean { return this.pos.length === 0 }

  build(): BufferGeometry {
    const g = new BufferGeometry()
    const set = (name: string, a: number[], n: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(a), n)) }
    set('position', this.pos, 3)
    set('normal', this.nor, 3)
    set('color', this.col, 3)
    set('aHow', this.how, 4)
    set('aPin', this.pin, 3)
    set('aOwn', this.own, 3)
    g.setIndex(this.index)
    g.computeBoundingSphere()
    return g
  }
}

export interface PropMotion {
  uTime: IUniform<number>
  /** How far the bellows are pressed, 0-1. */
  uPump: IUniform<number>
  /** How hot the coals are, 0-1. */
  uCoal: IUniform<number>
}
export const makePropMotion = (): PropMotion => ({ uTime: { value: 0 }, uPump: { value: 0 }, uCoal: { value: 0.6 } })

const MOVE_GLSL = /* glsl */ `
uniform float uTime; uniform float uPump;
attribute vec4 aHow; attribute vec3 aPin; attribute vec3 aOwn;
void ebMove(inout vec3 p, inout vec3 n) {
  int kind = int(aHow.x + 0.5);
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 + p.x * 0.05 + p.z * 0.04);
  if (kind == ${MOVE.cloth}) {
    float a = uTime * 2.3 + p.x * 1.9 + p.z * 1.5;
    float w = sin(a) * 0.6 + sin(a * 1.73 + p.y * 3.0) * 0.4;
    p += vec3(0.022, 0.05, 0.022) * w * aHow.y * gust;
    n = normalize(n + vec3(1.9, 0.0, 1.5) * 0.09 * cos(a) * aHow.y * gust);
  } else if (kind == ${MOVE.hang}) {
    // a pendulum: from its pivot, both ways, never in step with its neighbour
    float seed = dot(aPin, vec3(1.7, 0.0, 2.3));
    vec2 s = vec2(sin(uTime * 1.9 + seed), sin(uTime * 1.55 + seed * 1.7)) * vec2(0.13, 0.09) * gust;
    vec3 d = p - aPin;
    p = aPin + vec3(d.x - s.x * d.y, d.y * (1.0 - 0.5 * dot(s, s)), d.z - s.y * d.y);
    n = normalize(vec3(n.x - s.x * n.y, n.y, n.z - s.y * n.y));
  } else if (kind == ${MOVE.bellows}) {
    p.y -= aHow.y * 0.19 * uPump;
  }
}
`

export function propMaterial(motion: PropMotion, light: FireLight): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide })
  mat.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, motion, { uFire: light.uFire })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${MOVE_GLSL}\nvarying vec3 vAt; varying vec3 vOwn; varying vec2 vGlow; flat varying int vStuff;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;\nvec3 ebAt = position;\nebMove(ebAt, objectNormal);')
      .replace('#include <begin_vertex>', `vec3 transformed = ebAt;\nvAt = ebAt; vOwn = aOwn; vGlow = vec2(aHow.z, aHow.x == ${MOVE.coal.toFixed(1)} ? 1.0 : 0.0); vStuff = int(aHow.w + 0.5);`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FIRE_GLSL}\nuniform float uTime; uniform float uCoal;\nvarying vec3 vAt; varying vec3 vOwn; varying vec2 vGlow; flat varying int vStuff;`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float g = 1.0;
        if (vStuff == ${STUFF.wood}) g = 0.66 + 0.42 * ebGrain(vOwn * vec3(26.0, 26.0, 26.0) * vec3(1.0, 0.16, 1.0)) + 0.16 * ebGrain(vOwn * 5.0);
        if (vStuff == ${STUFF.stone}) g = 0.62 + 0.34 * ebGrain(vOwn * 5.5) + 0.26 * ebGrain(vOwn * 31.0);
        if (vStuff == ${STUFF.iron}) g = 0.75 + 0.4 * ebGrain(vOwn * 24.0);
        if (vStuff == ${STUFF.cloth}) g = 0.86 + 0.2 * ebGrain(vOwn * 30.0);
        diffuseColor.rgb *= g;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vStuff == ${STUFF.iron} ? 0.45 : vStuff == ${STUFF.smooth} ? 0.4 : 0.92;`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vStuff == ${STUFF.iron} ? 0.7 : 0.0;`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        totalEmissiveRadiance += ebFireLight(vAt, diffuseColor.rgb);
        if (vGlow.y > 0.5) {
          // coals: dark crusts that open and close over the heat
          float a = ebGrain(vec3(vOwn.xz * 19.0, uTime * 0.22 + vOwn.y * 19.0));
          float b = ebGrain(vec3(vOwn.zx * 43.0, uTime * 0.5));
          float h = smoothstep(0.62 - 0.45 * uCoal, 1.0 - 0.25 * uCoal, a * 0.7 + b * 0.4);
          totalEmissiveRadiance += vec3(2.4, 0.62 * h + 0.08, 0.10 * h * h) * h * (0.4 + 1.1 * uCoal);
        } else totalEmissiveRadiance += vColor.rgb * vGlow.x * (0.93 + 0.07 * sin(uTime * 7.0 + vAt.x * 3.0));`)
  }
  mat.customProgramCacheKey = () => 'eb-station-prop'
  return mat
}

function shadowMaterial(motion: PropMotion): MeshDepthMaterial {
  const mat = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
  mat.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, motion)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${MOVE_GLSL}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = position; vec3 ebN = vec3(0.0, 1.0, 0.0);\nebMove(transformed, ebN);')
  }
  mat.customProgramCacheKey = () => 'eb-station-prop-shadow'
  return mat
}

export function propMesh(kit: PropKit, motion: PropMotion, light: FireLight, shadows: boolean): Mesh {
  const mesh = new Mesh(kit.build(), propMaterial(motion, light))
  mesh.customDepthMaterial = shadowMaterial(motion)
  mesh.castShadow = shadows
  mesh.receiveShadow = true
  return mesh
}

export function dropMesh(mesh: Mesh): void {
  mesh.geometry.dispose()
  ;(mesh.material as MeshStandardMaterial).dispose()
  mesh.customDepthMaterial?.dispose()
}

// ---------- the smithy ----------

/** The anvil's face, over the ground (m). */
export const ANVIL_TOP = 0.82
/** The smith's fire pan, in the anvil's frame: to his left hand as he works. */
export const FIRE_PAN = { side: 0.93, ahead: -0.42, top: 0.78 } as const
/** The hearth: its size, where its coals and its chimney's mouth are, and how far out its bellows stand. */
export const HEARTH = { w: 1.7, d: 1.1, bed: 0.86, chimney: 6.1, bellows: 1.45 } as const

/** Anvil on its stump, the fire pan and the quenching tub. The front (+z) looks at the visitor. */
export function anvilSet(k: PropKit, look: TownLook): void {
  const iron = { color: look.iron, stuff: 'iron' } as const
  k.add(rings(14, [[0, 0.33, 0.29], [0.06, 0.31, 0.27], [0.42, 0.285, 0.25], [0.46, 0.27, 0.235], [0.461, 0.001, 0.001]]), { color: look.wood, stuff: 'wood', shade: (p) => 0.7 + 0.3 * ramp(0, 0.3, p.y) })
  for (const y of [0.12, 0.36]) k.add(rings(14, [[y - 0.02, 0.3, 0.262], [y - 0.02, 0.314, 0.276], [y + 0.02, 0.31, 0.272], [y + 0.02, 0.29, 0.25]]), iron)
  // foot, waist, and the face running across with its horn
  k.add(block(0.42, 0.07, 0.24, 0.02), iron, move(0, 0.495, 0))
  k.add(rings(4, [[0.52, 0.2, 0.13], [0.57, 0.13, 0.09], [0.64, 0.13, 0.09], [0.71, 0.24, 0.1], [0.72, 0.24, 0.1]]), iron)
  k.add(block(0.48, 0.12, 0.15, 0.012), { ...iron, shade: (p) => (p.y > 0.81 ? 1.7 : 1) }, move(0.02, ANVIL_TOP - 0.06, 0))
  k.add(rings(10, [[0, 0.072, 0.055], [0.12, 0.058, 0.044], [0.24, 0.028, 0.024], [0.27, 0.004, 0.004]]), iron, move(-0.21, ANVIL_TOP - 0.058, 0).multiply(turnZ(Math.PI / 2)))
  // the fire pan on three legs
  const F = FIRE_PAN
  const pan = move(F.side, 0, F.ahead)
  k.add(rings(16, [[F.top - 0.17, 0.02, 0.02], [F.top - 0.16, 0.17, 0.17], [F.top - 0.02, 0.28, 0.28], [F.top + 0.035, 0.3, 0.3], [F.top + 0.036, 0.275, 0.275], [F.top - 0.02, 0.25, 0.25]]), iron, pan.clone())
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5
    k.add(bar([Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3], [Math.sin(a) * 0.17, F.top - 0.1, Math.cos(a) * 0.17], 0.018), iron, pan.clone())
  }
  k.add(rings(16, [[F.top - 0.02, 0.262, 0.262], [F.top + 0.03, 0.18, 0.18], [F.top + 0.06, 0.06, 0.06], [F.top + 0.062, 0.001, 0.001]]), { color: 0x1a1413, stuff: 'stone', move: 'coal' }, pan.clone())
  // the tub: staves, hoops, dark water
  const tub = move(-0.95, 0, -0.35)
  k.add(rings(16, [[0, 0.25, 0.25], [0.5, 0.3, 0.3], [0.5, 0.27, 0.27], [0.4, 0.262, 0.262]]), { color: look.wood, stuff: 'wood', shade: (p) => 0.75 + 0.25 * Math.abs(Math.sin(Math.atan2(p.x, p.z) * 8)) ** 0.3 }, tub.clone())
  for (const [y, r] of [[0.1, 0.264], [0.38, 0.292]]) k.add(rings(16, [[y - 0.018, r, r], [y - 0.018, r + 0.008, r + 0.008], [y + 0.018, r + 0.011, r + 0.011], [y + 0.018, r, r]]), iron, tub.clone())
  k.add(rings(16, [[0.43, 0.266, 0.266], [0.431, 0.001, 0.001]]), { color: 0x16242a, stuff: 'smooth' }, tub.clone())
}

/** A mason's course of blocks: a box `w` x `h` x `d` standing at `y`, its joints staggered. */
function masonry(k: PropKit, w: number, y0: number, h: number, d: number, look: TownLook, at: Matrix4, course = 0.26): void {
  const rows = Math.max(1, Math.round(h / course))
  const n = Math.max(1, Math.round(w / 0.46))
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? 0.5 : 0
    for (let i = 0; i < n + (off ? 1 : 0); i++) {
      const a = Math.max(-w / 2, -w / 2 + ((i - off) * w) / n)
      const b = Math.min(w / 2, -w / 2 + ((i + 1 - off) * w) / n)
      const v = Math.abs(Math.sin(r * 12.9 + i * 78.2 + w * 7) * 43758.5) % 1
      k.add(block(b - a - 0.008, h / rows - 0.008, d - 0.02 * v, 0.018), { color: look.stone, stuff: 'stone', shade: () => 0.8 + 0.3 * v }, at.clone().multiply(move((a + b) / 2, y0 + (h * (r + 0.5)) / rows, 0)))
    }
  }
}

/** The hearth under its hood and chimney, with the great bellows beside it. The front (+z) is its mouth. */
export function hearthSet(k: PropKit, look: TownLook): void {
  const H = HEARTH
  const iron = { color: look.iron, stuff: 'iron' } as const
  const I = new Matrix4()
  masonry(k, H.w, 0, H.bed - 0.06, H.d, look, I)
  // rim, side walls, back, hood
  masonry(k, H.w, H.bed - 0.06, 0.12, 0.16, look, move(0, 0, H.d / 2 - 0.08), 0.12)
  for (const s of [1, -1]) masonry(k, 0.22, H.bed - 0.06, 0.95, H.d - 0.08, look, move(s * (H.w / 2 - 0.11), 0, -0.02))
  masonry(k, H.w - 0.4, H.bed - 0.06, 0.95, 0.2, look, move(0, 0, -H.d / 2 + 0.1))
  k.add(block(H.w + 0.14, 0.13, H.d + 0.1, 0.02), { color: look.wood, stuff: 'wood', shade: () => 0.7 }, move(0, H.bed + 0.94, 0))
  k.add(rings(4, [[0, 1, 1], [0.75, 0.5, 0.56], [0.76, 0.3, 0.3]]).toNonIndexed().rotateY(Math.PI / 4), { color: look.stone, stuff: 'stone', shade: () => 0.78 }, move(0, H.bed + 1.0, -0.03).multiply(scale((H.w / 2) * 1.414, 1, (H.d / 2) * 1.414)))
  const stack = H.bed + 1.7
  masonry(k, 0.74, stack, H.chimney - stack - 0.2, 0.66, look, move(0, 0, -0.06))
  k.add(block(0.92, 0.12, 0.84, 0.02), { color: look.stone, stuff: 'stone', shade: () => 0.9 }, move(0, H.chimney - 0.16, -0.06))
  k.add(block(0.5, 0.12, 0.42, 0.01), { color: 0x120e0d, stuff: 'stone' }, move(0, H.chimney - 0.08, -0.06))
  // the coal bed: a heap, and lumps on it
  k.add(rings(20, [[H.bed - 0.02, 0.62, 0.4], [H.bed + 0.05, 0.5, 0.32], [H.bed + 0.13, 0.24, 0.17], [H.bed + 0.15, 0.001, 0.001]]), { color: 0x1c1514, stuff: 'stone', move: 'coal' })
  for (let i = 0; i < 26; i++) {
    const [a, r] = [i * 2.4, 0.95 * Math.sqrt((i + 0.5) / 26)]
    const s = 0.045 + 0.025 * Math.abs(Math.sin(i * 5.3))
    k.add(new SphereGeometry(1, 6, 4).toNonIndexed(), { color: 0x1c1514, stuff: 'stone', move: 'coal' }, move(Math.sin(a) * r * 0.55, H.bed + 0.13 * (1 - r * r) + 0.02, Math.cos(a) * r * 0.34).multiply(turnY(a)).multiply(turnX(a * 2)).multiply(scale(s, s * 0.75, s * 1.15)))
  }
  // the bellows: two boards and a leather bag, on a trestle; the upper board is pressed down
  const b = move(H.w / 2 + 0.5, 0, 0.0)
  for (const s of [1, -1]) for (const z of [1, -1]) k.add(bar([s * 0.2, 0, z * 0.32], [s * 0.17, 0.6, z * 0.26], 0.026), { color: look.wood, stuff: 'wood' }, b.clone())
  k.add(block(0.5, 0.04, 0.8, 0.01), { color: look.wood, stuff: 'wood' }, b.clone().multiply(move(0, 0.62, 0)))
  const free = (p: Vector3): number => ramp(0.64, 0.95, p.y)
  k.add(rings(20, [[0.64, 0.235, 0.385], [0.7, 0.25, 0.4], [0.745, 0.215, 0.365], [0.79, 0.25, 0.4], [0.835, 0.215, 0.365], [0.88, 0.25, 0.4], [0.94, 0.235, 0.385]]), { color: look.leather, stuff: 'cloth', move: 'bellows', free, shade: (p) => 0.7 + 0.5 * Math.abs(Math.cos((p.y - 0.7) * 35)) }, b.clone())
  k.add(block(0.5, 0.04, 0.8, 0.01), { color: look.wood, stuff: 'wood', move: 'bellows', free: () => 1 }, b.clone().multiply(move(0, 0.96, 0)))
  for (const s of [1, -1]) k.add(bar([s * 0.1, 0.98, 0.3], [s * 0.1, 1.09, 0.38], 0.014), { ...iron, move: 'bellows', free: () => 1 }, b.clone())
  k.add(bar([-0.23, 0.78, 0], [-0.62, H.bed + 0.02, 0], 0.05, 0.03, 10), iron, b.clone())
  // tools on the hood's beam
  for (let i = 0; i < 4; i++) {
    const x = -0.6 + i * 0.4
    k.add(bar([x, H.bed + 0.86, H.d / 2 + 0.07], [x, H.bed + 0.42, H.d / 2 + 0.07], 0.011), { ...iron, move: 'hang', pivot: [x, H.bed + 0.9, H.d / 2 + 0.07] })
    k.add(i % 2 ? block(0.13, 0.05, 0.05, 0.008) : rings(8, [[-0.05, 0.03, 0.012], [0.03, 0.05, 0.012], [0.05, 0.02, 0.01]]), { ...iron, move: 'hang', pivot: [x, H.bed + 0.9, H.d / 2 + 0.07] }, move(x, H.bed + 0.4, H.d / 2 + 0.07))
  }
}

// ---------- the market ----------

/** A stall: the counter's size, and where its merchant stands behind the middle of it. */
export const STALL = { w: 3.2, d: 0.95, top: 1.02, merchant: -0.92, post: 1.66, roof: 2.72 } as const
/** Where its two lanterns hang (to the side, ahead, how high), and how long their cords are. */
export const LANTERNS = [[1.25, 0.98, 2.28], [-1.25, 0.98, 2.28]] as const

/** Counter, goods, striped awning and hanging lanterns. `n` picks what it sells. The front (+z) looks at the buyers. */
export function stallSet(k: PropKit, look: TownLook, n: number): void {
  const S = STALL
  const wood = { color: look.wood, stuff: 'wood' } as const
  // planked counter with a cloth over its front
  k.add(block(S.w, 0.055, S.d, 0.012), wood, move(0, S.top - 0.028, 0))
  for (let i = 0; i < 9; i++) k.add(block(S.w / 9 - 0.012, S.top - 0.06, 0.03, 0.006), { ...wood, shade: () => 0.62 + 0.22 * ((i * 7) % 5) / 5 }, move(-S.w / 2 + (S.w * (i + 0.5)) / 9, (S.top - 0.06) / 2, S.d / 2 - 0.05))
  for (const s of [1, -1]) k.add(block(0.04, S.top - 0.06, S.d - 0.1, 0.006), { ...wood, shade: () => 0.7 }, move(s * (S.w / 2 - 0.03), (S.top - 0.06) / 2, 0))
  const [dye, pale] = [look.awning[n % 2 ? 1 : 0], look.awning[n % 2 ? 0 : 1]]
  k.add(sheet(1.25, 0.5, 12, 6, (u, v) => [0, 0, 0.022 * v * Math.sin(u * 11)]), { color: look.cloths[n % look.cloths.length], stuff: 'cloth', move: 'cloth', free: (p) => 0.5 * ramp(S.top, S.top - 0.5, p.y), paint: (p) => (p.y < S.top - 0.43 ? look.trim : look.cloths[n % look.cloths.length]) }, move(0, S.top + 0.004, S.d / 2 + 0.012))
  // posts and beams
  for (const s of [1, -1]) {
    k.add(bar([s * S.post, 0, 0.52], [s * S.post, 2.36, 0.52], 0.042, 0.038), wood)
    k.add(bar([s * S.post, 0, -1.4], [s * S.post, S.roof, -1.4], 0.042, 0.038), wood)
    k.add(bar([s * S.post, S.roof - 0.02, -1.5], [s * S.post, 2.26, 1.12], 0.032), wood)
  }
  k.add(bar([-S.post - 0.14, 2.33, 0.98], [S.post + 0.14, 2.33, 0.98], 0.028), wood)
  k.add(bar([-S.post - 0.14, S.roof, -1.4], [S.post + 0.14, S.roof, -1.4], 0.028), wood)
  // the awning: it sags between its beams, and its scalloped edge flutters
  const stripe = (p: Vector3): number => (Math.floor(((p.x + 1.85) / 3.7) * 10 + 1e-3) % 2 ? pale : dye)
  const span = 2.62
  // (cut on the stripes' edges, two sheets of cloth to a stripe)
  const cover = sheet(3.7, span, 40, 12, (u, v) => [0, v * span - 0.4 * v - 0.075 * Math.sin(Math.PI * v) - 0.03 * Math.sin(Math.PI * v) * Math.cos(u * Math.PI * 1.5), v * span])
  k.add(cover.toNonIndexed(), { color: dye, stuff: 'cloth', move: 'cloth', free: (p) => 0.75 * Math.sin(Math.PI * ramp(-1.5, 1.12, p.z)) + 0.05, paint: stripe }, move(0, S.roof + 0.05, -1.5))
  const edge = sheet(3.7, 0.24, 40, 3, (u, v) => [0, v * 0.075 * Math.abs(Math.cos((u + 1) * 5 * Math.PI)), 0.02 * v])
  k.add(edge.toNonIndexed(), { color: pale, stuff: 'cloth', move: 'cloth', free: (p) => ramp(2.36, 2.1, p.y), paint: (p) => (stripe(p) === dye ? pale : dye) }, move(0, S.roof - 0.35, 1.122))
  // lanterns: a cord, two caps, a paper body with its ribs, a tassel
  for (const [x, z, y] of LANTERNS) {
    const pivot = [x, y + 0.05, z] as const
    const hang = { move: 'hang', pivot } as const
    k.add(bar([x, y + 0.05, z], [x, y - 0.14, z], 0.005, 0.005, 5), { color: 0x2a201a, stuff: 'cloth', ...hang })
    k.add(rings(14, [[-0.36, 0.05, 0.05], [-0.33, 0.092, 0.092], [-0.25, 0.122, 0.122], [-0.17, 0.092, 0.092], [-0.14, 0.05, 0.05]]), { color: look.lantern, stuff: 'cloth', glow: 1.15, ...hang, shade: (p) => 0.7 + 0.3 * Math.abs(Math.cos((p.y - y) * 78)) }, move(x, y, z))
    for (const v of [-0.375, -0.14]) k.add(rings(10, [[v, 0.001, 0.001], [v, 0.056, 0.056], [v + 0.02, 0.056, 0.056], [v + 0.021, 0.001, 0.001]]), { ...wood, ...hang, shade: () => 0.5 }, move(x, y, z))
    k.add(bar([x, y - 0.37, z], [x, y - 0.52, z], 0.007, 0.015, 6), { color: look.trim, stuff: 'cloth', ...hang })
  }
  goods(k, look, n)
}

function goods(k: PropKit, look: TownLook, n: number): void {
  const top = STALL.top
  const rnd = (i: number): number => Math.abs(Math.sin(i * 12.9898 + n * 7.7) * 43758.5453) % 1
  if (n % 3 === 0) {
    // fruit and roots in baskets, leaning to the buyer
    const heaps = [0xb3402a, 0xd99a35, 0x6d8c3c, 0x8a4a6a]
    heaps.forEach((color, b) => {
      const at = move(-1.17 + b * 0.78, top + 0.02, 0.08).multiply(turnX(0.16))
      k.add(rings(14, [[0, 0.2, 0.19], [0.13, 0.285, 0.27], [0.145, 0.295, 0.28], [0.14, 0.265, 0.25], [0.07, 0.24, 0.22]]), { color: 0xa98249, stuff: 'wood', shade: (p) => 0.7 + 0.4 * Math.abs(Math.sin(p.y * 90)) }, at)
      for (let i = 0; i < 17; i++) {
        const [a, r] = [i * 2.4, Math.sqrt(i / 17)]
        const s = 0.054 + 0.012 * rnd(i + b * 20)
        k.add(new SphereGeometry(1, 9, 7), { color, stuff: 'smooth', shade: () => 0.75 + 0.45 * rnd(i * 3 + b) }, at.clone().multiply(move(Math.sin(a) * r * 0.215, 0.13 + 0.1 * (1 - r * r), Math.cos(a) * r * 0.2)).multiply(scale(s, s * (b === 2 ? 1.3 : 0.92), s)))
      }
    })
  } else if (n % 3 === 1) {
    // bolts of cloth: a stack, and some on end
    for (let i = 0; i < 9; i++) {
      const row = i < 5 ? 0 : 1
      const x = row ? -1.09 + (i - 5) * 0.19 : -1.18 + i * 0.19
      const c = look.cloths[(i * 2 + 1) % look.cloths.length]
      k.add(bar([x, top + 0.095 + row * 0.165, -0.33], [x, top + 0.095 + row * 0.165, 0.37], 0.092, 0.092, 12), { color: i % 3 === 2 ? look.trim : c, stuff: 'cloth' })
      k.add(bar([x, top + 0.095 + row * 0.165, 0.36], [x, top + 0.095 + row * 0.165, 0.4], 0.022, 0.022, 8), { color: look.wood, stuff: 'wood' })
    }
    // folded lengths
    for (let i = 0; i < 6; i++) {
      const [c, r] = [i % 3, Math.floor(i / 3)]
      k.add(block(0.38, 0.075, 0.5, 0.025), { color: [...look.cloths, look.trim, ...look.awning][(i * 3) % (look.cloths.length + 3)], stuff: 'cloth' }, move(0.2 + c * 0.45, top + 0.04 + r * 0.077, 0.02).multiply(turnY((rnd(i) - 0.5) * 0.12)))
    }
  } else {
    // jars, bowls and a pair of scales
    for (let i = 0; i < 7; i++) {
      const s = 0.8 + 0.5 * rnd(i)
      const at = move(-1.35 + i * 0.27, top, i % 2 ? 0.22 : -0.12).multiply(scale(s, s * (0.9 + 0.3 * rnd(i + 9)), s))
      k.add(rings(14, [[0, 0.06, 0.06], [0.1, 0.115, 0.115], [0.2, 0.095, 0.095], [0.26, 0.05, 0.05], [0.285, 0.062, 0.062], [0.28, 0.04, 0.04]]), { color: i % 3 ? [0x8f5a3a, 0x5f7480, 0xb8a27c][i % 3] : look.awning[0], stuff: 'smooth', paint: (p) => (Math.abs((p.y - top) / s - 0.17) < 0.022 ? look.trim : i % 3 ? [0x8f5a3a, 0x5f7480, 0xb8a27c][i % 3] : look.awning[0]) }, at)
    }
    const at = [1.02, top, 0.05] as const
    const brass = { color: 0xb8924a, stuff: 'iron' } as const
    k.add(rings(12, [[0, 0.1, 0.1], [0.02, 0.09, 0.09], [0.035, 0.014, 0.014], [0.46, 0.011, 0.011], [0.48, 0.02, 0.02], [0.5, 0.001, 0.001]]), brass, move(...at))
    k.add(bar([at[0] - 0.24, top + 0.45, at[2]], [at[0] + 0.24, top + 0.45, at[2]], 0.009, 0.009, 6), brass)
    for (const s of [1, -1]) {
      const pivot = [at[0] + s * 0.23, top + 0.45, at[2]] as const
      for (let c = 0; c < 3; c++) k.add(bar(pivot, [pivot[0] + Math.sin(c * 2.1) * 0.085, top + 0.2, at[2] + Math.cos(c * 2.1) * 0.085], 0.0025, 0.0025, 4), { ...brass, move: 'hang', pivot })
      k.add(rings(12, [[0.17, 0.02, 0.02], [0.18, 0.07, 0.07], [0.202, 0.092, 0.092], [0.2, 0.08, 0.08]]), { ...brass, move: 'hang', pivot }, move(pivot[0], top, at[2]))
    }
  }
}

// The things that carry heraldry, as instances: hanging banners on a crossbar, flags on a pole, shields for a wall. However
// many a city has, each kind is three draw calls.
import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, Object3D,
  PlaneGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type Material,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { FactionId } from '../../core/index.ts'
import type { HeraldryEditor } from './editor.ts'
import { HERALDRY_KINDS, KIND, shieldOutline, type HeraldryKind } from './shapes.ts'
import type { HeraldrySkin } from './skin.ts'

/**
 * Where one goes. Turned by `yaw` about the vertical; at yaw 0 it faces +z.
 * - banner: the middle of its crossbar, 0.19 m x scale in front of the wall. 1 m wide, 2 m long.
 * - flag: the foot of its pole, 4.6 m tall. The flag, 1.6 x 1 m, flies toward +x.
 * - shield: its middle, against the wall behind it. 1 m wide, 1.2 m tall.
 */
export interface HeraldrySpot { kind: HeraldryKind; x: number; y: number; z: number; yaw?: number; scale?: number }

type Part = 'paint' | 'wood' | 'metal'
export type HeraldryGeometry = Record<Part, BufferGeometry>

const merged = (parts: BufferGeometry[]): BufferGeometry => {
  const g = mergeGeometries(parts.map((p) => p.index ? p.toNonIndexed() : p))
  parts.forEach((p) => p.dispose())
  return g
}

/** A turned pole tip: each faction's smiths have their own. Its foot is at 0, about 0.34 m tall. */
function finial(faction: FactionId): BufferGeometry {
  const profile: Record<FactionId, [number, number][]> = {
    // a squared block under a blunt pyramid
    stone: [[0.034, 0], [0.056, 0.02], [0.056, 0.05], [0.036, 0.07], [0.072, 0.1], [0.072, 0.18], [0.05, 0.21], [0, 0.32]],
    // a flame-shaped leaf
    flame: [[0.032, 0], [0.054, 0.02], [0.03, 0.05], [0.026, 0.07], [0.058, 0.14], [0.05, 0.2], [0.024, 0.29], [0, 0.4]],
    // a slim needle over a ball
    gale: [[0.03, 0], [0.046, 0.015], [0.024, 0.035], [0.05, 0.075], [0.05, 0.1], [0.02, 0.14], [0.012, 0.24], [0, 0.42]],
    // a drop
    tide: [[0.03, 0], [0.052, 0.02], [0.028, 0.045], [0.06, 0.1], [0.07, 0.15], [0.05, 0.21], [0.02, 0.28], [0, 0.35]],
  }
  return new LatheGeometry(profile[faction].map(([x, y]) => new Vector2(x, y)), faction === 'stone' ? 4 : 12)
}

function bannerGeometry(faction: FactionId): HeraldryGeometry {
  const { w, h } = KIND.banner
  const paint = new PlaneGeometry(w, h, 14, 20).translate(0, -h / 2 - 0.045, 0)
  const bar = new CylinderGeometry(0.026, 0.026, w + 0.2, 10).rotateZ(Math.PI / 2)
  const ends = [-1, 1].map((k) => finial(faction).scale(0.62, 0.62, 0.62).rotateZ(-k * Math.PI / 2).translate(k * (w / 2 + 0.1), 0, 0))
  // hammered brackets: a wall plate, an arm, and a hook round the bar
  const brackets = [-1, 1].flatMap((k) => {
    const x = k * (w / 2 + 0.045)
    return [
      new CylinderGeometry(0.052, 0.058, 0.02, 10).rotateX(Math.PI / 2).translate(x, -0.03, -0.18),
      new TubeGeometry(new CatmullRomCurve3([new Vector3(x, -0.03, -0.18), new Vector3(x, -0.05, -0.08), new Vector3(x, -0.04, -0.01), new Vector3(x, 0, 0.034), new Vector3(x, 0.03, 0.02)]), 10, 0.011, 6),
    ]
  })
  // iron rings through the top hem
  const rings = Array.from({ length: 6 }, (_, i) =>
    new TorusGeometry(0.038, 0.006, 5, 14).rotateY(Math.PI / 2).translate(-0.44 + i * 0.176, -0.026, 0))
  return { paint, wood: bar, metal: merged([...ends, ...brackets, ...rings]) }
}

/** Height of a flag's pole, and of the middle of its flag. */
export const POLE = { height: 4.6, flag: 3.98 }

function flagGeometry(faction: FactionId): HeraldryGeometry {
  const { w, h } = KIND.flag
  const paint = new PlaneGeometry(w, h, 22, 8).translate(w / 2 + 0.05, POLE.flag, 0)
  const pole = new LatheGeometry([[0.05, 0], [0.047, 1.2], [0.041, 2.8], [0.034, POLE.height]].map(([x, y]) => new Vector2(x, y)), 12)
  // the grain runs up the pole at its true size
  const uv = pole.attributes.uv as BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 5)
  const band = (y: number, r: number): BufferGeometry => new TorusGeometry(r, 0.009, 6, 16).rotateX(Math.PI / 2).translate(0, y, 0)
  const metal = merged([
    finial(faction).translate(0, POLE.height - 0.01, 0),
    band(POLE.flag + h / 2 - 0.05, 0.043), band(POLE.flag, 0.044), band(POLE.flag - h / 2 + 0.05, 0.045),
    new CylinderGeometry(0.062, 0.075, 0.34, 12, 1, true).translate(0, 0.17, 0), new TorusGeometry(0.062, 0.012, 6, 16).rotateX(Math.PI / 2).translate(0, 0.34, 0),
    new CylinderGeometry(0.15, 0.16, 0.03, 16).translate(0, 0.015, 0),
  ])
  return { paint, wood: pole, metal }
}

/** How far a shield's middle stands out from its rim (m). */
const DOME = 0.11

function shieldGeometry(faction: FactionId): HeraldryGeometry {
  const { w, h } = KIND.shield
  const line = shieldOutline(faction)
  const mid = [0.5, h / 2]
  const RINGS = 4
  const at = (i: number, k: number): [number, number] => {
    const p = line[i % line.length]
    return [mid[0] + (p[0] - mid[0]) * k, mid[1] + (p[1] - mid[1]) * k]
  }
  const pos: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const add = (x: number, y: number, z: number): void => {
    pos.push(x - w / 2, h / 2 - y, z)
    uv.push(x / w, 1 - y / h)
  }
  const bulge = (k: number): number => 0.05 + DOME * (1 - k * k)
  add(mid[0], mid[1], bulge(0))
  for (let r = 1; r <= RINGS; r++) for (let i = 0; i < line.length; i++) add(...at(i, r / RINGS), bulge(r / RINGS))
  const n = line.length
  // the outline runs clockwise as seen from the front (y down), so this order faces +z
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    index.push(0, 1 + j, 1 + i)
    for (let r = 0; r + 1 < RINGS; r++) {
      const [a, b, c, d] = [1 + r * n + i, 1 + r * n + j, 1 + (r + 1) * n + i, 1 + (r + 1) * n + j]
      index.push(a, b, c, b, d, c)
    }
  }
  const paint = new BufferGeometry()
  paint.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  paint.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  paint.setIndex(index)
  paint.computeVertexNormals()

  // boards behind: the same outline, flat, facing the wall, and the edge between
  const back: number[] = []
  const backUv: number[] = []
  const put = (p: [number, number], z: number): void => {
    back.push(p[0] - w / 2, h / 2 - p[1], z)
    backUv.push(p[0] * 2, p[1] + z * 4)
  }
  for (let i = 0; i < n; i++) {
    const [a, b] = [at(i, 0.99), at(i + 1, 0.99)]
    put([mid[0], mid[1]], 0.012)
    put(a, 0.012)
    put(b, 0.012)
    put(a, 0.05)
    put(b, 0.05)
    put(a, 0.012)
    put(b, 0.05)
    put(b, 0.012)
    put(a, 0.012)
  }
  const wood = new BufferGeometry()
  wood.setAttribute('position', new BufferAttribute(new Float32Array(back), 3))
  wood.setAttribute('uv', new BufferAttribute(new Float32Array(backUv), 2))
  wood.computeVertexNormals()

  // a forged rim, riveted down
  const path = line.map(([x, y]) => new Vector3(x - w / 2, h / 2 - y, 0.05))
  const curve = new CatmullRomCurve3(path, true, 'catmullrom', 0.2)
  const rim = new TubeGeometry(curve, Math.max(64, n), 0.017, 6, true)
  const rivets = Array.from({ length: 16 }, (_, i) => {
    const p = curve.getPointAt(i / 16)
    const k = 1 - 0.034 / Math.hypot(p.x, p.y)
    return new SphereGeometry(0.0115, 6, 4).scale(1, 1, 0.7).translate(p.x * k, p.y * k, bulge(k) + 0.001)
  })
  return { paint, wood, metal: merged([rim, ...rivets]) }
}

export function heraldryGeometry(kind: HeraldryKind, faction: FactionId): HeraldryGeometry {
  return kind === 'banner' ? bannerGeometry(faction) : kind === 'flag' ? flagGeometry(faction) : shieldGeometry(faction)
}

/** Banners, flags and shields at the given places, all wearing `skin`. */
export interface HeraldryProps {
  group: Group
  /** Moves them, or changes how many there are. */
  place(spots: readonly HeraldrySpot[]): void
  dispose(): void
}

export function createHeraldryProps(
  editor: Pick<HeraldryEditor, 'faction' | 'skin'>, spots: readonly HeraldrySpot[], options: { skin?: HeraldrySkin; shadows?: boolean } = {},
): HeraldryProps {
  const { skin = editor.skin, shadows = true } = options
  const group = new Group()
  group.name = 'heraldry'
  const geometry = new Map<HeraldryKind, HeraldryGeometry>()
  let meshes: InstancedMesh[] = []
  let gone = false
  const seat = new Object3D()

  const clear = (): void => {
    for (const m of meshes) {
      group.remove(m)
      m.dispose()
    }
    meshes = []
  }

  const place = (all: readonly HeraldrySpot[]): void => {
    if (gone) return
    clear()
    for (const kind of HERALDRY_KINDS) {
      const here = all.filter((s) => s.kind === kind)
      if (!here.length) continue
      let geo = geometry.get(kind)
      if (!geo) geometry.set(kind, (geo = heraldryGeometry(kind, editor.faction)))
      const matrices = here.map((s) => {
        seat.position.set(s.x, s.y, s.z)
        seat.rotation.set(0, s.yaw ?? 0, 0)
        seat.scale.setScalar(s.scale ?? 1)
        seat.updateMatrix()
        return new Matrix4().copy(seat.matrix)
      })
      const mats: Record<Part, Material> = { paint: skin[kind], wood: skin.wood, metal: skin.metal }
      for (const part of ['paint', 'wood', 'metal'] as const) {
        const m = new InstancedMesh(geo[part], mats[part], here.length)
        m.name = `heraldry-${kind}-${part}`
        matrices.forEach((x, i) => m.setMatrixAt(i, x))
        m.computeBoundingSphere()
        if (part === 'paint' && kind !== 'shield') m.customDepthMaterial = skin.shadow[kind]
        m.castShadow = shadows
        m.receiveShadow = shadows
        meshes.push(m)
        group.add(m)
      }
    }
  }
  place(spots)

  return {
    group, place,
    dispose() {
      if (gone) return
      clear()
      gone = true
      group.removeFromParent()
      for (const g of geometry.values()) for (const part of Object.values(g)) part.dispose()
      geometry.clear()
    },
  }
}

/**
 * Dresses meshes another module made: every mesh with `userData.heraldry` set to 'banner', 'flag' or 'shield' gets that live
 * material, provided its uvs run 0..1 over the whole cloth. Returns what puts the old materials back.
 * Such cloth hangs still: the wind is for this module's own geometry.
 */
export function applyHeraldry(root: Object3D, editor: Pick<HeraldryEditor, 'skin'>): () => void {
  const before: [Mesh, Material | Material[]][] = []
  const still = new Map<HeraldryKind, Material>()
  root.traverse((o) => {
    const kind = o.userData.heraldry as HeraldryKind | undefined
    if (!(o instanceof Mesh) || !kind || !HERALDRY_KINDS.includes(kind)) return
    before.push([o, o.material as Material | Material[]])
    let mat = still.get(kind)
    // a clone shares the live pictures, but leaves the waving behind
    if (!mat) still.set(kind, (mat = editor.skin[kind].clone()))
    o.material = mat
  })
  return () => {
    for (const [m, old] of before) m.material = old
    before.length = 0
    for (const m of still.values()) m.dispose()
    still.clear()
  }
}

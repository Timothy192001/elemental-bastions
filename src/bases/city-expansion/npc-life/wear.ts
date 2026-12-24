// What tells the trades apart: a smith's leather apron and a merchant's stole, draped over the body itself (rays find the
// robe, so the sheet lies on it and moves with it), and the tools in their hands.
import * as THREE from 'three'
import type { Body, Hold } from './bodies.ts'
import { onSheet, type SurfaceId } from './surfaces.ts'

/** The body's near triangles as one soup, for rays; without the bones `skip` names. */
class Cast {
  private readonly tri: Float32Array
  private readonly from: { bone: ArrayLike<number>; weight: ArrayLike<number>; at: number }[] = []
  private readonly count: number

  constructor(body: Body, skip: RegExp) {
    const out: number[] = []
    for (const p of body.parts) {
      if (/^(hair|eyes)$/.test(p.name)) continue
      const { near: g } = p
      const pos = g.getAttribute('position').array
      const bone = g.getAttribute('aBone').array
      const weight = g.getAttribute('aWeight').array
      const index = g.index!.array
      const main = (i: number): string => {
        let best = 0
        for (let k = 1; k < 4; k++) if (weight[i * 4 + k] > weight[i * 4 + best]) best = k
        return body.boneNames[bone[i * 4 + best]]
      }
      for (let i = 0; i < index.length; i += 3) {
        const c = [index[i], index[i + 1], index[i + 2]]
        if (c.some((x) => skip.test(main(x)))) continue
        for (const x of c) {
          out.push(pos[x * 3], pos[x * 3 + 1], pos[x * 3 + 2])
          this.from.push({ bone, weight, at: x })
        }
      }
    }
    this.tri = Float32Array.from(out)
    this.count = out.length / 9
  }

  /** The first thing a ray from `o` along `d` meets: how far, and the skin weights there. */
  hit(o: THREE.Vector3, d: THREE.Vector3): { far: number; bones: Map<number, number> } | null {
    const t = this.tri
    let far = Infinity
    let who = -1
    let bu = 0
    let bv = 0
    for (let i = 0; i < this.count; i++) {
      const a = i * 9
      const e1x = t[a + 3] - t[a], e1y = t[a + 4] - t[a + 1], e1z = t[a + 5] - t[a + 2]
      const e2x = t[a + 6] - t[a], e2y = t[a + 7] - t[a + 1], e2z = t[a + 8] - t[a + 2]
      const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x
      const det = e1x * px + e1y * py + e1z * pz
      if (Math.abs(det) < 1e-12) continue
      const sx = o.x - t[a], sy = o.y - t[a + 1], sz = o.z - t[a + 2]
      const u = (sx * px + sy * py + sz * pz) / det
      if (u < 0 || u > 1) continue
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x
      const v = (d.x * qx + d.y * qy + d.z * qz) / det
      if (v < 0 || u + v > 1) continue
      const h = (e2x * qx + e2y * qy + e2z * qz) / det
      if (h > 1e-4 && h < far) {
        far = h
        who = i
        bu = u
        bv = v
      }
    }
    if (who < 0) return null
    const bones = new Map<number, number>()
    ;[1 - bu - bv, bu, bv].forEach((k, c) => {
      const f = this.from[who * 3 + c]
      for (let j = 0; j < 4; j++) {
        const w = f.weight[f.at * 4 + j] * k
        if (w > 0) bones.set(f.bone[f.at * 4 + j], (bones.get(f.bone[f.at * 4 + j]) ?? 0) + w)
      }
    })
    return { far, bones }
  }
}

interface Sheet {
  across: number
  down: number
  surface: SurfaceId
  /** Metres off the robe. */
  off: number
  /** The ray for a place on the sheet: where from, and the point it looks at. */
  ray(u: number, v: number, from: THREE.Vector3, to: THREE.Vector3): void
}

/** A sheet of cloth laid over the body: smoothed so that it hangs over folds instead of following them. */
function drape(cast: Cast, s: Sheet): THREE.BufferGeometry {
  const w = s.across + 1
  const h = s.down + 1
  const n = w * h
  const from = Array.from({ length: n }, () => new THREE.Vector3())
  const dir = Array.from({ length: n }, () => new THREE.Vector3())
  /** How far out from the middle the sheet is. */
  let out = new Float32Array(n)
  const long = new Float32Array(n)
  let skins: (Map<number, number> | null)[] = []
  const to = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    s.ray((i % w) / s.across, Math.floor(i / w) / s.down, from[i], to)
    dir[i].copy(to).sub(from[i])
    long[i] = dir[i].length()
    dir[i].normalize()
    const hit = cast.hit(from[i], dir[i])
    skins.push(hit ? hit.bones : null)
    out[i] = hit ? long[i] - hit.far : -1
  }
  const near = (i: number, f: (j: number) => void): void => {
    const x = i % w
    const y = Math.floor(i / w)
    for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) f(b * w + a)
  }
  // a ray that met nothing takes after its neighbours
  for (let r = 0; r < 8 && out.some((v) => v < 0); r++) {
    const was = out.slice()
    for (let i = 0; i < n; i++) if (was[i] < 0) near(i, (j) => { if (was[j] >= 0 && out[i] < 0) { out[i] = was[j]; skins[i] = skins[j] } })
  }
  // over the ridges, not down into the folds; then smooth
  const most = out.map((v, i) => { let m = v; near(i, (j) => { m = Math.max(m, out[j]) }); return m })
  for (let r = 0; r < 3; r++) {
    const was = most.slice()
    for (let i = 0; i < n; i++) { let sum = 0; let k = 0; near(i, (j) => { sum += was[j]; k++ }); most[i] = sum / k }
  }
  out = out.map((v, i) => Math.max(v, most[i]) + s.off)
  for (let r = 0; r < 3; r++) {
    const was = skins
    skins = was.map((m, i) => {
      const sum = new Map<number, number>()
      near(i, (j) => was[j]?.forEach((v, b) => sum.set(b, (sum.get(b) ?? 0) + v)))
      return sum.size ? sum : m
    })
  }
  const g = new THREE.BufferGeometry()
  const pos = new Float32Array(n * 3)
  const uv = new Float32Array(n * 2)
  const bone = new Uint16Array(n * 4)
  const weight = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    from[i].addScaledVector(dir[i], long[i] - out[i]).toArray(pos, i * 3)
    uv.set(onSheet(s.surface, (i % w) / s.across, 1 - Math.floor(i / w) / s.down), i * 2)
    const top = [...(skins[i] ?? [])].sort((a, b) => b[1] - a[1]).slice(0, 4)
    const all = top.reduce((k, [, v]) => k + v, 0) || 1
    top.forEach(([b, v], k) => { bone[i * 4 + k] = b; weight[i * 4 + k] = v / all })
    if (!top.length) weight[i * 4] = 1
  }
  const index: number[] = []
  for (let y = 0; y < s.down; y++) for (let x = 0; x < s.across; x++) {
    const a = y * w + x
    index.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
  }
  g.setIndex(index)
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('aBone', new THREE.BufferAttribute(bone, 4))
  g.setAttribute('aWeight', new THREE.BufferAttribute(weight, 4))
  g.computeVertexNormals()
  return g
}

function join(list: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry()
  const data: Record<string, number[]> = {}
  const index: number[] = []
  let start = 0
  for (const g of list) {
    const n = g.getAttribute('position').count
    for (const name of ['position', 'normal', 'uv', 'aBone', 'aWeight']) (data[name] ??= []).push(...(g.getAttribute(name).array as unknown as number[]))
    for (const i of g.index!.array as unknown as number[]) index.push(start + i)
    start += n
    g.dispose()
  }
  const size: Record<string, number> = { position: 3, normal: 3, uv: 2, aBone: 4, aWeight: 4 }
  for (const [name, list] of Object.entries(data)) out.setAttribute(name, new THREE.BufferAttribute(name === 'aBone' ? new Uint16Array(list) : new Float32Array(list), size[name]))
  out.setAttribute('aUnder', new THREE.BufferAttribute(new Float32Array(start), 1))
  out.setIndex(index)
  return out
}

const RAD = Math.PI / 180

/** Bib, skirt and two straps crossing behind. */
export function apron(body: Body): THREE.BufferGeometry {
  const cast = new Cast(body, /^(upperarm|lowerarm|hand|index|middle|ring|pinky|thumb|sleeve|cuff|neck|Head|hood|foot|ball)/i)
  const high = 1.33
  const low = 0.5
  const wide = (y: number): number => {
    // narrow over the chest, round the hips below the waist
    const k = Math.min(1, Math.max(0, (1.12 - y) / 0.13))
    return (30 + 38 * k * k * (3 - 2 * k)) * RAD
  }
  const front = drape(cast, { across: 22, down: 34, surface: 'leather', off: 0.012, ray(u, v, from, to) {
    const y = high + (low - high) * v
    const a = (u * 2 - 1) * wide(y)
    from.set(Math.sin(a), y, Math.cos(a))
    to.set(0, y, 0)
  } })
  const strap = (side: number): THREE.BufferGeometry => drape(cast, { across: 2, down: 30, surface: 'leather', off: 0.01, ray(u, v, from, to) {
    // from the bib over the shoulder and across the back to the other hip
    const a = v * 178 * RAD
    const x = side * (0.095 + 0.02 * Math.sin(a)) * (1 - 2 * Math.max(0, v - 0.55) * 1.1) + (u - 0.5) * 0.034
    to.set(x, 1.26 - 0.16 * Math.max(0, v - 0.6), 0)
    from.set(x, to.y + 0.9 * Math.sin(a), 0.9 * Math.cos(a))
  } })
  const belt = drape(cast, { across: 44, down: 2, surface: 'leather', off: 0.02, ray(u, v, from, to) {
    const a = (u * 2 - 1) * Math.PI
    const y = 1.065 - v * 0.035
    from.set(Math.sin(a), y, Math.cos(a))
    to.set(0, y, 0)
  } })
  return join([front, strap(1), strap(-1), belt])
}

/** A merchant's stole: a long band round the neck, both ends down the front with their woven hems. */
export function stole(body: Body): THREE.BufferGeometry {
  const cast = new Cast(body, /^(upperarm|lowerarm|hand|index|middle|ring|pinky|thumb|sleeve|cuff|neck|Head|hood|foot|ball)/i)
  const band = (side: number): THREE.BufferGeometry => drape(cast, { across: 6, down: 40, surface: 'cloth', off: 0.017, ray(u, v, from, to) {
    // up the front, then over the shoulder and in to the nape
    const up = Math.min(1, (1 - v) / 0.62)
    const over = Math.max(0, (0.38 - v) / 0.38)
    const a = over * 150 * RAD
    const x = side * (0.118 - 0.022 * Math.sin(Math.PI * up) - 0.05 * over * over) + (u - 0.5) * (0.105 - 0.02 * over)
    to.set(x, 0.76 + 0.52 * up, 0)
    from.set(x, to.y + 0.9 * Math.sin(a), 0.9 * Math.cos(a))
  } })
  const nape = drape(cast, { across: 14, down: 5, surface: 'cloth', off: 0.016, ray(u, v, from, to) {
    const x = (0.5 - u) * 0.27
    const a = (118 + 45 * v) * RAD
    to.set(x, 1.28, 0)
    from.set(x, 1.28 + 0.9 * Math.sin(a), 0.9 * Math.cos(a))
  } })
  // (the nape is plain cloth: its rows end above the woven hem)
  const uv = nape.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...onSheet('cloth', (i % 15) / 14, 0.9 - Math.floor(i / 15) * 0.1))
  return join([band(1), band(-1), nape])
}

interface Piece { shape: THREE.BufferGeometry; surface: SurfaceId }

/** Shapes held on one bone: y along the handle, out by the thumb. */
function held(hold: Hold, list: readonly Piece[]): THREE.BufferGeometry {
  return join(list.map(({ shape, surface }) => {
    const g = shape.index ? shape : shape.setIndex([...Array(shape.getAttribute('position').count).keys()])
    const uv = g.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ...onSheet(surface, uv.getX(i), uv.getY(i)))
    g.applyMatrix4(hold.at)
    const n = uv.count
    const bone = new Uint16Array(n * 4)
    const weight = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) { bone[i * 4] = hold.bone; weight[i * 4] = 1 }
    g.setAttribute('aBone', new THREE.BufferAttribute(bone, 4))
    g.setAttribute('aWeight', new THREE.BufferAttribute(weight, 4))
    return g
  }))
}

const lathe = (points: readonly (readonly [number, number])[], around = 14): THREE.BufferGeometry => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), around)

/** A block with worn, rounded edges; its uv runs 0..1 over each face. */
function block(x: number, y: number, z: number, round: number): THREE.BufferGeometry {
  const s = new THREE.Shape()
  const [a, b] = [x / 2 - round, y / 2 - round]
  s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: z - 2 * round, bevelEnabled: true, bevelThickness: round, bevelSize: round, bevelSegments: 2 })
  g.translate(0, 0, -(z - 2 * round) / 2)
  const pos = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / x + 0.5, (pos.getY(i) / y + pos.getZ(i) / z) / 2 + 0.5)
  return g
}

export type ToolId = 'hammer' | 'tongs' | 'baton' | 'ledger' | 'quill' | 'spyglass'

export function tool(id: ToolId, body: Body): THREE.BufferGeometry {
  const { right, left } = body
  switch (id) {
    case 'hammer': return held(right, [
      { shape: lathe([[0, -0.09], [0.014, -0.088], [0.0175, -0.06], [0.0145, 0], [0.0155, 0.06], [0.0125, 0.2], [0.012, 0.29], [0, 0.291]]), surface: 'wood' },
      { shape: block(0.045, 0.05, 0.115, 0.007).translate(0, 0.262, 0.008), surface: 'iron' },
      { shape: lathe([[0, -0.012], [0.029, -0.012], [0.0325, -0.007], [0.0325, 0.008], [0.026, 0.014], [0, 0.014]], 18).rotateX(Math.PI / 2).translate(0, 0.262, 0.075), surface: 'iron' },
    ].map((p) => ({ ...p, shape: p.shape.rotateX(0.3) })) as Piece[])
    case 'tongs': {
      // two bent bars and the glowing-hot end left to the city's forge light: a dark billet
      const bar = (s: number): THREE.BufferGeometry => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.012, -0.12], [0.014, 0], [0.006, 0.12], [-0.004, 0.19], [-0.02, 0.25], [-0.008, 0.33]].map(([x, y]) => new THREE.Vector3(x * s, y, 0))), 20, 0.0062, 8)
      return held(left, [{ shape: bar(1), surface: 'iron' }, { shape: bar(-1), surface: 'iron' }, { shape: block(0.018, 0.16, 0.012, 0.003).translate(0, 0.37, 0), surface: 'iron' }].map((p) => ({ ...p, shape: p.shape.rotateX(0.95) })) as Piece[])
    }
    case 'baton': return held(right, [
      { shape: lathe([[0.0125, -0.1], [0.014, 0], [0.0125, 0.24], [0.0115, 0.36]]), surface: 'wood' },
      { shape: lathe([[0, -0.135], [0.012, -0.132], [0.0185, -0.12], [0.017, -0.105], [0.0145, -0.098], [0.0145, -0.085], [0.0125, -0.083]], 18), surface: 'brass' },
      { shape: lathe([[0.0115, 0.33], [0.0135, 0.332], [0.0135, 0.35], [0.0125, 0.375], [0, 0.383]], 18), surface: 'brass' },
    ])
    case 'spyglass': return held(right, [
      { shape: lathe([[0.017, -0.12], [0.0205, -0.12], [0.0205, 0.02], [0.0195, 0.03]], 20), surface: 'leather' },
      { shape: lathe([[0.0, -0.128], [0.015, -0.13], [0.0235, -0.133], [0.0235, -0.118], [0.02, -0.115]], 20), surface: 'brass' },
      { shape: lathe([[0.0185, 0.02], [0.0225, 0.021], [0.0225, 0.034], [0.0175, 0.036], [0.0175, 0.15], [0.0205, 0.152], [0.0205, 0.164], [0.0155, 0.166], [0.0155, 0.25], [0.019, 0.252], [0.019, 0.272], [0.013, 0.27], [0.012, 0.262], [0, 0.262]], 20), surface: 'brass' },
    ])
    case 'ledger': {
      // open on the palm: x out of the palm, y by the thumb, z along the fingers
      const leaf = (s: number): THREE.BufferGeometry => {
        const g = new THREE.PlaneGeometry(0.125, 0.18, 8, 1)
        const pos = g.getAttribute('position')
        const uv = g.getAttribute('uv')
        for (let i = 0; i < pos.count; i++) {
          const k = uv.getX(i)
          // each page rises from the fold and falls to its edge
          pos.setXYZ(i, s * k * 0.125, pos.getY(i), 0.008 + 0.014 * Math.sin(Math.PI * Math.min(1, k * 1.25)) * (1 - k * 0.5))
          uv.setX(i, 0.5 + s * k * 0.5)
        }
        if (s < 0) g.setIndex([...(g.index!.array as unknown as number[])].reverse())
        g.computeVertexNormals()
        return g
      }
      const cover = (s: number): THREE.BufferGeometry => block(0.134, 0.194, 0.005, 0.0015).translate(s * 0.068, 0, 0)
      const lie = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0))
      const put = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.applyMatrix4(lie).translate(0.028, 0, 0.02)
      return held(left, [{ shape: put(cover(1)), surface: 'leather' }, { shape: put(cover(-1)), surface: 'leather' }, { shape: put(leaf(1)), surface: 'paper' }, { shape: put(leaf(-1)), surface: 'paper' }])
    }
    case 'quill': {
      // the nib down on the page from finger and thumb, the feather up over the back of the hand
      const tip = new THREE.Vector3(0.045, 0.02, 0.06)
      const end = new THREE.Vector3(-0.1, 0.07, -0.02)
      const lean = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(tip).normalize())).setPosition(tip)
      return held(right, [
        { shape: lathe([[0, 0], [0.0014, 0.008], [0.002, 0.05], [0.0016, 0.2], [0, 0.205]], 8).applyMatrix4(lean), surface: 'wood' },
        { shape: lathe([[0, 0.075], [0.009, 0.085], [0.0125, 0.13], [0.01, 0.19], [0.004, 0.215], [0, 0.22]], 12).scale(1, 1, 0.1).applyMatrix4(lean), surface: 'paper' },
      ])
    }
  }
}

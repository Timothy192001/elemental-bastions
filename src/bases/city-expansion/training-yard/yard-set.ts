// The yard itself: trodden floor, kerb, fence and gate, butts, practice posts, racks, war drum, drill board and the
// clutter of a place in use. Built once into one mesh a surface; faction and seed decide how it is made and what lies about.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { YARD_SIZE as Y } from './choreography.ts'
import { Kit, block, joined, lashing, placed, pole, practiceBlade, rope, roundShield, turned, type SolidSurface } from './pieces.ts'

/** Something that stands in the way, in the yard's own frame. */
export interface YardSolid { x: number; z: number; halfX: number; halfZ: number; height: number }

export interface YardSet {
  shapes: Map<SolidSurface, THREE.BufferGeometry>
  /** Rush mats, laid out only for acrobatics. */
  mats: THREE.BufferGeometry
  solids: YardSolid[]
  /** Where a flame or a lamp burns. */
  fires: THREE.Vector3[]
  triangles: number
}

const v3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)
const DARK = [0.62, 0.58, 0.55] as const

export function buildYardSet(faction: FactionId, seed: number): YardSet {
  const kit = new Kit()
  const rng = makeRng(seed * 131 + 7)
  const vary = (a: number, b: number): number => a + (b - a) * rng()
  const solids: YardSolid[] = []
  const fires: THREE.Vector3[] = []
  const solid = (x: number, z: number, halfX: number, halfZ: number, height: number): void => void solids.push({ x, z, halfX, halfZ, height })
  const shade = (): [number, number, number] => {
    const k = vary(0.86, 1.1)
    return [k, k * vary(0.97, 1.02), k * vary(0.95, 1.02)]
  }

  floor(kit, rng)

  // ---- kerb: cut blocks, none quite like the next ----
  const H = Y.half
  for (const side of [0, 1, 2, 3]) {
    const yaw = (side * Math.PI) / 2
    kit.at(0, 0, 0, yaw, () => {
      for (let x = -H; x < H - 0.05;) {
        const w = Math.min(vary(0.7, 1.15), H - x)
        const open = side === 0 && Math.abs(x + w / 2) < Y.gateHalf
        // (the threshold lies flush with the ground: nobody trips over it)
        kit.add('stone', block(w - 0.025, open ? 0.12 : 0.26, 0.42, 0.035), placed(x + w / 2, open ? -0.03 : 0.07 + vary(-0.012, 0.012), H - 0.21, 0, vary(-0.012, 0.012), vary(-0.008, 0.008)), { tint: shade(), foot: 0.16 })
        x += w
      }
    })
  }

  // ---- fence ----
  const post = (x: number, z: number, tall: number): void => kit.at(x, 0, z, 0, () => fencePost(kit, faction, tall, vary(0, 1)))
  const inset = H - 0.21
  const bays = 7
  for (const side of [0, 1, 2, 3]) {
    kit.at(0, 0, 0, (side * Math.PI) / 2, () => {
      for (let i = 0; i < bays; i++) {
        const x0 = -inset + (i * 2 * inset) / bays
        const x1 = -inset + ((i + 1) * 2 * inset) / bays
        const gate = side === 0 && i === (bays - 1) / 2
        post(x0, inset, 1.24)
        if (!gate) rails(kit, faction, x0, x1, inset, vary)
      }
    })
  }
  const rail = 0.24
  solid(-inset, 0, rail, inset, 1.2)
  solid(inset, 0, rail, inset, 1.2)
  solid(0, -inset, inset, rail, 1.2)
  const gateX = inset / bays
  solid(-(inset + gateX) / 2, inset, (inset - gateX) / 2, rail, 1.2)
  solid((inset + gateX) / 2, inset, (inset - gateX) / 2, rail, 1.2)

  gate(kit, faction, gateX, inset)

  // ---- the butts and the bank of earth behind them ----
  kit.at(0, 0, Y.buttZ, 0, () => {
    for (const x of Y.butts) kit.at(x + vary(-0.06, 0.06), 0, 0, vary(-0.05, 0.05), () => butt(kit, vary))
  })
  for (const x of Y.butts) solid(x, Y.buttZ - 0.15, 0.72, 0.4, 2)

  for (const z of Y.pells) {
    kit.at(Y.pellX, 0, z, -Math.PI / 2 + vary(-0.15, 0.15), () => pell(kit, vary))
    solid(Y.pellX, z, 0.32, 0.32, 1.9)
  }

  // ---- along the left: racks, drum ----
  for (const z of [-3.9, -0.9]) {
    kit.at(-7.75, 0, z, Math.PI / 2, () => rack(kit, z < -2 ? 'blades' : 'shields', vary))
    solid(-7.75, z, 0.36, 1.05, 1.5)
  }
  kit.at(-7.35, 0, 3.1, Math.PI / 2 - 0.25, () => drum(kit))
  solid(-7.35, 3.1, 0.62, 0.62, 1.7)

  // ---- the drill board, on its little stand by the gate ----
  kit.at(Y.board.x, 0, Y.board.z, 0, () => board(kit, vary))
  solid(Y.board.x, Y.board.z, 0.95, 0.16, 2.2)

  // ---- light in the corners ----
  for (const [x, z] of [[-7.7, -7.6], [7.7, -7.6], [-7.7, 7.4], [7.7, 7.4]]) {
    kit.at(x, 0, z, 0, () => lamp(kit, faction))
    fires.push(v3(x, faction === 'flame' ? 1.28 : 1.62, z))
    solid(x, z, 0.32, 0.32, 1.7)
  }

  // ---- what has been left lying about: the seed's business ----
  const corners = [[6.9, 4.9], [-6.9, 5.6], [-7.6, -6.1]] as const
  const first = Math.floor(rng() * 3)
  corners.forEach(([x, z], i) => {
    kit.at(x, 0, z, vary(-0.4, 0.4), () => [bales, barrels, sandbags][(first + i) % 3](kit, vary))
    solid(x, z, 0.75, 0.6, 0.9)
  })

  const shapes = kit.build()
  const matKit = new Kit()
  for (const x of [-4.65, -1.55, 1.55, 4.65]) matKit.add('mat', block(2.7, 0.045, 9.8, 0.02), [x, 0.022, -0.7], { tint: shade() })
  const mats = matKit.build().get('mat')!
  let triangles = 0
  for (const g of shapes.values()) triangles += g.getAttribute('position').count / 3
  return { shapes, mats, solids, fires, triangles }
}

/** Beaten earth, a little uneven, worn into hollows where the pairs stand; darker by the kerb. */
function floor(kit: Kit, rng: () => number): void {
  const n = 28
  const size = Y.half * 2 - 0.3
  const g = new THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2)
  const pos = g.getAttribute('position')
  const color = new Float32Array(pos.count * 3)
  const wear = Array.from({ length: 9 }, () => [(rng() - 0.5) * 10, (rng() - 0.6) * 10, 0.9 + rng() * 1.6])
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const edge = Math.min(1, (size / 2 - Math.max(Math.abs(x), Math.abs(z))) / 1.4)
    let worn = 0
    for (const [wx, wz, r] of wear) worn = Math.max(worn, 1 - Math.hypot(x - wx, z - wz) / r)
    pos.setY(i, 0.012)
    const k = 0.72 + edge * 0.22 + Math.max(0, worn) * 0.16 + (rng() - 0.5) * 0.05
    color.set([k, k * 0.985, k * 0.96], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  kit.add('earth', g)
}

function fencePost(kit: Kit, f: FactionId, tall: number, turn: number): void {
  if (f === 'stone') {
    kit.add('stone', block(0.34, tall - 0.12, 0.34, 0.03), [0, (tall - 0.12) / 2, 0], { foot: 0.7 })
    kit.add('stone', block(0.46, 0.1, 0.46, 0.03), [0, tall - 0.07, 0], { tint: DARK })
    kit.add('stone', new THREE.ConeGeometry(0.25, 0.13, 4).rotateY(Math.PI / 4), [0, tall + 0.045, 0], { tint: DARK })
  } else if (f === 'flame') {
    kit.add('stone', pole(0.19, tall, 6, 0.17).rotateY(turn), [0, 0, 0], { foot: 0.7 })
    kit.add('iron', new THREE.CylinderGeometry(0.205, 0.205, 0.05, 6).rotateY(turn), [0, 0.42, 0])
    kit.add('iron', new THREE.CylinderGeometry(0.195, 0.195, 0.05, 6).rotateY(turn), [0, 0.98, 0])
    kit.add('iron', new THREE.ConeGeometry(0.12, 0.2, 6), [0, tall + 0.09, 0])
  } else if (f === 'tide') {
    kit.add('stone', turned([[0.21, 0], [0.21, 0.12], [0.15, 0.17], [0.13, 0.5], [0.15, tall - 0.18], [0.2, tall - 0.12], [0.2, tall - 0.04], [0.1, tall + 0.06], [0.001, tall + 0.09]], 14), [0, 0, 0], { foot: 0.6 })
  } else {
    kit.add('timber', pole(0.085, tall + 0.35, 10, 0.07), [0, 0, 0], { foot: 0.6 })
    kit.add('straw', lashing(0.09, 0.5, 2, 7), [0, 0, 0])
    kit.add('straw', lashing(0.088, 1.02, 2, 7), [0, 0, 0])
    kit.add('timber', turned([[0.001, 0.1], [0.06, 0.05], [0.09, 0], [0.001, -0.01]], 10), [0, tall + 0.35, 0], { tint: DARK })
  }
}

function rails(kit: Kit, f: FactionId, x0: number, x1: number, z: number, vary: (a: number, b: number) => number): void {
  const mid = (x0 + x1) / 2
  const w = x1 - x0
  if (f === 'tide') {
    // two ropes that hang between the posts
    for (const y of [0.55, 1.0]) {
      const sag = vary(0.09, 0.14)
      kit.add('straw', rope([v3(x0, y, z), v3(mid - w / 4, y - sag * 0.75, z), v3(mid, y - sag, z), v3(mid + w / 4, y - sag * 0.75, z), v3(x1, y, z)], 0.028, 8), [0, 0, 0], { tint: [0.95, 0.95, 0.98] })
    }
    return
  }
  if (f === 'flame') {
    for (const y of [0.42, 0.98]) kit.add('iron', new THREE.CylinderGeometry(0.024, 0.024, w, 7).rotateZ(Math.PI / 2), [mid, y, z])
    for (let i = 1; i < 6; i++) kit.add('iron', block(0.026, 0.56, 0.026, 0.004), [x0 + (w * i) / 6, 0.7, z])
    return
  }
  // split rails, let into the posts
  for (const y of f === 'stone' ? [0.45, 0.92] : [0.5, 1.02]) kit.add('timber', block(w, f === 'stone' ? 0.13 : 0.085, 0.07, 0.022), placed(mid, y + vary(-0.012, 0.012), z, vary(-0.05, 0.05), 0, vary(-0.008, 0.008)))
  if (f === 'gale') for (const s of [-1, 1]) kit.add('timber', block(Math.hypot(w * 0.92, 0.5), 0.045, 0.03, 0.01), placed(mid, 0.76, z + s * 0.035, 0, 0, s * Math.atan2(0.5, w * 0.92)), { tint: DARK })
}

function gate(kit: Kit, f: FactionId, x: number, z: number): void {
  const tall = 3.35
  kit.at(0, 0, z, 0, () => {
    for (const s of [-1, 1]) {
      const at = s * (x + 0.12)
      if (f === 'gale' || f === 'stone') {
        kit.add('timber', block(0.26, tall, 0.26, 0.035), [at, tall / 2, 0], { foot: 0.8 })
        kit.add('iron', block(0.29, 0.07, 0.29, 0.01), [at, 0.62, 0])
        kit.add('iron', block(0.29, 0.07, 0.29, 0.01), [at, 2.5, 0])
      } else if (f === 'flame') {
        kit.add('stone', pole(0.25, tall, 6, 0.21), [at, 0, 0], { foot: 0.8 })
        for (const y of [0.6, 1.7, 2.8]) kit.add('iron', new THREE.CylinderGeometry(0.26, 0.26, 0.07, 6), [at, y, 0])
      } else {
        kit.add('stone', turned([[0.3, 0], [0.3, 0.22], [0.22, 0.3], [0.19, 1.6], [0.2, 2.9], [0.27, 3.05], [0.27, 3.2], [0.2, tall]], 16), [at, 0, 0], { foot: 0.8 })
      }
      kit.add('stone', block(0.52, 0.3, 0.52, 0.04), [at, 0.15, 0], { foot: 0.3 })
      kit.add('timber', block(0.62, 0.09, 0.09, 0.02), placed(s * (x - 0.13), tall - 0.42, 0, 0, 0, s * -0.85))
    }
    // the beam, its ends cut on the slant, and a small shingled roof over it
    kit.add('timber', block(x * 2 + 1.3, 0.24, 0.2, 0.03), [0, tall + 0.02, 0])
    kit.add('timber', block(x * 2 + 0.7, 0.13, 0.14, 0.02), [0, tall - 0.36, 0], { tint: DARK })
    for (const s of [-1, 1]) {
      for (let r = 0; r < 3; r++) {
        kit.add(f === 'stone' || f === 'gale' ? 'timber' : 'stone', block(x * 2 + 1.7 - r * 0.06, 0.035, 0.24, 0.012), placed(0, tall + 0.24 + r * 0.075, s * (0.36 - r * 0.14), s * 0.5, 0, 0), { tint: r % 2 ? DARK : [0.74, 0.7, 0.68] })
      }
    }
    kit.add('timber', block(x * 2 + 1.72, 0.07, 0.1, 0.02), [0, tall + 0.47, 0], { tint: DARK })
    // the faction's sign over the way in, both sides of it
    for (const s of [-1, 1]) kit.add('banner', new THREE.PlaneGeometry(0.62, 1.24, 4, 10), placed(s * (x + 0.72), 2.55, 0.02 * s), { ownUv: true })
    for (const s of [-1, 1]) kit.add('timber', pole(0.022, 0.78, 7).rotateZ(Math.PI / 2), [s * (x + 0.72) + 0.39, 3.18, 0.02 * s])
  })
}

/** A straw boss on a trestle, its face painted in rings. */
function butt(kit: Kit, vary: (a: number, b: number) => number): void {
  const R = 0.62
  const face = placed(0, Y.buttHeight, 0, -0.1)
  const boss = new THREE.CylinderGeometry(R, R, 0.24, 26, 1).rotateX(Math.PI / 2)
  kit.add('straw', boss, placed(0, Y.buttHeight, -0.13, -0.1))
  for (const z of [-0.2, -0.07]) kit.add('straw', new THREE.TorusGeometry(R + 0.005, 0.02, 5, 26), placed(0, Y.buttHeight, z, -0.1), { tint: [0.7, 0.55, 0.42] })
  // paint soaked into straw: the weave still shows
  const paint: readonly (readonly [number, number, readonly [number, number, number]])[] = [
    [0, 0.12, [0.95, 0.36, 0.24]], [0.12, 0.27, [1.2, 1.18, 1.12]], [0.27, 0.42, [0.3, 0.4, 0.52]], [0.42, 0.57, [1.15, 1.12, 1.05]],
  ]
  for (const [r0, r1, tint] of paint) kit.add('straw', new THREE.RingGeometry(Math.max(0.001, r0), r1, 26, 1).translate(0, 0, 0.004), face, { tint })
  // the trestle
  for (const s of [-1, 1]) {
    kit.add('timber', block(0.085, 2.05, 0.075, 0.015), placed(s * 0.56, 0.98, -0.22, -0.1, 0, s * 0.1), { foot: 0.5 })
    kit.add('straw', lashing(0.07, 0, 2, 7), [s * 0.5, 1.62, -0.29])
  }
  kit.add('timber', block(0.08, 2.15, 0.07, 0.015), placed(0, 0.98, -0.62, 0.32), { foot: 0.5 })
  kit.add('timber', block(1.32, 0.09, 0.07, 0.015), [0, 0.62, -0.17])
  kit.add('timber', block(1.1, 0.08, 0.06, 0.015), placed(0, 1.78, -0.31, 0, 0, vary(-0.03, 0.03)))
}

/** A practice post: a man's height, padded where the blows fall. */
function pell(kit: Kit, vary: (a: number, b: number) => number): void {
  for (const yaw of [0, Math.PI / 2]) kit.add('timber', block(1.05, 0.09, 0.14, 0.02), placed(0, 0.055, 0, 0, yaw + 0.4), { foot: 0.1 })
  kit.add('timber', pole(0.075, 1.86, 10, 0.066), [0, 0, 0], { foot: 0.5 })
  // one long bundle of straw, cut square at both ends and drawn in where the ropes bite
  const bites = [0.72, 1.0, 1.28, 1.56]
  const pad: [number, number][] = [[0.07, 0.6], [0.165, 0.605]]
  for (let y = 0.64; y < 1.69; y += 0.05) pad.push([0.178 - bites.reduce((a, b) => Math.max(a, 0.028 * Math.exp(-(((y - b) / 0.035) ** 2))), 0) + (y > 1.2 ? 0.008 : 0), y])
  pad.push([0.17, 1.7], [0.07, 1.705])
  kit.add('straw', turned(pad, 14), [0, 0, 0], { foot: 0.7 })
  for (const y of bites) kit.add('straw', lashing(0.163, y, 2), [0, 0, 0], { tint: [0.55, 0.42, 0.33] })
  kit.add('hide', plainUv(new THREE.CylinderGeometry(0.187, 0.187, 0.2, 18, 1, true)), [0, 1.42, 0], { ownUv: true, tint: [0.62, 0.5, 0.4] })
  // arms to parry against
  kit.add('timber', pole(0.03, 1.15, 8).rotateZ(Math.PI / 2 + vary(-0.05, 0.05)), [0.575, 1.3, 0.1])
  kit.add('timber', pole(0.028, 0.52, 8).rotateX(Math.PI / 2 - 0.15), [0, 0.98, 0.16])
}

function rack(kit: Kit, what: 'blades' | 'shields', vary: (a: number, b: number) => number): void {
  const w = 1.95
  for (const s of [-1, 1]) {
    kit.add('timber', block(0.09, 1.42, 0.09, 0.02), placed(s * w / 2, 0.71, -0.12, 0.06), { foot: 0.5 })
    kit.add('timber', block(0.09, 0.09, 0.62, 0.02), [s * w / 2, 0.05, 0.02], { foot: 0.1 })
    kit.add('timber', block(0.07, 0.62, 0.06, 0.015), placed(s * w / 2, 0.32, 0.12, -0.5))
  }
  kit.add('timber', block(w + 0.24, 0.09, 0.08, 0.02), [0, 1.36, -0.08])
  kit.add('timber', block(w, 0.09, 0.2, 0.02), [0, 0.24, 0.04], { tint: DARK })
  if (what === 'blades') {
    // blades stand in a notched rail, two spears at the end
    for (let i = 0; i < 6; i++) {
      kit.add('timber', practiceBlade(), placed(-0.72 + i * 0.24 + vary(-0.02, 0.02), 0.43, 0.06, -0.12, vary(-0.3, 0.3), vary(-0.03, 0.03)), { tint: [1.12, 1.02, 0.9] })
      for (const s of [-1, 1]) kit.add('timber', block(0.03, 0.05, 0.13, 0.008), [-0.72 + i * 0.24 + s * 0.055, 1.12, 0.0])
    }
    kit.add('timber', block(w, 0.06, 0.05, 0.012), [0, 1.12, -0.07])
    for (const x of [0.76, 0.88]) {
      kit.add('timber', pole(0.017, 2.15, 7), placed(x, 0.28, 0.05, -0.08, 0, vary(-0.03, 0.03)))
      kit.add('iron', turned([[0.001, 0.24], [0.03, 0.08], [0.02, 0], [0.018, -0.08]], 6).scale(1, 1, 0.4), placed(x, 2.44, -0.125, -0.08))
    }
    return
  }
  for (let i = 0; i < 4; i++) {
    const { wood, iron } = roundShield()
    const at = placed(-0.7 + i * 0.47 + (i > 1 ? 0.02 : 0), i % 2 ? 1.0 : 0.66, 0.13 + (i % 2) * 0.03, -0.14, 0, vary(-0.6, 0.6))
    kit.add('timber', wood, at, { tint: [1.02, 0.95, 0.88] })
    kit.add('iron', iron, at)
  }
}

/** The war drum the drills are called on. */
function drum(kit: Kit): void {
  const body = turned([[0.4, -0.42], [0.47, -0.25], [0.5, 0], [0.47, 0.25], [0.4, 0.42]], 22).rotateX(Math.PI / 2)
  kit.add('timber', body, [0, 1.05, 0], { tint: [0.8, 0.55, 0.45] })
  for (const s of [-1, 1]) {
    kit.add('hide', plainUv(new THREE.CircleGeometry(0.405, 24)).rotateY(s < 0 ? Math.PI : 0), [0, 1.05, s * 0.432], { ownUv: true })
    kit.add('iron', new THREE.TorusGeometry(0.41, 0.016, 5, 26), [0, 1.05, s * 0.405])
    kit.add('iron', joined(Array.from({ length: 16 }, (_, i) => new THREE.SphereGeometry(0.018, 6, 4).translate(Math.cos((i / 16) * 6.283) * 0.43, Math.sin((i / 16) * 6.283) * 0.43, 0))), [0, 1.05, s * 0.35])
    kit.add('timber', block(0.09, 1.25, 0.09, 0.02), placed(s * 0.53, 0.6, 0, 0, 0, s * 0.09), { foot: 0.5 })
    kit.add('timber', block(0.09, 0.09, 0.9, 0.02), [s * 0.58, 0.05, 0], { foot: 0.1 })
    kit.add('timber', pole(0.018, 0.42, 7, 0.022).rotateX(1.2), [s * 0.12, 1.58, -0.15])
  }
  kit.add('timber', block(1.1, 0.08, 0.08, 0.02), [0, 0.42, 0])
}

/** Keep a shape off the written half of the hide. */
function plainUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 0.46 + 0.02)
  return g
}

function board(kit: Kit, vary: (a: number, b: number) => number): void {
  for (const s of [-1, 1]) kit.add('timber', block(0.11, 2.15, 0.11, 0.025), [s * 0.82, 1.07, 0], { foot: 0.6 })
  for (let i = 0; i < 5; i++) kit.add('timber', block(1.58, 0.205, 0.035, 0.01), [0, 0.86 + i * 0.212, 0], { tint: i % 2 ? [0.82, 0.8, 0.78] : [0.9, 0.88, 0.85] })
  for (const s of [-1, 1]) kit.add('timber', block(2.1, 0.035, 0.34, 0.012), placed(0, 2.24, s * 0.14, s * 0.5), { tint: DARK })
  // orders of the day, pinned up; the faction's cloth among them
  const sheets = [[-0.5, 1.45, 0.34, 0.44], [-0.07, 1.33, 0.3, 0.52], [-0.46, 1.0, 0.36, 0.26]] as const
  for (const [x, y, w, h] of sheets) {
    const sheet = new THREE.PlaneGeometry(w, h, 2, 2)
    const uv = sheet.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setY(i, 0.51 + uv.getY(i) * 0.48)
    kit.add('hide', sheet, placed(x, y, 0.024, 0, 0, vary(-0.05, 0.05)), { ownUv: true, tint: [1.1, 1.08, 1.04] })
    kit.add('iron', new THREE.SphereGeometry(0.012, 6, 4), [x, y + h / 2 - 0.03, 0.03])
  }
  const cloth = new THREE.PlaneGeometry(0.42, 0.84)
  const uv = cloth.getAttribute('uv')
  // (nailed down: it does not blow about like the ones at the gate)
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) + 1)
  kit.add('banner', cloth, placed(0.46, 1.33, 0.026), { ownUv: true })
}

function lamp(kit: Kit, f: FactionId): void {
  if (f === 'flame') {
    for (let i = 0; i < 3; i++) kit.add('iron', block(0.04, 1.12, 0.05, 0.01), placed(Math.sin(i * 2.094) * 0.2, 0.52, Math.cos(i * 2.094) * 0.2, 0.2, i * 2.094, 0))
    kit.add('iron', turned([[0.1, 0.92], [0.27, 1.0], [0.32, 1.2], [0.34, 1.21], [0.3, 1.18], [0.24, 1.06], [0.001, 1.04]], 16))
    kit.add('glow', new THREE.IcosahedronGeometry(0.2, 1).scale(1.15, 0.4, 1.15), [0, 1.13, 0])
    return
  }
  const wooden = f === 'gale'
  kit.add('stone', block(0.44, 0.18, 0.44, 0.03), [0, 0.09, 0], { foot: 0.2 })
  if (wooden) kit.add('timber', pole(0.055, 1.3, 9), [0, 0.16, 0])
  else kit.add('stone', turned([[0.13, 0.16], [0.1, 0.3], [0.095, 1.15], [0.15, 1.3], [0.24, 1.36], [0.24, 1.42]], 10))
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    kit.add(wooden ? 'timber' : 'stone', block(0.045, 0.32, 0.045, 0.01), [Math.cos(a) * 0.17, 1.58, Math.sin(a) * 0.17])
  }
  kit.add('glow', block(0.17, 0.24, 0.17, 0.03), [0, 1.57, 0])
  kit.add(wooden ? 'timber' : 'stone', turned([[0.001, 0.2], [0.06, 0.14], [0.1, 0.09], [0.32, 0], [0.3, -0.03], [0.001, -0.02]], wooden ? 4 : 8).rotateY(Math.PI / 4), [0, 1.76, 0], { tint: DARK })
  if (wooden) kit.add('stone', block(0.36, 0.04, 0.36, 0.01), [0, 1.43, 0])
}

function bales(kit: Kit, vary: (a: number, b: number) => number): void {
  for (const [x, y, z, yaw] of [[-0.25, 0.2, 0, 0.1], [0.45, 0.2, 0.08, 1.4], [0.05, 0.59, 0.03, 0.35]]) {
    kit.at(x, y, z, yaw + vary(-0.1, 0.1), () => {
      kit.add('straw', block(0.82, 0.38, 0.42, 0.06), [0, 0, 0], { foot: 0.4 })
      for (const s of [-1, 1]) kit.add('timber', block(0.014, 0.4, 0.44, 0.006), [s * 0.22, 0, 0], { tint: DARK })
    })
  }
}

function barrels(kit: Kit, vary: (a: number, b: number) => number): void {
  for (const [x, z, k] of [[-0.3, 0.05, 1], [0.35, -0.08, 0.92]]) {
    kit.at(x, 0, z, vary(0, 6), () => {
      kit.add('timber', turned([[0.24, 0], [0.29, 0.2], [0.305, 0.4], [0.29, 0.6], [0.245, 0.8], [0.215, 0.8], [0.215, 0.72], [0.001, 0.72]], 18).scale(k, k, k), [0, 0, 0], { foot: 0.35 })
      for (const [y, r] of [[0.12, 0.279], [0.28, 0.304], [0.52, 0.304], [0.69, 0.277]]) kit.add('iron', new THREE.CylinderGeometry(r * k, r * k, 0.035, 18, 1, true), [0, y * k, 0])
    })
  }
  kit.add('timber', turned([[0.13, 0], [0.17, 0.26], [0.15, 0.26], [0.12, 0.03], [0.001, 0.03]], 12), [0.1, 0, 0.48], { foot: 0.15 })
}

function sandbags(kit: Kit, vary: (a: number, b: number) => number): void {
  const bag = (x: number, y: number, z: number): void => {
    const g = new THREE.SphereGeometry(1, 10, 7)
    const pos = g.getAttribute('position')
    // a full sack: flat where it lies, fat at the corners
    for (let i = 0; i < pos.count; i++) {
      const p = (v: number, k: number): number => Math.sign(v) * Math.abs(v) ** k
      pos.setXYZ(i, p(pos.getX(i), 0.7) * 0.3, p(pos.getY(i), 0.8) * 0.115, p(pos.getZ(i), 0.75) * 0.19)
    }
    g.computeVertexNormals()
    kit.add('hide', plainUv(g), placed(x, y, z, vary(-0.06, 0.06), vary(-0.25, 0.25), vary(-0.06, 0.06)), { ownUv: true, tint: [0.72 * vary(0.9, 1.08), 0.7, 0.62], foot: 0.25 })
  }
  for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - r; i++) for (const z of r === 0 ? [-0.18, 0.2] : [0]) bag((i - (2 - r) / 2) * 0.52, 0.11 + r * 0.2, z)
}

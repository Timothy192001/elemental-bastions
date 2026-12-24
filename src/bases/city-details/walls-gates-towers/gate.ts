// The Front War Gate. In its own frame its middle is the origin and +z is outside; its inner face lines up with a
// wall of the same thickness, so walls snap on at both ends. The doors and the portcullis are their own kits, for
// they move.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { Kit, type V2 } from './kit.ts'
import { arrowLoop, brazier, CAP, CUT, emblem, grey, IRON, merlon, MERLON, solidBox, STONE, WOOD, type Site } from './parts.ts'
import { drawTower } from './tower.ts'
import type { FortressCollider } from './types.ts'

export interface GateSpec {
  /** The clear opening between the towers. */
  opening: number
  /** The wall walk's height; the gate stands taller. */
  height: number
  thickness: number
}

export interface GatePlan {
  towerRadius: number
  /** Outer ends of the gate along x: where walls snap on. */
  half: number
  spring: number
  crown: number
  /** The deck over the arch, and the platforms of the flanking towers. */
  deck: number
  towers: number
  towerZ: number
  /** Back and front of the stone over the passage. */
  back: number
  front: number
  /** How far up the portcullis hangs when raised, and how tall it is. */
  raised: number
  grille: number
}

export function gatePlan(spec: GateSpec): GatePlan {
  const { opening, height: H, thickness: T } = spec
  const towerRadius = Math.max(2.1, T * 0.76)
  const spring = H * 0.54
  const crown = spring + Math.min(opening * 0.3, H * 0.42)
  const deck = Math.max(H * 1.5, crown + 2.6)
  return {
    towerRadius,
    half: opening / 2 + towerRadius * 2,
    spring,
    crown,
    deck,
    towers: deck + H * 0.32,
    towerZ: -T / 2 + towerRadius,
    back: -T / 2 + 0.55,
    front: T / 2 + 0.75,
    raised: crown - 1.15,
    grille: Math.min(crown + 0.1, deck - crown + 1),
  }
}

/** One moving part: its own kit, hung at a pivot. */
export interface Moving {
  kit: Kit
  pivot: THREE.Group
}

export interface GateParts {
  plan: GatePlan
  leaves: readonly [Moving, Moving]
  portcullis: Moving
  /** The shut doors, the two open leaves and the dropped portcullis, as things to bump into. */
  shut: FortressCollider
  open: readonly [FortressCollider, FortressCollider]
  dropped: FortressCollider
}

export function drawGate(site: Site, spec: GateSpec): GateParts {
  const { kit, faction, theme, rnd } = site
  const plan = gatePlan(spec)
  const { towerRadius: R, spring, crown, deck, back, front } = plan
  const a = spec.opening / 2
  const inner = -spec.thickness / 2

  for (const s of [-1, 1]) {
    const x = s * (a + R)
    kit.at(x, 0, plan.towerZ, 0, () =>
      drawTower(
        { ...site, colliders: [], walkways: [] },
        { id: 'flank', kind: 'tower', radius: R, height: plan.towers, shape: theme.towerShape, crown: 'lookout', fire: false, walkDoors: spec.height, groundDoor: false, banner: true },
      ),
    )
    solidBox(site, s < 0 ? 'tower-left' : 'tower-right', 'tower', [x - R, x + R], [0, plan.towers + 1.05], [inner, inner + 2 * R])
    // a squared pier behind each round face, so the passage has straight stone jambs down to the ground
    kit.sweep(STONE, [[back, 0], [front, 0], [front, spring + 0.4], [back, spring + 0.4]], s < 0 ? -a - 0.7 : a, s < 0 ? -a : a + 0.7, 1.4)
    kit.block(CUT, s * (a + 0.3), -0.05, (back + front) / 2, 0.72, 0.85, front - back + 0.24, 0.07)
    kit.block(CUT, s * (a + 0.28), spring - 0.3, (back + front) / 2, 0.72, 0.32, front - back + 0.2, 0.06)
  }

  // The stone over the passage, cut by the arch.
  const half = a + 0.9
  const curve: V2[] = Array.from({ length: 25 }, (_, i) => {
    const t = (Math.PI * i) / 24
    return [Math.cos(t) * a, spring + Math.sin(t) * (crown - spring)] as const
  })
  const body: V2[] = [[a, spring - 0.05], [half, spring - 0.05], [half, deck - 1.1], [half, deck - 0.5], [-half, deck - 0.5], [-half, deck - 1.1], [-half, spring - 0.05], [-a, spring - 0.05], ...curve.slice(1, -1).reverse()]
  kit.slab(STONE, body, back, front, 0.05)

  // Two orders of cut stones round the arch outside, one inside, and the keystones.
  const ringOf = (z0: number, z1: number, n: number, near: number, far: number): void => {
    const on = (t: number, g: number): V2 => [Math.cos(t) * (a + g), spring + Math.sin(t) * (crown - spring + g)]
    for (let i = 0; i < n; i++) {
      if (i === (n - 1) / 2) continue
      const t0 = (Math.PI * i) / n
      const t1 = (Math.PI * (i + 1)) / n
      const tm = (t0 + t1) / 2
      const proud = i % 2 ? 0.05 : 0
      kit.slab({ slot: 'dressed', color: grey(rnd, 0.8, 1) }, [on(t0, near), on(t0, far + proud), on(tm, far + proud), on(t1, far + proud), on(t1, near), on(tm, near)], z0, z1 + proud, 0.035)
    }
  }
  ringOf(front - 0.1, front + 0.2, 23, -0.06, 0.62)
  if (!kit.lite) ringOf(front - 0.05, front + 0.34, 31, 0.6, 0.86)
  kit.at(0, 0, 0, Math.PI, () => ringOf(-back - 0.05, -back + 0.14, 23, -0.06, 0.55))
  const key = (z: number, big: number): void => {
    const y = crown
    kit.slab(CUT, [[-0.52 * big, y - 0.34], [0.52 * big, y - 0.34], [0.86 * big, y + 1.62 * big], [-0.86 * big, y + 1.62 * big]], z - 0.12, z + 0.5 * big, 0.08)
    kit.slab(CUT, [[-0.99 * big, y + 1.6 * big], [0.99 * big, y + 1.6 * big], [0.93 * big, y + 1.84 * big], [-0.93 * big, y + 1.84 * big]], z - 0.12, z + 0.62 * big, 0.05)
    // the sign is cut into a sunk panel, and lit from within
    kit.at(0, y + 0.72 * big, z + 0.5 * big, 0, () => {
      kit.slab({ slot: 'dressed', color: 0x55504a }, [[-0.45 * big, -0.7 * big], [0.45 * big, -0.7 * big], [0.6 * big, 0.68 * big], [-0.6 * big, 0.68 * big]], -0.02, 0.015, 0.005, [], false)
      emblem(kit, faction, { slot: 'glow' }, 0.42 * big, 0.06)
    })
  }
  key(front + 0.02, 1)
  kit.at(0, 0, 0, Math.PI, () => key(-back + 0.02, 0.8))

  // Fighting deck over the arch: jettied out on corbels on both faces.
  const z0 = back - 0.35
  const z1 = front + 0.5
  kit.sweep(STONE, [[back, deck - 1.15], [front, deck - 1.15], [z1, deck - 0.55], [z1, deck + 1.05], [z1 - 0.5, deck + 1.05], [z1 - 0.5, deck], [z0 + 0.4, deck], [z0 + 0.4, deck + 1.05], [z0, deck + 1.05], [z0, deck - 0.5]], -half, half, 1.4)
  for (const [z, w] of [[z1 - 0.25, 0.64], [z0 + 0.2, 0.54]]) kit.block(CAP, 0, deck + 1.03, z, half * 2, 0.11, w, 0.03)
  const nc = Math.round((half * 2) / 0.9)
  for (let i = 0; i < nc; i++) {
    const x = -half + ((i + 0.5) * half * 2) / nc
    kit.piece('corbel', x, deck - 0.52, front - 0.02, 0, [1, 1, 1.4], grey(rnd, 0.82, 1))
    kit.piece('corbel', x, deck - 0.5, back + 0.02, Math.PI, [1, 1, 1], grey(rnd, 0.82, 1))
  }
  const nm = Math.round((a * 2) / 1.95)
  for (let i = 0; i < nm; i++) {
    const x = -a + ((i + 0.5) * a * 2) / nm
    merlon(site, x, deck + 1.13, z1 - MERLON.depth / 2, 0, (a * 2) / nm / 1.95, i % 2 === 0)
    merlon(site, x, deck + 1.13, z0 + 0.2, Math.PI, (a * 2) / nm / 1.95, false)
  }
  // loops either side of the keystone, and the faction's sign cast large on the inner face
  for (const s of [-1, 1]) {
    for (const x of [0.42, 0.74]) kit.at(s * a * x, crown + 0.95, front + 0.005, 0, () => arrowLoop(kit, x < 0.5))
    kit.at(s * a * 0.5, crown + 1.1, back - 0.005, Math.PI, () => arrowLoop(kit, true))
  }
  // twin signal fires, high enough to be seen from the yard and from the road
  for (const s of [-1, 1]) {
    kit.at(s * a * 0.6, deck, (z0 + z1) / 2, 0, () => {
      kit.drum(STONE, [[0.95, 0], [0.9, 0.2], [0.78, 0.35], [0.74, 1.2]], 8)
      kit.drum(CAP, [[0.74, 1.15], [0.94, 1.2], [0.94, 1.36], [0, 1.36]], 8)
      kit.at(0, 1.36, 0, 0, () => brazier(kit, 1.15))
    })
  }

  // The sill, and wheel stones against carts.
  kit.block(CUT, 0, -0.35, (back + front) / 2, a * 2, 0.39, front - back + 0.5, 0.05)
  for (const s of [-1, 1]) kit.at(s * (a - 0.1), 0, front + 0.35, 0, () => kit.drum(CAP, [[0.34, 0], [0.32, 0.75], [0.2, 0.95], [0, 1]], 10))

  // ---------- what moves ----------
  const leafW = a + 0.12
  const leafH = crown + 0.22
  const hang = (side: number): Moving => {
    const own = new Kit(kit.lite)
    drawLeaf(own, site, side, leafW, leafH)
    const pivot = new THREE.Group()
    pivot.name = side < 0 ? 'war-gate-leaf-left' : 'war-gate-leaf-right'
    pivot.position.set(side * leafW, 0, back - 0.2)
    return { kit: own, pivot }
  }
  const grilleKit = new Kit(kit.lite)
  drawGrille(grilleKit, a, plan.grille)
  const pivot = new THREE.Group()
  pivot.name = 'war-gate-portcullis'
  pivot.position.set(0, plan.raised, front - 0.75)

  solidBox(site, 'arch', 'arch', [-a, a], [spring, deck + 1.05], [back, front])
  // open, each leaf stands square to the wall, inside the yard
  const swung = (s: number): FortressCollider =>
    solidBox(site, s < 0 ? 'leaf-left' : 'leaf-right', 'door', s < 0 ? [-leafW - 0.12, -leafW + 0.12] : [leafW - 0.12, leafW + 0.12], [0, leafH], [back - 0.2 - leafW, back - 0.2], false)
  site.walkways.push({ id: 'gate-walk', kind: 'deck', from: { x: -half, y: deck, z: (z0 + z1) / 2 }, to: { x: half, y: deck, z: (z0 + z1) / 2 }, width: z1 - z0 - 0.9 })
  return {
    plan,
    leaves: [hang(-1), hang(1)],
    portcullis: { kit: grilleKit, pivot },
    shut: solidBox(site, 'doors', 'door', [-a, a], [0, leafH], [back - 0.32, back - 0.08]),
    open: [swung(-1), swung(1)],
    dropped: solidBox(site, 'portcullis', 'portcullis', [-a, a], [plan.raised, plan.raised + plan.grille], [front - 0.87, front - 0.63], false),
  }
}

/** One leaf, hinge at the origin, reaching towards the middle: planks in a frame, strapped and studded with iron. */
function drawLeaf(kit: Kit, site: Site, side: number, w: number, h: number): void {
  const { rnd, faction } = site
  const X = (v: number): number => -side * v
  const n = Math.round(w / 0.36)
  for (let i = 0; i < n; i++) {
    const c = grey(rnd, 0.74, 1)
    kit.block(WOOD('y', c), X(((i + 0.5) * w) / n), 0.06, 0, w / n - 0.012, h - 0.08, 0.13 + rnd() * 0.02, 0.018)
  }
  // a dark skin between the planks, so no daylight shows through the joints
  kit.block({ slot: 'timber', grain: 'y', color: 0x2a2420 }, X(w / 2), 0.08, 0, w - 0.04, h - 0.14, 0.04, 0)
  // yard side: stiles, rails and a brace; its lower end is at the hinge, where the load goes
  for (const y of [0.25, h * 0.48, h - 0.55]) kit.block(WOOD('x', 0xd8cfc6), X(w / 2), y, -0.13, w - 0.06, 0.34, 0.14, 0.03)
  for (const x of [0.2, w - 0.2]) kit.block(WOOD('y', 0xd0c6bc), X(x), 0.08, -0.12, 0.32, h - 0.14, 0.13, 0.03)
  for (const y of [0.6, h * 0.48 + 0.36]) kit.bar(WOOD('y', 0xd8cfc6), [[X(0.4), y, -0.12], [X(w - 0.42), y + h * 0.42 - 0.3, -0.12]], 0.13, 4)
  // iron: long strap hinges tapering to a spear point, on both faces, over rows of studs
  for (const y of [h * 0.1, h * 0.36, h * 0.63, h * 0.88]) {
    const long = w * 0.94
    for (const f of [1, -1]) {
      const z = f > 0 ? 0.07 : -0.215
      kit.at(0, y, z, 0, () => {
        const strap: V2[] = [[0, -0.15], [long * 0.8, -0.085], [long * 0.83, -0.17], [long, 0], [long * 0.83, 0.17], [long * 0.8, 0.085], [0, 0.15]]
        kit.slab(IRON, strap.map(([x, v]) => [X(x), v] as const), f > 0 ? 0 : -0.035, f > 0 ? 0.04 : 0, 0.012)
      })
    }
    for (let k = 0; k < 9; k++) kit.piece('stud', X(((k + 0.5) / 9) * long * 0.82), y, 0.108, 0, [1.25, 1.25, 1.25], 0xffffff, Math.PI / 2)
    kit.drum(IRON, [[0, y - 0.24], [0.12, y - 0.24], [0.12, y + 0.24], [0, y + 0.24]], 8)
  }
  for (const y of [h * 0.23, h * 0.5, h * 0.76]) for (let k = 0; k < n; k++) kit.piece('stud', X(((k + 0.5) * w) / n), y, 0.075, 0, [1.6, 1.6, 1.6], 0xffffff, Math.PI / 2)
  // kick plate and meeting edge
  kit.block(IRON, X(w / 2), 0.04, 0.075, w - 0.08, 0.32, 0.03, 0.01)
  kit.block(IRON, X(w - 0.05), 0.04, 0.05, 0.12, h - 0.06, 0.1, 0.015)
  // a sign of iron on the outer face, a ring to haul on within
  kit.at(X(w * 0.52), h * 0.5, 0.075, 0, () => {
    kit.slab(IRON, Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8) * 0.72, Math.sin((i * Math.PI) / 8) * 0.72] as const), -0.01, 0.05, 0.02, [], false)
    kit.at(0, 0, 0.05, 0, () => emblem(kit, faction, { slot: 'cap' }, 0.5, 0.05))
  })
  const ringX = X(w - 0.45)
  kit.bar(IRON, Array.from({ length: 13 }, (_, i) => [ringX + Math.sin((i * Math.PI) / 6) * 0.2, 1.3 - Math.cos((i * Math.PI) / 6) * 0.2, -0.27] as const), 0.028, 5)
}

/** The portcullis, its lowest points at y = 0. */
function drawGrille(kit: Kit, a: number, h: number): void {
  const n = Math.round((a * 2) / 0.62)
  for (let i = 0; i <= n; i++) {
    const x = -a + 0.12 + ((a * 2 - 0.24) * i) / n
    kit.block(IRON, x, 0.32, 0, 0.11, h - 0.32, 0.1, 0.02)
    kit.bar(IRON, [[x, 0.36, 0], [x, 0.26, 0], [x, 0, 0]], [0.06, 0.09, 0.006], 4)
  }
  const rows = Math.max(2, Math.round((h - 0.6) / 0.75))
  for (let i = 0; i < rows; i++) {
    const y = 0.55 + ((h - 0.9) * i) / (rows - 1)
    kit.block(IRON, 0, y, 0.045, a * 2 - 0.06, 0.11, 0.07, 0.02)
    for (let k = 0; k <= n; k++) kit.piece('stud', -a + 0.12 + ((a * 2 - 0.24) * k) / n, y + 0.055, 0.08, 0, [0.9, 0.9, 0.9], 0xffffff, Math.PI / 2)
  }
}

export function checkGate(spec: GateSpec, faction: FactionId): void {
  if (!(spec.opening >= 4) || !Number.isFinite(spec.opening)) throw new RangeError(`${faction} gate: gateWidth must be at least 4 m, not ${spec.opening}`)
  if (!(spec.height >= 5) || !Number.isFinite(spec.height)) throw new RangeError(`${faction} gate: height must be at least 5 m, not ${spec.height}`)
  if (!(spec.thickness >= 2) || !Number.isFinite(spec.thickness)) throw new RangeError(`${faction} gate: thickness must be at least 2 m, not ${spec.thickness}`)
}

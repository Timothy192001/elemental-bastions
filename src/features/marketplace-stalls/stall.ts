// The Daily Stall: its frame, roof and side goods in each faction's own way, and today's wares turning on their stands. No
// light source is added; everything still is three meshes (wood and stone, cloth, what glows).
import * as THREE from 'three'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { Pieces, grain } from './shapes.ts'
import { wareShape } from './wares.ts'
import type { OfferView } from './trade.ts'

/** The counter's top, and where the wares stand on it (m). */
export const COUNTER = { top: 1.02, z: 0.72, wide: 4.1, step: 0.64 } as const
export const DECK = 0.12
/** Where the front posts end: garlands are tied here. */
export const TIP = { x: 2.12, y: 2.86, z: 1.02 } as const

interface Style {
  wood: number
  dark: number
  cream: number
  /** the roof's height over the posts at `s` -1..1 along it and `t` 0..1 from back to front */
  roof(s: number, t: number): number
  /** the cloth's edge, how far it hangs at `k` 0..1 along one stripe */
  hem(k: number): number
}
const peak = (t: number): number => 1 - Math.abs(2 * t - 1)
const STYLES: Readonly<Record<FactionId, Style>> = {
  stone: { wood: 0x6e5236, dark: 0x44342a, cream: 0xd9ccae, roof: (_s, t) => 0.72 * peak(t), hem: () => 0.24 },
  tide: { wood: 0x7d8a8c, dark: 0x3d5560, cream: 0xe6eef0, roof: (s, t) => 0.62 * Math.sin(Math.PI * t) * (1 - 0.18 * s * s), hem: (k) => 0.14 + 0.16 * Math.sin(Math.PI * k) },
  flame: { wood: 0x5b2f22, dark: 0x2c2224, cream: 0xe8c890, roof: (s, t) => 0.95 * peak(t) ** 1.7 + 0.26 * s ** 4, hem: (k) => 0.12 + 0.2 * (1 - Math.abs(2 * k - 1)) },
  gale: { wood: 0xa98a62, dark: 0x6d5a44, cream: 0xf2ead8, roof: (s, t) => 1.05 * peak(t) * (1 - 0.62 * Math.abs(s) ** 1.4), hem: (k) => 0.12 + 0.18 * k },
}

const EAVE = { x: 2.42, back: -1.55, front: 1.5 } as const
const STRIPES = 9

/** The awning: stripes of two colours, and a hem along both eaves. */
function awning(st: Style, dye: number): THREE.BufferGeometry {
  const c = new Pieces(5, 0.06)
  const at = (s: number, t: number): [number, number, number] => [s * EAVE.x, TIP.y - 0.02 + st.roof(s, t), EAVE.back + (EAVE.front - EAVE.back) * t]
  for (let i = 0; i < STRIPES; i++) {
    const strip: number[] = []
    const quad = (a: number[], b: number[], d: number[], e: number[]): void => void strip.push(...a, ...b, ...d, ...b, ...e, ...d)
    const [s0, s1] = [(i / STRIPES) * 2 - 1, ((i + 1) / STRIPES) * 2 - 1]
    const rows = 12
    for (let r = 0; r < rows; r++) quad(at(s0, r / rows), at(s0, (r + 1) / rows), at(s1, r / rows), at(s1, (r + 1) / rows))
    for (const t of [0, 1]) for (let k = 0; k < 6; k++) {
      const [u, v] = [k / 6, (k + 1) / 6]
      const a = at(s0 + (s1 - s0) * u, t)
      const b = at(s0 + (s1 - s0) * v, t)
      quad(a, [a[0], a[1] - st.hem(u), a[2]], b, [b[0], b[1] - st.hem(v), b[2]])
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3))
    c.add(g, i % 2 ? st.cream : dye)
  }
  return c.finish()
}

function frame(st: Style, f: FactionId, dye: number, glow: number): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const { materials: m } = FACTION_TOKENS[f]
  const metal = new THREE.Color(m.metal.albedo).lerp(new THREE.Color(0xd9a83c), 0.55).getHex()
  const s = new Pieces(f.length * 31 + f.charCodeAt(0))
  const g = new Pieces(2, 0)
  // the platform, plank by plank on a stone sill, and a carpet before it
  s.box(4.7, 0.1, 2.5, m.primaryStone.albedo, 0, 0.05, -0.15)
  for (let i = 0; i < 9; i++) s.box(0.49, 0.04, 2.36, st.wood, -2.04 + i * 0.51, 0.1, -0.15)
  s.box(3, 0.03, 1.5, st.dark, 0, 0.055, 1.98).box(2.8, 0.035, 1.3, dye, 0, 0.056, 1.98).box(2.3, 0.04, 0.8, st.cream, 0, 0.057, 1.98).box(2.16, 0.045, 0.66, dye, 0, 0.058, 1.98)
  // posts, their feet and caps, and the beams the awning rests on
  for (const x of [-TIP.x, TIP.x]) {
    for (const z of [-1.2, TIP.z]) {
      const round = f === 'tide' || f === 'gale'
      if (round) s.lathe([[0.08, 0], [0.065, 1.4], [0.075, TIP.y]], 10, st.dark, { at: [x, 0, z] })
      else s.box(0.14, TIP.y, 0.14, st.dark, x, TIP.y / 2, z)
      s.lathe([[0.17, 0], [0.17, 0.2], [0.12, 0.28]], f === 'stone' ? 4 : 10, m.primaryStone.albedo, { at: [x, 0.02, z], turn: [0, Math.PI / 4, 0] })
      s.lathe([[0.1, 0], [0.12, 0.03], [0.1, 0.06]], 10, metal, { at: [x, 1.75, z] })
    }
    s.box(0.1, 0.12, 2.5, st.wood, x, TIP.y - 0.1, -0.09)
    s.box(0.08, 0.08, 0.9, st.wood, x, TIP.y - 0.42, 0.66, [-0.78, 0, 0])
  }
  for (const z of [-1.2, TIP.z]) s.box(4.5, 0.12, 0.1, st.wood, 0, TIP.y - 0.1, z)
  // the counter: boards in front, a thick top, a cloth over its middle with the faction's colour, and a stand for each ware
  s.box(COUNTER.wide - 0.1, 0.8, 0.5, st.dark, 0, 0.5, COUNTER.z)
  for (let i = 0; i < 12; i++) s.box(0.32, 0.8, 0.04, st.wood, -1.85 + i * 0.336, 0.52, COUNTER.z + 0.27)
  for (const y of [0.24, 0.84]) s.box(COUNTER.wide - 0.06, 0.07, 0.05, metal, 0, y, COUNTER.z + 0.3)
  s.box(COUNTER.wide, 0.08, 0.72, st.wood, 0, COUNTER.top - 0.04, COUNTER.z)
  s.box(1.3, 0.01, 0.74, dye, 0, COUNTER.top + 0.004, COUNTER.z).box(1.3, 0.46, 0.012, dye, 0, COUNTER.top - 0.23, COUNTER.z + 0.37)
  s.box(1.3, 0.05, 0.016, metal, 0, COUNTER.top - 0.44, COUNTER.z + 0.37)
  for (let i = 0; i < 6; i++) s.lathe([[0, 0], [0.24, 0], [0.24, 0.03], [0.19, 0.045], [0.19, 0.07], [0, 0.07]], 16, i % 2 ? st.wood : metal, { at: [wareX(i), COUNTER.top, COUNTER.z] })
  // shelves behind the merchant: jars, rolls of cloth, boxes
  for (const [k, y] of [0.72, 1.36, 2].entries()) {
    s.box(3.9, 0.05, 0.34, st.wood, 0, y, -1.16)
    for (let i = 0; i < 9; i++) {
      const x = -1.75 + i * 0.44
      const kind = (i * 2 + k) % 3
      if (kind === 0) s.lathe([[0, 0], [0.09, 0], [0.13, 0.12], [0.1, 0.24], [0.06, 0.28], [0.08, 0.32], [0, 0.32]], 12, [0x9a5a3a, 0x5f7f86, 0xb08a4a][(i + k) % 3], { at: [x, y + 0.025, -1.16] })
      else if (kind === 1) for (const [dx, dy] of [[-0.09, 0.08], [0.09, 0.08], [0, 0.23]] as const) s.add(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 10).rotateX(Math.PI / 2), [dye, st.cream, 0x4f6f8a][(i + (dy > 0.1 ? 2 : dx > 0 ? 1 : 0)) % 3], { at: [x + dx, y + dy, -1.14], smooth: true })
      else s.box(0.32, 0.24, 0.26, st.dark, x, y + 0.145, -1.16).box(0.34, 0.03, 0.28, metal, x, y + 0.2, -1.16)
    }
  }
  s.box(4.2, 2.1, 0.05, st.dark, 0, 1.2, -1.36)
  // what does not fit under the roof
  for (const [x, z, y, size] of [[-2.5, -0.5, 0, 0.5], [-2.52, -1, 0, 0.44], [-2.5, -0.58, 0.5, 0.36]] as const) {
    s.box(size, size, size, st.wood, x, y + size / 2, z, [0, z, 0])
    for (const d of [-0.42, 0.42]) s.box(size * 1.04, size * 0.12, size * 1.04, st.dark, x, y + size / 2 + d * size, z, [0, z, 0])
  }
  for (const [x, z, top] of [[2.5, -0.95, 0xb5432f], [2.52, -0.35, 0xc98a2e]] as const) {
    s.lathe([[0.2, 0], [0.26, 0.3], [0.2, 0.62], [0.17, 0.62], [0.17, 0.56], [0, 0.56]], 12, st.wood, { at: [x, 0, z] })
    for (const y of [0.12, 0.48]) s.lathe([[0.235, 0], [0.25, 0.025], [0.24, 0.05]], 12, 0x4a4e55, { at: [x, y, z] })
    for (let i = 0; i < 9; i++) s.add(new THREE.IcosahedronGeometry(0.075, 1), top, { at: [x + Math.sin(i * 2.4) * 0.042 * Math.sqrt(i), 0.6 + (i < 4 ? 0.05 : 0), z + Math.cos(i * 2.4) * 0.042 * Math.sqrt(i)], smooth: true })
  }
  // the pole its sign turns on
  s.lathe([[0.04, 0], [0.03, 1.5]], 8, st.dark, { at: [0, TIP.y - 0.1, -0.05] })
  // two lamps on the counter
  for (const x of [-1.97, 1.97]) {
    s.lathe([[0, 0], [0.08, 0], [0.08, 0.03], [0, 0.03]], 8, metal, { at: [x, COUNTER.top, COUNTER.z] })
    g.lathe([[0.055, 0.03], [0.07, 0.1], [0.055, 0.2]], 8, glow, { at: [x, COUNTER.top, COUNTER.z] })
    s.lathe([[0.09, 0], [0.02, 0.09], [0, 0.1]], 8, metal, { at: [x, COUNTER.top + 0.2, COUNTER.z] })
  }
  return { solid: s.finish(), glow: g.finish() }
}

export const wareX = (i: number): number => (i - 2.5) * COUNTER.step
export const SIGN_Y = TIP.y + 1.55

/** A coin as big as a shield: what is paid here. */
function sign(dye: number): THREE.BufferGeometry {
  const s = new Pieces(9, 0.04)
  const gold = 0xe0ac3e
  s.add(new THREE.CylinderGeometry(0.4, 0.4, 0.07, 28).rotateX(Math.PI / 2), gold, { smooth: true })
  s.add(new THREE.TorusGeometry(0.4, 0.05, 8, 28), 0xc48f2c, { smooth: true })
  for (const z of [-1, 1]) for (let i = 0; i < 4; i++) {
    s.add(new THREE.CircleGeometry(0.105, 3), dye, { at: [Math.sin((i * Math.PI) / 2) * 0.17, Math.cos((i * Math.PI) / 2) * 0.17, z * 0.037], turn: [z < 0 ? Math.PI : 0, 0, 0] })
  }
  return s.finish()
}

interface Stand {
  root: THREE.Group
  id: string
}

export interface Mats {
  solid: THREE.MeshStandardMaterial
  cloth: THREE.MeshStandardMaterial
  glow: THREE.MeshBasicMaterial
  dispose(): void
}

export function materials(): Mats {
  const map = grain()
  const solid = new THREE.MeshStandardMaterial({ name: 'stall-solid', vertexColors: true, map, roughness: 0.78, metalness: 0.08, bumpMap: map, bumpScale: 0.8 })
  const cloth = new THREE.MeshStandardMaterial({ name: 'stall-cloth', vertexColors: true, map, roughness: 0.92, side: THREE.DoubleSide })
  const glow = new THREE.MeshBasicMaterial({ name: 'stall-glow', vertexColors: true })
  return {
    solid, cloth, glow,
    dispose() {
      for (const m of [solid, cloth, glow]) m.dispose()
      map.dispose()
    },
  }
}

export const dyeOf = (f: FactionId): number => new THREE.Color(FACTION_TOKENS[f].details.banner).getHex()

export class StallModel {
  readonly group = new THREE.Group()
  private readonly mats: Mats
  private readonly turning: THREE.Mesh
  private readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly fixed: THREE.BufferGeometry[]
  private stands: Stand[] = []
  private readonly calm: boolean
  private picked = -1
  private time = 0

  constructor(faction: FactionId, mats: Mats, calm: boolean) {
    this.mats = mats
    this.calm = calm
    const st = STYLES[faction]
    const dye = dyeOf(faction)
    const body = frame(st, faction, dye, 0xffc060)
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true): THREE.Mesh => {
      const o = new THREE.Mesh(g, m)
      o.castShadow = o.receiveShadow = shadow
      this.group.add(o)
      return o
    }
    mesh(body.solid, mats.solid)
    mesh(awning(st, dye), mats.cloth)
    mesh(body.glow, mats.glow, false)
    this.turning = mesh(sign(dye), mats.solid)
    this.turning.position.set(0, SIGN_Y, -0.05)
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.29, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ name: 'stall-ring', color: 0xffe2a0, transparent: true, opacity: 0.9, depthWrite: false }))
    this.ring.position.set(0, COUNTER.top + 0.076, COUNTER.z)
    this.ring.visible = false
    this.group.add(this.ring)
    this.fixed = this.group.children.map((o) => (o as THREE.Mesh).geometry)
  }

  /** Put today's wares out; what is sold out leaves its stand empty. */
  stock(offers: readonly OfferView[]): void {
    if (this.stands.length !== offers.length || offers.some((o, i) => o.ware.id !== this.stands[i].id)) {
      this.clear()
      this.stands = offers.map(({ ware }, i) => {
        const root = new THREE.Group()
        const { solid, glow } = wareShape(ware.icon, ware.swatch)
        root.add(new THREE.Mesh(solid, this.mats.solid))
        if (glow) root.add(new THREE.Mesh(glow, this.mats.glow))
        root.position.set(wareX(i), COUNTER.top + 0.07, COUNTER.z)
        root.rotation.y = 0.3 - i * 0.12
        this.group.add(root)
        return { root, id: ware.id }
      })
    }
    offers.forEach((o, i) => { this.stands[i].root.visible = o.state !== 'sold' })
  }

  /** The ware looked at in the sheet; null for none. */
  pick(id: string | null): void {
    this.picked = this.stands.findIndex((s) => s.id === id)
    this.ring.visible = this.picked >= 0
    if (this.picked >= 0) this.ring.position.x = wareX(this.picked)
  }

  update(dt: number): void {
    if (!this.calm) {
      this.time += dt
      this.turning.rotation.y = this.time * 0.8
    }
    for (let i = 0; i < this.stands.length; i++) {
      const { root } = this.stands[i]
      const on = i === this.picked
      if (!this.calm) root.rotation.y += dt * (on ? 1.5 : 0.35)
      const k = Math.min(1, dt * 9)
      root.scale.setScalar(root.scale.x + ((on ? 1.28 : 1) - root.scale.x) * k)
      root.position.y += (COUNTER.top + (on ? 0.12 : 0.07) - root.position.y) * k
    }
  }

  private clear(): void {
    for (const s of this.stands) {
      s.root.removeFromParent()
      for (const o of s.root.children) (o as THREE.Mesh).geometry.dispose()
    }
    this.stands = []
    this.pick(null)
  }

  dispose(): void {
    this.clear()
    this.group.removeFromParent()
    for (const g of this.fixed) g.dispose()
    this.ring.material.dispose()
  }
}

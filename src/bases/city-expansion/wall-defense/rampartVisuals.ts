// The walls as they are seen: built from the same plan that is walked on. Stone in one mesh, timber in one, iron in one,
// cloth in one, and the two leaves of the War Gate.
import * as THREE from 'three'
import { FACTION_COLORS, makeRng, type FactionId } from '../../core/index.ts'
import { WIND } from '../../../game/wind.ts'
import { Heap, type Rgb, block, grow, paint, rgb } from './masonry.ts'
import { type Area, RAMPART, type RampartPlan, SIDE_YAW, type WallSide, onSide } from './rampartWalkway.ts'

const TILE = 2.6

export interface WallLook {
  stone: number
  cap: number
  timber: number
  iron: number
}

/** The stone each city builds in: lighter than the finished wall, for the texture darkens it. */
export const WALL_LOOKS: Readonly<Record<FactionId, WallLook>> = {
  stone: { stone: 0xc9c4b2, cap: 0x9aa08e, timber: 0x6b4c30, iron: 0x3b3d3f },
  tide: { stone: 0xe6f0f5, cap: 0xb4d3e4, timber: 0x6d6255, iron: 0x44525e },
  flame: { stone: 0x7d7070, cap: 0x5a4646, timber: 0x40291f, iron: 0x2f2b2b },
  gale: { stone: 0xf2ecdd, cap: 0xc9d3da, timber: 0x8a6c49, iron: 0x59626b },
}

export interface RampartVisualOptions {
  seed?: number
  /** false on weak phones: plain edges instead of cut ones */
  fine?: boolean
}

export class RampartVisuals {
  readonly group = new THREE.Group()
  private readonly leaves: THREE.Object3D[] = []
  private readonly own: { dispose(): void }[] = []
  private readonly time = { value: 0 }

  constructor(plan: RampartPlan, faction: FactionId, o: RampartVisualOptions = {}) {
    this.group.name = 'wall-defense-ramparts'
    const look = WALL_LOOKS[faction]
    const tones = FACTION_COLORS[faction]
    const rnd = makeRng((o.seed ?? 1) * 97 + 5)
    const cut = o.fine === false ? 0 : 0.05
    const stone = new Heap()
    const timber = new Heap()
    const iron = new Heap()
    const cloth = new Heap()
    const H = plan.height
    const R = RAMPART

    const base = rgb(look.stone)
    const cap = rgb(look.cap)
    /** dark at the foot, damp under the corbels, each block a little its own */
    const wall = (k = 1): ((x: number, y: number, z: number, ny: number) => Rgb) => {
      const v = k * (0.94 + rnd() * 0.12)
      return (_x, y, _z, ny) => {
        const s = v * (ny > 0.7 ? 1 : 0.72 + 0.28 * Math.min(1, Math.max(0, y) / 2.4))
        return [base[0] * s, base[1] * s, base[2] * s]
      }
    }
    const capped = (): Rgb => {
      const v = 0.92 + rnd() * 0.16
      return [cap[0] * v, cap[1] * v, cap[2] * v]
    }
    const wood = (k = 1): Rgb => rgb(look.timber, k * (0.8 + rnd() * 0.4))
    const metal = rgb(look.iron)

    // ---- the wall's body, in lengths, so its long faces catch the light a little differently ----
    const lengths = (a: Area, y0: number, y1: number, k = 1): void => {
      const alongX = a.maxX - a.minX >= a.maxZ - a.minZ
      const L = alongX ? a.maxX - a.minX : a.maxZ - a.minZ
      const n = Math.max(1, Math.round(L / 6))
      for (let i = 0; i < n; i++) {
        const p = (i / n) * L
        const q = ((i + 1) / n) * L
        const b = alongX ? { ...a, minX: a.minX + p, maxX: a.minX + q } : { ...a, minZ: a.minZ + p, maxZ: a.minZ + q }
        // two halves, so the shade at the foot has corners to live in
        stone.box(b, y0, Math.min(2.4, y1), wall(k))
        if (y1 > 2.4) stone.box(b, Math.max(y0, 2.4), y1, wall(k))
      }
    }
    for (const b of plan.blocks) {
      if (b.id.startsWith('wall-')) {
        lengths(b, 0, H - 0.3)
        stone.box(grow(b, 0.22), 0, 0.9, wall(0.86), cut)
      } else if (b.id.startsWith('bastion-') && !b.id.includes('lip')) {
        stone.box(b, 0, H - 0.3, wall())
        stone.box(grow(b, 0.28), 0, 1.1, wall(0.86), cut)
        stone.box(grow(b, 0.14), H - 1.15, H - 0.85, capped, cut)
      } else if (/^stair-front.*(landing|fill)$/.test(b.id)) stone.box(b, 0, H - 0.3, wall(0.95))
      else if (/^stair-back.*fill$/.test(b.id)) stone.box(b, 0, H - 0.3, wall(0.95))
      else if (/^stair-back.*landing$/.test(b.id)) timber.box(grow(b, -0.12), 0, H - 0.3, wood(0.6))
    }
    // (a layer nothing else shares, so no two faces lie in one plane)
    for (const f of plan.floors) {
      if (f.axis) continue
      if (f.id.includes('landing') && f.id.includes('back')) {
        for (let x = f.minX; x < f.maxX - 0.01; x += 0.3) timber.box({ ...f, minX: x + 0.01, maxX: x + 0.29 }, H - 0.3, H, wood())
        continue
      }
      // big flags underfoot, laid with a joint
      const n = Math.max(1, Math.round((f.maxX - f.minX) / 1.6))
      const m = Math.max(1, Math.round((f.maxZ - f.minZ) / 1.35))
      stone.box(grow(f, -0.02), H - 0.3, H - 0.025, wall(0.6))
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const w = (f.maxX - f.minX) / n
          const d = (f.maxZ - f.minZ) / m
          const g = 0.018
          const v = 0.8 + rnd() * 0.22
          stone.box({ minX: f.minX + i * w + g, maxX: f.minX + (i + 1) * w - g, minZ: f.minZ + j * d + g, maxZ: f.minZ + (j + 1) * d - g }, H - 0.06, H, [base[0] * v, base[1] * v, base[2] * v])
        }
    }

    // ---- battlements ----
    for (const b of plan.blocks) {
      if (b.id.startsWith('parapet-') || b.id.includes('lip')) {
        stone.box(b, H, b.top - 0.1, wall(0.98))
        stone.box(grow(b, 0.05), b.top - 0.1, b.top, capped, cut)
      } else if (b.id.startsWith('rail-') || (b.id.startsWith('stair-front') && /(rail|end)$/.test(b.id))) {
        stone.box(b, H, b.y1 - 0.14, wall(0.96))
        stone.box(grow(b, 0.05), b.y1 - 0.14, b.y1, capped, cut)
      } else if (b.id.startsWith('stair-back') && /(rail|end)$/.test(b.id)) {
        const alongX = b.maxX - b.minX > b.maxZ - b.minZ
        timber.box({ ...b, ...(alongX ? { minZ: b.minZ + 0.08, maxZ: b.maxZ - 0.08 } : { minX: b.minX + 0.08, maxX: b.maxX - 0.08 }) }, H + 0.86, H + 1, wood(1.1))
        const L = alongX ? b.maxX - b.minX : b.maxZ - b.minZ
        for (let i = 0; i <= 4; i++) {
          const p = 0.08 + ((L - 0.16) * i) / 4
          const x = alongX ? b.minX + p : (b.minX + b.maxX) / 2
          const z = alongX ? (b.minZ + b.maxZ) / 2 : b.minZ + p
          timber.box(grow({ minX: x, maxX: x, minZ: z, maxZ: z }, 0.06), H, H + 0.86, wood())
        }
      }
    }
    for (const m of plan.merlons) {
      const low = plan.blocks.find((b) => b.top < H + 1.2 && b.y0 === H && m.minX >= b.minX - 0.01 && m.maxX <= b.maxX + 0.01 && m.minZ >= b.minZ - 0.01 && m.maxZ <= b.maxZ + 0.01)?.top ?? H + R.sill
      stone.box(m, low, H + R.merlon - 0.24, wall())
      stone.box(grow(m, 0.07), H + R.merlon - 0.24, H + R.merlon - 0.1, capped, cut)
      const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(m.maxX - m.minX, 0.34, m.maxZ - m.minZ).translate((m.minX + m.maxX) / 2, H + R.merlon + 0.07, (m.minZ + m.maxZ) / 2)
      stone.add(paint(g.toNonIndexed(), capped()))
    }
    // corbels: under the wall walk on the yard side, under the parapet outside
    const { inner, outer } = plan.layout.walls
    const far: Record<WallSide, [number, number, number]> = {
      front: [outer.maxX, inner.maxZ, outer.maxZ], back: [outer.maxX, -inner.minZ, -outer.minZ],
      left: [inner.maxZ - R.overhang, -inner.minX, -outer.minX], right: [inner.maxZ - R.overhang, inner.maxX, outer.maxX],
    }
    for (const side of ['front', 'back', 'left', 'right'] as const) {
      const [u, near, face] = far[side]
      for (let p = -u + 1.1; p < u - 0.5; p += 2.2) {
        const passage = side === 'front' && Math.abs(p) < plan.gate.maxX + 0.3
        if (!passage) {
          const a = onSide(side, p - 0.2, p + 0.2, near - 0.85, near)
          const b = onSide(side, p - 0.2, p + 0.2, near - 0.45, near)
          stone.box(a, H - 0.62, H - 0.3, wall(0.8))
          stone.box(b, H - 1, H - 0.62, wall(0.76))
        }
        if (!plan.bastions.some((q) => q.side === side && inside(q.area, p, side))) stone.box(onSide(side, p - 0.2, p + 0.2, face, face + 0.2), H - 0.95, H - 0.3, wall(0.85))
      }
      stone.box(onSide(side, -u, u, face, face + 0.12), H - 0.3, H - 0.02, capped)
      // arrow loops low in the outer face
      for (let p = -u + 4.4; p < u - 3; p += 6.6) {
        if (plan.bastions.some((q) => q.side === side && inside(q.area, p, side)) || (side === 'front' && Math.abs(p) < 9)) continue
        iron.box(onSide(side, p - 0.07, p + 0.07, face, face + 0.012), 3, 4.5, [0.01, 0.01, 0.012])
        stone.box(onSide(side, p - 0.32, p + 0.32, face, face + 0.1), 4.5, 4.75, capped)
        stone.box(onSide(side, p - 0.32, p + 0.32, face, face + 0.1), 2.75, 3, capped)
      }
    }

    // ---- stairs: treads on the very line the feet follow ----
    for (const st of plan.stairs) {
      const L = st.ramp.maxX - st.ramp.minX
      const n = Math.round(H / R.stair.step)
      const tread = L / n
      const rise = H / n
      const rail = R.rail
      // the balustrade stands on the yard side of the stair
      const yard = st.side === 'front' ? 'minZ' : 'maxZ'
      const walk: Area = { ...st.ramp, [yard]: st.ramp[yard] + (yard === 'minZ' ? rail : -rail) }
      const heap = st.material === 'stone' ? stone : timber
      for (let i = 0; i < n; i++) {
        const lowX = st.climb > 0 ? st.ramp.minX + i * tread : st.ramp.maxX - (i + 1) * tread
        const y = (i + 0.5) * rise
        const nose = st.climb > 0 ? { minX: lowX - 0.04, maxX: lowX + tread } : { minX: lowX, maxX: lowX + tread + 0.04 }
        if (st.material === 'stone') {
          if (y > 0.1) stone.box({ ...walk, minX: lowX, maxX: lowX + tread }, Math.max(0, y - 1), y - 0.06, wall(0.75))
          stone.box({ ...walk, ...nose }, y - 0.07, y, () => [base[0] * 0.92, base[1] * 0.92, base[2] * 0.92])
        } else {
          timber.box({ ...walk, ...nose }, y - 0.07, y, wood(1.05))
          timber.box({ ...walk, minX: lowX + tread * 0.4, maxX: lowX + tread * 0.6 }, Math.max(0, y - 0.45), y - 0.07, wood(0.5))
        }
      }
      // its side and rail, one cut shape along the climb
      const z0 = yard === 'minZ' ? st.ramp.minZ : st.ramp.maxZ - rail
      const slab = (p: [number, number][], z: number, d: number, c: Rgb): void => {
        const s = new THREE.Shape(p.map(([a, y]) => new THREE.Vector2(st.climb > 0 ? st.ramp.minX + a : st.ramp.maxX - a, y)))
        const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, z)
        heap.add(paint(g, c))
      }
      const k = H / L
      if (st.material === 'stone') {
        slab([[0, 0], [0, 0.86], [L, H + 0.86], [L, 0]], z0, rail, [base[0] * 0.9, base[1] * 0.9, base[2] * 0.9])
        slab([[-0.05, 0.84], [-0.05, 1], [L, H + 1], [L, H + 0.84]], z0 - 0.05, rail + 0.1, capped())
        const x = st.climb > 0 ? st.ramp.minX - 0.2 : st.ramp.maxX + 0.2
        const post = grow({ minX: x, maxX: x, minZ: z0 + rail / 2, maxZ: z0 + rail / 2 }, 0.27)
        stone.box(post, 0, 1.25, wall(), cut)
        stone.box(grow(post, 0.06), 1.25, 1.4, capped, cut)
      } else {
        // a boarded side under a stringer, posts and a hand rail
        for (let a = 0; a < L - 0.01; a += 0.34) slab([[a + 0.01, 0], [a + 0.01, a * k], [Math.min(L, a + 0.33), Math.min(L, a + 0.33) * k], [Math.min(L, a + 0.33), 0]], z0 + 0.1, 0.06, wood(0.75))
        slab([[0, 0], [0, 0.28], [L, H + 0.28], [L, H - 0.1], [0.17, 0]], z0 + 0.04, 0.14, wood(0.95))
        slab([[0, 0.88], [0, 1], [L, H + 1], [L, H + 0.88]], z0 + 0.06, 0.14, wood(1.1))
        for (let i = 0; i <= 10; i++) {
          const a = (L * i) / 10
          slab([[a - 0.06, a * k], [a - 0.06, a * k + 0.9], [a + 0.06, a * k + 0.9], [a + 0.06, a * k]], z0 + 0.07, 0.12, wood())
        }
      }
    }

    // ---- the War Gate: an arched passage, two turrets, two leaves ----
    const g = plan.gate
    const halfW = g.maxX
    const spring = 3.3
    const clear = R.gate.clear
    const arch = (r: number, top: number): THREE.Vector2[] => {
      const p: THREE.Vector2[] = []
      for (let i = 0; i <= 16; i++) {
        const a = Math.PI * (i / 16)
        p.push(new THREE.Vector2(Math.cos(a) * r, spring + Math.sin(a) * (top - spring)))
      }
      return p
    }
    // the masonry over the arch
    const over = new THREE.Shape([new THREE.Vector2(halfW, H - 0.3), ...arch(halfW, clear), new THREE.Vector2(-halfW, H - 0.3)])
    stone.add(paint(new THREE.ExtrudeGeometry(over, { depth: g.maxZ - g.minZ, bevelEnabled: false }).translate(0, 0, g.minZ), wall(0.95)))
    // the ring of cut stones round it, on both faces
    for (let i = 0; i < 17; i++) {
      const a = Math.PI * ((i + 0.5) / 17)
      const key = i === 8 ? 1.25 : 1
      for (const z of [g.maxZ + 0.1, g.minZ - 0.1]) {
        const s = block(0.82 * key, 0.92, 0.3, cut)
        s.rotateZ(a)
        s.translate(Math.cos(a) * (halfW + 0.25), spring + Math.sin(a) * (clear - spring + 0.25), z)
        stone.add(paint(s, i === 8 ? rgb(tones.main, 0.9) : capped()))
      }
    }
    for (const way of [-1, 1]) {
      const at = way * (halfW + 2)
      const t = { minX: at - 1.5, maxX: at + 1.5, minZ: g.maxZ, maxZ: g.maxZ + 1.7 }
      stone.box(t, 0, H + 2.6, wall())
      stone.box(grow(t, 0.25), 0, 1.1, wall(0.86), cut)
      stone.box(grow(t, 0.2), H + 2.6, H + 3, capped, cut)
      for (const [x, z] of [[-1.2, 0.3], [0, 0.3], [1.2, 0.3], [-1.2, 1.5], [1.2, 1.5], [0, 1.5]]) stone.box(grow({ minX: at + x, maxX: at + x, minZ: g.maxZ + z, maxZ: g.maxZ + z }, 0.32), H + 3, H + 3.7, wall(), cut)
    }
    const doorWood = new Heap()
    const doorIron = new Heap()
    const planks = 9
    for (let i = 0; i < planks; i++) {
      const a = (i / planks) * halfW
      const b = ((i + 1) / planks) * halfW
      const y = (x: number): number => spring + Math.sqrt(Math.max(0, 1 - (x / halfW) ** 2)) * (clear - spring) - 0.05
      // drawn from the hinge at x = 0: the passage's edge is at the hinge
      const s = new THREE.Shape([new THREE.Vector2(halfW - b + 0.01, 0.05), new THREE.Vector2(halfW - a - 0.01, 0.05), new THREE.Vector2(halfW - a - 0.01, y(a)), new THREE.Vector2(halfW - b + 0.01, y(b))])
      doorWood.add(paint(new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false }).translate(0, 0, -0.1), wood()))
    }
    for (const y of [0.8, 2.1, 3.3]) {
      doorIron.add(paint(block(halfW - 0.1, 0.26, 0.28).translate(halfW / 2, y, 0), metal))
      for (let i = 0; i < 6; i++) doorIron.add(paint(new THREE.SphereGeometry(0.07, 6, 4).toNonIndexed().translate(0.5 + i * 0.78, y, 0.15), metal))
    }

    // ---- cloth: the city's colours on the turrets and between the front bastions ----
    const strip = (x: number, y: number, z: number, w: number, l: number, yaw: number): void => {
      const p = new THREE.PlaneGeometry(w, l, 4, 14)
      const at = p.getAttribute('position')
      for (let i = 0; i < at.count; i++) {
        const down = 0.5 - at.getY(i) / l
        // a swallow's tail
        if (down > 0.99) at.setY(i, at.getY(i) + (1 - Math.abs(at.getX(i)) / (w / 2)) * w * 0.55)
      }
      const main = rgb(tones.main, 0.85)
      const trim = rgb(tones.accent, 0.8)
      const h = w / 2
      const flat = p.toNonIndexed()
      paint(flat, (px, py) => (Math.abs(px) > h * 0.9 || Math.abs(py - l * 0.18) < 0.12 ? trim : main))
      // the cloth's own y goes along in uv.y: the wind moves its foot, never its rod
      cloth.add(flat.rotateY(yaw).translate(x, y - l / 2, z))
      // the city's mark: a lozenge in a lozenge
      for (const [r, c] of [[w * 0.3, trim], [w * 0.2, main], [w * 0.1, trim]] as const) {
        const d = new THREE.CircleGeometry(r, 4).toNonIndexed().scale(0.8, 1.15, 1)
        const at = d.getAttribute('position')
        const uv = d.getAttribute('uv')
        for (let i = 0; i < at.count; i++) uv.setXY(i, 0.5, (at.getY(i) - l * 0.02) / l + 0.5)
        cloth.add(paint(d.translate(0, -l * 0.02, 0.04 + (w * 0.3 - r) * 0.08), c).rotateY(yaw).translate(x, y - l / 2, z))
      }
      iron.add(paint(new THREE.CylinderGeometry(0.05, 0.05, w + 0.3, 6).rotateZ(Math.PI / 2).rotateY(yaw).translate(x, y, z), metal))
    }
    strip(-halfW - 2, H + 2, g.maxZ + 1.95, 1.7, 5.4, 0)
    strip(halfW + 2, H + 2, g.maxZ + 1.95, 1.7, 5.4, 0)
    for (const x of [-19, 19, -33.5, 33.5]) if (Math.abs(x) < outer.maxX - 1) strip(x, H - 1.1, outer.maxZ + 0.32, 1.5, 4.2, 0)
    for (const side of ['left', 'right'] as const) {
      const a = onSide(side, 0, 0, -0.32 + (side === 'left' ? -outer.minX : outer.maxX) + 0.64, 0)
      strip(side === 'left' ? a.minX : a.maxX, H - 1.1, 0, 1.5, 4.2, SIDE_YAW[side])
    }

    const maps = wallMaps()
    const stoneMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, ...maps })
    const woodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 })
    const ironMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.8 })
    const clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide })
    clothMat.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time
      s.vertexShader = `uniform float uTime;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        float ebDown = 1.0 - uv.y;
        float ebRoll = sin(uTime * 2.3 - ebDown * 5.0 + position.x * 0.7 + position.z * 0.7) * 0.6 + sin(uTime * 1.1 + position.x) * 0.4;
        transformed.xz += normal.xz * ebDown * (0.12 + 0.16 * ebRoll) * vec2(${(0.6 + Math.abs(WIND.dirX) * 0.4).toFixed(2)}, 1.0);`)
    }
    clothMat.customProgramCacheKey = () => 'eb-wall-cloth'
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, to: THREE.Object3D = this.group): void => {
      const m = new THREE.Mesh(geo, mat)
      m.name = `wall-defense-${name}`
      m.castShadow = m.receiveShadow = true
      to.add(m)
      this.own.push(geo)
    }
    put(stone.build(TILE), stoneMat, 'stone')
    put(timber.build(), woodMat, 'timber')
    put(iron.build(), ironMat, 'iron')
    put(cloth.build(), clothMat, 'cloth')
    const dw = doorWood.build()
    const di = doorIron.build()
    for (const way of [-1, 1]) {
      const hinge = new THREE.Group()
      hinge.position.set(way * halfW, 0, (g.minZ + g.maxZ) / 2)
      // the left leaf reaches towards +x from its hinge, the right one is the same leaf turned about
      hinge.rotation.y = way < 0 ? 0 : Math.PI
      put(dw, woodMat, 'gate', hinge)
      put(di, ironMat, 'gate-iron', hinge)
      this.leaves.push(hinge)
      this.group.add(hinge)
    }
    this.own.push(stoneMat, woodMat, ironMat, clothMat)
    for (const t of Object.values(maps)) if (t instanceof THREE.Texture) this.own.push(t)
  }

  /** `gate`: 0 shut .. 1 open. The leaves swing into the yard. */
  update(time: number, gate: number): void {
    this.time.value = time
    const a = gate * gate * (3 - 2 * gate) * (Math.PI / 2)
    this.leaves[0].rotation.y = a
    this.leaves[1].rotation.y = Math.PI - a
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.own) o.dispose()
  }
}

const inside = (a: Area, u: number, side: WallSide): boolean => {
  const p = onSide(side, u, u, 0, 0)
  return side === 'front' || side === 'back' ? p.minX > a.minX - 0.3 && p.minX < a.maxX + 0.3 : p.minZ > a.minZ - 0.3 && p.minZ < a.maxZ + 0.3
}

/** The game's own scanned masonry; none in a node test. */
function wallMaps(): { map?: THREE.Texture; normalMap?: THREE.Texture } {
  if (typeof document === 'undefined') return {}
  const loader = new THREE.TextureLoader()
  const map = loader.load('./textures/japanese_stone_wall_col.jpg')
  const normalMap = loader.load('./textures/japanese_stone_wall_nor.jpg')
  for (const t of [map, normalMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 4
  }
  map.colorSpace = THREE.SRGBColorSpace
  return { map, normalMap }
}

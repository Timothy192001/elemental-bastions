// The Hero Quarters' masonry, timber and roof for one faction at one city level: the hall with its open front, the yard's
// floor and fence, the gate. Joined into one mesh a surface. The roof is apart, so that it can be taken away while the
// hero is inside.
import * as THREE from 'three'
import { BASE_THEMES } from '../../layout/index.ts'
import { FACTION_COLORS, makeRng, type FactionId } from '../../core/index.ts'
import { Kit, block, placed, pole, turned, type AddOptions, type SolidSurface } from './pieces.ts'
import { BED, FENCE_HEIGHT, GATE_HEIGHT, PLOT, gateSign } from './plan.ts'
import type { CityLevel } from './rules.ts'
import type { PaintedId, Surfaces } from './surfaces.ts'

type Tint = readonly [number, number, number]
const tintOf = (hex: number, k = 1): Tint => {
  const c = new THREE.Color(hex)
  return [c.r * k, c.g * k, c.b * k]
}

/** A plant dye: the faction's colour, greyed and dark. */
const muted = (hex: number, k: number): Tint => {
  const [r, g, b] = tintOf(hex)
  const l = r * 0.3 + g * 0.6 + b * 0.1
  return [(r * 0.6 + l * 0.4) * k + 0.012, (g * 0.6 + l * 0.4) * k + 0.008, (b * 0.6 + l * 0.4) * k + 0.004]
}

export interface QuartersSet {
  group: THREE.Group
  /** 0: the roof is on; 1: it is taken away. */
  setOpen: (k: number) => void
  triangles: number
  dispose: () => void
}

export function buildQuarters(faction: FactionId, level: CityLevel, seed: number, surfaces: Surfaces): QuartersSet {
  const kit = new Kit()
  const top = new Kit()
  const rng = makeRng(seed * 13 + 5)
  yard(kit, faction, level, rng)
  hall(kit, faction, level)
  furniture(kit, faction)
  roof(top, faction, level)

  const group = new THREE.Group()
  group.name = `hero-quarters-${faction}-${level}`
  const open = { value: 0 }
  const own: THREE.Material[] = []
  const roofs: THREE.Mesh[] = []
  let triangles = 0
  const put = (id: SolidSurface, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    const m = new THREE.Mesh(geometry, material)
    m.name = `quarters-${id}`
    m.castShadow = id !== 'floor' && id !== 'earth' && id !== 'glow'
    m.receiveShadow = id !== 'glow'
    geometry.computeBoundingSphere()
    triangles += geometry.getAttribute('position').count / 3
    group.add(m)
    return m
  }
  for (const [id, g] of kit.build()) put(id, g, id === 'glow' ? surfaces.glow : surfaces.materials[id])
  for (const [id, g] of top.build()) {
    const mat = surfaces.materials[id as PaintedId].clone()
    dissolves(mat, open)
    own.push(mat)
    roofs.push(put(id, g, mat))
  }
  return {
    group, triangles,
    setOpen(k) {
      open.value = k
      for (const r of roofs) {
        r.visible = k < 0.995
        // (daylight comes in as the roof goes)
        r.castShadow = k < 0.5
      }
    },
    dispose() {
      group.removeFromParent()
      group.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
      for (const m of own) m.dispose()
    },
  }
}

/** Thins out in a fine grain instead of blending: no sorting, and never a new program. */
function dissolves(m: THREE.Material, open: { value: number }): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOpen = open
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uOpen;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n\tif (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < uOpen) discard;')
  }
  m.customProgramCacheKey = () => 'quarters-roof'
}

const box = (kit: Kit, s: SolidSurface, minX: number, maxX: number, y0: number, y1: number, minZ: number, maxZ: number, o?: AddOptions, edge = 0.03): void =>
  kit.add(s, block(maxX - minX, y1 - y0, maxZ - minZ, edge), [(minX + maxX) / 2, (y0 + y1) / 2, (minZ + maxZ) / 2], o)

function yard(kit: Kit, faction: FactionId, level: CityLevel, rng: () => number): void {
  const [w, d] = [PLOT.width / 2, PLOT.depth / 2]
  const { hall: H, gateHalf: g, fence: f } = PLOT
  if (level === 1) {
    // trodden earth, and a path of single flags
    box(kit, 'earth', -w, w, -0.3, 0.01, -d, d, { tint: [0.52, 0.54, 0.6] })
    for (let i = 0; i < 17; i++) {
      const z = 10.4 - i * 0.83
      const round = z < 5.6 && z > 2.4
      for (const s of round ? [-1, 1] : [0]) kit.add('floor', block(1.15 + rng() * 0.35, 0.07, 0.68, 0.03), placed(s * 1.75 + (rng() - 0.5) * 0.22, 0.012, z, 0, (rng() - 0.5) * 0.2), { tint: [1.15, 1.12, 1.05] })
    }
  } else {
    box(kit, 'floor', -w, w, -0.3, 0.01, -d, d)
    // a darker way up the middle, and beds of earth along the fence
    const edge: AddOptions = { tint: [0.8, 0.8, 0.8] }
    for (const s of [-1, 1]) {
      box(kit, 'cut', s * 2.35 - 0.12, s * 2.35 + 0.12, 0, 0.045, 6.6, d - 0.1, edge, 0.02)
      for (const [z0, z1] of [[1.1, 3.1], [4.9, 6.9]]) {
        box(kit, 'cut', s * 7.35 - 0.62, s * 7.35 + 0.62, 0, 0.26, z0, z1, { foot: 0.3 })
        box(kit, 'earth', s * 7.35 - 0.48, s * 7.35 + 0.48, 0.2, 0.29, z0 + 0.14, z1 - 0.14, { tint: [0.3, 0.3, 0.3] })
        garden(kit, faction, s * 7.35, 0.28, z0 + 0.35, z1 - 0.35, rng)
      }
    }
  }

  const h = FENCE_HEIGHT[level]
  const runs = [[-w, -g, d - f, d], [g, w, d - f, d], [-w, -w + f, H.maxZ, d], [w - f, w, H.maxZ, d]] as const
  for (const [x0, x1, z0, z1] of runs) {
    const along = x1 - x0 > z1 - z0
    if (level === 1) {
      // posts and rails on a stone sill
      box(kit, 'cut', x0, x1, 0, 0.22, z0, z1, { foot: 0.25 })
      const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2]
      const n = Math.round((along ? x1 - x0 : z1 - z0) / 1.6)
      for (let i = 0; i <= n; i++) {
        const t = i / n
        kit.add('timber', block(0.15, h - 0.15, 0.15, 0.02), [along ? x0 + 0.12 + t * (x1 - x0 - 0.24) : cx, 0.15 + (h - 0.15) / 2, along ? cz : z0 + 0.12 + t * (z1 - z0 - 0.24)])
      }
      for (const y of [0.48, 0.86]) kit.add('timber', block(along ? x1 - x0 : 0.06, 0.12, along ? 0.06 : z1 - z0, 0.012), [cx, y, cz], { tint: [0.9, 0.9, 0.9] })
    } else {
      box(kit, 'wall', x0, x1, 0, h - 0.12, z0, z1, { foot: 0.7 })
      const o = 0.07
      box(kit, 'cut', x0 - (along ? 0 : o), x1 + (along ? 0 : o), h - 0.12, h, z0 - (along ? o : 0), z1 + (along ? o : 0), { tint: [0.9, 0.9, 0.9] })
    }
  }
  gate(kit, faction, level)
}

function gate(kit: Kit, faction: FactionId, level: CityLevel): void {
  const z = PLOT.depth / 2 - PLOT.fence / 2
  const x = PLOT.gateHalf + 0.3
  const trim = tintOf(BASE_THEMES[faction].palette.trim, 0.9)
  const tall = GATE_HEIGHT[level]
  for (const s of [-1, 1]) {
    if (level < 3) kit.add('timber', block(0.34, tall, 0.34, 0.035), [s * x, tall / 2, z], { foot: 0.5 })
    else {
      kit.add('wall', block(0.85, tall, 0.85, 0.04), [s * (x + 0.12), tall / 2, z], { foot: 0.9 })
      kit.add('cut', block(1.05, 0.5, 1.05, 0.05), [s * (x + 0.12), 0.25, z], { foot: 0.4 })
      kit.add('cut', block(1.05, 0.2, 1.05, 0.05), [s * (x + 0.12), tall - 0.08, z])
      if (level >= 4) kit.add('cut', turned([[0.4, 0], [0.42, 0.1], [0.18, 0.2], [0.26, 0.42], [0.2, 0.62], [0.001, 0.72]], 18), [s * (x + 0.12), tall, z], { tint: [1.05, 1.05, 1.05] })
    }
  }
  // the beam over the way in, and its little roof
  const y = level < 3 ? tall - 0.24 : tall - 0.55
  kit.add('timber', block(x * 2 + 1.1, 0.26, 0.26, 0.03), [0, y, z])
  kit.add('timber', block(x * 2 + 0.2, 0.14, 0.18, 0.02), [0, y - 0.46, z])
  for (const s of [-0.9, 0, 0.9]) kit.add('timber', block(0.12, 0.34, 0.12, 0.015), [s, y - 0.23, z])
  if (level >= 2) for (const s of [-1, 1]) {
    kit.add('roof', block(x * 2 + 1.5, 0.07, 0.75, 0.02), placed(0, y + 0.33, z + s * 0.3, s * 0.5))
  }
  const sign = gateSign(level)
  kit.add('timber', block(0.78, 0.78, 0.07, 0.05), [0, sign.y, sign.z], { tint: trim })
}

/** What grows, or stands, in the beds: moss boulders, ice, basalt, reeds. */
function garden(kit: Kit, faction: FactionId, x: number, y: number, z0: number, z1: number, rng: () => number): void {
  const n = faction === 'gale' ? 26 : 7
  for (let i = 0; i < n; i++) {
    const px = x + (rng() - 0.5) * 0.62
    const pz = z0 + rng() * (z1 - z0)
    const turn = rng() * 6
    if (faction === 'stone') {
      const r = 0.12 + rng() * 0.19
      kit.add('cut', new THREE.IcosahedronGeometry(r, 1).scale(1.2, 0.8, 1), placed(px, y + r * 0.35, pz, 0.2, turn), { tint: rng() < 0.5 ? [0.62, 0.8, 0.42] : [1, 1, 1] })
    } else if (faction === 'tide') {
      const h = 0.25 + rng() * 0.5
      kit.add('cut', new THREE.ConeGeometry(0.05 + h * 0.12, h, 5), placed(px, y + h / 2 - 0.02, pz, (rng() - 0.5) * 0.3, turn, (rng() - 0.5) * 0.3), { tint: [0.8, 1.25, 1.45] })
    } else if (faction === 'flame') {
      const h = 0.2 + rng() * 0.5
      kit.add('cut', new THREE.CylinderGeometry(0.115, 0.125, h, 6), placed(px, y + h / 2 - 0.02, pz, 0, turn), { tint: [1.1, 1, 1] })
      if (rng() < 0.4) kit.add('glow', new THREE.IcosahedronGeometry(0.035, 0), [px + 0.12, y + 0.015, pz + 0.1])
    } else {
      const h = 0.45 + rng() * 0.6
      kit.add('cloth', pole(0.013, h, 4, 0.004), placed(px, y - 0.02, pz, (rng() - 0.5) * 0.35, 0, (rng() - 0.5) * 0.35), { tint: rng() < 0.5 ? [0.5, 0.52, 0.24] : [0.62, 0.54, 0.3] })
    }
  }
}

function hall(kit: Kit, faction: FactionId, level: CityLevel): void {
  const H = PLOT.hall
  const t = H.wall
  const fine = level >= 3
  // a wooden floor a step up would stop nobody, but the ground stays level: boards in a stone sill
  box(kit, 'timber', H.minX + t, H.maxX - t, -0.1, 0.022, H.minZ + t, H.maxZ - 0.55, { tint: [0.82, 0.8, 0.78] }, 0.004)
  box(kit, 'cut', H.minX, H.maxX, -0.1, 0.03, H.maxZ - 0.55, H.maxZ + 0.05, {}, 0.02)
  for (let i = 1; i < 26; i++) {
    const x = H.minX + t + (i / 26) * (H.maxX - H.minX - 2 * t)
    box(kit, 'timber', x - 0.007, x + 0.007, 0.0215, 0.0235, H.minZ + t, H.maxZ - 0.55, { tint: [0.16, 0.14, 0.12] }, 0.0005)
  }

  // stone to the sill (higher in a richer city), plaster in a timber frame above
  const sill = [0.45, 0.8, 1, 1.15, 1.3][level - 1]
  const sides = [
    [H.minX, H.maxX, H.minZ, H.minZ + t],
    [H.minX, H.minX + t, H.minZ + t, H.maxZ],
    [H.maxX - t, H.maxX, H.minZ + t, H.maxZ],
  ] as const
  for (const [x0, x1, z0, z1] of sides) {
    box(kit, 'wall', x0, x1, 0, sill, z0, z1, { foot: 0.6 })
    const o = 0.05
    box(kit, 'cut', x0 - o, x1 + o, sill, sill + 0.09, z0 - o, z1 + o)
    const inset = 0.05
    box(kit, 'plaster', x0 + inset, x1 - inset, sill + 0.09, H.eaves, z0 + inset, z1 - inset)
  }
  const post = (x: number, z: number, h = H.eaves - sill): void => kit.add('timber', block(0.24, h, 0.24, 0.02), [x, sill + h / 2, z])
  const back = H.minZ + t / 2
  for (let i = 0; i <= 7; i++) {
    const x = H.minX + 0.2 + (i / 7) * (H.maxX - H.minX - 0.4)
    for (const s of [-1, 1]) post(x, back + s * 0.15)
  }
  for (const s of [-1, 1]) for (const z of [-7.9, -5.4, H.maxZ - 0.15]) for (const o of [-1, 1]) post(s * (H.maxX - t / 2) + o * 0.15, z)
  for (const y of [H.eaves - 0.12, sill + 1.75]) {
    box(kit, 'timber', H.minX, H.maxX, y - 0.1, y + 0.1, H.minZ + 0.02, H.minZ + t - 0.02)
    for (const s of [-1, 1]) box(kit, 'timber', s * (H.maxX - t / 2) - t / 2 + 0.02, s * (H.maxX - t / 2) + t / 2 - 0.02, y - 0.1, y + 0.1, H.minZ, H.maxZ)
  }

  // the open front
  for (const x of PLOT.pillars) {
    kit.add('cut', turned([[0.001, 0], [0.32, 0], [0.32, 0.12], [0.25, 0.2], [0.22, 0.26], [0.001, 0.26]], fine ? 20 : 8), [x, 0, PLOT.pillarZ], { foot: 0.2 })
    if (fine) {
      kit.add('timber', turned([[0.18, 0], [0.19, 0.08], [0.165, 0.2], [0.155, 2.9], [0.2, 3.02], [0.2, 3.1], [0.001, 3.1]], 18), [x, 0.26, PLOT.pillarZ], { tint: faction === 'flame' ? [1.5, 0.7, 0.6] : [1, 1, 1] })
      kit.add('timber', block(0.95, 0.2, 0.3, 0.04), [x, 3.45, PLOT.pillarZ])
    } else kit.add('timber', block(0.27, 3.2, 0.27, 0.035), [x, 1.86, PLOT.pillarZ])
  }
}

function roof(kit: Kit, faction: FactionId, level: CityLevel): void {
  const H = PLOT.hall
  const mid = (H.minZ + H.maxZ) / 2
  const out = 0.75
  const half = (H.maxZ - H.minZ) / 2 + out
  const rise = H.ridge - H.eaves + 0.3
  const slope = Math.hypot(half, rise)
  const pitch = Math.atan2(rise, half)
  const long = H.maxX - H.minX + 1.3
  // courses of tiles, each lying on the one below
  const rows = 11
  for (const s of [-1, 1]) for (let i = 0; i < rows; i++) {
    const at = (i + 0.5) / rows
    const g = block(long, 0.055, slope / rows + 0.09, 0.012)
    kit.add('roof', g, placed(0, H.eaves - 0.18 + rise * at + 0.12, mid + s * half * (1 - at), s * (pitch - 0.045)))
  }
  kit.add('roof', new THREE.CylinderGeometry(0.16, 0.16, long + 0.1, 10).rotateZ(Math.PI / 2), [0, H.ridge + 0.27, mid])
  // rafters under the eaves, seen from the yard
  for (let i = 0; i < 17; i++) {
    const x = -long / 2 + 0.3 + (i / 16) * (long - 0.6)
    for (const s of [-1, 1]) kit.add('timber', block(0.1, 0.13, slope, 0.012), placed(x, H.eaves - 0.18 + rise / 2 - 0.03, mid + (s * half) / 2, s * pitch))
  }
  for (const x of [-6, -2, 2, 6]) box(kit, 'timber', x - 0.12, x + 0.12, H.eaves - 0.14, H.eaves + 0.1, H.minZ + 0.2, H.maxZ - 0.1)
  // the beam over the open front with its braces: they go with the roof
  box(kit, 'timber', H.minX - 0.3, H.maxX + 0.3, H.eaves - 0.2, H.eaves + 0.08, PLOT.pillarZ - 0.16, PLOT.pillarZ + 0.16)
  for (const x of PLOT.pillars) for (const s of [-1, 1]) if (Math.abs(x + s) < 9.2) kit.add('timber', block(0.1, 1, 0.12, 0.012), placed(x + s * 0.42, 3.12, PLOT.pillarZ, 0, 0, -s * 0.85))
  // the gables
  for (const s of [-1, 1]) {
    const x = s * (H.maxX - 0.2)
    const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-half + out, 0), new THREE.Vector2(half - out, 0), new THREE.Vector2(0, rise * (1 - out / half) + 0.12)]), { depth: 0.18, bevelEnabled: false })
    kit.add('plaster', g, placed(x + 0.09, H.eaves, mid, 0, -Math.PI / 2))
    for (const z of [-1.6, 0, 1.6]) kit.add('timber', block(0.24, rise * (1 - Math.abs(z) / half) - 0.25, 0.14, 0.015), [x, H.eaves + (rise * (1 - Math.abs(z) / half) - 0.25) / 2, mid + z])
    for (const e of [-1, 1]) kit.add('timber', block(0.09, 0.24, slope + 0.1, 0.015), placed(s * (long / 2 + 0.03), H.eaves - 0.18 + rise / 2 + 0.12, mid + (e * half) / 2, e * pitch), { tint: tintOf(BASE_THEMES[faction].palette.trim, 1.3) })
    // finials, from a plain knob to a crown of horns
    const y = H.ridge + 0.35
    if (level >= 2) kit.add('timber', turned([[0.14, 0], [0.16, 0.1], [0.06, 0.22], [0.11, 0.36], [0.001, 0.62]], 10), [s * (long / 2 - 0.05), y, mid])
    if (level >= 4) for (const e of [-1, 1]) kit.add('timber', new THREE.ConeGeometry(0.07, 0.9, 6), placed(s * (long / 2 + 0.05), y + 0.1, mid + e * 0.3, e * 0.75))
  }
  if (level < 4) return
  // a lantern roof on the ridge
  const size = level === 5 ? 1.5 : 1.15
  kit.add('timber', block(size * 2.2, 0.9, size * 1.5, 0.03), [0, H.ridge + 0.45, mid])
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) kit.add('timber', block(0.08, 0.62, 0.05, 0.01), [(i / 6 - 0.5) * size * 2, H.ridge + 0.52, mid + s * size * 0.76], { tint: [0.6, 0.6, 0.6] })
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) kit.add('roof', block(size * 2.9 - i * 0.05, 0.05, 0.36, 0.012), placed(0, H.ridge + 0.93 + i * 0.16, mid + s * (size * 1.12 - i * size * 0.23), s * 0.5))
  kit.add('roof', new THREE.CylinderGeometry(0.1, 0.1, size * 2.95, 8).rotateZ(Math.PI / 2), [0, H.ridge + 1.76, mid])
}

function furniture(kit: Kit, faction: FactionId): void {
  const c = FACTION_COLORS[faction]
  const dye = muted(faction === 'gale' ? 0x5f86a0 : c.main, 0.34)
  const deep = muted(faction === 'gale' ? 0x334f63 : c.dark, 0.42)
  const linen: Tint = [0.62, 0.55, 0.42]
  // the runner from the door to the stands, bordered
  box(kit, 'cloth', -4.6, 4.6, 0.02, 0.032, -6.6, -4.4, { tint: deep }, 0.004)
  box(kit, 'cloth', -4.35, 4.35, 0.021, 0.036, -6.35, -4.65, { tint: dye }, 0.004)
  for (let i = 0; i < 9; i++) kit.add('cloth', block(0.42, 0.004, 0.42, 0.001), placed((i - 4) * 0.93, 0.0365, -5.5, 0, Math.PI / 4), { tint: i % 2 ? deep : linen })
  for (const s of [-1, 1]) for (let i = 0; i < 26; i++) kit.add('cloth', block(0.11, 0.008, 0.025, 0.002), [s * 4.65, 0.028, -6.55 + i * 0.084], { tint: linen })

  // the bed: frame, mattress, a thick cover folded back, a bolster
  const [x0, x1, z0, z1] = [BED.minX, BED.maxX, BED.minZ, BED.maxZ]
  box(kit, 'timber', x0, x1, 0.02, 0.3, z0, z1, {}, 0.03)
  for (const x of [x0 + 0.06, x1 - 0.06]) for (const z of [z0 + 0.06, z1 - 0.06]) kit.add('timber', turned([[0.05, 0], [0.06, 0.5], [0.03, 0.56], [0.05, 0.62], [0.001, 0.68]], 8), [x, 0.02, z])
  box(kit, 'cloth', x0 + 0.08, x1 - 0.08, 0.28, 0.44, z0 + 0.08, z1 - 0.08, { tint: linen }, 0.07)
  box(kit, 'cloth', x0 + 0.05, x1 - 0.6, 0.31, 0.485, z0 + 0.05, z1 - 0.05, { tint: dye }, 0.08)
  box(kit, 'cloth', x1 - 0.8, x1 - 0.58, 0.4, 0.51, z0 + 0.06, z1 - 0.06, { tint: linen }, 0.05)
  kit.add('cloth', new THREE.CapsuleGeometry(0.11, 0.85, 4, 10).rotateX(Math.PI / 2), [x1 - 0.27, 0.52, (z0 + z1) / 2], { tint: deep })

  // hangings between the posts behind the stands
  for (let i = 0; i < 6; i++) {
    const x = -6.5 + 2.6 * i
    const g = new THREE.PlaneGeometry(1.5, 2.2, 18, 1)
    const pos = g.getAttribute('position')
    for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) * 17) * 0.028)
    g.computeVertexNormals()
    kit.add('cloth', g, [x, 2.05, PLOT.hall.minZ + PLOT.hall.wall + 0.09], { tint: i % 2 ? deep : dye })
    kit.add('timber', pole(0.022, 1.7, 8).rotateZ(Math.PI / 2), [x + 0.85, 3.17, PLOT.hall.minZ + PLOT.hall.wall + 0.09])
  }
  // two lamps on brackets, between the stands
  for (const x of [-3.9, 3.9]) {
    const z = PLOT.hall.minZ + PLOT.hall.wall
    kit.add('iron', block(0.05, 0.3, 0.03, 0.008), [x, 2.6, z + 0.03])
    kit.add('iron', pole(0.012, 0.34, 6).rotateX(Math.PI / 2), [x, 2.68, z + 0.02])
    kit.add('iron', turned([[0.02, 0.32], [0.13, 0.24], [0.14, 0.22], [0.11, 0.2]], 12), [x, 2.36, z + 0.34])
    kit.add('glow', turned([[0.001, 0], [0.07, 0.03], [0.09, 0.12], [0.06, 0.21], [0.001, 0.22]], 12), [x, 2.35, z + 0.34])
  }
}

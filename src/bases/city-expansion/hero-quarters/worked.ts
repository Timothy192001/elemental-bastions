// Everything of metal, wood and leather that is not masonry: trophies in bronze, silver and gold, the heroes' weapons, the
// clothes stands, lamps, plinth caps and banner poles. Each is one geometry on the shared `arms` material.
import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, FACTION_IDS, type FactionId } from '../../core/index.ts'
import { Piece, bladeShape, block, hexStuff, lashing, placed, pole, rope, swept, turned, type Stuff } from './pieces.ts'
import type { BannerTrim, CityLevel, FinishId, Grade, TrophyId } from './rules.ts'

const OAK: Stuff = [0.2, 0.115, 0.055, 0, 0.74, 0]
const DARK_OAK: Stuff = [0.085, 0.045, 0.024, 0, 0.72, 0]
const IRON: Stuff = [0.13, 0.13, 0.135, 0.92, 0.5, 0]
const LEATHER: Stuff = [0.11, 0.055, 0.028, 0, 0.64, 0]
const BRASS: Stuff = [0.5, 0.31, 0.1, 1, 0.34, 0]
/** Of a trophy's grade; one not earned yet has none of it. */
const GRADE_METAL: readonly Stuff[] = [IRON, [0.38, 0.17, 0.07, 1, 0.36, 0], [0.66, 0.67, 0.7, 1, 0.24, 0], [0.85, 0.53, 0.14, 1, 0.22, 0]]
const GRADE_DARK: readonly Stuff[] = [IRON, [0.16, 0.07, 0.035, 1, 0.5, 0], [0.26, 0.27, 0.3, 1, 0.42, 0], [0.4, 0.2, 0.045, 1, 0.4, 0]]

const ringOf = (n: number, put: (a: number, i: number) => void): void => {
  for (let i = 0; i < n; i++) put((i / n) * Math.PI * 2, i)
}
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)

// ---- trophies: about 0.7 m high, their foot at the origin, facing +z -------------------------------------------------

/** An earned trophy. (An empty plinth keeps only its cap, so what is still to win shows.) */
export function trophyShape(id: TrophyId, grade: Exclude<Grade, 0>, beaten: readonly FactionId[]): THREE.BufferGeometry {
  const metal = GRADE_METAL[grade]
  const dark = GRADE_DARK[grade]
  const p = new Piece()
  // a turned foot under all of them
  p.add(turned([[0.001, 0], [0.2, 0], [0.21, 0.025], [0.17, 0.05], [0.16, 0.085], [0.001, 0.09]], 28), DARK_OAK)
  p.add(new THREE.TorusGeometry(0.165, 0.009, 6, 30).rotateX(Math.PI / 2), metal, placed(0, 0.088, 0))
  switch (id) {
    case 'gate-breaker': {
      // the gate's planks, burst by a ram's head
      for (const [x, h, lean] of [[-0.17, 0.5, 0.1], [-0.1, 0.36, 0.03], [0.1, 0.4, -0.04], [0.17, 0.54, -0.12]] as const) {
        p.add(block(0.064, h, 0.03, 0.006), OAK, placed(x, 0.09 + h / 2, -0.03, 0, 0, lean))
        p.add(new THREE.ConeGeometry(0.034, 0.1, 4).rotateY(Math.PI / 4), OAK, placed(x - lean * h * 0.5, 0.13 + h, -0.03, 0, 0, lean * 2))
      }
      for (const y of [0.2, 0.4]) for (const s of [-1, 1]) p.add(block(0.15, 0.028, 0.044, 0.005), dark, placed(s * 0.14, y, -0.03, 0, 0, s * -0.08))
      p.add(pole(0.05, 0.4, 14), OAK, placed(0, 0.33, -0.2, Math.PI / 2))
      p.add(turned([[0.056, 0], [0.075, 0.02], [0.08, 0.09], [0.062, 0.15], [0.03, 0.185], [0.001, 0.19]], 20), metal, placed(0, 0.33, 0.1, Math.PI / 2))
      for (const s of [-1, 1]) {
        const horn = Array.from({ length: 9 }, (_, i) => {
          const a = i * 0.62
          const r = 0.085 - i * 0.0055
          return V(s * (0.055 + i * 0.007), 0.36 + Math.sin(a + 0.9) * r, 0.15 + Math.cos(a + 0.9) * r - 0.05)
        })
        p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(horn), 26, 0.02, 7), metal)
      }
      p.add(lashing(0.052, 0.33, 4, 12).rotateX(Math.PI / 2), LEATHER, placed(0, 0.33, -0.29))
      break
    }
    case 'wall-keeper': {
      // a keep behind its ring of wall
      p.add(turned([[0.125, 0], [0.105, 0.05], [0.095, 0.36], [0.12, 0.4], [0.12, 0.455], [0.095, 0.455], [0.09, 0.42], [0.001, 0.42]], 16), metal, placed(0, 0.09, 0))
      ringOf(8, (a) => p.add(block(0.04, 0.05, 0.026, 0.004), metal, placed(Math.sin(a) * 0.108, 0.57, Math.cos(a) * 0.108, 0, a)))
      p.add(turned([[0.075, 0], [0.07, 0.02], [0.001, 0.15]], 12), dark, placed(0, 0.52, 0))
      ringOf(14, (a, i) => {
        p.add(block(0.082, i % 2 ? 0.13 : 0.16, 0.026, 0.004), dark, placed(Math.sin(a) * 0.165, 0.09 + (i % 2 ? 0.065 : 0.08), Math.cos(a) * 0.165, 0, a))
      })
      p.add(block(0.055, 0.1, 0.03, 0.01), DARK_OAK, placed(0, 0.14, 0.1))
      for (const y of [0.29, 0.39]) ringOf(4, (a) => p.add(block(0.014, 0.05, 0.012, 0.002), DARK_OAK, placed(Math.sin(a + 0.4) * 0.099, y, Math.cos(a + 0.4) * 0.099, 0, a + 0.4)))
      break
    }
    case 'long-march': {
      // pennants of one campaign on a pole, in a wreath
      p.add(pole(0.013, 0.66, 10, 0.01), OAK, placed(0, 0.08, 0))
      p.add(turned([[0.001, 0.1], [0.02, 0.04], [0.008, 0.01], [0.02, 0], [0.001, -0.01]], 8), metal, placed(0, 0.74, 0))
      for (let i = 0; i < 3; i++) {
        const g = new THREE.PlaneGeometry(0.21, 0.1, 10, 1).translate(0.105, 0, 0)
        const pos = g.getAttribute('position')
        for (let k = 0; k < pos.count; k++) {
          const u = pos.getX(k) / 0.21
          pos.setY(k, pos.getY(k) * (1 - u * 0.85))
          pos.setZ(k, Math.sin(u * 5 + i) * 0.024 * u)
        }
        g.computeVertexNormals()
        const back = g.clone()
        const ix = back.index!.array
        for (let k = 0; k < ix.length; k += 3) [ix[k], ix[k + 1]] = [ix[k + 1], ix[k]]
        back.computeVertexNormals()
        const at = (): THREE.Matrix4 => placed(0, 0.66 - i * 0.12, 0, 0, i === 1 ? Math.PI : 0)
        p.add(g, i === 0 ? metal : dark, at()).add(back, i === 0 ? metal : dark, at())
      }
      ringOf(22, (a, i) => {
        if (i < 2 || i > 20) return
        const r = 0.17
        p.add(new THREE.OctahedronGeometry(0.034).scale(0.42, 1.25, 0.22), metal, placed(Math.sin(a) * r, 0.28 + Math.cos(a) * r, 0.03 + (i % 2) * 0.016, 0.2, 0, -a - Math.PI / 2 + (i % 2 ? 0.5 : -0.5)))
      })
      break
    }
    case 'ring-crown': {
      // a fist in its wraps, holding up a crown of arena posts
      p.add(turned([[0.07, 0], [0.048, 0.06], [0.044, 0.17], [0.055, 0.22]], 16), LEATHER, placed(0, 0.09, 0))
      p.add(block(0.105, 0.1, 0.1, 0.03), dark, placed(0, 0.35, 0))
      for (let i = 0; i < 4; i++) p.add(new THREE.CapsuleGeometry(0.0145, 0.045, 3, 8), dark, placed(-0.039 + i * 0.026, 0.355, 0.052))
      p.add(new THREE.CapsuleGeometry(0.016, 0.05, 3, 8).rotateZ(1.2), dark, placed(0.012, 0.318, 0.064))
      p.add(turned([[0.14, 0], [0.158, 0.012], [0.158, 0.07], [0.14, 0.082], [0.134, 0.07], [0.134, 0.012], [0.14, 0]], 32), metal, placed(0, 0.42, 0))
      ringOf(8, (a, i) => {
        const x = Math.sin(a) * 0.147
        const z = Math.cos(a) * 0.147
        p.add(turned([[0.014, 0], [0.012, i % 2 ? 0.07 : 0.12], [0.001, i % 2 ? 0.1 : 0.17]], 7), metal, placed(x, 0.49, z))
        p.add(new THREE.SphereGeometry(0.013, 8, 6), dark, placed(x * 1.1, 0.46, z * 1.1))
      })
      break
    }
    case 'ladder-cup': {
      p.add(turned([[0.09, 0], [0.085, 0.015], [0.03, 0.05], [0.022, 0.12], [0.038, 0.14], [0.022, 0.16], [0.05, 0.2], [0.13, 0.27], [0.16, 0.38], [0.165, 0.5], [0.175, 0.515], [0.16, 0.52], [0.148, 0.5], [0.14, 0.38], [0.1, 0.27], [0.001, 0.24]], 32), metal, placed(0, 0.09, 0))
      // the handles are ladders
      for (const s of [-1, 1]) {
        for (const r of [0, 0.05]) p.add(rope([V(s * 0.15, 0.54, 0), V(s * (0.21 + r), 0.53, 0), V(s * (0.2 + r), 0.42, 0), V(s * (0.1 + r * 1.3), 0.31, 0)], 0.0085, 16), metal)
        for (let i = 0; i < 4; i++) p.add(new THREE.CylinderGeometry(0.006, 0.006, 0.052, 6).rotateZ(Math.PI / 2 + s * i * 0.12), dark, placed(s * (0.232 - Math.max(0, i - 2) * 0.026), 0.515 - i * 0.045, 0))
      }
      for (const y of [0.42, 0.56]) p.add(new THREE.TorusGeometry(y > 0.5 ? 0.164 : 0.156, 0.006, 6, 32).rotateX(Math.PI / 2), dark, placed(0, y, 0))
      break
    }
    case 'fourfold-stone': {
      // a stone in four quarters, each a faction's; the beaten ones are lit
      FACTION_IDS.forEach((f, i) => {
        const x = i % 2 ? 0.068 : -0.068
        const y = i < 2 ? 0.068 : -0.068
        const c = FACTION_COLORS[f]
        const lit = beaten.includes(f)
        const at = new THREE.Matrix4().makeRotationZ(Math.PI / 4).multiply(new THREE.Matrix4().makeTranslation(x, y, 0)).premultiply(placed(0, 0.42, 0))
        p.add(block(0.124, 0.124, 0.13, 0.024), lit ? hexStuff(c.main, 0.75, 0.1, 0.3) : [0.045, 0.045, 0.05, 0, 0.6, 0], at)
        if (lit) for (const z of [-1, 1]) p.add(new THREE.OctahedronGeometry(0.032).scale(1, 1, 0.4), hexStuff(c.accent, 0.45, 0, 0.2, 0.35), at.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, z * 0.066)))
      })
      p.add(new THREE.TorusGeometry(0.215, 0.013, 8, 44), metal, placed(0, 0.42, 0))
      p.add(pole(0.028, 0.14, 12, 0.02), metal, placed(0, 0.08, 0))
      ringOf(4, (a) => p.add(new THREE.OctahedronGeometry(0.026), dark, placed(Math.sin(a) * 0.215, 0.42 + Math.cos(a) * 0.215, 0)))
      break
    }
  }
  return p.build()
}

/** What crowns every plinth: a rim that gets finer with the city, and the little shield its words would stand on. */
export function plinthTrim(level: CityLevel, faction: FactionId): THREE.BufferGeometry {
  const metal = level < 3 ? IRON : level < 5 ? BRASS : GRADE_METAL[3]
  const p = new Piece()
  p.add(block(0.36, 0.18, 0.02, 0.012), metal, placed(0, 0.62, 0.445))
  for (const s of [-1, 1]) p.add(new THREE.SphereGeometry(0.012, 6, 5), IRON, placed(s * 0.15, 0.62, 0.457))
  if (level >= 2) for (const s of [-1, 1]) {
    p.add(block(0.94, 0.03, 0.02, 0.006), metal, placed(0, 0.955, s * 0.47))
    p.add(block(0.02, 0.03, 0.94, 0.006), metal, placed(s * 0.47, 0.955, 0))
  }
  if (level >= 4) for (const x of [-1, 1]) for (const z of [-1, 1]) p.add(turned([[0.03, 0], [0.034, 0.02], [0.02, 0.05], [0.001, 0.09]], 8), metal, placed(x * 0.43, 1.03, z * 0.43))
  if (level === 5) for (const s of [-1, 1]) p.add(block(0.7, 0.014, 0.012, 0.003), hexStuff(FACTION_COLORS[faction].accent, 0.5, 0, 0.3, 0.8), placed(0, 0.3, s * 0.432))
  return p.build()
}

/** A ball whose corners are shared, so that it shades round. */
function smoothBall(r: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 3)
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  const out = mergeVertices(g)
  out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.getAttribute('position').count * 2), 2))
  return out
}

// ---- weapons: along +y, their middle at the origin -----------------------------------------------------------------

/** `order`: the faction's first or second weapon. */
export function weaponShape(faction: FactionId, order: 0 | 1, finish: FinishId): THREE.BufferGeometry {
  const rank = finish === 'forged' ? 0 : finish === 'burnished' ? 1 : 2
  const k = [0.17, 0.3, 0.42][rank]
  const steel: Stuff = [k, k, k * (faction === 'tide' ? 1.12 : 1.02), 0.96, [0.5, 0.34, 0.26][rank], 0]
  const edge: Stuff = [k * 1.6, k * 1.6, k * 1.62, 1, 0.22, 0]
  const trim: Stuff = rank === 0 ? IRON : rank === 1 ? BRASS : GRADE_METAL[3]
  const wood = rank === 0 ? OAK : DARK_OAK
  const c = FACTION_COLORS[faction]
  const cloth = hexStuff(faction === 'gale' ? c.dark : c.main, 0.4, 0, 0.93)
  const light = hexStuff(c.accent, 0.5, 0, 0.25, 0.8)
  const p = new Piece()
  const haft = (from: number, to: number, r: number): void => {
    p.add(pole(r, to - from, 12, r * 0.9), wood, placed(0, from, 0))
    p.add(turned([[0.001, 0], [r * 1.2, 0.02], [r * 1.3, 0.09], [r, 0.11]], 12), trim, placed(0, from - 0.015, 0))
    p.add(turned([[r * 1.02, -0.14], [r * 1.2, -0.13], [r * 1.2, 0.13], [r * 1.02, 0.14]], 12), LEATHER, placed(0, (from + to) / 2 - 0.12, 0))
    if (rank) for (const y of [-0.27, 0.03]) p.add(turned([[r, -0.016], [r * 1.4, 0], [r, 0.016]], 12), trim, placed(0, (from + to) / 2 + y, 0))
  }
  const blade = (lines: readonly (readonly [number, number])[], thick: number, bend: ((y: number) => number) | null, at: THREE.Matrix4): void => {
    const b = bladeShape(lines, thick)
    p.add(bend ? swept(b.flat, bend) : b.flat, steel, at).add(bend ? swept(b.edge, bend) : b.edge, edge, at.clone())
  }
  const gem = (x: number, y: number, z = 0, r = 0.018): void => {
    if (rank === 2) p.add(new THREE.OctahedronGeometry(r).scale(1, 1.5, 1.6), light, placed(x, y, z))
  }
  if (faction === 'stone' && order === 0) {
    // a river boulder bound on an oak haft
    haft(-0.62, 0.5, 0.024)
    const rock = smoothBall(0.15)
    const pos = rock.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)]
      const n = 1 + 0.08 * Math.sin(x * 31 + y * 17) * Math.cos(z * 27 - y * 11)
      pos.setXYZ(i, x * n * 1.25, y * n * 0.82, Math.max(-0.1, Math.min(0.1, z * n * 0.86)))
    }
    rock.computeVertexNormals()
    p.add(rock, [0.2, 0.2, 0.18, 0, 0.66, 0], placed(0, 0.48, 0))
    for (const s of [-1, 1]) p.add(new THREE.TorusGeometry(0.118, 0.013, 6, 24).scale(1, 1, 0.95).rotateY(Math.PI / 2), trim, placed(s * 0.055, 0.48, 0))
    p.add(turned([[0.03, 0], [0.034, 0.03], [0.001, 0.07]], 10), trim, placed(0, 0.6, 0))
    gem(0, 0.48, 0.112, 0.022)
  } else if (faction === 'stone') {
    haft(-0.8, 0.45, 0.019)
    blade([[0.014, 0], [0.045, 0.05], [0.036, 0.14], [0.02, 0.3], [0, 0.4]], 0.016, null, placed(0, 0.45, 0))
    for (const s of [-1, 1]) blade([[0.02, 0], [0.026, 0.05], [0, 0.17]], 0.012, null, placed(s * 0.012, 0.47, 0, 0, 0, -s * 1.15))
    p.add(lashing(0.024, 0.36, 4, 10), cloth)
    gem(0, 0.54)
  } else if (faction === 'tide' && order === 0) {
    // a moon of steel, held at its back
    const moon = new THREE.Shape()
    moon.absarc(0, 0, 0.36, -1.35, 1.35, false)
    moon.absarc(-0.13, 0, 0.375, 1.22, -1.22, true)
    p.add(new THREE.ExtrudeGeometry(moon, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.012, bevelSegments: 2, curveSegments: 26 }).translate(-0.12, 0, -0.006), steel)
    p.add(rope([V(-0.02, 0.22, 0), V(-0.07, 0.12, 0), V(-0.075, 0, 0), V(-0.07, -0.12, 0), V(-0.02, -0.22, 0)], 0.017, 20), LEATHER)
    for (const s of [-1, 1]) p.add(new THREE.SphereGeometry(0.03, 10, 8), trim, placed(-0.01, s * 0.225, 0))
    for (let i = 0; i < 3; i++) p.add(new THREE.TorusGeometry(0.02, 0.006, 5, 12).rotateX(Math.PI / 2), cloth, placed(-0.075, (i - 1) * 0.07, 0))
    gem(0.18, 0, 0, 0.022)
  } else if (faction === 'tide') {
    haft(-0.8, 0.36, 0.019)
    blade([[0.022, 0], [0.05, 0.08], [0.062, 0.24], [0.05, 0.38], [0, 0.52]], 0.012, (y) => y * y * 0.42, placed(0, 0.36, 0))
    p.add(turned([[0.02, -0.02], [0.05, 0], [0.02, 0.025]], 14), trim, placed(0, 0.36, 0))
    p.add(turned([[0.018, 0], [0.036, -0.06], [0.026, -0.2], [0.001, -0.19]], 9), cloth, placed(0, 0.33, 0))
    gem(0.005, 0.47)
  } else if (faction === 'flame' && order === 0) {
    blade([[0.03, 0], [0.032, 0.2], [0.038, 0.46], [0.03, 0.62], [0, 0.76]], 0.011, (y) => y * y * 0.24, placed(0, -0.2, 0))
    p.add(turned([[0.001, -0.01], [0.07, 0], [0.074, 0.01], [0.001, 0.022]], 22), trim, placed(0, -0.215, 0))
    p.add(pole(0.017, 0.24, 10), LEATHER, placed(0, -0.45, 0))
    p.add(lashing(0.0185, -0.33, 5, 10), cloth)
    p.add(turned([[0.001, -0.03], [0.026, -0.015], [0.022, 0.012], [0.001, 0.02]], 10), trim, placed(0, -0.46, 0))
    // the kiln's heat still in the fuller
    for (const z of [-1, 1]) p.add(block(0.007, rank ? 0.42 : 0.26, 0.003, 0.001), hexStuff(0xff7a3c, 0.4, 0, 0.4, 0.4 + rank * 0.3), placed(0.012, rank ? 0.05 : -0.03, z * 0.0105, 0, 0, -0.07))
    gem(0, -0.205, 0.03, 0.014)
  } else if (faction === 'flame') {
    for (const s of [-1, 1]) {
      const at = (y: number): THREE.Matrix4 => placed(0, 0, s * 0.02, 0, 0, s * 0.42).multiply(new THREE.Matrix4().makeTranslation(0, y, 0))
      blade([[0.024, 0], [0.03, 0.14], [0.026, 0.36], [0, 0.5]], 0.009, (y) => s * y * y * 0.2, at(-0.06))
      p.add(block(0.13, 0.018, 0.026, 0.006), trim, at(-0.07))
      p.add(pole(0.0145, 0.17, 10), LEATHER, at(-0.25))
      p.add(new THREE.SphereGeometry(0.021, 10, 8), trim, at(-0.26))
      p.add(lashing(0.016, 0, 3, 9), cloth, at(-0.16))
      if (rank === 2) p.add(new THREE.OctahedronGeometry(0.013).scale(1, 1.6, 1.4), light, at(-0.068))
    }
  } else if (order === 0) {
    // a staff whose head opens into a fan
    haft(-0.8, 0.3, 0.017)
    for (let i = 0; i < 9; i++) {
      const a = (i - 4) * 0.2
      const at = placed(0, 0.3, 0, 0, 0, -a)
      p.add(block(0.012, 0.42, 0.008, 0.002), i % 2 ? wood : trim, at.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.21, 0)))
      if (i < 8) {
        const leaf = new THREE.Shape([new THREE.Vector2(Math.sin(0) * 0.1, 0.12), new THREE.Vector2(0, 0.4), new THREE.Vector2(Math.sin(0.2) * 0.4, Math.cos(0.2) * 0.4), new THREE.Vector2(Math.sin(0.2) * 0.12, Math.cos(0.2) * 0.12)])
        p.add(new THREE.ExtrudeGeometry(leaf, { depth: 0.003, bevelEnabled: false }), i % 2 ? cloth : hexStuff(c.accent, 0.62, 0, 0.93), at)
      }
    }
    p.add(turned([[0.018, -0.03], [0.034, 0], [0.018, 0.03]], 12), trim, placed(0, 0.3, 0))
    gem(0, 0.3, 0.036, 0.016)
  } else {
    haft(-0.62, 0.38, 0.017)
    blade([[0.024, 0], [0.036, 0.1], [0.032, 0.26], [0.02, 0.38], [0, 0.47]], 0.01, (y) => y * y * 1.25, placed(0.0, 0.38, 0, 0, 0, -1.05))
    p.add(turned([[0.018, -0.05], [0.03, -0.02], [0.03, 0.03], [0.001, 0.08]], 12), trim, placed(0, 0.38, 0))
    p.add(lashing(0.0195, 0.28, 4, 10), cloth)
    gem(0, 0.38, 0.032, 0.015)
  }
  return p.build()
}

// ---- stands, lamps, poles -------------------------------------------------------------------------------------------

/** A tailor's figure of turned oak: a foot, a post, shoulders and an egg for a head. What is worn hides most of it. */
export function clothesStand(head: number): THREE.BufferGeometry {
  const p = new Piece()
  p.add(turned([[0.001, 0], [0.4, 0], [0.41, 0.03], [0.37, 0.07], [0.12, 0.085], [0.06, 0.13], [0.001, 0.13]], 30), DARK_OAK)
  p.add(new THREE.TorusGeometry(0.39, 0.009, 6, 34).rotateX(Math.PI / 2), BRASS, placed(0, 0.055, 0))
  p.add(turned([[0.034, 0], [0.026, 0.1], [0.024, 0.7], [0.04, 0.78], [0.085, 0.84], [0.1, 0.98], [0.085, 1.12], [0.1, 1.28], [0.075, 1.38], [0.034, 1.44], [0.034, head - 0.11]], 18), OAK, placed(0, 0.08, -0.01))
  p.add(turned([[0.001, -0.125], [0.05, -0.1], [0.072, -0.03], [0.076, 0.03], [0.055, 0.09], [0.001, 0.115]], 20), OAK, placed(0, head, 0.012))
  return p.build()
}

/** A pair of forearms to wear arm guards, on a low table's top. */
export function armsStand(): THREE.BufferGeometry {
  const p = new Piece()
  p.add(block(0.66, 0.05, 0.46, 0.014), OAK, placed(0, 0.86, 0))
  for (const x of [-0.27, 0.27]) for (const z of [-0.17, 0.17]) p.add(turned([[0.018, 0], [0.028, 0.1], [0.022, 0.5], [0.032, 0.84]], 10), DARK_OAK, placed(x, 0, z))
  for (const z of [-0.17, 0.17]) p.add(block(0.54, 0.05, 0.03, 0.008), DARK_OAK, placed(0, 0.3, z))
  for (const s of [-1, 1]) {
    const at = placed(s * 0.15, 0.885, 0, 0, 0, s * -0.06)
    p.add(turned([[0.075, 0], [0.078, 0.02], [0.04, 0.035]], 18), DARK_OAK, at.clone())
    // wraps, a plate over them, and the straps that hold it
    p.add(turned([[0.032, 0.03], [0.03, 0.09], [0.047, 0.29], [0.04, 0.33], [0.001, 0.335]], 18), [0.33, 0.27, 0.18, 0, 0.93, 0], at.clone())
    p.add(new THREE.CylinderGeometry(0.057, 0.041, 0.2, 16, 1, true, -1.1, 2.2), IRON, at.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.19, 0)))
    for (const y of [0.115, 0.19, 0.265]) p.add(new THREE.TorusGeometry(0.0335 + y * 0.055, 0.0055, 5, 20).rotateX(Math.PI / 2), LEATHER, at.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0)))
    for (const y of [0.13, 0.25]) p.add(new THREE.SphereGeometry(0.008, 6, 5), BRASS, at.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0.039 + y * 0.06)))
  }
  return p.build()
}

/** Where a weapon hangs on the wall rack: facing +z, its middle at the origin. */
export function weaponRack(): THREE.BufferGeometry {
  const p = new Piece()
  for (const x of [-0.42, 0.42]) p.add(block(0.09, 1.9, 0.07, 0.014), DARK_OAK, placed(x, 0, -0.05))
  for (const y of [-0.55, 0.55]) p.add(block(1.0, 0.1, 0.05, 0.012), OAK, placed(0, y, -0.03))
  for (const y of [-0.55, 0.55]) for (const s of [-1, 1]) {
    p.add(rope([V(s * 0.045, y, -0.01), V(s * 0.05, y, 0.07), V(s * 0.05, y + 0.03, 0.1)], 0.008, 8), BRASS)
  }
  return p.build()
}

/** A standing lamp with the faction's light in it. */
export function lampShape(faction: FactionId, level: CityLevel): THREE.BufferGeometry {
  const metal = level < 3 ? IRON : BRASS
  const p = new Piece()
  p.add(turned([[0.001, 0], [0.19, 0], [0.19, 0.06], [0.08, 0.11], [0.045, 0.2], [0.035, 0.98], [0.06, 1.04], [0.13, 1.09], [0.13, 1.12], [0.001, 1.12]], 16), metal)
  ringOf(6, (a) => p.add(pole(0.009, 0.3, 6), metal, placed(Math.sin(a) * 0.105, 1.12, Math.cos(a) * 0.105)))
  p.add(turned([[0.155, 0], [0.16, 0.02], [0.09, 0.09], [0.03, 0.12], [0.02, 0.16], [0.001, 0.19]], 16), metal, placed(0, 1.41, 0))
  p.add(turned([[0.001, 0], [0.05, 0.02], [0.07, 0.1], [0.045, 0.2], [0.001, 0.26]], 12), hexStuff(faction === 'tide' || faction === 'gale' ? 0xffe2b0 : 0xffb45e, 0.9, 0, 0.4, 0.9), placed(0, 1.125, 0))
  return p.build()
}

export const BANNER = { width: 0.78, drop: 1.75, bar: 3.1, out: 0.1 } as const
export function bannerPole(level: CityLevel): THREE.BufferGeometry {
  const metal = level < 3 ? IRON : BRASS
  const p = new Piece()
  p.add(turned([[0.22, 0], [0.21, 0.12], [0.13, 0.17], [0.05, 0.2]], 12), [0.18, 0.175, 0.16, 0, 0.66, 0])
  p.add(pole(0.03, 3.3, 10, 0.022), DARK_OAK, placed(0, 0.1, 0))
  p.add(new THREE.CylinderGeometry(0.014, 0.014, BANNER.width + 0.14, 8).rotateZ(Math.PI / 2), metal, placed(0, BANNER.bar, BANNER.out))
  p.add(new THREE.CylinderGeometry(0.012, 0.012, BANNER.out, 6).rotateX(Math.PI / 2), metal, placed(0, BANNER.bar, BANNER.out / 2))
  for (const s of [-1, 1]) p.add(new THREE.SphereGeometry(0.024, 8, 6), metal, placed(s * (BANNER.width / 2 + 0.07), BANNER.bar, BANNER.out))
  p.add(turned([[0.001, 0.24], [0.036, 0.11], [0.014, 0.05], [0.034, 0.02], [0.03, 0], [0.001, -0.01]], 9), metal, placed(0, 3.4, 0))
  return p.build()
}

/** The rod and tassels a long streak adds to a banner's hem; nothing for plain cloth. */
export function bannerHem(trim: BannerTrim): THREE.BufferGeometry | null {
  if (!trim) return null
  const metal = trim === 2 ? GRADE_METAL[3] : BRASS
  const p = new Piece()
  p.add(new THREE.CylinderGeometry(0.012, 0.012, BANNER.width + 0.04, 8).rotateZ(Math.PI / 2), metal)
  for (let i = 0; i < 7; i++) p.add(turned([[0.004, 0], [0.012, -0.03], [0.017, -0.12], [0.001, -0.115]], 6), trim === 2 ? [0.62, 0.38, 0.1, 0.4, 0.6, 0] : [0.45, 0.36, 0.2, 0, 0.93, 0], placed((i / 6 - 0.5) * BANNER.width, -0.01, 0))
  return p.build()
}

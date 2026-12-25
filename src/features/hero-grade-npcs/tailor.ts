// What the townsfolk wear over the hero's clothes: the game's own armour, wraps and cloaks (gear.ts), and a few trade things
// cut here to the same body with the same tools: an apron, a cap, a helm, a hood laid back.
import type { CharacterDesign } from '../../game/character-design.ts'
import type { ElementId } from '../../game/elements.ts'
import { makeGear } from '../../game/gear.ts'
import { BodyShape, GearMesh, Hull, ZC, mix, round, shareOf, smooth, turned, type GearKind, type Hang, type Look, type P3 } from '../../game/gear-shape.ts'
import type { Hero, Piece } from './hero.ts'
import type { Drape } from './refit.ts'

export interface Sewn {
  piece: Piece
  own: Float32Array
  kind: GearKind
  drape: Drape
}

const HZ = -0.012
const headAt = (y: number, a: number, r: number): P3 => turned(y, a, r, HZ)
const roundHead = (p: P3): [number, number, number] => [p[1], (Math.atan2(p[0], p[2] - HZ) * 180) / Math.PI, Math.hypot(p[0], p[2] - HZ)]
const out = (p: P3): P3 => [p[0], 0, p[2] - ZC]
const HEAD: Hang = { Head: 1 }
const WHITE: Look = { kind: 'cloth', color: 0xffffff }, STEEL: Look = { kind: 'metal', color: 0xffffff }

/** The clothes that lie under things. One vertex in five is plenty to hang something on, and this is looked through for each. */
type Skin = ReturnType<BodyShape['of']>[number]
const cloths = (hero: Hero): Skin[] => {
  let have = laid.get(hero)
  if (!have) laid.set(hero, (have = hero.shape.of(/^(Coat|Tunic|Sash|Trousers|Hood|Boots|Skin)/).filter((_, i) => i % 5 === 0)))
  return have
}
const laid = new WeakMap<Hero, Skin[]>()

/** Lacquer that has been out in all weathers: paler than a hero's, most where it is darkest. */
const worn = (c: number): number => c ** 0.82

/** The bones under a gear mesh, and its triangles as pieces: one for each thing it is made of. */
export function sew(g: GearMesh, hero: Hero, drape: (vertex: number) => Drape): Sewn[] {
  const made = g.build(hero.boneNames, cloths(hero)), sewn: Sewn[] = []
  const any = Object.values(made)[0]
  if (!any) return sewn
  const { skinIndex, skinWeight } = any.attributes, n = g.hang.length
  const bones: (readonly [string, number])[][] = Array.from({ length: n }, (_, i) => [0, 1, 2, 3].map((k) => [hero.boneNames[skinIndex.getComponent(i, k)], skinWeight.getComponent(i, k)] as const).filter((b) => b[1] > 0.004))
  // Laid on by the metre: round the arm, the leg or the trunk, whichever it lies on.
  const round2 = (i: number): [along: number, turn: number, r: number] => {
    const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2]
    if (Math.abs(x) > 0.3) return [Math.abs(x), Math.atan2(z + 0.069, y - 1.455), 0.05]
    if (y < 0.5 && bones[i].some(([b]) => /^calf/.test(b))) return [y, Math.atan2(Math.abs(x) - 0.114, z + 0.045), 0.06]
    return [y, Math.atan2(x, z - ZC), y > 1.5 ? 0.1 : 0.17]
  }
  // Armour is made with an inside; nobody looks in there, and the townsfolk's material shows both sides of what is left.
  const inside = (t: readonly number[]): boolean => {
    if (g.pos[t[0] * 3 + 1] < 0.06) return false
    let d = 0
    for (const v of t) {
      const x = g.pos[v * 3], y = g.pos[v * 3 + 1], z = g.pos[v * 3 + 2]
      const o = Math.abs(x) > 0.3 || (Math.abs(x) > 0.19 && y > 1.36) ? [0, y - 1.455, z + 0.069] : y < 0.5 && bones[v].some(([b]) => /^calf/.test(b)) ? [x - Math.sign(x) * 0.114, 0, z + 0.045] : [x, 0, z - ZC]
      d += (g.nor[v * 3] * o[0] + g.nor[v * 3 + 1] * o[1] + g.nor[v * 3 + 2] * o[2]) / (Math.hypot(o[0], o[1], o[2]) || 1)
    }
    return d < -1
  }
  for (const kind of ['plate', 'metal', 'cloth'] as const) for (const way of ['none', 'skirt', 'cloak'] as const) {
    const index: number[] = [], pos: number[] = [], nor: number[] = [], uv: number[] = [], own: number[] = [], of: (readonly [string, number])[][] = [], at = new Map<number, number>()
    const list = g.idx[kind]
    for (let i = 0; i < list.length; i += 3) {
      if (drape(list[i]) !== way) continue
      const t = [list[i], list[i + 1], list[i + 2]]
      if (inside(t)) continue
      const u = t.map(round2)
      // (a ring's last column runs on past the seam instead of back round the whole body)
      const most = Math.max(...u.map((q) => q[1])), wraps = most - Math.min(...u.map((q) => q[1])) > Math.PI
      t.forEach((v, k) => {
        const over = wraps && u[k][1] < 0 ? 1 : 0, key = v * 2 + over
        let m = at.get(key)
        if (m === undefined) {
          at.set(key, (m = of.length))
          for (let q = 0; q < 3; q++) {
            pos.push(g.pos[v * 3 + q])
            nor.push(g.nor[v * 3 + q])
            own.push(g.col[v * 3 + q])
          }
          uv.push((u[k][1] + over * Math.PI * 2) * u[k][2], u[k][0])
          of.push(bones[v])
        }
        index.push(m)
      })
    }
    if (!index.length) continue
    // For what is dyed later: how much darker than its brightest place it was made is its depth.
    const deep = Float32Array.from({ length: of.length }, (_, i) => Math.max(own[i * 3], own[i * 3 + 1], own[i * 3 + 2])), top = deep.reduce((a, b) => Math.max(a, b), 1e-4)
    const open = deep.map((x) => 0.45 + (0.55 * x) / top)
    sewn.push({
      kind, drape: way, own: Float32Array.from(own, worn),
      piece: { part: `sewn-${kind}`, stuff: kind, count: of.length, pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), open, bones: of, index: Uint32Array.from(index) },
    })
  }
  for (const x of Object.values(made)) x?.dispose()
  return sewn
}

/** The body without the hood: what goes round a bare head would else be made to go round that. */
function bareheaded(hero: Hero): BodyShape {
  const s = Object.create(hero.shape) as BodyShape
  Object.defineProperty(s, 'skin', { value: hero.shape.skin.filter((v) => !/^Hood/.test(v.part)) })
  return s
}

/** The game's own armour and accessories for a design. The cloak comes apart from the rest, for it is dyed and hangs. */
export function gear(hero: Hero, d: CharacterDesign, el: ElementId): { worn: Sewn[]; cloak: Sewn[] } {
  const body = bareheaded(hero)
  const g = makeGear(body, d, el, { plates: true }), caped = d.extras.includes('cloak')
  const from = caped ? makeGear(body, { ...d, extras: d.extras.filter((x) => x !== 'cloak') }, el, { plates: true }).hang.length : Infinity
  // The arms are the hero's own where nothing goes on them; and a cuff turned up over a long sleeve is only for a long sleeve.
  const bare = d.gauntlets === 'none', long = hero.shape.skin.some((v) => v.part === 'Coat' && Math.abs(v.p[0]) > 0.55)
  const spare = (v: number): boolean => {
    const x = Math.abs(g.pos[v * 3])
    return x > 0.46 && v < from && (bare || (!long && x < 0.514 && Math.hypot(g.pos[v * 3 + 1] - 1.455, g.pos[v * 3 + 2] + 0.069) > 0.07))
  }
  for (const k of ['plate', 'metal', 'cloth'] as const) g.idx[k] = g.idx[k].filter((_, i, all) => ![0, 1, 2].every((q) => spare(all[i - (i % 3) + q])))
  // (gear.ts hangs shin plates on the calf by name; what is "near" the cloth moves as the cloth does)
  const all = sew(g, hero, (v) => (v >= from ? 'cloak' : g.hang[v] === 'near' && g.pos[v * 3 + 1] < 1.05 ? 'skirt' : 'none'))
  return { worn: all.filter((s) => s.drape !== 'cloak'), cloak: all.filter((s) => s.drape === 'cloak') }
}

const trunkOf = (hero: Hero): Hull => new Hull(hero.shape.of(/^(Coat|Tunic|Sash|Belt|Trousers|Pendant)/, (s) => shareOf(s, /upperarm|lowerarm|sleeve|cuff/) < 0.35 && (s.p[1] < 1.46 || Math.abs(s.p[0]) < 0.19) && !(s.p[1] > 1.46 && shareOf(s, /Head|hood/) > 0.5)), round, 0.36, 1.5)
const skullOf = (hero: Hero, hood: boolean): Hull => new Hull(hero.shape.of(hood ? /^(Skin|Hair|Hood)$/ : /^(Skin|Hair)$/, (s) => s.p[1] > 1.5 && Math.abs(s.p[0]) < 0.2), roundHead, 1.5, 1.8, 0.014, 40, 2)

const tie = (n: number, f: (k: number) => P3): P3[] => Array.from({ length: n }, (_, i) => f(i / (n - 1)))

/** `bib`: a smith's, of hide, up to the breast; else a trader's, tied at the waist. */
export function apron(hero: Hero, bib: boolean): Sewn[] {
  const g = new GearMesh(), trunk = trunkOf(hero)
  const top = 1.075, low = bib ? 0.5 : 0.62, wide = bib ? 78 : 62, cols = 15, rows = 9
  const lift = (y: number): number => 0.017 + 0.03 * smooth(1.05, low, y)
  g.plate(tie(rows, (k) => [k, 0, 0]).map(([k]) => Array.from({ length: cols }, (_, c): P3 => {
    const u = (c / (cols - 1)) * 2 - 1, y = mix(top, low + 0.035 * Math.abs(u) ** 3, k), a = u * wide * (0.86 + 0.14 * k)
    return turned(y, a, trunk.r(y, a) + lift(y) + Math.sin(u * 8.5) * 0.006 * smooth(0.1, 1, k))
  })), WHITE, 'near', out, { thick: 0.004, shade: (r, c) => (r >= rows - 1 || c === 0 || c === cols - 1 ? 0.7 : 0.93 + 0.07 * Math.sin((c / (cols - 1)) * 17)) })
  const ring = tie(37, (k) => turned(top - 0.01, k * 350, trunk.r(top - 0.01, k * 350) + 0.01))
  g.tube(ring, 0.0095, { ...WHITE, color: 0xb0b0b0 }, 'trunk', { sides: 6 })
  if (bib) {
    const at = (y: number, a: number): P3 => turned(y, a, trunk.r(y, a) + 0.016)
    g.plate(tie(6, (k) => [k, 0, 0]).map(([k]) => Array.from({ length: 9 }, (_, c) => at(mix(1.36, 1.07, k), ((c / 8) * 2 - 1) * mix(27, 47, smooth(0, 0.8, k))))), WHITE, 'trunk', out, { thick: 0.004, shade: (r, c) => (r === 0 || c === 0 || c === 8 ? 0.72 : 1) })
    for (const s of [-1, 1]) {
      const strap = tie(15, (k) => {
        const over = Math.sin(k * Math.PI), a = s * mix(26, 168, k), y = 1.35 + over * 0.16 - k * 0.1
        return turned(y, a, mix(trunk.r(1.36, a), 0.13, over) + 0.019)
      })
      g.tube(strap, 0.011, { ...WHITE, color: 0xa8a8a8 }, 'trunk', { sides: 5 })
      g.dome(at(1.345, s * 25), out(at(1.345, s * 25)), 0.012, 0.012, STEEL, 'trunk', 8)
    }
    // a pocket for the small tools
    const p = (dx: number, y: number): P3 => {
      const a = 24 + dx * 14
      return turned(y, a, trunk.r(y, a) + lift(y) + 0.009)
    }
    g.plate([0.94, 0.9, 0.83].map((y) => [-1, -0.4, 0.4, 1].map((d) => p(d, y))), { ...WHITE, color: 0xd0d0d0 }, 'near', out, { thick: 0.006 })
  } else {
    const k0 = ring[36], side = turned(1.05, 350, trunk.r(1.05, 350) + 0.03)
    g.dome(k0, out(k0), 0.02, 0.018, { ...WHITE, color: 0xc0c0c0 }, 'trunk', 8)
    for (const s of [0, 1]) g.plate(tie(6, (k) => [k, 0, 0]).map(([k]) => [-1, 1].map((d): P3 => [side[0] + d * (0.011 + 0.006 * k) - s * 0.026 * k, side[1] - k * (s ? 0.2 : 0.26), side[2] + 0.004 + 0.012 * k])), { ...WHITE, color: 0xc8c8c8 }, 'near', out, { thick: 0.003 })
  }
  return sew(g, hero, (v) => (g.pos[v * 3 + 1] < 1.05 && g.hang[v] === 'near' ? 'skirt' : 'none'))
}

/** Rings round the head, closed at the crown. `rise`: [height above the brow, how far out from the hair] from the rim up. */
function crown(g: GearMesh, skull: Hull, brow: number, rise: readonly (readonly [number, number])[], look: Look, o: { fold?: number; shade?: (r: number) => number } = {}): void {
  const n = 28, tip = rise[rise.length - 1][0] + brow
  g.plate(rise.map(([h, d], r) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 360, y = brow + h - 0.012 * (0.5 - 0.5 * Math.cos((a * Math.PI) / 180)) * (1 - r / (rise.length - 1))
    return headAt(y, a, r === rise.length - 1 ? 0.003 : Math.max(0.02, skull.r(Math.min(y, tip - 0.05), a) + d + (o.fold ?? 0) * Math.cos(i * 1.8)))
  })), look, HEAD, (p) => [p[0], Math.max(0, p[1] - brow - 0.03) * 4, p[2] - HZ], { loop: true, thick: 0.004, back: false, shade: o.shade })
}

/** The height of the brow in the file's pose. */
const browOf = (hero: Hero): number => {
  const eyes = hero.shape.of(/^Eyes/)
  return (eyes.length ? eyes.reduce((n, s) => n + s.p[1], 0) / eyes.length : 1.655) + 0.038
}

/** A trader's soft cap with a rolled brim. */
export function cap(hero: Hero): Sewn[] {
  const g = new GearMesh(), skull = skullOf(hero, false), y = browOf(hero) + 0.008
  crown(g, skull, y, [[0, 0.008], [0.03, 0.017], [0.055, 0.022], [0.078, 0.012], [0.095, -0.016], [0.102, -0.05], [0.104, -0.2]], WHITE, { fold: 0.0025, shade: (r) => [0.7, 0.95, 1, 1, 1, 1, 1][r] })
  g.tube(Array.from({ length: 30 }, (_, i) => {
    const a = i * 12, h = y + 0.006 - 0.012 * (0.5 - 0.5 * Math.cos((a * Math.PI) / 180))
    return headAt(h, a, skull.r(h, a) + 0.012)
  }), 0.013, { kind: 'plate', color: 0xffffff }, HEAD, { loop: true, sides: 8 })
  return sew(g, hero, () => 'none')
}

/** A guard's helm: ribbed skull, brim, and lames down the neck. */
export function helm(hero: Hero): Sewn[] {
  const g = new GearMesh(), skull = skullOf(hero, false), y = browOf(hero) + 0.004
  crown(g, skull, y, [[0, 0.012], [0.03, 0.014], [0.055, 0.01], [0.078, 0.0], [0.096, -0.024], [0.108, -0.055], [0.112, -0.2]], STEEL)
  const brim = (h: number, d: number, a: number): P3 => headAt(y + h - 0.012 * (0.5 - 0.5 * Math.cos((a * Math.PI) / 180)), a, skull.r(y, a) + d)
  const A = Array.from({ length: 28 }, (_, i) => (i / 28) * 360)
  const lip = (a: number): number => 0.02 + 0.022 * Math.max(0, Math.cos((a * Math.PI) / 180)) ** 2
  g.plate([A.map((a) => brim(0.012, 0.012, a)), A.map((a) => brim(0.002, 0.012 + lip(a) * 0.6, a)), A.map((a) => brim(-0.01, 0.012 + lip(a), a))], STEEL, HEAD, (p) => [p[0], 0.4, p[2] - HZ], { loop: true, thick: 0.004 })
  g.tube(A.map((a) => brim(-0.01, 0.012 + lip(a), a)), 0.0036, { kind: 'plate', color: 0xffffff }, HEAD, { loop: true, sides: 5 })
  for (let i = 0; i < 3; i++) {
    const B = Array.from({ length: 15 }, (_, k) => mix(96, 264, k / 14)), h = -0.004 - i * 0.03, o = 0.016 + i * 0.007
    g.plate([B.map((a) => brim(h, o, a)), B.map((a) => brim(h - 0.018, o + 0.005, a)), B.map((a) => brim(h - 0.036, o + 0.008, a))], STEEL, HEAD, (p) => [p[0], 0, p[2] - HZ], { thick: 0.004, shade: (r) => [0.7, 1, 1.1][r] })
  }
  // cheek plates, a ridge over the crown, a boss on the brow
  for (const s of [-1, 1]) g.plate([0, 0.035, 0.07, 0.095].map((d, r) => [0, 1, 2].map((k) => brim(-0.006 - d, 0.013, s * mix(88 - r * 3, 62 + r * 5, k / 2)))), STEEL, HEAD, (p) => [p[0], 0, p[2] - HZ], { thick: 0.004 })
  g.tube(tie(11, (k) => {
    const t = mix(-1.25, 1.25, k)
    return [0, y + 0.01 + Math.cos(t) * 0.105, HZ + Math.sin(-t) * 0.106 + 0.004]
  }), (i) => 0.004 + 0.003 * Math.sin((i / 10) * Math.PI), { kind: 'plate', color: 0xffffff }, HEAD, { sides: 6 })
  g.dome(brim(0.034, 0.013, 0), [0, 0.2, 1], 0.017, 0.009, { kind: 'plate', color: 0xffffff }, HEAD, 10)
  return sew(g, hero, () => 'none')
}

const neckOf = (hero: Hero): Hull => new Hull(hero.shape.of(/^Skin$/, (s) => s.p[1] > 1.36 && s.p[1] < 1.53 && Math.abs(s.p[0]) < 0.12), round, 1.38, 1.53, 0.02, 24, 0)

/** The neck, whole: the fighter's own is only there where the hood lets it be seen. */
export function nape(hero: Hero): Sewn[] {
  const g = new GearMesh(), neck = neckOf(hero), n = 20, Y = [1.545, 1.52, 1.49, 1.45, 1.41]
  g.plate(Y.map((y) => Array.from({ length: n }, (_, i) => turned(y, i * (360 / n), neck.r(Math.min(y, 1.515), i * (360 / n)) - (y > 1.53 ? 0.016 : 0.0105)))), WHITE, SPINE_TOP, out, { loop: true, back: false })
  return sew(g, hero, () => 'none')
}

/** The robe over the shoulders: the fighter's own has none under the hood's mantle, so it is cut from the mantle, laid closer. */
export function yoke(hero: Hero): Sewn[] {
  const IN = 0.013
  // (a hood that is off already hides nothing: that robe is whole)
  if (!hero.shape.skin.some((v) => v.part === 'Hood' && v.p[1] > 1.68)) return []
  return hero.pieces.filter((p) => p.part === 'Hood' && p.stuff === 'coat').map((p) => {
    const pos = Float32Array.from(p.pos, (v, i) => v - p.nor[i] * IN), on = (i: number): boolean => pos[i * 3 + 1] > 1.36 && pos[i * 3 + 1] < 1.515 && Math.abs(pos[i * 3]) < 0.27 && (Math.abs(pos[i * 3]) > 0.115 || pos[i * 3 + 2] < -0.09) && p.nor[i * 3 + 1] > -0.2
    const index: number[] = []
    for (let i = 0; i < p.index.length; i += 3) if (on(p.index[i]) && on(p.index[i + 1]) && on(p.index[i + 2])) index.push(p.index[i], p.index[i + 1], p.index[i + 2])
    return { kind: 'cloth' as const, drape: 'none' as const, own: new Float32Array(0), piece: { ...p, part: 'Yoke', pos, index: Uint32Array.from(index), open: p.open.map((v) => 0.4 + 0.6 * v) } }
  })
}

/** The boots' soles, whole: the fighter's own are a rim round nothing, too thin to be made simpler. */
export function soles(hero: Hero): Sewn[] {
  const g = new GearMesh(), n = 9
  for (const side of [1, -1] as const) {
    const rim = hero.shape.of(/^Boots$/, (v) => v.p[1] < 0.04 && v.p[0] * side > 0).map((v) => v.p)
    if (!rim.length) continue
    const z0 = Math.min(...rim.map((q) => q[2])) - 0.002, z1 = Math.max(...rim.map((q) => q[2])) + 0.002
    const across = tie(n, (k) => [0, 0, mix(z0, z1, 0.5 - 0.5 * Math.cos(k * Math.PI))]).map(([, , z]): [number, number, number] => {
      const x = rim.filter((q) => Math.abs(q[2] - z) < 0.014).map((q) => q[0])
      return [Math.min(...x) - 0.002, Math.max(...x) + 0.002, z]
    })
    const mid = across.map(([lo, hi]) => (lo + hi) / 2), round = [...across.map((_, i) => i), ...across.map((_, i) => n - 1 - i)]
    const ring = (y: number, k: number): P3[] => round.map((i, q) => [mix(mid[i], q < n ? across[i][1] : across[i][0], k), y, across[i][2]])
    g.plate([ring(-0.008, 1), ring(0.03, 1), ring(0.034, 0)], WHITE, side > 0 ? { foot_l: 1 } : { foot_r: 1 }, (q) => [q[0] - mix(mid[4], mid[5], 0.5), 0.05, (q[2] - (z0 + z1) / 2) * 0.4], { loop: true, back: false })
  }
  return sew(g, hero, () => 'none')
}

/** The shirt's collar in the robe's neck, which the hood else fills. */
export function collar(hero: Hero): Sewn[] {
  const g = new GearMesh(), trunk = trunkOf(hero), neck = neckOf(hero), n = 28
  const ring = (y: number, k: number, add: number, tilt: number): P3[] => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 360, front = 0.5 + 0.5 * Math.cos((a * Math.PI) / 180), h = y - tilt * front
    return turned(h, a, mix(neck.r(Math.min(h, 1.5), a), Math.min(0.17, trunk.r(1.43, a)), k) + add)
  })
  g.plate([ring(1.51, 0, 0.01, 0.035), ring(1.508, 0, 0.017, 0.035), ring(1.485, 0, 0.019, 0.035), ring(1.47, 0.35, 0.012, 0.035), ring(1.435, 0.8, 0.004, 0.03), ring(1.39, 1, -0.008, 0.02)], WHITE, SPINE_TOP, out, { loop: true, thick: 0.004, back: false, shade: (r) => [0.7, 1, 0.95, 0.85, 0.7, 0.55][r] })
  return sew(g, hero, () => 'none')
}
const SPINE_TOP = (p: P3): Record<string, number> => {
  const k = smooth(1.46, 1.53, p[1]) * 0.7
  return { spine_03: 1 - k, neck_01: k }
}

/** A hood laid back: gathered round the neck, heavy behind. */
export function hoodBack(hero: Hero): Sewn[] {
  const g = new GearMesh(), neck = neckOf(hero), n = 26
  const line = (y: number, off: number): P3[] => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 360, back = 0.5 - 0.5 * Math.cos((a * Math.PI) / 180)
    return turned(y - 0.055 * (1 - back) ** 1.5 - 0.012 * back, a, neck.r(1.48, a) + off + back * 0.026)
  })
  const fat = (k: number) => (i: number): number => k * (0.015 + 0.026 * (0.5 - 0.5 * Math.cos((i / n) * Math.PI * 2)) ** 1.4 + 0.0018 * Math.sin(i * 2.6))
  g.tube(line(1.492, 0.034), fat(1), WHITE, SPINE_TOP, { loop: true, sides: 9 })
  g.tube(line(1.52, 0.02), fat(0.75), { ...WHITE, color: 0xd8d8d8 }, SPINE_TOP, { loop: true, sides: 7 })
  return sew(g, hero, () => 'none')
}

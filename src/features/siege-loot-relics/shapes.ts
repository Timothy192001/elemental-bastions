// The pedestals and the relics as geometry, cut with the faction monuments' own tools: a pedestal in the stone of the base
// it stands in, each relic in its own faction's. All that is of one surface is one mesh.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { Carving, block, gem, prism, turned, type SurfaceId, type V3 } from '../faction-monuments/carving.ts'
import { PLACES, TOP } from './place.ts'
import type { Relic } from './rules.ts'

const { PI, sin, cos } = Math
const round = (n: number, put: (a: number, i: number) => void, from = 0): void => {
  for (let i = 0; i < n; i++) put(from + (i / n) * PI * 2, i)
}
const ring = (r: number, thick: number, around = 28): THREE.BufferGeometry => new THREE.TorusGeometry(r, thick, 6, around)
/** A disc that stands up and faces +z. */
const disc = (r: number, deep: number, sides = 28): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, deep, sides, 1).rotateX(PI / 2)

const SIDES: Readonly<Record<FactionId, number>> = { stone: 4, tide: 8, flame: 6, gale: 12 }

/** Its foot at y = 0, its front to +z. The rune on it is lit once its relic is home. */
function pedestal(c: Carving, own: FactionId, lit: boolean): void {
  const n = SIDES[own]
  // (a square one reaches further into its corners)
  const k = n === 4 ? 1 : 0.92
  c.put('stone', prism(n, 0.52 * k, 0.5 * k, 0.16), { tone: 0.9 })
  c.put('trim', prism(n, 0.47 * k, 0.43 * k, 0.08), { at: [0, 0.16, 0] })
  c.put('stone', prism(n, 0.38 * k, 0.33 * k, 0.78), { at: [0, 0.24, 0] })
  c.put('metal', prism(n, 0.37 * k, 0.37 * k, 0.05), { at: [0, 0.98, 0] })
  c.put('stone', prism(n, 0.35 * k, 0.48 * k, 0.14), { at: [0, 1.03, 0] })
  c.put('trim', prism(n, 0.5 * k, 0.49 * k, TOP - 1.17), { at: [0, 1.17, 0], tone: 1.05 })
  // a framed panel on the front, and the rune in it
  const z = 0.38 * k * cos(PI / n) - 0.015
  c.put('trim', block(0.27, 0.5, 0.05, 0.015), { at: [0, 0.6, z], turn: [-0.055, 0, 0] })
  c.put('stone', block(0.2, 0.43, 0.06, 0.01), { at: [0, 0.6, z + 0.002], turn: [-0.055, 0, 0], tone: 0.72 })
  const rune = (at: V3, turn: number, w: number, h: number): void => void c.put(lit ? 'glow' : 'trim', block(w, h, 0.03, 0.006), { at: [at[0], at[1], z + 0.03 + at[2]], turn: [-0.055, 0, turn], tone: 0.8 })
  rune([0, 0.62, 0], PI / 4, 0.085, 0.085)
  rune([0, 0.74, -0.008], 0, 0.1, 0.022)
  rune([0, 0.5, 0.006], 0, 0.1, 0.022)
}

type Draw = (c: Carving) => void

const keystoneIdol: Draw = (c) => {
  c.put('trim', block(0.5, 0.08, 0.36, 0.02), { at: [0, 0.04, 0] })
  // broad at the top, as a keystone is
  c.put('stone', prism(4, 0.24, 0.34, 0.42), { at: [0, 0.08, 0] })
  c.put('stone', block(0.36, 0.28, 0.3, 0.05), { at: [0, 0.63, 0], tone: 1.12 })
  c.put('metal', block(0.4, 0.06, 0.34, 0.015), { at: [0, 0.72, 0] })
  c.put('trim', block(0.3, 0.07, 0.24, 0.02), { at: [0, 0.8, 0] })
  c.put('stone', block(0.07, 0.13, 0.08, 0.02), { at: [0, 0.6, 0.16], tone: 1.15 })
  for (const s of [-1, 1]) {
    c.put('glow', block(0.075, 0.035, 0.03, 0.006), { at: [s * 0.09, 0.64, 0.15], turn: [0, 0, s * 0.16] })
    c.put('stone', block(0.11, 0.36, 0.16, 0.03), { at: [s * 0.27, 0.32, 0.04], turn: [0, 0, s * -0.12] })
    c.put('stone', block(0.2, 0.1, 0.12, 0.03), { at: [s * 0.13, 0.2, 0.21], turn: [0, s * 0.35, 0], tone: 1.1 })
  }
}

const rampartSeal: Draw = (c) => {
  c.put('trim', block(0.46, 0.1, 0.24, 0.02), { at: [0, 0.05, 0] })
  c.put('stone', disc(0.36, 0.12), { at: [0, 0.45, 0] })
  c.put('metal', ring(0.36, 0.045), { at: [0, 0.45, 0], smooth: true })
  // a wall with its battlements, raised on both faces
  for (const f of [-1, 1]) {
    c.put('trim', block(0.4, 0.15, 0.05, 0.012), { at: [0, 0.37, f * 0.075], tone: 1.1 })
    for (const x of [-0.15, 0, 0.15]) c.put('trim', block(0.09, 0.11, 0.05, 0.012), { at: [x, 0.49, f * 0.075], tone: 1.1 })
    c.put('glow', block(0.07, 0.1, 0.03, 0.01), { at: [0, 0.35, f * 0.092] })
    c.put('metal', gem(0.05, 0.12, 4), { at: [0, 0.66, f * 0.07] })
  }
}

const drownedHorn: Draw = (c) => {
  for (const x of [-0.13, 0.16]) {
    c.put('metal', prism(6, 0.09, 0.07, 0.04), { at: [x, 0, 0] })
    c.put('metal', prism(6, 0.022, 0.022, x < 0 ? 0.17 : 0.24), { at: [x, 0.03, 0] })
  }
  // wound up out of the mouthpiece, wider with each step
  const n = 14
  const at = (i: number): THREE.Vector3 => {
    const a = -2.75 + (i / n) * 3.35
    const r = 0.27 + 0.05 * (i / n)
    return new THREE.Vector3(cos(a) * r, 0.5 + sin(a) * r * 0.95, 0)
  }
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)]
    const way = q.clone().sub(p)
    const wide = (k: number): number => 0.032 + 0.075 * (k / n) ** 1.3
    c.put(i % 5 === 4 ? 'metal' : 'ice', prism(10, wide(i), wide(i + 1), way.length() + 0.012).translate(0, -0.006, 0), { at: [p.x, p.y, 0], turn: [0, 0, Math.atan2(-way.x, way.y)], smooth: true })
  }
  const end = at(n)
  const last = end.clone().sub(at(n - 1))
  const lean = Math.atan2(-last.x, last.y)
  c.put('metal', turned([[0.105, 0], [0.12, 0.05], [0.19, 0.13], [0.2, 0.15], [0.17, 0.14], [0.09, 0.03]], 20), { at: [end.x, end.y, 0], turn: [0, 0, lean], smooth: true })
  c.put('glow', prism(16, 0.1, 0.1, 0.012), { at: [end.x - sin(lean) * 0.07, end.y + cos(lean) * 0.07, 0], turn: [0, 0, lean] })
}

const frostChalice: Draw = (c) => {
  c.put('metal', turned([[0, 0], [0.2, 0], [0.2, 0.03], [0.09, 0.08], [0.045, 0.16], [0.07, 0.22], [0.045, 0.28], [0.1, 0.36], [0.23, 0.48], [0.27, 0.68], [0.24, 0.68], [0.2, 0.52], [0, 0.44]], 28), { smooth: true, tone: 1.25 })
  c.put('glow', prism(24, 0.215, 0.215, 0.012), { at: [0, 0.6, 0] })
  round(7, (a, i) => c.put('ice', gem(0.055, 0.24 + (i % 3) * 0.05, 5), { at: [sin(a) * 0.25, 0.68, cos(a) * 0.25], turn: [cos(a) * 0.3, 0, -sin(a) * 0.3] }))
  round(5, (a) => c.put('ice', gem(0.035, 0.12, 5), { at: [sin(a) * 0.07, 0.22, cos(a) * 0.07] }))
}

const emberCrown: Draw = (c) => {
  c.put('cloth', new THREE.SphereGeometry(0.31, 16, 8).scale(1, 0.4, 1), { at: [0, 0.12, 0], smooth: true, tone: 0.8 })
  const tilt = 0.16
  const lay = (x: number, y: number, z: number): V3 => [x, 0.2 + y * cos(tilt) - z * sin(tilt), y * sin(tilt) + z * cos(tilt)]
  c.put('metal', turned([[0.26, 0], [0.29, 0], [0.3, 0.06], [0.29, 0.14], [0.26, 0.14], [0.26, 0]], 28), { at: lay(0, 0, 0), turn: [tilt, 0, 0], tone: 1.7 })
  round(9, (a, i) => {
    const tall = i % 3 === 0 ? 0.42 : 0.28
    const p = lay(sin(a) * 0.285, 0.12 + tall * 0.32, cos(a) * 0.285)
    c.put(i % 3 === 0 ? 'trim' : 'metal', gem(0.055, tall, 4), { at: p, turn: [tilt + cos(a) * 0.14, 0, -sin(a) * 0.14], tone: 1.5 })
    c.put('glow', gem(0.03, 0.075, 4), { at: lay(sin(a + 0.35) * 0.305, 0.07, cos(a + 0.35) * 0.305) })
  })
}

const coalLantern: Draw = (c) => {
  c.put('metal', prism(6, 0.24, 0.22, 0.07), { tone: 1.5 })
  c.put('metal', prism(6, 0.22, 0.2, 0.04), { at: [0, 0.5, 0], tone: 1.5 })
  c.put('trim', prism(6, 0.27, 0.07, 0.17), { at: [0, 0.54, 0], tone: 1.2 })
  round(6, (a) => c.put('metal', block(0.032, 0.44, 0.032, 0.006), { at: [sin(a) * 0.19, 0.28, cos(a) * 0.19], turn: [0, a, 0], tone: 1.5 }), PI / 6)
  c.put('metal', ring(0.075, 0.017, 18), { at: [0, 0.78, 0], smooth: true, tone: 1.5 })
  c.put('glow', new THREE.IcosahedronGeometry(0.12, 0), { at: [0, 0.2, 0] })
  c.put('glow', gem(0.075, 0.3, 5), { at: [0.015, 0.33, 0], turn: [0.08, 0.4, 0.06] })
  for (const [x, z] of [[0.1, 0.05], [-0.09, 0.07], [0.01, -0.11]]) c.put('stone', new THREE.IcosahedronGeometry(0.065, 0), { at: [x, 0.11, z], tone: 0.8 })
}

const stormFeather: Draw = (c) => {
  c.put('trim', prism(12, 0.17, 0.13, 0.08))
  c.put('metal', prism(12, 0.07, 0.045, 0.1), { at: [0, 0.08, 0] })
  // the quill bows to one side; the barbs stand off it like slats, longest below the middle
  const quill = (t: number): readonly [number, number] => [0.16 * sin(t * 1.9) - 0.05, 0.12 + t * 0.86]
  const n = 13
  for (let i = 0; i < n; i++) {
    const [t, u] = [i / n, (i + 1) / n]
    const [[x, y], [q, r]] = [quill(t), quill(u)]
    const lean = Math.atan2(-(q - x), r - y)
    c.put('metal', prism(6, 0.017 - 0.011 * t, 0.017 - 0.011 * u, Math.hypot(q - x, r - y) + 0.006), { at: [x, y, 0], turn: [0, 0, lean] })
    if (i < 2) continue
    const long = 0.21 * sin(PI * (0.12 + 0.86 * t)) ** 0.7
    for (const s of [-1, 1]) {
      const up = lean + s * (-1.02 + t * 0.4)
      const reach = long * (s < 0 ? 1 : 0.8)
      c.put(i > n - 4 ? 'cloth' : i % 4 === 1 ? 'trim' : 'stone', gem(0.055, reach * 1.15, 4).scale(1, 1, 0.24), { at: [x - sin(up) * reach * 0.5, y + cos(up) * reach * 0.5, s * 0.004], turn: [0, s * 0.18, up] })
    }
  }
  c.put('glow', gem(0.045, 0.11, 6), { at: [0, 0.2, 0.05] })
}

const windChime: Draw = (c) => {
  c.put('trim', block(0.62, 0.07, 0.24, 0.02), { at: [0, 0.035, 0] })
  for (const s of [-1, 1]) {
    c.put('trim', block(0.05, 0.68, 0.06, 0.012), { at: [s * 0.27, 0.4, 0], turn: [0, 0, s * 0.05] })
    c.put('metal', ring(0.035, 0.012, 12), { at: [s * 0.37, 0.8, 0], smooth: true })
  }
  c.put('trim', block(0.74, 0.055, 0.09, 0.015), { at: [0, 0.75, 0], tone: 1.1 })
  c.put('metal', block(0.8, 0.02, 0.13, 0.006), { at: [0, 0.79, 0] })
  ;[0.3, 0.39, 0.46, 0.35, 0.26].forEach((long, i) => {
    const x = -0.18 + i * 0.09
    c.put('cloth', block(0.007, 0.08, 0.007, 0.001), { at: [x, 0.69, 0] })
    c.put('metal', prism(10, 0.024, 0.024, long), { at: [x, 0.655 - long, 0], smooth: false, tone: 1.1 })
  })
  c.put('glow', gem(0.04, 0.1, 6), { at: [0, 0.14, 0] })
}

const DRAW: Readonly<Record<string, Draw>> = {
  'stone-attack': keystoneIdol, 'stone-defend': rampartSeal, 'tide-attack': drownedHorn, 'tide-defend': frostChalice,
  'flame-attack': emberCrown, 'flame-defend': coalLantern, 'gale-attack': stormFeather, 'gale-defend': windChime,
}

// ---- put together

/** What is drawn with one material each. */
export type Skin = 'hewn' | 'metal' | 'glow'
const SKIN: Readonly<Record<SurfaceId, Skin>> = { stone: 'hewn', trim: 'hewn', cloth: 'hewn', ice: 'hewn', metal: 'metal', glow: 'glow' }

/** (a triangle without area, once lit, is a white-hot square under the bloom) */
function solidOnly(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position')
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const index: number[] = []
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1).sub(a)
    c.fromBufferAttribute(p, i + 2).sub(a)
    if (b.cross(c).length() > 1e-8) index.push(i, i + 1, i + 2)
  }
  g.setIndex(index)
  return g
}

/** What glows shines in its token's light; its painted colour is the stone it glows in. */
function shine(g: THREE.BufferGeometry, f: FactionId): void {
  const { emissive } = FACTION_TOKENS[f].materials.glow
  const c = new THREE.Color(emissive)
  const v = g.getAttribute('color')
  for (let i = 0; i < v.count; i++) v.setXYZ(i, c.r, c.g, c.b)
}

/** All eight pedestals of a base, with the relics that are `won` on theirs. The faces look into the yard. */
export function raise(own: FactionId, won: readonly Relic[]): Map<Skin, THREE.BufferGeometry> {
  const bins = new Map<Skin, THREE.BufferGeometry[]>()
  const move = new THREE.Matrix4()
  const add = (c: Carving, f: FactionId, x: number, y: number, z: number): void => {
    move.makeRotationY(PI).setPosition(x, y, z)
    for (const [surface, g] of c.finish().get('') ?? []) {
      if (surface === 'glow') shine(g, f)
      const skin = SKIN[surface]
      bins.set(skin, [...(bins.get(skin) ?? []), g.applyMatrix4(move)])
    }
  }
  for (const { relic, x, z } of PLACES) {
    const home = won.includes(relic)
    const foot = new Carving(own)
    pedestal(foot, own, home)
    add(foot, own, x, 0, z)
    if (!home) continue
    const top = new Carving(relic.faction)
    DRAW[relic.id](top)
    add(top, relic.faction, x, TOP, z)
  }
  const out = new Map<Skin, THREE.BufferGeometry>()
  for (const [skin, list] of bins) {
    const g = mergeGeometries(list)
    if (!g) throw new Error(`${skin}: these shapes do not go together`)
    for (const old of list) old.dispose()
    out.set(skin, solidOnly(g))
  }
  return out
}

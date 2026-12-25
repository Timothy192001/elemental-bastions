// The soldiers' bodies: the hero's own, in the clothes the city's guards, recruits and hooded people have from
// `hero-grade-npcs`, with a soldier's things in their hands; and the same people cut down to a silhouette for a crowd.
import { BONE } from '../../bases/city-details/living-citizens/rig.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { SoldierRole } from '../../bases/city-expansion/wall-defense/index.ts'
import { simplifyTo } from '../../game/lod.ts'
import type { Shape } from '../hero-grade-npcs/bake.ts'
import type { Hero } from '../hero-grade-npcs/hero.ts'
import { Outfitter } from '../hero-grade-npcs/outfit.ts'
import { strung, weapons } from './arms.ts'
import { CROWD_TRIANGLES, FINE, TRADE_OF, type Band, type Quality } from './rules.ts'

/** Without what lies on bones `off`; vertices nobody uses any more go too. */
export function without(s: Shape, off: (bone: number) => boolean): Shape {
  const keep: number[] = []
  for (let i = 0; i < s.index.length; i += 3) if (![0, 1, 2].some((k) => off(s.bone[s.index[i + k] * 3]))) keep.push(s.index[i], s.index[i + 1], s.index[i + 2])
  return cut(s, keep)
}

const WIDTH = { position: 3, normal: 3, uv: 2, bone: 3, part: 2, surf: 4, hero: 4, heroUv: 2 } as const
const PARTS = Object.keys(WIDTH) as (keyof typeof WIDTH)[]

/** Only these triangles, and their vertices. */
function cut(s: Shape, index: ArrayLike<number>): Shape {
  const at = new Map<number, number>(), to = new Uint32Array(index.length)
  for (let i = 0; i < index.length; i++) {
    let n = at.get(index[i])
    if (n === undefined) at.set(index[i], (n = at.size))
    to[i] = n
  }
  const out = { index: to } as Shape
  for (const p of PARTS) {
    const w = WIDTH[p], from = s[p], list = new Float32Array(at.size * w)
    for (const [v, n] of at) for (let k = 0; k < w; k++) list[n * w + k] = from[v * w + k]
    out[p] = list
  }
  return out
}

export function joined(a: Shape, b: Shape): Shape {
  const n = a.position.length / 3, out = { index: new Uint32Array(a.index.length + b.index.length) } as Shape
  out.index.set(a.index)
  b.index.forEach((v, i) => void (out.index[a.index.length + i] = v + n))
  for (const p of PARTS) {
    out[p] = new Float32Array(a[p].length + b[p].length)
    out[p].set(a[p])
    out[p].set(b[p], a[p].length)
  }
  return out
}

/** At most so many triangles: what lies close together, faces the same way and is dyed alike becomes one corner. */
export function silhouette(s: Shape, most: number): Shape {
  const n = s.position.length / 3
  // (dyes and limbs never run into one another; a hand is one thing, whatever is on it)
  const groups = Float32Array.from({ length: n }, (_, i) => s.part[i * 2] * 64 + s.bone[i * 3 + (s.bone[i * 3 + 2] > 0.5 ? 1 : 0)])
  return cut(s, simplifyTo({ positions: s.position, index: s.index, groups }, most, 0.22).index)
}

const HELD: ReadonlySet<number> = new Set([BONE.propL, BONE.propR])

/** Makes the bodies of one side: shapes are made once and kept. */
export class Quartermaster {
  private readonly tailor: Outfitter
  private readonly made = new Map<string, Shape>()
  private readonly faction: FactionId

  /** `hero`: whose body it is. `faction`: whose armour, colours and light. */
  constructor(hero: Hero, faction: FactionId) {
    this.faction = faction
    this.tailor = new Outfitter(hero, faction)
  }

  shape(role: SoldierRole, band: Band, quality: Quality): Shape {
    const key = `${role}|${band}|${band === 0 ? FINE[quality] : ''}`
    let s = this.made.get(key)
    if (s) return s
    const body = band === 2 ? this.body(role, 1, quality) : this.body(role, band, quality)
    const w = weapons(role, band, this.faction)
    strung(w)
    s = joined(band === 2 ? silhouette(body, CROWD_TRIANGLES - w.index.length / 3) : body, w)
    this.made.set(key, s)
    return s
  }

  private body(role: SoldierRole, band: 0 | 1, quality: Quality): Shape {
    return without(this.tailor.dress(TRADE_OF[role], band === 1 ? 'far' : FINE[quality]), (b) => HELD.has(b))
  }
}

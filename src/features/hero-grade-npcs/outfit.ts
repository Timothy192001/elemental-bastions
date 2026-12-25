// Dresses each trade: the hero's pieces and what is made for it, laid onto the townsfolk's skeleton as one shape.
import type { BufferGeometry } from 'three'
import { buildCitizen } from '../../bases/city-details/living-citizens/body.ts'
import { CITIZEN_THEMES, SLOT, type CitizenTheme } from '../../bases/city-details/living-citizens/look.ts'
import { BONE } from '../../bases/city-details/living-citizens/rig.ts'
import type { CitizenRole } from '../../bases/city-details/living-citizens/types.ts'
import { STARTER_OUTFITS } from '../../bases/hero/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { Bolt, type Finish, type Shape } from './bake.ts'
import type { Hero, Piece } from './hero.ts'
import { refit, type P3, type Refit } from './refit.ts'
import { simplify, type Simple } from './simplify.ts'
import { apron, cap, collar, gear, helm, hoodBack, soles, nape, yoke, type Sewn } from './tailor.ts'
import { FOREARM, GRAIN, HANGS, HOOD, LEFT_OFF, SLEEVE, SLEEVE_END, TRADES, UNDER_HEM, WAIST, finish, type Fineness, type Grain } from './wardrobe.ts'

/** Made to measure once, worn near and far. */
interface Extra { sewn: Sewn; finish: Finish }

export class Outfitter {
  private readonly simple = new Map<Piece, Partial<Record<Fineness, Simple>>>()
  private readonly extras = new Map<CitizenRole, Extra[]>()
  private readonly refits = new Map<CitizenRole, Refit>()
  private readonly hero: Hero
  private readonly faction: FactionId
  /** where the fighter's own robe ends (m) */
  private readonly hem: number
  /** the left thigh's middle, in the file's pose */
  private readonly thigh: P3

  constructor(hero: Hero, faction: FactionId) {
    this.hero = hero
    this.faction = faction
    this.thigh = hero.joints.get('thigh_l') ?? [0.1, 0.9, 0]
    this.hem = hero.shape.of(/^Coat$/).reduce((n, v) => Math.min(n, v.p[1]), WAIST - 0.1)
  }

  /** `theme`: only the long weapon of the guards is asked of it; the dyes are each citizen's own. */
  dress(role: CitizenRole, fine: Fineness, theme: Readonly<CitizenTheme> = CITIZEN_THEMES[this.faction]): Shape {
    const t = TRADES[role], bolt = new Bolt(), grain = GRAIN[fine]
    let r = this.refits.get(role)
    if (!r) this.refits.set(role, (r = refit(this.hero.joints, this.hero.parents, t.grips)))
    const own = this.hem, hem = Math.max(own, t.hem), cut = (WAIST - hem) / (WAIST - own)
    const shorter = ([x, y, z]: P3): P3 => (y < WAIST ? [x, WAIST - (WAIST - y) * cut, z] : [x, y, z])
    const bare = t.design.gauntlets === 'none', legs = role === 'recruit' ? WAIST : hem + UNDER_HEM
    // (under the robe the trousers are drawn in towards the bone: a thigh in a low stance would come through)
    const tucked = ([x, y, z]: P3): P3 => {
      const k = 1 - 0.3 * Math.min(1, Math.max(0, (y - hem - 0.02) / 0.1)), s = Math.sign(x), a = this.thigh
      return [s * a[0] + (x - s * a[0]) * k, y, a[2] + (z - a[2]) * k]
    }
    for (const p of this.hero.pieces) {
      if (LEFT_OFF.test(p.part) || (FOREARM.test(p.part) && !bare) || (HOOD.test(p.part) && !t.hood) || (p.part === 'TunicTrim' && !t.hood) || (p.part === 'Lashes' && fine !== 'high') || (p.part === 'Eyes' && fine === 'far')) continue
      if (/Lining$/.test(p.part) && fine !== 'high') continue
      const f = finish(p.part, p.stuff)
      const keep = SLEEVE.test(p.part) ? ([x, y]: P3): boolean => (bare || Math.abs(x) < SLEEVE_END) && (y < 1.475 || Math.abs(x) > 0.13) : /^Trousers/.test(p.part) ? ([, y]: P3): boolean => y < legs : undefined
      bolt.add(p, r, f, { simple: this.index(p, fine, grain), ...(keep ? { keep } : {}), ...(cut < 1 && HANGS.test(p.part) ? { move: shorter } : /^Trousers/.test(p.part) ? { move: tucked } : {}) })
    }
    for (const { sewn, finish: f } of this.made(role)) bolt.add(sewn.piece, r, { tiles: 1, ...f, drape: sewn.drape }, { simple: this.index(sewn.piece, fine, grain), ...(f.kind === 'own' ? { own: sewn.own } : {}) })
    if (t.carries) {
      const own = buildCitizen(role, theme, fine === 'high', fine === 'far')
      bolt.borrow(shapeOf(own), t.carries === 'basket' ? (_, s) => s === SLOT.basket : (b) => b === BONE.propR || b === BONE.propL)
      own.dispose()
    }
    return bolt.cut()
  }

  private index(p: Piece, fine: Fineness, g: Grain): Simple {
    let mine = this.simple.get(p)
    if (!mine) this.simple.set(p, (mine = {}))
    return (mine[fine] ??= p.part === 'Skin' ? skin(p, g) : simplify(p, p.part === 'Eyes' ? g.eyes : p.stuff === 'hair' ? g.hair : p.part.startsWith('sewn') ? g.gear : p.stuff === 'trim' ? g.small * 0.6 : /^(Coat|Trousers|Boots|Tunic|Hood|Yoke)$/.test(p.part) ? g.cloth : g.small))
  }

  private made(role: CitizenRole): readonly Extra[] {
    let all = this.extras.get(role)
    if (all) return all
    const t = TRADES[role], { hero } = this
    all = []
    const put = (list: readonly Sewn[], f: (s: Sewn) => Finish): void => {
      for (const sewn of list) all!.push({ sewn, finish: f(sewn) })
    }
    const { element } = STARTER_OUTFITS[this.faction]
    const { worn, cloak } = gear(hero, t.design, element)
    put(worn, (s) => s.kind === 'cloth' ? { kind: 'own', slot: 'white', layer: 'weave', rough: 0.85 } : { kind: 'own', slot: 'white', layer: 'metal', rough: s.kind === 'metal' ? 0.42 : 0.48, metal: s.kind === 'metal' ? 0.78 : 0.3 })
    put(cloak, (s) => s.kind === 'cloth' ? { kind: 'dyed', slot: 'outer', layer: 'wool', rough: 0.93 } : { kind: 'own', slot: 'white', layer: 'metal', rough: 0.4, metal: 0.78 })
    put(soles(hero), () => ({ kind: 'dyed', slot: 'leather', layer: 'hide', rough: 0.8, deep: 0.5 }))
    put(yoke(hero), () => ({ kind: 'dyed', slot: 'tunic', layer: 'weave', rough: 0.9, tiles: 3.8 }))
    put(nape(hero), () => ({ kind: 'dyed', slot: 'skin', layer: 'skin', rough: 0.6, deep: 0.8 }))
    if (!t.hood || t.back) put(collar(hero), () => ({ kind: 'dyed', slot: t.hood ? 'hoodDown' : 'under', layer: 'weave', rough: 0.9 }))
    if (t.back) put(hoodBack(hero), () => ({ kind: 'dyed', slot: t.back === 'all' ? 'outer' : 'hoodDown', layer: 'wool', rough: 0.93 }))
    if (t.head === 'cap') put(cap(hero), (s) => ({ kind: 'dyed', slot: s.kind === 'plate' ? 'trim' : 'outer', layer: 'wool', rough: 0.92 }))
    if (t.head === 'helm') put(helm(hero), (s) => ({ kind: 'dyed', slot: s.kind === 'plate' ? 'trim' : 'metal', layer: 'metal', rough: 0.4, metal: 0.8 }))
    if (t.apron) put(apron(hero, t.apron === 'hide'), (s) => s.kind === 'metal' ? { kind: 'dyed', slot: 'trim', layer: 'metal', rough: 0.4, metal: 0.8 } : t.apron === 'hide' ? { kind: 'dyed', slot: 'outer', layer: 'hide', rough: 0.7 } : { kind: 'dyed', slot: 'white', layer: 'weave', rough: 0.9, deep: 0.55 })
    this.extras.set(role, all)
    return all
  }
}

/** The face keeps more than the hands do. */
function skin(p: Piece, g: Grain): Simple {
  const face: number[] = [], hands: number[] = []
  for (let i = 0; i < p.index.length; i += 3) (Math.abs(p.pos[p.index[i] * 3]) > 0.3 ? hands : face).push(p.index[i], p.index[i + 1], p.index[i + 2])
  const a = simplify(p, g.face, Uint32Array.from(face)), b = simplify(p, g.hands, Uint32Array.from(hands)), n = a.at.length
  const both = (x: Uint32Array, y: Uint32Array, more = 0): Uint32Array => {
    const all = new Uint32Array(x.length + y.length)
    all.set(x)
    y.forEach((v, i) => void (all[x.length + i] = v + more))
    return all
  }
  return { at: both(a.at, b.at), look: both(a.look, b.look), index: both(a.index, b.index, n) }
}

function shapeOf(g: BufferGeometry): Pick<Shape, 'position' | 'normal' | 'uv' | 'bone' | 'part' | 'surf' | 'index'> {
  const a = (n: string): Float32Array => g.getAttribute(n).array as Float32Array
  return { position: a('position'), normal: a('normal'), uv: a('uv'), bone: a('aBone'), part: a('aPart'), surf: a('aSurf'), index: Uint32Array.from(g.index!.array) }
}

// One merged shape per trade, in the townsfolk's own format: the same bones, dye slots and close-up surfaces, plus where a
// vertex lies on the hero's pictures. Pure numbers; live.ts hands them to the graphics card.
import { BONE } from '../../bases/city-details/living-citizens/rig.ts'
import { SLOT } from '../../bases/city-details/living-citizens/look.ts'
import { LAYER } from '../../bases/city-details/living-citizens/material.ts'
import type { Piece } from './hero.ts'
import { carry, type Drape, type P3, type Refit } from './refit.ts'
import { whole, type Simple } from './simplify.ts'

/** What a vertex is coloured by. `dyed`: the citizen's own way (their dye, woven or hammered by the surface picture). */
export const KIND = { dyed: 0, skin: 1, eyes: 2, hair: 3, own: 4 } as const
export type Kind = keyof typeof KIND

export interface Finish {
  kind: Kind
  /** decides its dye, and whether this person wears it at all */
  slot: keyof typeof SLOT
  layer: keyof typeof LAYER
  rough: number
  metal?: number
  drape?: Drape
  /** how much darker than its dye it lies (1: as dyed) */
  deep?: number
  /** picture repeats a metre in the file; the townsfolk's surfaces are laid on by the metre */
  tiles?: number
}

/** A shape in the citizens' rest pose. */
export interface Shape {
  position: Float32Array
  normal: Float32Array
  uv: Float32Array
  bone: Float32Array
  part: Float32Array
  surf: Float32Array
  hero: Float32Array
  heroUv: Float32Array
  index: Uint32Array
}

/** Collects pieces into one shape. */
export class Bolt {
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private bone: number[] = []
  private part: number[] = []
  private surf: number[] = []
  private hero: number[] = []
  private heroUv: number[] = []
  private index: number[] = []

  get triangles(): number {
    return this.index.length / 3
  }

  /** A piece of the hero, or made to the hero's measure. `own`: colour per vertex. `move`: cut to another length first. */
  add(p: Piece, r: Refit, f: Finish, o: { simple?: Simple; own?: ArrayLike<number>; keep?: (p: P3) => boolean; move?: (p: P3) => P3 } = {}): void {
    const { at, look, index } = o.simple ?? whole(p), put = new Map<number, number>(), tiles = f.tiles ?? 3.8
    const P = (c: number): P3 => [p.pos[at[c] * 3], p.pos[at[c] * 3 + 1], p.pos[at[c] * 3 + 2]]
    for (let i = 0; i < index.length; i += 3) {
      if (o.keep && !(o.keep(P(index[i])) && o.keep(P(index[i + 1])) && o.keep(P(index[i + 2])))) continue
      for (let k = 0; k < 3; k++) {
        const c = index[i + k]
        let n = put.get(c)
        if (n === undefined) {
          put.set(c, (n = this.pos.length / 3))
          const v = look[c], q = carry(r, o.move ? o.move(P(c)) : P(c), [p.nor[v * 3], p.nor[v * 3 + 1], p.nor[v * 3 + 2]], p.bones[at[c]], f.drape ?? 'none')
          this.pos.push(...q.p)
          this.nor.push(...q.n)
          this.uv.push(p.uv[v * 2] / tiles, p.uv[v * 2 + 1] / tiles)
          this.heroUv.push(p.uv[v * 2], p.uv[v * 2 + 1])
          this.bone.push(BONE[q.follow[0]], BONE[q.follow[1]], q.follow[2])
          this.part.push(SLOT[f.slot], p.open[v] * (f.deep ?? 1))
          this.surf.push(f.rough, f.metal ?? 0, LAYER[f.layer], 0)
          this.hero.push(KIND[f.kind], ...(o.own ? [o.own[v * 3], o.own[v * 3 + 1], o.own[v * 3 + 2]] : [1, 1, 1]))
        }
        this.index.push(n)
      }
    }
  }

  /** What the townsfolk's own shape has on some bones or in some dye slot (what is carried in the hands). */
  borrow(g: Pick<Shape, 'position' | 'normal' | 'uv' | 'bone' | 'part' | 'surf' | 'index'>, want: (bone: number, slot: number) => boolean): void {
    const at = new Map<number, number>()
    const mine = (v: number): boolean => want(Math.round(g.bone[v * 3]), Math.round(g.part[v * 2]))
    for (let i = 0; i < g.index.length; i += 3) {
      if (!mine(g.index[i]) || !mine(g.index[i + 1]) || !mine(g.index[i + 2])) continue
      for (let k = 0; k < 3; k++) {
        const v = g.index[i + k]
        let n = at.get(v)
        if (n === undefined) {
          at.set(v, (n = this.pos.length / 3))
          for (let q = 0; q < 3; q++) {
            this.pos.push(g.position[v * 3 + q])
            this.nor.push(g.normal[v * 3 + q])
            this.bone.push(g.bone[v * 3 + q])
          }
          this.uv.push(g.uv[v * 2], g.uv[v * 2 + 1])
          this.heroUv.push(0, 0)
          this.part.push(g.part[v * 2], g.part[v * 2 + 1])
          for (let q = 0; q < 4; q++) this.surf.push(g.surf[v * 4 + q])
          this.hero.push(KIND.dyed, 1, 1, 1)
        }
        this.index.push(n)
      }
    }
  }

  cut(): Shape {
    return {
      position: Float32Array.from(this.pos), normal: Float32Array.from(this.nor), uv: Float32Array.from(this.uv), bone: Float32Array.from(this.bone),
      part: Float32Array.from(this.part), surf: Float32Array.from(this.surf), hero: Float32Array.from(this.hero), heroUv: Float32Array.from(this.heroUv), index: Uint32Array.from(this.index),
    }
  }
}

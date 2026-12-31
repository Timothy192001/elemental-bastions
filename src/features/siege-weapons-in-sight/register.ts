// In a base siege a soldier who is seen through takes spear, bow, shield and quiver with them, instead of leaving them hanging in
// the air. Nothing on the page and nothing to press. README.md.
//
// `siege-clear-view` writes how much of each soldier is left out into the crowd's list as the crowd is sent off (`Crowd.end`). The
// weapons are meshes of their own (`siege-soldier-arms`), so here each is told, right after that, what became of its bearer.
import { InstancedBufferAttribute, DynamicDrawUsage, type InstancedMesh, type MeshStandardMaterial } from 'three'
import { Crowd } from '../../game/crowd.ts'
import { DITHER_GLSL } from '../../game/lod.ts'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'
import { Arms, MOST } from '../siege-soldier-arms/arms.ts'
import type { FeaturePlugin } from '../types.ts'

type Band = Baked['bands'][number]
/** What is used of `Arms` that is private there (the test says so if it changes). */
interface Inside {
  counts: Int32Array
  put(kind: number, band: Band, at: number, dye: ArrayLike<number>): void
}

/** The bearers of everything one `Arms` holds up: the thing's kind and number tell whose it is. */
export class Bearers {
  readonly shares: InstancedBufferAttribute[] = []
  private readonly bands: (Band | null)[]
  private readonly at: Uint16Array
  /** was anything left out in the last picture? (then the card has to hear that it no longer is) */
  private readonly some: Uint8Array

  constructor(readonly arms: Arms) {
    const meshes = arms.group.children as InstancedMesh[]
    this.bands = new Array<Band | null>(meshes.length * MOST).fill(null)
    this.at = new Uint16Array(meshes.length * MOST)
    this.some = new Uint8Array(meshes.length)
    for (const m of meshes) {
      const share = new InstancedBufferAttribute(new Float32Array(MOST), 1)
      share.setUsage(DynamicDrawUsage)
      m.geometry.setAttribute('aFade', share)
      this.shares.push(share)
    }
    // (all of them wear one material)
    if (meshes.length) seeThrough(meshes[0].material as MeshStandardMaterial)
  }

  took(kind: number, n: number, band: Band, at: number): void {
    this.bands[kind * MOST + n] = band
    this.at[kind * MOST + n] = at
  }

  /** Everything is left out as far as its bearer is. */
  follow(): void {
    const { counts } = this.arms as unknown as Inside
    for (let k = 0; k < this.shares.length; k++) {
      const share = this.shares[k].array
      let some = 0
      for (let i = 0, n = counts[k], o = k * MOST; i < n; i++) {
        const out = this.bands[o + i]!.fade.array[this.at[o + i]]
        share[i] = out
        if (out > 0) some = 1
      }
      if (some || this.some[k]) this.shares[k].needsUpdate = true
      this.some[k] = some
    }
  }

  /** Everything whole again. */
  whole(): void {
    for (const s of this.shares) {
      s.array.fill(0)
      s.needsUpdate = true
    }
  }
}

/** The crowd's own way of leaving a share out, so that the grain of a soldier and of what they hold is one. */
function seeThrough(m: MeshStandardMaterial): void {
  const was = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  m.onBeforeCompile = function (s, r) {
    was.call(m, s, r)
    s.vertexShader = `attribute float aFade;\nvarying float vEbFade;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEbFade = aFade;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vEbFade;\n${s.fragmentShader.includes('float ebDither()') ? '' : DITHER_GLSL}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vEbFade > 0.0 && ebDither() < vEbFade) discard;')
  }
  m.customProgramCacheKey = () => `${key}|in-sight`
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

export function follow(): { of: (a: Arms) => Bearers | undefined; undo: () => void } {
  const known = new Map<Arms, Bearers>()
  /** whose weapons were put into this picture */
  let drawn: Bearers | null = null
  const undo = [
    // (a siege begins with it, right after they are made and before the loading screen's shaders are)
    take(Arms.prototype, 'clear', (own) => function (this: Arms) {
      own.call(this)
      if (!known.has(this)) known.set(this, new Bearers(this))
    }),
    take(Arms.prototype, 'dispose', (own) => function (this: Arms) {
      if (drawn === known.get(this)) drawn = null
      known.delete(this)
      own.call(this)
    }),
    take(Arms.prototype as unknown as Inside, 'put', (own) => function (this: Inside, kind, band, at, dye) {
      const n = this.counts[kind]
      own.call(this, kind, band, at, dye)
      if (this.counts[kind] > n) known.get(this as unknown as Arms)?.took(kind, n, band, at)
    }),
    take(Arms.prototype, 'end', (own) => function (this: Arms) {
      own.call(this)
      drawn = known.get(this) ?? null
    }),
    // (whoever leaves something out of a soldier has done it by the time the crowd is sent off)
    take(Crowd.prototype, 'end', (own) => function (this: Crowd) {
      own.call(this)
      drawn?.follow()
      drawn = null
    }),
  ]
  return {
    of: (a) => known.get(a),
    undo: () => {
      for (const f of undo.reverse()) f()
      for (const b of known.values()) b.whole()
      known.clear()
      drawn = null
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-weapons-in-sight',
  label: 'Weapons fade with their soldier',
  mount: () => follow().undo,
}

export default plugin

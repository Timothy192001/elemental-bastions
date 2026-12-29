// The arenas' turf grows between the slabs instead of lying over them as bright green discs. A layer on the turf's own
// material; the paving's height comes from the ground's. Nothing on the page, no mesh, no texture, nothing per frame.
// README.md.
import { DataTexture, Material, Mesh, MeshStandardMaterial, Vector3, type IUniform, type Object3D, type Texture } from 'three'
import type { FeaturePlugin } from '../types.ts'
import { FRAGMENT, FRAGMENT_AT, FRAGMENT_PARS, VERTEX, VERTEX_AT, VERTEX_PARS } from './rules.ts'

const TURF = 'vibrant-turf'
const KEY = '|rooted-turf'

type Slots = Record<string, IUniform>

/** What the ground that is up now is paved with; `slots` null: bare earth, or a map without a court. */
export class Paving {
  slots: Slots | null = null
  private readonly none = new DataTexture(new Uint8Array([128, 128, 0, 0]), 1, 1)
  private readonly at = new Vector3(1, 1, 0)
  // Read as three.js draws: the scans come in later, into the ground's own slots.
  readonly uniforms: Slots

  constructor() {
    this.none.needsUpdate = true
    const paving = this
    this.uniforms = {
      tRootStone: { get value(): Texture { return (paving.slots?.nCourt.value as Texture | undefined) ?? paving.none } },
      tRootPaved: { get value(): Texture { return (paving.slots?.tCourtMask.value as Texture | undefined) ?? paving.none } },
      uRoot: {
        get value(): Vector3 {
          const { slots, at } = paving
          return slots ? at.set(slots.uCourtTile.value as number, slots.uCourtHalf.value as number, 1) : at.set(1, 1, 0)
        },
      },
    }
  }

  /** The uniforms of a ground that is being made. */
  take(u: Slots): void {
    this.slots = u.nCourt && u.tCourtMask && u.uCourtTile && u.uCourtHalf ? u : null
  }

  dispose(): void {
    this.slots = null
    this.none.dispose()
  }
}

/** Calls `then` with every shader made of `m` from now on, after whoever was there before. Gives it back when called. */
function onCompile(m: Material, then: (shader: Parameters<Material['onBeforeCompile']>[0]) => void): () => void {
  const before = m.onBeforeCompile
  let live = true
  const mine: Material['onBeforeCompile'] = (shader, renderer) => {
    before.call(m, shader, renderer)
    if (live) then(shader)
  }
  m.onBeforeCompile = mine
  return () => {
    live = false
    // (whoever wrapped it after us keeps an empty shell)
    if (m.onBeforeCompile === mine) m.onBeforeCompile = before
  }
}

export function rootTurf(m: MeshStandardMaterial, paving: Paving): () => void {
  const { onBeforeCompile: first, customProgramCacheKey: oldKey } = m
  // (three.js names a program after the text of `onBeforeCompile` unless told otherwise)
  const base = oldKey === Material.prototype.customProgramCacheKey ? first.toString() : null
  const off = onCompile(m, (shader) => {
    if (!shader.vertexShader.includes(VERTEX_AT) || !shader.fragmentShader.includes(FRAGMENT_AT)) return
    // (as they are, not copied: they are read anew for every picture)
    for (const k of Object.keys(paving.uniforms)) shader.uniforms[k] = paving.uniforms[k]
    shader.vertexShader = VERTEX_PARS + shader.vertexShader.replace(VERTEX_AT, VERTEX_AT + VERTEX)
    shader.fragmentShader = FRAGMENT_PARS + shader.fragmentShader.replace(FRAGMENT_AT, FRAGMENT_AT + FRAGMENT)
  })
  const key = (): string => `${base ?? oldKey.call(m)}${KEY}`
  m.customProgramCacheKey = key
  m.needsUpdate = true
  return () => {
    off()
    if (m.customProgramCacheKey === key) m.customProgramCacheKey = oldKey
    m.needsUpdate = true
  }
}

const plugin: FeaturePlugin = {
  id: 'rooted-turf',
  label: 'Arena grass between the slabs',
  mount(ctx) {
    const { scene } = ctx
    const paving = new Paving()
    const undo: (() => void)[] = []
    const seen = new WeakSet<Material>()
    const look = (o: Object3D): void => {
      if (o.name === TURF && o instanceof Mesh && o.material instanceof MeshStandardMaterial && !seen.has(o.material)) {
        seen.add(o.material)
        undo.push(rootTurf(o.material, paving))
      } else if (o.name === 'ground') {
        const first = o.children[0]
        if (!(first instanceof Mesh) || !(first.material instanceof MeshStandardMaterial) || seen.has(first.material)) return
        seen.add(first.material)
        // each map has its own ground: from here until it is made there is no paving to go by
        paving.slots = null
        undo.push(onCompile(first.material, (shader) => paving.take(shader.uniforms)))
      }
    }
    const added = (e: { child: Object3D }): void => look(e.child)
    for (const o of scene.children) look(o)
    scene.addEventListener('childadded', added)
    return () => {
      scene.removeEventListener('childadded', added)
      for (const off of undo.reverse()) off()
      paving.dispose()
    }
  },
}

export default plugin

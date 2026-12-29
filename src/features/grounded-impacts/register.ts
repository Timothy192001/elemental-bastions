// Where a heavy skill meets the ground, the ground breaks: dust, torn soil and rough pieces in the scene's own light, instead
// of a disc of neon over everybody's feet. It redraws the impacts of ref-vibrant-arena-atmosphere in every match and in City
// Defense; when, where and how large they are stays its say. Nothing on the page, nothing done in a frame. See README.md.
import type * as THREE from 'three'
import { rockGeometry } from '../../game/earth-visuals.ts'
import { noiseUniform } from '../../game/element-glsl.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import { ImpactField } from '../ref-vibrant-arena-atmosphere/impacts.ts'
import type { FeaturePlugin } from '../types.ts'
import { PIECE_FRAGMENT, PIECE_VERTEX, RING_FRAGMENT, RING_VERTEX } from './shaders.ts'

/** The light its pieces already lie in: the ring reads the very same objects, so nobody has to bring it anything. */
const LIT = ['uSunTo', 'uSunLight', 'uSkyLight', 'uLowLight'] as const

function reshade(m: THREE.ShaderMaterial, vertex: string, fragment: string, more: Record<string, THREE.IUniform>): () => void {
  const { vertexShader, fragmentShader, uniforms } = m
  m.vertexShader = vertex
  m.fragmentShader = fragment
  m.uniforms = { ...uniforms, ...more }
  m.needsUpdate = true
  return () => {
    m.vertexShader = vertexShader
    m.fragmentShader = fragmentShader
    m.uniforms = uniforms
    m.needsUpdate = true
  }
}

/** Dresses one field of impacts; returns what undresses it. */
export function breakGround({ ring, debris }: ImpactField): () => void {
  const light: Record<string, THREE.IUniform> = {}
  for (const name of LIT) light[name] = debris.material.uniforms[name]
  const undo = [
    reshade(ring.material, RING_VERTEX, RING_FRAGMENT, light),
    reshade(debris.material, PIECE_VERTEX, PIECE_FRAGMENT, { uNoise: noiseUniform() }),
  ]
  const g = debris.geometry
  const { position, normal } = g.attributes
  // the game's own rock (80 faces, sharp only where it is split)
  const rock = rockGeometry(1, 7, 1)
  g.setAttribute('position', rock.attributes.position)
  g.setAttribute('normal', rock.attributes.normal)
  return () => {
    for (const off of undo) off()
    g.setAttribute('position', position)
    g.setAttribute('normal', normal)
  }
}

/** Every field that begins a fight from now on, until `undo`. */
export function settle(): () => void {
  const dressed = new Map<ImpactField, () => void>()
  const P = ImpactField.prototype
  const undo = [
    // (a fight begins behind the loading screen, and the first pictures after it make the programs: ours)
    around(P, 'begin', (own, on) => function (this: ImpactField, tier) {
      if (on() && !dressed.has(this)) dressed.set(this, breakGround(this))
      own.call(this, tier)
    }),
    around(P, 'dispose', (own) => function (this: ImpactField) {
      dressed.delete(this)
      own.call(this)
    }),
  ]
  return () => {
    for (const off of undo.reverse()) off()
    for (const off of dressed.values()) off()
    dressed.clear()
  }
}

const plugin: FeaturePlugin = {
  id: 'grounded-impacts',
  label: 'Impacts that break the ground',
  mount: () => settle(),
}

export default plugin

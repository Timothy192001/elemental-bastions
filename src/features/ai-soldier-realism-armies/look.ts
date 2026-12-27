// What makes a soldier of the crowd readable from where the player stands: a face under the hood, plates and cloth in the
// faction's colours, folds, dust on the hems, an edge of light. One layer over the materials the soldiers already have (the
// hero's own, with `astra-ai-realism-lod`'s close pass up to 12 m). It only scales the light and colour that are there: no
// texture, light, mesh or draw call, and one program for one.
import { Color, MeshStandardMaterial, type Mesh, type Object3D } from 'three'
import { FACTION_COLORS, FACTION_IDS, toElement, type FactionId } from '../../bases/core/index.ts'
import { LOOK } from './rules.ts'

export const KIND = { plain: 0, skin: 1, hair: 2, cloth: 3, leather: 4, plate: 5 } as const
/** What a material is, by the name its maker gave it. */
export function kindOf(name: string): number {
  if (/skin|face|_lid$/.test(name)) return KIND.skin
  if (/hair|brow|lash/.test(name)) return KIND.hair
  if (/leather|boot|belt/.test(name)) return KIND.leather
  if (/trim|metal|guard|armou?r|buckle|plate|gold|lacquer/.test(name)) return KIND.plate
  if (/cloth|coat|under|wrap|robe|sash|hood/.test(name)) return KIND.cloth
  return KIND.plain
}

/** Whose crowd a mesh of `crowd.ts` belongs to (`crowd-fire-near-...`), or null. */
export const factionOfCrowd = (name: string): FactionId | null => FACTION_IDS.find((f) => name.startsWith(`crowd-${toElement(f)}-`)) ?? null

const VERTEX = '#include <project_vertex>'
const BEFORE = '#include <lights_physical_fragment>'
const AFTER = '#include <lights_fragment_end>'
const n = (v: number): string => v.toFixed(3)

/** The shader's text with the layer in it, for one kind of part; as it was when it is not a crowd soldier's. */
export function shade(vertex: string, fragment: string, kind: number): { vertex: string; fragment: string } {
  if (!vertex.includes('vEbVar') || !fragment.includes(BEFORE) || !fragment.includes(AFTER) || !vertex.includes(VERTEX)) return { vertex, fragment }
  const cloth = kind === KIND.cloth || kind === KIND.leather
  const first = [
    `float asFar = smoothstep(${n(LOOK.from * LOOK.from)}, ${n(LOOK.to * LOOK.to)}, dot(vViewPosition, vViewPosition));`,
    // (up in the world, as the camera sees it)
    'float asUp = dot(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz));',
    'float asOwn = fract(sin(vEbVar * 7351.7) * 3571.3);',
    cloth && `diffuseColor.rgb *= 1. + ${n(LOOK.dye)} * (asOwn - .5) + ${n(LOOK.fold)} * (.35 + .65 * asFar) * (smoothstep(-.6, .7, asUp) - .5);`,
    cloth && `float asDust = ${n(LOOK.dust)} * (1. - smoothstep(.04, ${n(LOOK.hem)}, vSoldier)) * (.55 + .9 * asOwn);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .125, .085), min(.6, asDust));
roughnessFactor = mix(roughnessFactor, .95, asDust);`,
    kind === KIND.plate && `metalnessFactor *= 1. - ${n(LOOK.plate)} * asFar;
diffuseColor.rgb = mix(diffuseColor.rgb, asAccent * max(.12, dot(diffuseColor.rgb, vec3(.4))), .22 + .2 * asFar);`,
  ]
  const lift = kind === KIND.skin ? `1. + ${n(LOOK.face)} * asFar` : kind === KIND.hair ? `1. + ${n(LOOK.hair)} * asFar` : '1.'
  const tint = kind === KIND.skin || kind === KIND.hair ? 'vec3(1.)' : 'mix(vec3(1.), asAccent * 1.6, .55)'
  // (light that is there made more of, never light out of nothing: at night they stay dark)
  const last = `float asEdge = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
asEdge *= asEdge;
reflectedLight.indirectDiffuse *= (${lift}) * (vec3(1.) + ${tint} * (${n(kind === KIND.leather ? LOOK.rim / 3 : LOOK.rim)} * asEdge * (.3 + asFar) * (.6 + .4 * asUp)));
reflectedLight.directDiffuse *= ${lift};`
  return {
    vertex: 'varying float vSoldier;\n' + vertex.replace(VERTEX, `vSoldier = transformed.y;\n${VERTEX}`),
    fragment: 'uniform vec3 asAccent;\nvarying float vSoldier;\n' + fragment.replace(BEFORE, `${first.filter(Boolean).join('\n')}\n${BEFORE}`).replace(AFTER, `${AFTER}\n${last}`),
  }
}

type Compile = MeshStandardMaterial['onBeforeCompile']

/** Puts the layer on the crowd's materials as they come, before their shaders are made, and takes it off again. */
export class SoldierLook {
  private readonly undo = new Map<MeshStandardMaterial, () => void>()
  private readonly accents = new Map<FactionId, { value: Color }>()
  private on = true

  get size(): number {
    return this.undo.size
  }

  dress(o: Object3D): void {
    const faction = factionOfCrowd(o.name)
    const mat = (o as Mesh).material
    if (!this.on || !faction || !(mat instanceof MeshStandardMaterial) || this.undo.has(mat)) return
    const kind = kindOf(mat.name)
    if (kind === KIND.plain) return
    let accent = this.accents.get(faction)
    if (!accent) this.accents.set(faction, (accent = { value: new Color(FACTION_COLORS[faction].accent) }))
    const color = accent
    const compile = mat.onBeforeCompile
    const key = mat.customProgramCacheKey
    const layer: Compile = (s, renderer) => {
      compile.call(mat, s, renderer)
      if (!this.on) return
      const t = shade(s.vertexShader, s.fragmentShader, kind)
      s.vertexShader = t.vertex
      s.fragmentShader = t.fragment
      s.uniforms.asAccent = color
    }
    const named = (): string => key.call(mat) + (this.on ? `|ai-soldier-${kind}` : '')
    mat.onBeforeCompile = layer
    mat.customProgramCacheKey = named
    mat.needsUpdate = true
    const off = (): void => {
      mat.removeEventListener('dispose', off)
      this.undo.delete(mat)
      // (a layer that another feature has put over this one stays, and this one says nothing in it any more)
      if (mat.onBeforeCompile === layer) mat.onBeforeCompile = compile
      if (mat.customProgramCacheKey === named) mat.customProgramCacheKey = key
      mat.needsUpdate = true
    }
    mat.addEventListener('dispose', off)
    this.undo.set(mat, off)
  }

  dispose(): void {
    this.on = false
    for (const off of [...this.undo.values()]) off()
  }
}

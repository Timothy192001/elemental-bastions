import { Color, MeshStandardMaterial, type Object3D, type Mesh } from 'three'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { SLOT } from '../../bases/city-details/living-citizens/look.ts'

// Keep texture and wear variation. These are targets for the close pass.
export const surface = {
  skin: [0.54, 0], eyes: [0.14, 0], hair: [0.46, 0],
  cloth: [0.84, 0], leather: [0.49, 0.02], metal: [0.31, 0.81],
} as const
type Part = keyof typeof surface
type Source = 'town' | 'watch' | 'rig'

export function partOf(name: string): Part | undefined {
  if (/skin|_lid$/.test(name)) return 'skin'
  if (/eyes|iris/.test(name)) return 'eyes'
  if (/hair|brows|lashes/.test(name)) return 'hair'
  if (/leather|boots|belt/.test(name)) return 'leather'
  if (/trim|metal|guard|armour|armor|buckle|plate|gold/.test(name)) return 'metal'
  if (/cloth|coat|under|wrap|robe/.test(name)) return 'cloth'
}

export const close = 4, crowd = 12
const kinds = Object.keys(surface) as Part[]
const id = (part: Part) => kinds.indexOf(part) + 1
const targets = kinds.map(k => `if (aiPart == ${id(k)}) aiTarget = vec2(${surface[k].join(', ')});`).join('\n')

const town = `
int slotAI = int(aiLocal.w + .5);
int aiPart = slotAI == ${SLOT.skin} ? ${id('skin')} :
  slotAI == ${SLOT.white} ? ${id('eyes')} :
  slotAI == ${SLOT.hair} || slotAI == ${SLOT.beard} || slotAI == ${SLOT.bun} ? ${id('hair')} :
  slotAI == ${SLOT.leather} ? ${id('leather')} :
  slotAI == ${SLOT.trim} || slotAI == ${SLOT.metal} ? ${id('metal')} : ${id('cloth')};`

// Garrison pieces share a vertex palette. Project features in head space under the helm.
const watch = `
int aiPart = int(aiLocal.w + .5);
if (aiPart == ${id('skin')} && aiLocal.z > .05) {
  vec2 eye = vec2(abs(aiLocal.x) - .036, aiLocal.y - 1.686);
  float lid = 1. - smoothstep(.6, 1., length(eye / vec2(.024, .009)));
  float brow = 1. - smoothstep(.5, 1., length(vec2(eye.x, eye.y - .014 - .2*eye.x) / vec2(.031, .007)));
  float temple = smoothstep(.062, .084, abs(aiLocal.x)) * smoothstep(1.663, 1.702, aiLocal.y);
  diffuseColor.rgb *= 1. - aiFine * max(.84 * lid + .64 * brow, .82 * temple);
  diffuseColor.rgb += vec3(aiFine * .36 * (1. - smoothstep(.001, .005, length(eye - vec2(.004,.002)))));
}`

const light = `
if (aiFine > 0.) {
  float edgeAI = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
  edgeAI *= edgeAI;
  vec2 aiTarget = vec2(roughnessFactor, metalnessFactor);
  ${targets}
  roughnessFactor = mix(roughnessFactor, aiTarget.x, aiFine * .58);
  metalnessFactor = mix(metalnessFactor, aiTarget.y, aiFine * .72);
  if (aiPart == ${id('skin')}) {
    // Warm grazing scatter retains each face's painted complexion.
    totalEmissiveRadiance += diffuseColor.rgb * vec3(.19,.064,.038) * edgeAI * aiFine;
  } else if (aiPart == ${id('hair')}) {
    diffuseColor.rgb += vec3(.048,.036,.029) * edgeAI * aiFine;
  } else if (aiPart == ${id('eyes')}) {
    float glint = max(0., dot(normal, vec3(-.23,.32,.919)));
    totalEmissiveRadiance += vec3(.55 * pow(glint, 128.) * aiFine);
  } else if (aiPart == ${id('metal')}) {
    diffuseColor.rgb = mix(diffuseColor.rgb, aiAccent, edgeAI * aiFine * .19);
  } else if (aiPart == ${id('cloth')}) {
    diffuseColor.rgb *= 1. + aiFine * (.12 * edgeAI + .045 * aiThread);
  }
}`

const physical = '#include <lights_physical_fragment>'
const project = '#include <project_vertex>'
type Compile = MeshStandardMaterial['onBeforeCompile']

function shade(s: Parameters<Compile>[0], source: Source) {
  const watchPart = `distance(color.rgb,vec3(.42,.25,.17)) < .002 ? ${id('skin')}. :
    distance(color.rgb,vec3(.2,.21,.22)) < .002 ? ${id('metal')}. :
    distance(color.rgb,vec3(.09,.055,.035)) < .002 ? ${id('leather')}. : ${id('cloth')}.`
  const local = source === 'town' ? 'vec4(position, aPart.x)' : source === 'watch' ?
    `vec4(position, ${watchPart})` : 'vec4(uv, position.y, aiKind)'
  s.vertexShader = 'uniform float aiKind; varying vec4 aiLocal;\n' + s.vertexShader.replace(project, `aiLocal = ${local};
${project}`)
  const coord = source === 'rig' ? 'aiLocal.xy * 210.' : 'aiLocal.xy * 86.'
  const height = source === 'town' ? 'aiLocal.y' : source === 'watch' ? 'aiLocal.y + .88' :
    s.fragmentShader.includes('varying float vEbHigh;') ? 'vEbHigh' : '1.'
  s.fragmentShader = 'uniform vec3 aiAccent; varying vec4 aiLocal;\n' + s.fragmentShader.replace(physical, `
// Full detail within four metres, original crowd shading beyond twelve.
float aiFine = 1. - smoothstep(${close * close}., ${crowd * crowd}., dot(vViewPosition,vViewPosition));
${source === 'town' ? town : source === 'watch' ? watch : 'int aiPart = int(aiLocal.w + .5);'}
// Filter the weave before it can shimmer. Derivatives must run outside divergent branches.
vec2 aiUV = ${coord};
vec2 aiWidth = fwidth(aiUV);
float aiThread = 0.;
if (aiFine > 0. && aiPart == ${id('cloth')}) {
  vec2 threadAI = sin(aiUV * 6.283185) * (1. - smoothstep(vec2(.16),vec2(.5),aiWidth));
  aiThread = threadAI.x * threadAI.y;
}
${light}
${physical}`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
reflectedLight.indirectDiffuse *= mix(.62, 1., smoothstep(.0, .18, ${height}));`)
}

export class Finishes {
  private readonly undo = new Map<MeshStandardMaterial, () => void>()
  private active = true

  apply(o: Object3D, faction: FactionId, source: Source) {
    const mat = (o as Mesh).material
    if (!(mat instanceof MeshStandardMaterial) || this.undo.has(mat)) return
    const kind = partOf(mat.name)
    if (source === 'rig' && !kind) return
    if (source === 'town' && mat.name !== 'eb-citizen') return
    const compile = mat.onBeforeCompile, key = mat.customProgramCacheKey
    const accent = { value: new Color(FACTION_COLORS[faction].accent) }
    const part = { value: kind ? id(kind) : 0 }
    const layer: Compile = (s, renderer) => {
      compile.call(mat, s, renderer)
      if (!this.active) return
      s.uniforms.aiAccent = accent
      s.uniforms.aiKind = part
      shade(s, source)
    }
    mat.onBeforeCompile = layer
    const cache = mat.customProgramCacheKey = () => key.call(mat) + (this.active ? '|ai3-' + source : '')
    mat.needsUpdate = true
    const restore = () => {
      mat.removeEventListener('dispose', restore)
      this.undo.delete(mat)
      if (mat.onBeforeCompile === layer) mat.onBeforeCompile = compile
      if (mat.customProgramCacheKey === cache) mat.customProgramCacheKey = key
      mat.needsUpdate = true
    }
    mat.addEventListener('dispose', restore)
    this.undo.set(mat, restore)
  }

  dispose() {
    this.active = false
    for (const reset of this.undo.values()) reset()
  }
}

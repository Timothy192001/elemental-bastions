import { Color, Vector3, type Material, type MeshStandardMaterial, type Texture, type Vector4,
  type WebGLProgramParametersWithUniforms } from 'three'
import type { BaseHero } from '../../bases/hero/index.ts'
import { detailMap } from './textures.ts'
import { expression, eyePigment, eyelids, landmarks, neck, skinFunctions, tailoring, wrapLight } from './shaders.ts'

type Surface = 'skin' | 'eyes' | 'hair' | 'cloth' | 'leather' | 'trim'
export function classify(name: string): Surface | undefined {
  switch (name) {
    case 'skin': case 'eyes': case 'hair': case 'trim': return name
    case 'coat': case 'under': case 'wrap': return 'cloth'
    case 'guard': case 'leather': return 'leather'
  }
}

export interface Portrait {
  face: Vector3
  eyes: Vector4
  skin: MeshStandardMaterial
  tint: Color
  lowered?: boolean
}

function shade(sh: WebGLProgramParametersWithUniforms, kind: Surface, portrait: Portrait, tile?: Texture): void {
  sh.uniforms.uAstraFace = { value: portrait.face }
  sh.uniforms.uAstraEyes = { value: portrait.eyes }
  const cloth = kind === 'cloth'
  const header = landmarks + (cloth ? 'varying float vAstraSlope;\n' : '')
  const vertex = kind === 'hair' || kind === 'skin' ? expression + (kind === 'skin' && portrait.lowered ? neck : '')
    : 'vAstraBind = position * 1000.0;' + (cloth ? 'vAstraSlope = normal.y;' : '')
  sh.vertexShader = header + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vertex)
  if (kind === 'hair') return
  let frag = sh.fragmentShader
  if (kind === 'eyes') {
    sh.uniforms.uAstraSkin = { value: portrait.skin.map }
    sh.uniforms.uAstraTint = { value: portrait.tint }
    frag = 'uniform sampler2D uAstraSkin;\nuniform vec3 uAstraTint;\n' + frag
      .replace('#include <map_fragment>', eyePigment)
      .replace('#include <opaque_fragment>', eyelids + '\n#include <opaque_fragment>')
  } else {
    const skin = kind === 'skin'
    const trim = kind === 'trim'
    sh.uniforms.uAstraTile = { value: tile }
    // Sample after the existing dye and portrait code. Keep the scanned
    // normal, then layer the finer grain in its tangent frame.
    frag = 'uniform sampler2D uAstraTile;\n' + (skin ? skinFunctions : '') + frag
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 astraGrain = texture2D(uAstraTile,vMapUv * ${skin ? '3.5' : cloth ? '2.5' : '1.8'}).rgb - 0.5;
        diffuseColor.rgb *= 1.0 + astraGrain.b * ${cloth ? '0.33' : '0.16'};
        ${skin ? 'vec4 astraTone = astraSkin(vAstraBind); diffuseColor.rgb *= astraTone.rgb;' : cloth ? tailoring : ''}
      `)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        ${skin ? 'roughnessFactor = max(roughnessFactor,0.54);' : cloth
          ? 'roughnessFactor = mix(roughnessFactor,0.78,0.25);'
          : `roughnessFactor = mix(roughnessFactor,0.41,${trim ? '0.24' : '0.55'});`}
        roughnessFactor = clamp(roughnessFactor-astraGrain.b*0.18,0.18,1.0);
      `)
      .replace('#include <clearcoat_normal_fragment_begin>', `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          normal = normalize(normal + tbn * vec3(astraGrain.rg*${cloth ? '0.52' : '0.27'},0.0));
        #endif
        #include <clearcoat_normal_fragment_begin>`)
    if (skin) frag = frag.replace('#include <opaque_fragment>', wrapLight + '\n#include <opaque_fragment>')
  }
  sh.fragmentShader = header + frag
}

/** Materials are private to a BaseHero. Geometry and source maps are shared
 * with the whole cast and must never be written to or disposed here. */
export class Finishes {
  private readonly undo = new Map<Material, (leaving: boolean) => void>()
  private grain?: Texture
  private weave?: Texture

  add(m: MeshStandardMaterial, portrait: Portrait): void {
    const kind = classify(m.name)
    if (!kind || !m.isMeshStandardMaterial || !m.map || this.undo.has(m)) return
    let tile: Texture | undefined
    if (kind === 'cloth') tile = this.weave ??= detailMap(true)
    else if (kind !== 'eyes' && kind !== 'hair') tile = this.grain ??= detailMap(false)
    const before = m.onBeforeCompile
    const oldKey = m.customProgramCacheKey
    const prefix = oldKey.call(m)
    const suffix = '|astra-portrait-1-' + kind + (kind === 'skin' && portrait.lowered ? '-cowl' : '')
    let live: Portrait | undefined = portrait
    const compile: Material['onBeforeCompile'] = (sh, renderer) => {
      before.call(m, sh, renderer)
      if (live) shade(sh, kind, live, tile)
    }
    const key = () => live ? prefix + suffix : prefix
    m.onBeforeCompile = compile
    m.customProgramCacheKey = key
    m.needsUpdate = true
    this.undo.set(m, leaving => {
      live = undefined
      tile = undefined
      if (m.onBeforeCompile === compile) m.onBeforeCompile = before
      if (m.customProgramCacheKey === key) m.customProgramCacheKey = oldKey
      m.needsUpdate = true
      // Three retains uniforms by program key. On a live unmount release
      // the cached program before the same hero can be enhanced again.
      // BaseHero.dispose already releases it when the hero leaves.
      if (!leaving) m.dispose()
    })
  }

  dispose(leaving = false): void {
    for (const restore of this.undo.values()) restore(leaving)
    this.undo.clear()
    this.grain?.dispose()
    this.weave?.dispose()
    this.grain = this.weave = undefined
  }
}

export function finishHero(hero: BaseHero, eyes: Vector4): { finishes: Finishes; tint: Color } | null {
  const parts = hero.captain.lod.parts()
  const skin = parts.find(p => (p.mesh.material as Material).name === 'skin')?.mesh.material as MeshStandardMaterial | undefined
  const eye = parts.find(p => (p.mesh.material as Material).name === 'eyes')
  // Unknown drop-in models can have different UVs, units and face rigs.
  if (!skin?.map || !skin.userData.heroSkin || !eye || !(eye.mesh.material as Material).userData.heroEyes) return null
  const pos = eye.geo.getAttribute('position')
  let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i)), y = pos.getY(i)
    left = Math.min(left, x)
    right = Math.max(right, x)
    low = Math.min(low, y)
    high = Math.max(high, y)
  }
  const face = new Vector3((left + right) * 500, (low + high) * 500, hero.look.faction === 'stone' ? 75 : 67)
  const portrait = { face, eyes, skin, tint: new Color(), lowered: hero.look.faction === 'flame' }
  const finishes = new Finishes()
  for (const { mesh } of parts) {
    if (!Array.isArray(mesh.material)) finishes.add(mesh.material as MeshStandardMaterial, portrait)
  }
  return { finishes, tint: portrait.tint }
}

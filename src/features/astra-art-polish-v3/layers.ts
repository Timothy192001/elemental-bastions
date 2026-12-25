import { Material, Mesh, MeshStandardMaterial, type DataTexture, type WebGLProgramParametersWithUniforms } from 'three'
import { character } from './character-micro-art.ts'
import { environment } from './environment-pbr-depth.ts'
import { tile, type Tile } from './tiles.ts'

export interface Finish {
  kind: string
  world?: boolean
  uv?: string
  tile?: Tile
  eye?: number
  movingEye?: string
  code: string
}

const vary = 'varying vec3 vPolishAt; varying vec2 vPolishUv;\n'
const world = /* glsl */ `
  vec4 polishPoint = vec4(transformed,1.0);
  #ifdef USE_INSTANCING
    polishPoint = instanceMatrix * polishPoint;
  #endif
  vPolishAt = (modelMatrix * polishPoint).xyz;
`

// Derive the axes from the detail UVs. This also covers the unwrapped
// courtyard and citizen meshes with no tangent attribute or normal map.
const detail = /* glsl */ `
  vec4 polishTex = texture2D(uPolishMap,vPolishUv);
  vec2 slope = polishTex.rg*2.0-1.0;
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec2 du = dFdx(vPolishUv), dv = dFdy(vPolishUv);
  vec3 a = cross(dy,normal), b = cross(normal,dx);
  vec3 t = a*du.x+b*dv.x, s = a*du.y+b*dv.y;
  float scale = inversesqrt(max(1e-18,max(dot(t,t),dot(s,s))));
  vec3 polishTilt = (t*slope.x+s*slope.y)*scale*faceDirection;
`

const project = '#include <project_vertex>'
const light = '#include <lights_physical_fragment>'
type Binding = { value: DataTexture | null }
// Three caches uniforms on the material across visits to the same field.
// Rebind the slot on reuse and release its picture when leaving.
const slots = new WeakMap<Material, Binding>()

function shade(sh: WebGLProgramParametersWithUniforms, f: Finish, slot: Binding): void {
  if (!sh.vertexShader.includes(project) || !sh.fragmentShader.includes(light) || sh.fragmentShader.includes(vary)) return
  if (f.kind === 'citizen' && !sh.fragmentShader.includes('varying vec4 vSurf')) return
  const vertex = (f.world ? world : 'vPolishAt = position;') + 'vPolishUv = ' + (f.uv ?? 'uv') + ';'
  sh.vertexShader = vary + sh.vertexShader.replace(project, vertex + '\n' + project)
  if (f.eye) sh.uniforms.uPolishEye = { value: f.eye }
  if (f.tile) sh.uniforms.uPolishMap = slot
  // The moving iris already has a reflection and an eyelid mask. Track
  // its gaze without painting a second reflection over the cornea.
  const code = f.movingEye && sh.fragmentShader.includes('vec2 astraIris') ? f.movingEye : f.code
  // Only the indirect portion fills shadow at thin, warm skin. In a dark
  // scene this contribution falls away with the surrounding light.
  const end = '#include <lights_fragment_end>'
  if (f.eye) sh.fragmentShader = sh.fragmentShader.replace(end, end +
    '\nreflectedLight.indirectDiffuse *= 1.0 + vec3(0.16,0.042,0.017)*polishBounce;')
  if (f.world) sh.fragmentShader = sh.fragmentShader.replace(end, end +
    '\nreflectedLight.indirectDiffuse *= polishVisibility;')
  const head = vary + (f.tile ? 'uniform sampler2D uPolishMap;\n' : '') + (f.eye ? 'uniform float uPolishEye;\n' : '')
  sh.fragmentShader = head + sh.fragmentShader.replace(light, `
  ${f.eye ? 'float polishBounce = 0.0;' : ''}
  ${f.world ? 'float polishVisibility = 1.0;' : ''}
  {
    ${f.tile ? detail : ''}
    ${f.world ? 'polishVisibility = mix(1.0,polishTex.a,0.45);' : ''}
    ${code}
  }
  ${light}`)
}

export class Layers {
  private readonly maps = new Map<Tile, DataTexture>()
  private readonly undo = new Map<Material, () => void>()

  apply(mesh: Mesh): void {
    if (Array.isArray(mesh.material)) {
      for (const m of mesh.material) this.add(mesh, m)
    } else this.add(mesh, mesh.material)
  }

  private add(mesh: Mesh, m: Material): void {
    if (!(m instanceof MeshStandardMaterial) || this.undo.has(m)) return
    const f = character(mesh, m) ?? environment(mesh, m)
    if (!f) return
    const slot = slots.get(m) ?? { value: null }
    if (f.tile) {
      slot.value = this.maps.get(f.tile) ?? tile(f.tile)
      this.maps.set(f.tile, slot.value)
      slots.set(m, slot)
    }
    const before = m.onBeforeCompile, key = m.customProgramCacheKey
    const base = key === Material.prototype.customProgramCacheKey ? before.toString() : null
    let live = true
    const compile: Material['onBeforeCompile'] = (sh, renderer) => {
      before.call(m, sh, renderer)
      if (live) shade(sh, f, slot)
    }
    const id = () => (base ?? key.call(m)) + (live ? '|astra-art-v3-' + f.kind : '')
    m.onBeforeCompile = compile
    m.customProgramCacheKey = id
    m.needsUpdate = true
    const restore = () => {
      live = false
      slot.value = null
      if (m.onBeforeCompile === compile) m.onBeforeCompile = before
      if (m.customProgramCacheKey === id) m.customProgramCacheKey = key
      m.removeEventListener('dispose', restore)
      this.undo.delete(m)
      m.needsUpdate = true
    }
    m.addEventListener('dispose', restore)
    this.undo.set(m, restore)
  }

  dispose(): void {
    for (const off of this.undo.values()) off()
    for (const map of this.maps.values()) map.dispose()
    this.maps.clear()
  }
}

// The surface layer: a few lines in the shader of every solid thing in the city, over whatever its module and the other
// features do. It works on the finished colour, roughness and normal right before the light is added up, laid on by the
// metre from the side a face looks, so it needs no UVs and its pictures are never stretched. No mesh, light or draw call.
import * as THREE from 'three'
import { KINDS, SURFACES, surfaceOf, type SurfaceId } from './looks.ts'

export const LAYER_KEY = '|world-realism-v2'

const PLACE = '#include <project_vertex>'
const BEFORE_LIGHT = '#include <lights_physical_fragment>'
const AFTER_LIGHT = '#include <lights_fragment_end>'

const VERTEX = /* glsl */ `
{
  // along the thing's own axes, in metres: it does not swim over what moves
  mat4 wrM = modelMatrix;
  #ifdef USE_INSTANCING
    wrM = modelMatrix * instanceMatrix;
  #endif
  vWr = vec4(transformed * vec3(length(wrM[0].xyz), length(wrM[1].xyz), length(wrM[2].xyz)), (wrM * vec4(transformed, 1.0)).y);
}
`

const HEAD = /* glsl */ `
varying vec4 vWr;
uniform float wrOn;
uniform vec4 wrA; // layer (-1: none), repeats a metre, tilt, hollows
uniform vec4 wrB; // roughness, saturation, brightest, foot
uniform float wrFar;
uniform vec3 wrShade;
uniform mediump sampler2DArray wrSurface;
float wrOpen = 1.0; // how much of the sky reaches here
float wrMicro = 1.0;
`

const surfaceLook = (fine: boolean): string => /* glsl */ `
if (wrOn > 0.0) {
  vec3 wrC = diffuseColor.rgb;
  float wrRough = roughnessFactor;
  vec3 wrUp = inverseTransformDirection(normal, viewMatrix);
  if (wrA.x >= 0.0) {
    vec3 px = dFdx(vWr.xyz), py = dFdy(vWr.xyz), side = abs(cross(px, py));
    vec2 uv, ux, uy;
    if (side.y > max(side.x, side.z)) { uv = vWr.xz; ux = px.xz; uy = py.xz; }
    else if (side.x > side.z) { uv = vWr.zy; ux = px.zy; uy = py.zy; }
    else { uv = vWr.xy; ux = px.xy; uy = py.xy; }
    float near = wrFar > 0.0 ? 1.0 - smoothstep(wrFar * 0.35, wrFar, length(vViewPosition)) : 1.0;
    // broad: weather and handling, seen from anywhere
    vec4 broad = textureGrad(wrSurface, vec3(uv * wrA.y * 0.19 + 0.31, wrA.x), ux * wrA.y * 0.19, uy * wrA.y * 0.19);
    float tone = (broad.a - 0.5) * 0.9;
    vec2 tilt = (broad.rg * 2.0 - 1.0) * 0.55;
    float open = mix(1.0, broad.b, 0.5);
    if (near > 0.0) {
      vec4 s = textureGrad(wrSurface, vec3(uv * wrA.y, wrA.x), ux * wrA.y, uy * wrA.y);
      tone += (s.a - 0.5) * 1.1 * near;
      tilt += (s.rg * 2.0 - 1.0) * near;
      open *= mix(1.0, s.b, near);
      ${fine ? /* glsl */ `
      float close = near * (1.0 - smoothstep(3.0, 9.0, length(vViewPosition)));
      if (close > 0.0) {
        vec4 f = textureGrad(wrSurface, vec3(uv.yx * wrA.y * 4.7 + 0.13, wrA.x), ux.yx * wrA.y * 4.7, uy.yx * wrA.y * 4.7);
        tone += (f.a - 0.5) * 0.5 * close;
        tilt += (f.gr * 2.0 - 1.0) * 0.6 * close;
        open *= mix(1.0, f.b, 0.7 * close);
      }` : ''}
    }
    wrC *= clamp(1.0 + tone, 0.3, 1.6);
    wrRough += tone * wrB.x + (1.0 - open) * wrB.x * 0.6;
    wrMicro = mix(1.0, open, wrA.w);
    // along the surface's own threads: the tilt of its picture carried into the view
    vec3 q1 = cross(dFdy(-vViewPosition), normal), q0 = cross(normal, dFdx(-vViewPosition));
    vec3 T = q1 * ux.x + q0 * uy.x, B = q1 * ux.y + q0 * uy.y;
    float det = max(dot(T, T), dot(B, B));
    if (det > 0.0) normal = normalize(normal + (T * tilt.x + B * tilt.y) * inversesqrt(det) * faceDirection * wrA.z * wrOn);
  }
  float y = dot(wrC, vec3(0.2126, 0.7152, 0.0722));
  wrC = max(vec3(0.0), mix(vec3(y), wrC, wrB.y));
  wrC *= min(1.0, wrB.z / max(y, 1e-4));
  // the last hand above the ground lies in its own shade, and so does what looks down
  float foot = wrB.w * (1.0 - smoothstep(0.4, 0.8, abs(wrUp.y))) * exp(-max(0.0, vWr.w) * 2.4);
  wrOpen = wrMicro * (1.0 - foot) * mix(1.0, 0.8, smoothstep(0.25, 0.9, -wrUp.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, wrC, wrOn);
  roughnessFactor = mix(roughnessFactor, clamp(wrRough, 0.08, 1.0), wrOn);
  wrOpen = mix(1.0, wrOpen, wrOn);
  wrMicro = mix(1.0, wrMicro, wrOn);
}
`

const SHADE = /* glsl */ `
reflectedLight.indirectDiffuse *= wrOpen * mix(vec3(1.0), wrShade, wrOn);
reflectedLight.indirectSpecular *= wrOpen * wrOpen * mix(vec3(1.0), wrShade, wrOn * 0.7);
reflectedLight.directDiffuse *= mix(1.0, wrOpen, 0.55);
reflectedLight.directSpecular *= wrMicro;
`

interface Source { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }

/** Whether a shader still has the three places the layer needs: another feature may have written over one. */
export const fits = (s: Pick<Source, 'vertexShader' | 'fragmentShader'>): boolean =>
  s.vertexShader.includes(PLACE) && s.fragmentShader.includes(BEFORE_LIGHT) && s.fragmentShader.includes(AFTER_LIGHT)

export function addLayer(s: Source, uniforms: Record<string, THREE.IUniform>, fine: boolean): boolean {
  if (!fits(s)) return false
  Object.assign(s.uniforms, uniforms)
  s.vertexShader = 'varying vec4 vWr;\n' + s.vertexShader.replace(PLACE, VERTEX + PLACE)
  s.fragmentShader = HEAD + s.fragmentShader.replace(BEFORE_LIGHT, surfaceLook(fine) + BEFORE_LIGHT).replace(AFTER_LIGHT, AFTER_LIGHT + SHADE)
  return true
}

/** One city's layers: on for whatever is under a root and not dressed yet, off all at once. */
export class Dresser {
  private readonly worn = new Map<THREE.Material, () => void>()
  /** 1; 0 shows every surface as it was, without making a shader */
  readonly on = { value: 1 }
  private readonly surface: THREE.DataArrayTexture
  private readonly fine: boolean
  private readonly shade: { value: THREE.Vector3 }

  constructor(surface: THREE.DataArrayTexture, fine: boolean, shade = new THREE.Vector3(1, 1, 1)) {
    this.shade = { value: shade }
    this.surface = surface
    this.fine = fine
  }

  get size(): number { return this.worn.size }

  dress(root: THREE.Object3D): number {
    const before = this.worn.size
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.SkinnedMesh) return
      const under = o.parent?.name === 'wall-defense-garrison' ? o.parent.name : o.name
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!(m instanceof THREE.MeshStandardMaterial) || m.transparent || this.worn.has(m)) continue
        const id = surfaceOf(m.name, under)
        if (id) this.put(m, id)
      }
    })
    return this.worn.size - before
  }

  private put(m: THREE.MeshStandardMaterial, id: SurfaceId): void {
    const look = SURFACES[id]
    const on = this.on
    const uniforms = {
      wrOn: on, wrSurface: { value: this.surface }, wrFar: { value: look.far }, wrShade: this.shade,
      wrA: { value: new THREE.Vector4(look.kind === 'none' ? -1 : KINDS.indexOf(look.kind), look.scale, look.bump, look.hollow) },
      wrB: { value: new THREE.Vector4(look.rough, look.colour, look.most, look.foot) },
    }
    const { onBeforeCompile: compile, customProgramCacheKey: key, flatShading } = m
    // (three's own key is the text of `onBeforeCompile`, which would now be ours whatever lies below)
    const text = key === THREE.Material.prototype.customProgramCacheKey ? compile.toString() : null
    const mine: THREE.Material['onBeforeCompile'] = (s, renderer) => {
      compile.call(m, s, renderer)
      addLayer(s, uniforms, this.fine)
    }
    m.onBeforeCompile = mine
    m.customProgramCacheKey = () => (text ?? key.call(m)) + LAYER_KEY + (this.fine ? '' : '-low')
    if (id === 'hills') m.flatShading = false // (cut like paper otherwise; they carry smooth normals)
    m.needsUpdate = true
    const off = (): void => {
      m.removeEventListener('dispose', off)
      this.worn.delete(m)
      // (somebody has put a layer over ours since: theirs stays, ours lies still under it)
      if (m.onBeforeCompile !== mine) return
      m.onBeforeCompile = compile
      m.customProgramCacheKey = key
      m.flatShading = flatShading
      m.needsUpdate = true
    }
    m.addEventListener('dispose', off)
    this.worn.set(m, off)
  }

  dispose(): void {
    // (for shaders that go on being drawn under somebody else's layer)
    this.on.value = 0
    for (const off of [...this.worn.values()]) off()
    this.surface.dispose()
  }
}

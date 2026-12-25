// Ice one can look into, molten rock that runs, and the net of light that water throws: three surfaces of the walkable
// cities that were a single colour until now. The foam, sheen and embers of floors, moats and arenas are
// `faction-surface-shimmer`'s. A material keeps its pictures and whatever others put in its shader; no mesh, light or
// picture is added.
import * as THREE from 'three'

export type Substance = 'ice' | 'molten' | 'pool'

/** Which of them a mesh is made of, by the names their makers gave them; null for all the rest. */
export function substanceOf(mesh: THREE.Mesh, faction: string): Substance | null {
  const m = mesh.material
  if (Array.isArray(m) || !(m instanceof THREE.MeshStandardMaterial)) return null
  if (m.name === 'monument-ice') return 'ice'
  if (m.name === 'monument-glow' && faction === 'flame') return 'molten'
  return m.customProgramCacheKey().startsWith('eb-landmark-water-pool') ? 'pool' : null
}

const NOISE = /* glsl */ `
varying vec3 vFaAt;
varying vec3 vFaWorld;
uniform float faTime;
float faHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float faNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(faHash(i), faHash(i + vec3(1,0,0)), f.x), mix(faHash(i + vec3(0,1,0)), faHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(faHash(i + vec3(0,0,1)), faHash(i + vec3(1,0,1)), f.x), mix(faHash(i + vec3(0,1,1)), faHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`

const BEFORE_LIGHT = '#include <lights_physical_fragment>'
const LAST = '#include <opaque_fragment>'

/** `FA_LITE` (phones): one look into the ice instead of three. */
const LINES: Readonly<Record<Substance, { at: string; code: string }>> = {
  ice: {
    at: LAST,
    code: /* glsl */ `
  {
    vec3 faN = inverseTransformDirection(normal, viewMatrix);
    vec3 faV = normalize(cameraPosition - vFaWorld);
    float faFace = clamp(dot(faN, faV), 0.0, 1.0);
    float faRim = pow(1.0 - faFace, 4.0);
    // the ray goes on inside, and meets cracks and clouds of air at several depths
    vec3 faIn = refract(-faV, faN, 0.763);
    float faCrack = 0.0;
    float faCloud = 0.0;
    #ifdef FA_LITE
      const int faLooks = 1;
    #else
      const int faLooks = 3;
    #endif
    for (int i = 0; i < faLooks; i++) {
      float d = 0.16 + float(i) * 0.3;
      vec3 p = vFaAt + faIn * d;
      // a crack is a flat sheet, a little warped, that ends somewhere
      float n = faNoise(p * 1.3 + float(i) * 7.0);
      vec3 way = i == 0 ? vec3(0.62, 0.55, 0.56) : i == 1 ? vec3(-0.71, 0.31, 0.63) : vec3(0.18, 0.83, -0.53);
      float sheet = abs(fract(dot(p, way) * 0.85 + n * 0.45) - 0.5);
      faCrack += (1.0 - smoothstep(0.004, 0.022, sheet)) * smoothstep(0.4, 0.62, n) * (1.0 - 0.28 * float(i));
      faCrack += 0.22 * (1.0 - smoothstep(0.0, 0.16, sheet)) * smoothstep(0.45, 0.7, n);
      faCloud += smoothstep(0.52, 0.85, faNoise(p * 5.0 + 3.0)) * (1.0 - 0.25 * float(i));
    }
    faCrack = min(1.0, faCrack * 0.6);
    faCloud /= float(faLooks);
    // thick where one looks straight in: only blue-green comes back out
    vec3 faDeep = mix(vec3(0.4, 0.7, 0.85), vec3(0.018, 0.11, 0.22), faFace);
    vec3 faBody = mix(faDeep, vec3(0.7, 0.85, 0.92), 0.3 * faCloud + 0.42 * faCrack);
    vec3 faLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.04));
    #if NUM_DIR_LIGHTS > 0
      // sun or moon behind it shines through
      float faThrough = pow(max(0.0, dot(normalize(-vViewPosition), directionalLights[0].direction)), 3.0);
      faLight += directionalLights[0].color * (0.05 + 0.5 * faThrough) * (0.35 + 0.65 * faRim + 0.4 * faCrack);
    #endif
    vec3 faShine = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
    outgoingLight = faBody * faLight + faShine * (1.0 + 1.6 * faRim) + totalEmissiveRadiance * mix(0.3, 1.0, faRim) * (0.6 + faCloud);
    // frost where it catches the sky
    float faFrost = smoothstep(0.35, 0.9, faN.y) * smoothstep(0.35, 0.7, faNoise(vFaAt * 9.0));
    outgoingLight = mix(outgoingLight, faLight * vec3(0.72, 0.8, 0.86), faFrost * 0.55);
  }`,
  },
  molten: {
    at: BEFORE_LIGHT,
    code: /* glsl */ `
  {
    // it runs down, slower at its skin than in the cracks of it
    vec3 faP = vFaAt * vec3(5.0, 2.2, 5.0) + vec3(0.0, faTime * 0.55, 0.0);
    float faRun = faNoise(faP + 0.8 * faNoise(faP * 1.9 + faTime * 0.12));
    float faHeat = smoothstep(0.3, 0.8, faRun);
    float faCrust = 1.0 - smoothstep(0.34, 0.52, faRun);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.018, 0.015), faCrust);
    roughnessFactor = mix(0.45, 0.95, faCrust);
    // its own glow's strength is kept, for a blessing makes it burn brighter
    float faGlow = max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b));
    totalEmissiveRadiance = faGlow * mix(vec3(0.42, 0.035, 0.004), mix(vec3(0.72, 0.13, 0.012), vec3(0.95, 0.42, 0.09), faHeat * faHeat), faHeat) * (1.0 - 0.7 * faCrust);
  }`,
  },
  pool: {
    at: LAST,
    code: /* glsl */ `
  {
    // two nets of bright lines that slide over each other: light gathered by the ripples onto the basin's floor
    vec3 faP = vec3(vFlow.xy * 3.4, faTime * 0.42);
    float faA = 1.0 - abs(faNoise(faP) * 2.0 - 1.0);
    float faB = 1.0 - abs(faNoise(faP.yxz * vec3(1.27, 1.27, 1.0) + 9.0) * 2.0 - 1.0);
    float faNet = pow(faA * faB, 5.0);
    float faDown = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    // seen through the water, so only where one looks into it, and as bright as the light that falls in
    outgoingLight += min(reflectedLight.directDiffuse * vec3(5.0, 6.0, 5.6) + reflectedLight.indirectDiffuse, vec3(0.9)) * faNet * faDown;
  }`,
  },
}

export function substanceShader(s: { vertexShader: string; fragmentShader: string }, kind: Substance, lite: boolean): void {
  const { at, code } = LINES[kind]
  if (!s.vertexShader.includes('#include <fog_vertex>') || !s.fragmentShader.includes(at)) return
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vFaAt;\nvarying vec3 vFaWorld;')
    .replace('#include <fog_vertex>', '#include <fog_vertex>\nvFaAt = transformed;\nvFaWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', `#include <common>\n${lite ? '#define FA_LITE\n' : ''}${NOISE}`)
    .replace(at, `${code}\n${at}`)
}

export class Substances {
  readonly dressed = new Map<THREE.Material, Substance>()
  readonly time = { value: 0 }
  private readonly faction: string
  private readonly lite: boolean
  private readonly undo = new Map<THREE.Material, () => void>()

  constructor(faction: string, lite: boolean) {
    this.faction = faction
    this.lite = lite
  }

  dress(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || this.dressed.has(o.material)) return
      const kind = substanceOf(o, this.faction)
      if (kind) this.change(o.material, kind)
    })
  }

  private change(m: THREE.Material, kind: Substance): void {
    const { onBeforeCompile: before, customProgramCacheKey: key } = m
    const own = [Object.hasOwn(m, 'onBeforeCompile'), Object.hasOwn(m, 'customProgramCacheKey')]
    const id = `${key.call(m)}|faction-substance-${kind}${this.lite ? '-lite' : ''}`
    const compile: THREE.Material['onBeforeCompile'] = (s, renderer) => {
      before.call(m, s, renderer)
      s.uniforms.faTime = this.time
      substanceShader(s, kind, this.lite)
    }
    const name = (): string => id
    m.onBeforeCompile = compile
    m.customProgramCacheKey = name
    m.needsUpdate = true
    const forget = (): void => {
      m.removeEventListener('dispose', forget)
      this.dressed.delete(m)
      this.undo.delete(m)
    }
    m.addEventListener('dispose', forget)
    this.dressed.set(m, kind)
    this.undo.set(m, () => {
      forget()
      // (somebody has built on it since: then it stays as it is)
      if (m.onBeforeCompile !== compile || m.customProgramCacheKey !== name) return
      m.onBeforeCompile = before
      m.customProgramCacheKey = key
      if (!own[0]) delete (m as Partial<THREE.Material>).onBeforeCompile
      if (!own[1]) delete (m as Partial<THREE.Material>).customProgramCacheKey
      m.needsUpdate = true
    })
  }

  dispose(): void {
    for (const off of [...this.undo.values()]) off()
  }
}

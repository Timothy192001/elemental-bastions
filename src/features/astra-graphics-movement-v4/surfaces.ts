import { Material, Mesh, MeshStandardMaterial, type Object3D } from 'three'

// Work after the yard's scan and paving mix. Its alpha mask follows the
// actual wheels, including the paths that branch off near the gate.
const earth = /* glsl */ `
  float rut = smoothstep(0.08,0.82,ocD.a)*(1.0-ocStone);
  float closeGrain = 1.0-smoothstep(0.045,0.16,length(fwidth(vOc)));
  vec2 cell = vOc*5.7;
  vec2 id = floor(cell);
  float seed = ocHash(id);
  vec2 peb = fract(cell)-0.25-0.5*vec2(seed,fract(seed*37.3));
  peb.y *= 1.4;
  float stone = (1.0-smoothstep(0.07,0.21,length(peb))) * smoothstep(0.54,0.85,seed)
    * closeGrain * (1.0-ocStone) * (1.0-ocPress);
  float grit = clamp(ocGrain-0.95,-0.6,0.8);
  diffuseColor.rgb *= 1.0 + 0.27*grit*(1.0-ocStone) - 0.28*rut;
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.21,0.165,0.12)*(0.55+seed),stone);
  roughnessFactor = clamp(roughnessFactor-0.26*rut-0.16*stone+0.12*grit,0.34,1.0);
  vec2 relief = peb*stone*4.5;
  normal = normalize(normal+mat3(viewMatrix)*vec3(relief.x,0.0,relief.y));
`

// Use the existing relief to pick out chipped lips and recesses. Long
// runoff stains stay aligned across instanced blocks and tower seams.
const stone = /* glsl */ `
  vec3 at = cameraPosition - vViewPosition*mat3(viewMatrix);
  vec3 n = normal*mat3(viewMatrix);
  float face = 1.0-abs(n.y);
  float u = at.x+at.z;
  float streak = sin(u*4.2+sin(u*2.7+at.y*0.53))*0.5+0.5;
  float wash = face*smoothstep(0.38,0.94,streak)*(1.0-smoothstep(0.2,4.6,at.y));
  float chip = min(1.0,3.0*length(normal-nonPerturbedNormal));
  diffuseColor.rgb *= mix(vec3(1.0),vec3(0.56,0.66,0.64),wash);
  diffuseColor.rgb *= 1.0 + 0.22*n.y*chip - 0.14*chip;
  roughnessFactor = clamp(roughnessFactor-0.23*wash+0.17*chip,0.42,1.0);
`

const citizen = /* glsl */ `
  float edge = 1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0);
  if (ebL == 3) {
    if (vSurf.x < 0.3) roughnessFactor = 0.16;
    else diffuseColor.rgb *= vec3(1.04,0.97,0.93)+edge*vec3(0.22,0.06,0.025);
  } else if (ebL == 5 && max(vDye.r,max(vDye.g,vDye.b)) < 0.18) {
    roughnessFactor = 0.42+0.18*ebS.b;
    diffuseColor.rgb *= 0.78+0.46*ebS.a+0.52*edge*edge;
  } else if (ebL == 4) {
    roughnessFactor = clamp(roughnessFactor*0.76,0.26,0.72);
  } else if (ebL < 2) diffuseColor.rgb *= 0.85+0.31*ebS.a;
`

const light = '#include <lights_physical_fragment>'
export class CitySurfaces {
  private readonly undo = new Map<Material, () => void>()

  readonly visit = (obj: Object3D) => {
    if (!(obj instanceof Mesh)) return
    if (Array.isArray(obj.material)) obj.material.forEach(this.apply)
    else this.apply(obj.material)
  }

  private readonly apply = (m: Material) => {
    if (!(m instanceof MeshStandardMaterial) || this.undo.has(m)) return
    const kind = m.name === 'courtyard-earth' ? 'soil' : m.name === 'eb-citizen' ? 'citizen'
      : /masonry|ashlar|rubble|fort-(dressed|cap)|city-wall/.test(m.name) ? 'stone' : null
    if (!kind) return
    const compile = m.onBeforeCompile, key = m.customProgramCacheKey
    const base = key === Material.prototype.customProgramCacheKey ? compile.toString() : null
    let live = true
    const finish: Material['onBeforeCompile'] = (s, r) => {
      compile.call(m, s, r)
      if (!live) return
      const src = s.fragmentShader
      const code = kind === 'soil' ? src.includes('float ocPress') && earth
        : kind === 'citizen' ? src.includes('int ebL') && citizen : stone
      if (code) s.fragmentShader = src.replace(light, '{\n' + code + '\n}\n' + light)
    }
    const id = () => (base ?? key.call(m)) + (live ? '|astra-v4-' + kind : '')
    m.onBeforeCompile = finish
    m.customProgramCacheKey = id
    m.needsUpdate = true
    const off = () => {
      live = false
      if (m.onBeforeCompile === finish) m.onBeforeCompile = compile
      if (m.customProgramCacheKey === id) m.customProgramCacheKey = key
      m.removeEventListener('dispose', off)
      this.undo.delete(m)
      m.needsUpdate = true
    }
    m.addEventListener('dispose', off)
    this.undo.set(m, off)
  }

  dispose(): void {
    for (const off of this.undo.values()) off()
  }
}

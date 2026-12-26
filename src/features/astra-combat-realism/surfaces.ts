import * as THREE from 'three'
import { FACTION_COLORS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { DUEL } from '../../game/duel.ts'

export const profiles = {
  flame: { plate: 0x433942, trim: 0xff4930, rim: 0xffac65, metal: .69, rough: .42, grain: 1.0 },
  tide:  { plate: 0x537f9f, trim: 0x83f5ff, rim: 0x73daff, metal: .57, rough: .26, grain: .62 },
  stone: { plate: 0xb88b55, trim: 0xffd67d, rim: 0xffdf9f, metal: .38, rough: .63, grain: 1.35 },
  gale:  { plate: 0xb4c5d2, trim: 0xb56c41, rim: 0xe5ffff, metal: .75, rough: .33, grain: .8 },
} as const

// A single texture fetch for two normal components, roughness and cavity AO.
// Periodic hammer marks, pits and hairline scratches. No canvas or loader.
export function relief() {
  const n = 128, rng = makeRng(1947)
  const h = new Float32Array(n * n)
  const at = (x: number, y: number) => (x & 127) + (y & 127) * n
  for (let i = 0; i < h.length; i++) h[i] = rng() * .11
  for (let i = 0; i < 580; i++) {
    const x = rng() * n | 0, y = rng() * n | 0, r = 1 + rng() * 6
    for (let j = -7; j <= 7; j++) for (let k = -7; k <= 7; k++) {
      h[at(x + j, y + k)] -= .27 * Math.max(0, 1 - (j*j + k*k) / (r*r)) ** 2
    }
    if (i % 6 === 0) for (let k = 0; k < 14; k++) h[at(x + k, y + (k >> 2))] -= .16
  }
  const data = new Uint8ClampedArray(h.length * 4)
  for (let i = 0; i < h.length; i++) {
    const x = i % n, y = i >> 7
    data[i*4] = 128 + 230 * (h[at(x-1,y)] - h[at(x+1,y)])
    data[i*4+1] = 128 + 230 * (h[at(x,y-1)] - h[at(x,y+1)])
    data[i*4+2] = 95 - 305 * h[i]
    data[i*4+3] = 255 + 180 * Math.min(0, h[i] + .11)
  }
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

type Finish = 'company' | 'plate' | 'cloth' | 'gear' | 'rock' | 'masonry' | 'court'
const floor = /* glsl */ `
  vec2 acP = vAcPos.xz;
  float acR = length(acP - vec2(${DUEL.start.x.toFixed(1)}, ${DUEL.start.z.toFixed(1)}));
  float acD = min(abs(acR - 5.8), abs(length(acP) - ${DUEL.ring.toFixed(1)}));
  float acAA = max(.012, fwidth(acD));
  float acInlay = 1.0 - smoothstep(.024, .024 + acAA, abs(acD - .135));
  float acBand = 1.0 - smoothstep(.08, .08 + acAA, acD);
  float acWear = 1.0 - smoothstep(3.8, 7.2, acR);
  float acPatina = smoothstep(.28, .65, acGrain);
  float acMark = (acInlay + .46 * acBand) * acPatina * (1.0 - smoothstep(.06,.25,acAA));
  diffuseColor.rgb *= (1.0 - .42 * acJoint) * (.86 + .23 * acGrain + .055 * acWear);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.46,.265,.092), acMark * .68 * (1.0 - acJoint));
  roughnessFactor = clamp(roughnessFactor + .16 * acJoint - (.12 + .18 * acWear) * acPatina - .16 * acMark, .28, 1.0);
  metalnessFactor += .26 * acMark;
  normal = normalize(normal + mat3(viewMatrix) * vec3(acSlope.x,0.,acSlope.y));
`

// Reuse the court's own height field and noise. It already approaches the
// mobile sampler limit with terrain, shadow, environment and weather maps.
const court = /* glsl */ `
  float acGrain = texture2D(tPatch, vAcPos.xz * .73).r;
  float acJoint = smoothstep(.69, .93, gCourtRough) * gCourt;
  vec2 acSlope = gCourtN.xy * (.33 + .18 * acGrain) * gCourt * (1.0-gDamp);
`

const stone = /* glsl */ `
  float acCrevice = 1.0 - acTex.a;
  diffuseColor.rgb *= .96 - .58 * acCrevice + .08 * acTex.b;
  roughnessFactor = clamp(roughnessFactor - .24 + .33 * (acTex.b - .38), .22, .96);
  float acFleck = smoothstep(.59,.91,acTex.b) * pow(max(0.,dot(normal,normalize(vec3(.45,.7,.5)))),12.);
  // Lit by whatever lights the wall: a fleck in the shade stays dark.
  diffuseColor.rgb *= 1. + .3 * acFleck;
  roughnessFactor = max(.2, roughnessFactor - .14 * acFleck);
`

// The six batches share a material. Coordinates below are in the local
// torso or shoulder frame from GarrisonVisuals, before instance transforms.
const company = /* glsl */ `
  vec3 acBase = diffuseColor.rgb;
  float acSkin = 1. - smoothstep(.01,.04,distance(acBase,vec3(.42,.25,.17)));
  float acHide = 1. - smoothstep(.008,.03,distance(acBase,vec3(.09,.055,.035)));
  float acSteel = 1. - smoothstep(.015,.06,distance(acBase,vec3(.20,.21,.22)));
  float acCloth = 1. - smoothstep(.01,.06,distance(acBase,acDark));
  float acPlate = (1. - acSkin) * (1. - acHide) * (1. - acCloth);
  float acTrim = 0.;
  vec2 acS = abs(vAcPos.xy - vec2(.1,-.24));
  // Curved shield, double border, diamond inlay and the boss surround.
  if (vAcPos.z > .265 && vAcPos.z < .401 && acS.x < .285 && acS.y < .51 && acHide < .5) {
    float acBorder = min(.277 - acS.x, .49 - acS.y);
    float acLine = min(abs(acBorder - .049),abs(acS.x + .51 * acS.y - .185));
    acTrim = 1. - smoothstep(.012,.023,acLine);
    acTrim = max(acTrim,1. - smoothstep(.014,.032,acBorder));
    acTrim = max(acTrim,1. - smoothstep(.009,.018,abs(length(acS) - .097)));
    vec2 acStud = acS - vec2(.223,.42);
    float acPin = 1. - smoothstep(.012,.027,length(acStud));
    acTrim = max(acTrim,acPin);
    normal = normalize(normal + vec3(acStud * acPin * 19.,0.));
    acSteel = max(acSteel,.42);
  }
  if (vAcPos.y > .68) {
    float acSeam = min(abs(vAcPos.y - 1.722), abs(vAcPos.y - 1.15));
    acTrim = max(acTrim,1. - smoothstep(.014,.026,acSeam));
    // Overlapping lames at the waist, with a darker lower bevel.
    if (vAcPos.y < .99 && vAcPos.y > .72 && vAcPos.z > -.145) {
      float acRow = fract((vAcPos.y - .72) * 11.5);
      acTrim = max(acTrim,.65 * smoothstep(.76,.96,acRow));
      acBase *= .62 + .38 * smoothstep(.0,.27,acRow);
    }
    if (vAcPos.y > 1.835 && abs(vAcPos.x) < .016) acTrim = 1.;
  }
  acTrim *= (1. - acSkin) * (.98 - .44 * acTex.b);
  diffuseColor.rgb = mix(acBase * 1.24, acAlloy, acPlate * (.39 + .55 * acSteel));
  diffuseColor.rgb = mix(diffuseColor.rgb, acTrimColor, acTrim);
  metalnessFactor = acFinish.x * max(acPlate,acTrim);
  roughnessFactor = mix(.79,acFinish.y,max(acPlate,acTrim)) - .09 * acTrim;
  totalEmissiveRadiance += .21 * acTrim * acTrimColor;
`

// A fighter in a match: only hammer marks and hollows. How rough and how metallic
// they are is astra-visual-unity-v5's, their edge light the game's own (RIM). A
// glow of their own here filled in the side the sun leaves dark.
const worn = /* glsl */ `
  diffuseColor.rgb *= acTex.a;
  roughnessFactor = clamp(roughnessFactor + (acTex.b - .45) * .22,.12,.98);
`

const kit = /* glsl */ `
  diffuseColor.rgb *= acTex.a;
  roughnessFactor = clamp(roughnessFactor + (acTex.b - .45) * .4,.16,.95);
  // Soft sky bounce and a grazing highlight, independent of the sun's direction.
  totalEmissiveRadiance += diffuseColor.rgb * .17 + acRim * (.015 + .32 * acEdge);
`

// Three retains a material's uniforms when revisiting a compiled program.
// Rebind its sampler across matches without holding on to disposed textures.
const samplers = new WeakMap<THREE.Material, THREE.IUniform<THREE.Texture | null>>()

export class Surfaces {
  readonly map = relief()
  private readonly undo = new Map<THREE.Material, () => void>()

  apply(m: THREE.MeshStandardMaterial, kind: Finish, faction: FactionId) {
    if (this.undo.has(m)) return
    const before = m.onBeforeCompile, key = m.customProgramCacheKey
    const program = key.call(m) + '|astra-combat-' + kind
    const p = profiles[faction]
    const sampler = samplers.get(m) ?? { value: null }
    sampler.value = this.map
    samplers.set(m, sampler)
    const compile: typeof before = function (sh, renderer) {
      before.call(m, sh, renderer)
      sh.vertexShader = 'varying vec3 vAcPos;\n' + sh.vertexShader.replace('#include <project_vertex>',
        'vAcPos = position;\n#include <project_vertex>')
      const scanned = kind === 'court' && !!sh.uniforms.nCourt && !!sh.uniforms.tPatch
      const wall = kind === 'masonry' || kind === 'rock'
      if (!scanned) sh.uniforms.acMap = sampler
      if (!wall && kind !== 'court') {
        sh.uniforms.acAlloy = { value: new THREE.Color(p.plate) }
        sh.uniforms.acTrimColor = { value: new THREE.Color(p.trim) }
        sh.uniforms.acRim = { value: new THREE.Color(p.rim) }
        sh.uniforms.acFinish = { value: new THREE.Vector3(p.metal, p.rough, p.grain) }
        sh.uniforms.acDark = { value: new THREE.Color(FACTION_COLORS[faction].dark).multiplyScalar(.7) }
      }
      let body: string
      if (kind === 'court') {
        body = (scanned ? court : `
          vec4 acTex = texture2D(acMap, vAcPos.xz * .64);
          float acGrain = acTex.b, acJoint = 1. - acTex.a;
          vec2 acSlope = (acTex.rg - .5) * .42;`) + floor
      } else {
        const fighter = kind === 'plate' || kind === 'cloth'
        const paint = kind === 'company' ? company : kind === 'cloth' ? '' : kind === 'plate' ?
          `diffuseColor.rgb = mix(diffuseColor.rgb, acAlloy, .23);
           diffuseColor.rgb += acTrimColor * .06 * acEdge;` :
          `diffuseColor.rgb = mix(diffuseColor.rgb, acAlloy, .1);
           roughnessFactor = mix(roughnessFactor,acFinish.y,.62);
           metalnessFactor = mix(metalnessFactor,acFinish.x,.56);
           diffuseColor.rgb += acTrimColor * .12 * acEdge;`
        body = `
          vec2 acUv = vAcPos.xy + vAcPos.zz * vec2(.67,-.51);
          vec4 acTex = texture2D(acMap, acUv * ${wall ? '1.3' : 'vec2(2., 2. * acFinish.z)'});
          vec2 acBump = (acTex.rg - .5) * ${wall ? '.38' : '.45 * acFinish.z'};
          normal = normalize(normal + vec3(acBump,0.));
          float acEdge = pow(1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.4);
          ${wall ? stone : paint + (fighter ? worn : kit)}`
      }
      sh.fragmentShader = `varying vec3 vAcPos;
        uniform sampler2D acMap;
        uniform vec3 acAlloy, acTrimColor, acRim, acFinish, acDark;
      ` + sh.fragmentShader.replace('#include <lights_physical_fragment>', '{\n' + body + '\n}\n#include <lights_physical_fragment>')
    }
    m.onBeforeCompile = compile
    m.customProgramCacheKey = () => program
    m.needsUpdate = true
    const restore = () => {
      m.removeEventListener('dispose', restore)
      this.undo.delete(m)
      sampler.value = null
      m.onBeforeCompile = before
      m.customProgramCacheKey = key
      m.needsUpdate = true
    }
    this.undo.set(m, restore)
    m.addEventListener('dispose', restore)
  }

  dispose() {
    for (const restore of this.undo.values()) restore()
    this.map.dispose()
  }
}

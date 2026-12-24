// The workshop every landmark is made in: one set of pictures and materials per theme, one clock, one place that frees
// it all. A builder makes its own kit, or shares the one it is given.
import * as THREE from 'three'
import { CLOTH_GLSL, LOOP, stepClock, turns } from './motion.ts'
import { clothTexture, flowTexture, stoneTexture, type ClothKind, type ClothMaps } from './textures.ts'
import { resolveTheme, type Detail, type Placement, type Theme, type ThemeConfig } from './theme.ts'
import type { FactionId } from '../../core/index.ts'

interface DetailLevel {
  /** pixels: the stone's tile, a banner's height, the flow noise */
  stone: number
  cloth: number
  flow: number
  /** the sculptor's cell for a figure's body (m), and how round turned work is */
  body: number
  round: number
  /** share of the drifting sparks, drops and dust */
  motes: number
}

export const DETAIL: Readonly<Record<Detail, Readonly<DetailLevel>>> = {
  low: { stone: 128, cloth: 256, flow: 64, body: 0.056, round: 20, motes: 0.4 },
  medium: { stone: 256, cloth: 512, flow: 128, body: 0.036, round: 32, motes: 0.7 },
  high: { stone: 256, cloth: 1024, flow: 128, body: 0.023, round: 56, motes: 1 },
}

const SOLID_VERT = /* glsl */ `
attribute vec4 surf;
varying vec4 vSurf;
varying vec3 vObj;
varying vec3 vObjN;
varying mat3 vTurn;
varying float vUp;
`

export class Kit {
  readonly theme: Theme
  readonly level: Readonly<DetailLevel>
  readonly uniforms = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uGlow: { value: 1 },
  }

  private readonly made = new Map<string, unknown>()
  private readonly owned = new Set<{ dispose(): void }>()

  constructor(theme: Theme) {
    this.theme = theme
    this.level = DETAIL[theme.detail]
  }

  get time(): number {
    return this.uniforms.uTime.value
  }

  update(dt: number): void {
    const t = stepClock(this.time, dt)
    this.uniforms.uTime.value = t
    this.uniforms.uGlow.value = 0.82 + 0.14 * Math.sin(turns(24) * t) + 0.04 * Math.sin(turns(67) * t)
  }

  own<T extends { dispose(): void }>(thing: T): T {
    this.owned.add(thing)
    return thing
  }

  /** Safe to call twice. */
  dispose(): void {
    for (const t of this.owned) t.dispose()
    this.owned.clear()
    this.made.clear()
  }

  private once<T>(key: string, make: () => T): T {
    if (!this.made.has(key)) this.made.set(key, make())
    return this.made.get(key) as T
  }

  /** Anything built once per kit (a statue's skin, say). */
  shared<T extends { dispose(): void }>(key: string, make: () => T): T {
    return this.once(key, () => this.own(make()))
  }

  get flow(): THREE.DataTexture {
    return this.shared('flow', () => flowTexture(this.theme, this.level.flow))
  }

  /**
   * Stone, metal, wood and inlay in one: `color` and `surf` (roughness, metal, glow, grain) per corner. The stone's
   * relief is laid on from three sides, so nothing needs unwrapping; what the weather leaves settles on its ledges.
   */
  get solid(): THREE.MeshStandardMaterial {
    return this.shared('solid', () => {
      const tile = this.shared('stone', () => stoneTexture(this.theme, this.level.stone))
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
      const own = {
        uTile: { value: tile },
        uGrowth: { value: new THREE.Color(this.theme.palette.growth) },
        uGrow: { value: { stone: 0.85, flame: 0.7, gale: 0.45, tide: 0.5 }[this.theme.faction] },
        uGlowColor: { value: new THREE.Color(this.theme.palette.glow) },
        uGlow: this.uniforms.uGlow,
      }
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, own)
        s.vertexShader = s.vertexShader
          .replace('#include <common>', `#include <common>\n${SOLID_VERT}`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  vSurf = surf;
  vObj = position;
  vObjN = normal;
  mat3 ebModel = mat3(modelMatrix);
#ifdef USE_INSTANCING
  ebModel = ebModel * mat3(instanceMatrix);
#endif
  vTurn = mat3(viewMatrix) * ebModel;
  vUp = normalize(ebModel * normal).y;`)
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>
varying vec4 vSurf;
varying vec3 vObj;
varying vec3 vObjN;
varying mat3 vTurn;
varying float vUp;
uniform sampler2D uTile;
uniform vec3 uGrowth;
uniform float uGrow;
uniform vec3 uGlowColor;
uniform float uGlow;`)
          .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 ebW = pow(abs(normalize(vObjN)), vec3(5.0));
  ebW /= ebW.x + ebW.y + ebW.z;
  vec3 ebP = vObj * 1.35;
  vec4 ebX = texture2D(uTile, ebP.zy);
  vec4 ebY = texture2D(uTile, ebP.xz + 0.37);
  vec4 ebZ = texture2D(uTile, ebP.xy + 0.71);
  vec4 ebT = ebX * ebW.x + ebY * ebW.y + ebZ * ebW.z;
  float ebBig = texture2D(uTile, vObj.xz * 0.13 + vObj.y * vec2(0.17, 0.11)).b;
  float ebGrain = vSurf.w;
  diffuseColor.rgb *= mix(1.0, (0.35 + 1.0 * ebT.b) * (0.62 + 0.6 * ebBig), 0.25 + 0.75 * ebGrain);
  float ebShade = min(1.0, max(vColor.r, max(vColor.g, vColor.b)) * 2.2);
  float ebMoss = uGrow * ebGrain * smoothstep(0.35, 0.95, vUp + (ebT.b - 0.6) * 0.9) * smoothstep(0.42, 0.7, ebBig + (ebT.b - 0.6) * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, uGrowth * (0.45 + 0.9 * ebT.b) * ebShade, ebMoss);`)
          .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(vSurf.x + (ebT.a - 0.8) * (0.4 + 0.5 * ebGrain) + ebMoss * 0.2, 0.05, 1.0);`)
          .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vSurf.y;`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  vec3 ebN = vec3(0.0, ebX.g - 0.5, ebX.r - 0.5) * ebW.x + vec3(ebY.r - 0.5, 0.0, ebY.g - 0.5) * ebW.y + vec3(ebZ.r - 0.5, ebZ.g - 0.5, 0.0) * ebW.z;
  normal = normalize(normal + vTurn * ebN * (0.08 + 0.8 * ebGrain));`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += uGlowColor * vSurf.z * uGlow;`)
      }
      m.customProgramCacheKey = () => 'eb-landmark-solid'
      return m
    })
  }

  clothMaps(kind: ClothKind): ClothMaps {
    return this.once(`maps-${kind}`, () => {
      const maps = clothTexture(this.theme, kind, kind === 'bunting' ? this.level.cloth / 4 : this.level.cloth)
      this.own(maps.map)
      this.own(maps.relief)
      return maps
    })
  }

  private readonly moveCloth = (s: THREE.WebGLProgramParametersWithUniforms, side: boolean, normals: boolean): void => {
    s.uniforms.uTime = this.uniforms.uTime
    s.uniforms.uWind = this.uniforms.uWind
    s.uniforms.uSide = { value: side ? 1 : 0 }
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${CLOTH_GLSL}`)
    if (normals) {
      s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `
  vec2 ebHere = ebCloth(aCloth.x, aCloth.y);
  float ebDu = (ebCloth(aCloth.x + 0.02, aCloth.y).x - ebHere.x) / (0.02 * aCloth.z);
  float ebDd = (ebCloth(aCloth.x, aCloth.y + 0.02).x - ebHere.x) / (0.02 * aCloth.w);
  vec3 objectNormal = normalize(vec3(-ebDu, ebDd, 1.0));`)
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.z += ebHere.x;\n  transformed.y += ebHere.y;')
    } else {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vec2 ebHere = ebCloth(aCloth.x, aCloth.y);\n  transformed.z += ebHere.x;\n  transformed.y += ebHere.y;')
    }
  }

  /** Cloth in the wind: moved, and lit as it is moved, on the graphics card. */
  cloth(kind: ClothKind): THREE.MeshStandardMaterial {
    return this.shared(`cloth-${kind}`, () => {
      const { map, relief } = this.clothMaps(kind)
      const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 1, metalness: 0 })
      m.onBeforeCompile = (s) => {
        this.moveCloth(s, kind === 'pennant', true)
        s.uniforms.uRelief = { value: relief }
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uRelief;')
          .replace('#include <roughnessmap_fragment>', 'vec4 ebR = texture2D(uRelief, vMapUv);\n  float roughnessFactor = ebR.b;')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ebR.a * 0.25;')
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  vec3 ebAcross = normalize(dFdx(vViewPosition) * dFdy(vMapUv.y) - dFdy(vViewPosition) * dFdx(vMapUv.y) + vec3(1e-6));
  vec3 ebDown = cross(normal, ebAcross);
  normal = normalize(normal + (ebAcross * (ebR.r - 0.5) + ebDown * (ebR.g - 0.5)) * 0.9);`)
          // Sun through thin cloth.
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.05;')
      }
      m.customProgramCacheKey = () => 'eb-landmark-cloth'
      return m
    })
  }

  /** So the cloth's shadow moves with it. */
  clothDepth(kind: ClothKind): THREE.MeshDepthMaterial {
    const side = kind === 'pennant'
    return this.shared(`cloth-depth-${side}`, () => {
      const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
      m.onBeforeCompile = (s) => this.moveCloth(s, side, false)
      m.customProgramCacheKey = () => 'eb-landmark-cloth-depth'
      return m
    })
  }

  /**
   * Water. 'pool' lies flat: two drifts of ripples, and rings running out from where water falls in. 'fall' runs down
   * its v, torn into streaks. The uv is in metres.
   */
  water(kind: 'pool' | 'fall'): THREE.MeshStandardMaterial {
    return this.shared(`water-${kind}`, () => {
      const pool = kind === 'pool'
      const m = new THREE.MeshStandardMaterial({
        color: pool ? 0x2f7f98 : 0xd9f3fa, roughness: pool ? 0.07 : 0.16, metalness: 0,
        transparent: true, opacity: pool ? 0.84 : 0.9, depthWrite: false, side: pool ? THREE.FrontSide : THREE.DoubleSide,
        emissive: pool ? 0x0a3542 : 0x5f8d99, emissiveIntensity: pool ? 0.5 : 0.35,
      })
      m.onBeforeCompile = (s) => {
        s.uniforms.uTime = this.uniforms.uTime
        s.uniforms.uFlow = { value: this.flow }
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec3 aFlow;\nvarying vec3 vFlow;\nvarying mat3 vTurn;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  vFlow = aFlow;
  mat3 ebModel = mat3(modelMatrix);
#ifdef USE_INSTANCING
  ebModel = ebModel * mat3(instanceMatrix);
#endif
  vTurn = mat3(viewMatrix) * ebModel;`)
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vFlow;\nvarying mat3 vTurn;\nuniform float uTime;\nuniform sampler2D uFlow;')
          .replace('#include <color_fragment>', pool
            ? `#include <color_fragment>
  vec4 ebA = texture2D(uFlow, vFlow.xy * 0.42 + uTime * vec2(5.0, 3.0) / ${LOOP}.0);
  vec4 ebB = texture2D(uFlow, vFlow.yx * 0.71 - uTime * vec2(4.0, 7.0) / ${LOOP}.0);
  float ebRing = length(vFlow.xy) - vFlow.z;
  float ebFoam = smoothstep(0.52, 0.0, abs(ebRing)) * smoothstep(0.42, 0.72, ebA.b * 0.6 + ebB.b * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb * (0.7 + 0.6 * ebA.b), vec3(0.86, 0.95, 0.97), ebFoam * 0.75);
  diffuseColor.a = mix(diffuseColor.a, 0.97, ebFoam);`
            : `#include <color_fragment>
  vec2 ebUv = vec2(vFlow.x * 0.55, -vFlow.y * 0.16) ;
  float ebS = texture2D(uFlow, ebUv + vec2(0.0, uTime * 108.0 / ${LOOP}.0)).a;
  float ebQ = texture2D(uFlow, ebUv * vec2(1.7, 2.3) + vec2(0.31, uTime * 168.0 / ${LOOP}.0)).b;
  float ebK = ebS * 0.65 + ebQ * 0.6;
  diffuseColor.a *= smoothstep(0.3 + 0.18 * vFlow.z, 0.85, ebK) * smoothstep(1.0, 0.9, vFlow.z);
  diffuseColor.rgb *= 0.72 + 0.45 * ebK;`)
          .replace('#include <normal_fragment_maps>', pool
            ? `#include <normal_fragment_maps>
  vec2 ebD = (ebA.rg + ebB.gr - 1.0) * 0.55;
  ebD += normalize(vFlow.xy + 1e-4) * sin(ebRing * 21.0 - uTime * ${turns(110).toFixed(5)}) * 0.16 * exp(-abs(ebRing) * 1.7);
  normal = normalize(normal + vTurn * vec3(ebD.x, 0.0, ebD.y));`
            : `#include <normal_fragment_maps>
  normal = normalize(normal + vec3((ebS - 0.5) * 0.7, (ebQ - 0.5) * 0.5, 0.0));`)
      }
      m.customProgramCacheKey = () => `eb-landmark-water-${kind}`
      return m
    })
  }

  /** Tone and colour space come before the cover is multiplied in, or thin edges turn pale. */
  private effect(key: string, vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
    return this.shared(key, () => new THREE.ShaderMaterial({
      uniforms: { uTime: this.uniforms.uTime, uFlow: { value: this.flow }, ...uniforms },
      vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // Covers a little of what is behind and glows over it, so it reads by day too.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }))
  }

  /** Tongues of flame: upright cards turned to the viewer. `aSeed`: phase, width, height, lean. */
  get fire(): THREE.ShaderMaterial {
    return this.effect('fire', /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
void main() {
  vUv = uv;
  vSeed = aSeed.x;
  mat4 m = modelMatrix * instanceMatrix;
  vec3 at = m[3].xyz;
  float s = length(m[1].xyz);
  vec3 to = cameraPosition - at;
  vec2 side = normalize(vec2(to.z, -to.x) + 1e-5);
  float sway = (sin(uTime * ${turns(38).toFixed(5)} + aSeed.x * 6.28) * 0.14 + aSeed.w) * uv.y * uv.y * aSeed.z * s;
  float across = (uv.x - 0.5) * aSeed.y * s;
  vec3 p = at + vec3(side.x * (across + sway), uv.y * aSeed.z * s, side.y * (across + sway));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`, /* glsl */ `
uniform float uTime;
uniform sampler2D uFlow;
varying vec2 vUv;
varying float vSeed;
void main() {
  float y = vUv.y;
  float a = texture2D(uFlow, vec2(vUv.x * 0.55 + vSeed, y * 0.5 - uTime * 96.0 / ${LOOP}.0)).b;
  float b = texture2D(uFlow, vec2(vUv.x * 1.1 - vSeed * 2.0, y * 0.9 - uTime * 156.0 / ${LOOP}.0)).b;
  float x = abs(vUv.x - 0.5 + (a - 0.5) * 0.42 * y) * 2.0;
  float width = pow(1.0 - y, 0.62) * smoothstep(-0.12, 0.2, y);
  float body = width - x + (a * 0.65 + b * 0.55 - 0.62) * (0.35 + y * 1.1);
  float heat = smoothstep(0.0, 0.75, body) * (1.0 - y * 0.35);
  float cover = smoothstep(0.02, 0.2, body) * smoothstep(1.0, 0.82, y);
  vec3 c = mix(vec3(0.55, 0.03, 0.005), vec3(1.5, 0.32, 0.03), smoothstep(0.05, 0.35, heat));
  c = mix(c, vec3(2.2, 1.05, 0.28), smoothstep(0.35, 0.7, heat));
  c = mix(c, vec3(2.4, 2.0, 1.2), smoothstep(0.75, 1.0, heat) * (1.0 - y));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * cover * 0.85, cover * 0.75);
}`, {})
  }

  /** Ribbons of wind: strips lit in runs that travel along them. uv.x goes round, uv.y across. */
  get wind(): THREE.ShaderMaterial {
    return this.effect('wind', /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`, /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
varying vec2 vUv;
uniform sampler2D uFlow;
void main() {
  float run = fract(vUv.x * 2.0 - uTime * 54.0 / ${LOOP}.0);
  float torn = texture2D(uFlow, vec2(vUv.x * 5.0 - uTime * 60.0 / ${LOOP}.0, vUv.y * 0.4)).b;
  float ends = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
  float a = smoothstep(0.0, 0.7, run) * smoothstep(1.0, 0.93, run) * pow(1.0 - abs(vUv.y - 0.5) * 2.0, 1.5) * smoothstep(0.25, 0.6, torn) * ends;
  gl_FragColor = vec4(uColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a * 0.5, a * 0.2);
}`, { uColor: { value: new THREE.Color(this.theme.palette.glow) } })
  }

  /** Sparks, spray and dust. `aFrom`: start and size; `aGo`: way and lives a loop; `aLook`: phase, curl, weight. */
  get motes(): THREE.ShaderMaterial {
    return this.effect('motes', /* glsl */ `
attribute vec4 aFrom;
attribute vec4 aGo;
attribute vec3 aLook;
uniform float uTime;
varying vec2 vUv;
varying float vLife;
void main() {
  vUv = uv;
  float life = fract(uTime * aGo.w / ${LOOP}.0 + aLook.x);
  vLife = life;
  vec3 p = aFrom.xyz + aGo.xyz * life + vec3(0.0, -aLook.z * life * life, 0.0);
  float a = aLook.x * 40.0 + life * 7.0;
  p += vec3(cos(a), 0.0, sin(a)) * aLook.y * life;
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  v.xy += (uv - 0.5) * aFrom.w * (1.0 - life * 0.5) * length(modelMatrix[1].xyz);
  gl_Position = projectionMatrix * v;
}`, /* glsl */ `
uniform vec3 uColor;
uniform float uCover;
varying vec2 vUv;
varying float vLife;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.15, d) * smoothstep(0.0, 0.08, vLife) * smoothstep(1.0, 0.55, vLife);
  gl_FragColor = vec4(uColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * uCover);
}`, {
      uColor: { value: new THREE.Color(this.theme.faction === 'tide' ? 0xdff6fb : this.theme.palette.glow).multiplyScalar(this.theme.faction === 'flame' ? 1.5 : 0.8) },
      uCover: { value: this.theme.faction === 'flame' ? 0.6 : 0.5 },
    })
  }
}

/** What every builder gives back. */
export interface Landmark {
  readonly object: THREE.Group
  /** Cloth, water, fire, floating stone: `dt` in seconds. */
  update(dt: number): void
  /** Takes it out of the scene and frees all it owns. */
  dispose(): void
}

/** A theme, or a kit another builder already works with. */
export type ThemeInput = FactionId | ThemeConfig | Kit

export function openKit(input: ThemeInput): { kit: Kit; shared: boolean } {
  return input instanceof Kit ? { kit: input, shared: true } : { kit: new Kit(resolveTheme(input)), shared: false }
}

/** The common tail of a builder: whoever shares a kit leaves its clock and its freeing to the kit's owner. */
export function landmark(object: THREE.Group, kit: Kit, shared: boolean, move?: (time: number) => void): Landmark {
  const instanced: THREE.InstancedMesh[] = []
  object.traverse((o) => { if (o instanceof THREE.InstancedMesh) instanced.push(o) })
  return {
    object,
    update(dt) {
      if (!shared) kit.update(dt)
      move?.(kit.time)
    },
    dispose() {
      object.removeFromParent()
      for (const m of instanced) m.dispose()
      if (!shared) kit.dispose()
    },
  }
}

/** One mesh for all the copies of a thing. */
export function copies(g: THREE.BufferGeometry, m: THREE.Material, at: readonly Placement[], slack = 0): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(g, m, at.length)
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  at.forEach((p, i) => {
    const s = p.scale ?? 1
    mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y ?? 0, p.z), q.setFromAxisAngle(up, p.yaw ?? 0), new THREE.Vector3(s, s, s)))
  })
  mesh.computeBoundingSphere()
  if (mesh.boundingSphere) mesh.boundingSphere.radius += slack
  return mesh
}

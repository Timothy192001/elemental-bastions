// The fortress's materials. Stone, roof tiles and timber share one shader program (painted pictures, and snow, moss or ash
// lying where it would); cloth moves in the wind; a beacon's light is a camera-facing flame, spring, geode or whirl.
import {
  AddEquation, CanvasTexture, Color, CustomBlending, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial,
  NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, RepeatWrapping, SRGBColorSpace, ShaderMaterial, Vector4, type Texture,
} from 'three'
import type { FactionId } from '../../core/index.ts'
import { ROOF_SURFACE, WOOD_SURFACE, paintSurface, type SurfaceSpec } from './surfacePainter.ts'
import { clothOf, crestOf, glowOf, masonryOf, threadOf, type CutId, type WallStyle } from './wallStylePresets.ts'
import type { MaterialKind } from './mason.ts'

// ---- painted pictures, shared by every fortress on the page ---------------------------------------------------------

interface Painted { color: DataTexture; normal: DataTexture; users: number }
const shelf = new Map<string, Painted>()

/** A surface's pictures, painted the first time they are asked for. Give them back with `giveBack`. */
function borrow(spec: SurfaceSpec, size: number): Painted {
  const key = `${spec.id}-${size}`
  let p = shelf.get(key)
  if (!p) {
    const px = paintSurface(spec, size)
    const make = (data: Uint8Array<ArrayBuffer>, srgb: boolean): DataTexture => {
      const t = new DataTexture(data, size, size, RGBAFormat)
      t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
      t.wrapS = t.wrapT = RepeatWrapping
      t.magFilter = LinearFilter
      t.minFilter = LinearMipmapLinearFilter
      t.generateMipmaps = true
      t.anisotropy = 8
      t.needsUpdate = true
      return t
    }
    p = { color: make(px.color, true), normal: make(px.normal, false), users: 0 }
    shelf.set(key, p)
  }
  p.users++
  return p
}

function giveBack(spec: SurfaceSpec, size: number): void {
  const key = `${spec.id}-${size}`
  const p = shelf.get(key)
  if (!p || --p.users > 0) return
  p.color.dispose()
  p.normal.dispose()
  shelf.delete(key)
}

// ---- solids ---------------------------------------------------------------------------------------------------------

const NOISE = /* glsl */ `
float wcHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wcSoft(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wcHash(i), wcHash(i + vec3(1,0,0)), f.x), mix(wcHash(i + vec3(0,1,0)), wcHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(wcHash(i + vec3(0,0,1)), wcHash(i + vec3(1,0,1)), f.x), mix(wcHash(i + vec3(0,1,1)), wcHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`

interface Settle { color: Color; amount: Vector4 }

function solid(settle: Settle): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })
  mat.onBeforeCompile = (s) => {
    s.uniforms.uSettle = { value: settle.color }
    s.uniforms.uAmount = { value: settle.amount }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFort;\nvarying float vUp;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 wcAt = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wcAt = instanceMatrix * wcAt;
  #endif
  vFort = wcAt.xyz; vUp = normal.y;`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uSettle; uniform vec4 uAmount;\nvarying vec3 vFort; varying float vUp;${NOISE}`)
      // the picture's alpha is its roughness; broad stains hide its repeat
      .replace('#include <map_fragment>', `#include <map_fragment>
  float wcRough = sampledDiffuseColor.a;
  diffuseColor.a = opacity;
  diffuseColor.rgb *= 0.74 + 0.36 * wcSoft(vFort * 0.21) + 0.16 * wcSoft(vFort * vec3(1.3, 0.16, 1.3));`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float wcPatch = wcSoft(vFort * 0.8) * 0.6 + wcSoft(vFort * 3.7) * 0.4;
  float wcLies = smoothstep(0.35, 0.85, vUp) * uAmount.x + (1.0 - smoothstep(0.0, uAmount.z, vFort.y)) * uAmount.y;
  float wcOn = smoothstep(1.02 - wcLies, 1.24 - wcLies, wcPatch + 0.16 * sampledDiffuseColor.g) * step(0.001, wcLies);
  diffuseColor.rgb = mix(diffuseColor.rgb, uSettle * (0.78 + 0.4 * wcPatch), wcOn);
  wcRough = mix(wcRough, 0.94, wcOn);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * wcRough;')
  }
  mat.customProgramCacheKey = () => 'ebwc-solid'
  return mat
}

// ---- cloth ----------------------------------------------------------------------------------------------------------

/** How far down each cut's hem reaches at a place across the cloth (0-1), as a share of its length. */
const hem = (cut: CutId, x: number): number => {
  const mid = 1 - Math.abs(x * 2 - 1)
  return cut === 'straight' ? 1 : cut === 'swallow' ? 1 - 0.17 * mid : 0.82 + 0.18 * mid
}
const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

function crestInto(g: CanvasRenderingContext2D, style: WallStyle, cx: number, cy: number, size: number): void {
  const p = new Path2D(crestOf(style).path)
  g.save()
  g.translate(cx - size / 2, cy - size / 2)
  g.scale(size / 100, size / 100)
  // a dark edge keeps a pale crest readable on a pale cloth
  g.lineJoin = 'round'
  g.lineWidth = 5
  g.strokeStyle = 'rgba(20, 16, 14, .55)'
  g.stroke(p)
  g.fillStyle = css(threadOf(style).color)
  g.fill(p, 'evenodd')
  g.restore()
}

/** The banner's picture: dyed weave, a woven border along the cut, a bar and the crest. Clear below the hem. */
export function drawBanner(canvas: HTMLCanvasElement, style: WallStyle, width: number): void {
  const w = (canvas.width = width), h = (canvas.height = width * 2)
  const g = canvas.getContext('2d') as CanvasRenderingContext2D
  const outline = (inset: number): Path2D => {
    const p = new Path2D()
    p.moveTo(inset, inset)
    p.lineTo(w - inset, inset)
    for (let i = 16; i >= 0; i--) p.lineTo(inset + ((w - inset * 2) * i) / 16, hem(style.cut, i / 16) * h - inset * 1.15)
    p.closePath()
    return p
  }
  const u = w / 100
  g.clip(outline(0))
  g.fillStyle = css(clothOf(style).color)
  g.fillRect(0, 0, w, h)
  const fade = g.createLinearGradient(0, 0, 0, h)
  fade.addColorStop(0, 'rgba(255,255,255,.1)')
  fade.addColorStop(1, 'rgba(0,0,0,.2)')
  g.fillStyle = fade
  g.fillRect(0, 0, w, h)
  g.strokeStyle = 'rgba(0,0,0,.09)'
  g.lineWidth = Math.max(1, u * 0.5)
  for (let y = 0; y < h; y += u * 1.8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
  g.strokeStyle = css(threadOf(style).color)
  g.lineJoin = 'miter'
  g.lineWidth = 5 * u
  g.stroke(outline(6 * u))
  g.lineWidth = 1.4 * u
  g.stroke(outline(12.5 * u))
  g.fillStyle = css(threadOf(style).color)
  g.fillRect(20 * u, 134 * u, 60 * u, 3 * u)
  g.fillRect(28 * u, 141 * u, 44 * u, 2 * u)
  crestInto(g, style, w / 2, h * 0.4, w * 0.62)
}

const VERT_WIND = /* glsl */ `
  float wcFree = 1.0 - uv.y;
  float wcPhase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.4;
  float wcA = uv.y * 5.5 + uTime * 2.1 + wcPhase, wcB = uv.x * 4.0 + uTime * 1.3 + wcPhase;
  transformed.z += wcFree * (0.07 * sin(wcA) + 0.05 * sin(wcB) + 0.07);`

// ---- the light in a beacon ------------------------------------------------------------------------------------------

const LIGHT_KIND: Readonly<Record<FactionId, number>> = { flame: 0, tide: 1, stone: 2, gale: 3 }

const LIGHT_VERT = /* glsl */ `
varying vec2 vAt; varying float vSeed;
void main() {
  vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float size = length(instanceMatrix[0].xyz);
  vec3 to = cameraPosition - centre; to.y = 0.0;
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), to + vec3(1e-4, 0.0, 0.0)));
  vec3 p = centre + side * position.x * size + vec3(0.0, position.y * size, 0.0) + normalize(cameraPosition - centre) * 0.25 * size;
  vAt = position.xy; vSeed = fract(instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.61);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const LIGHT_FRAG = /* glsl */ `
uniform float uTime; uniform float uKind; uniform vec3 uColor; uniform vec3 uCore;
varying vec2 vAt; varying float vSeed;
${NOISE}
float wcFlow(vec2 p, float t) { return wcSoft(vec3(p, t)) * 0.6 + wcSoft(vec3(p * 2.3, t * 1.7)) * 0.4; }
void main() {
  // x -0.8 to 0.8, y -0.55 to 1.5; the light's foot is at 0
  float t = uTime + vSeed * 20.0;
  vec2 p = vAt; float body = 0.0; float hot = 0.0;
  float halo = exp(-dot(p - vec2(0.0, 0.25), p - vec2(0.0, 0.25)) * 6.0) * 0.3;
  if (uKind < 0.5) {
    float n = wcFlow(vec2(p.x * 3.2, p.y * 2.2 - t * 1.9), t * 0.5);
    float h = clamp((p.y + 0.12) / 1.35, 0.0, 1.0);
    float x = p.x + (n - 0.5) * 0.55 * h + sin(t * 3.1 + p.y * 4.0) * 0.05 * h;
    float w = 0.4 * pow(1.0 - h, 0.75) * smoothstep(-0.16, 0.12, p.y);
    body = smoothstep(w, w * 0.35, abs(x) + (n - 0.45) * 0.34 * (0.3 + h)) * step(0.001, w);
    hot = body * smoothstep(0.75, 0.0, h + abs(x) * 1.6);
  } else if (uKind < 1.5) {
    // a ball of water that holds itself up, and drops that climb from it
    float r = length(p - vec2(0.0, 0.32)); float a = atan(p.y - 0.32, p.x);
    float edge = 0.32 + 0.03 * sin(a * 3.0 + t * 2.0) + 0.02 * sin(a * 5.0 - t * 2.7);
    float n = wcFlow(vec2(p.x * 5.0 + sin(p.y * 6.0 + t) * 0.4, p.y * 5.0 - t * 0.8), t * 0.3);
    body = smoothstep(edge, edge - 0.04, r) * (0.45 + 0.5 * smoothstep(0.42, 0.7, n) + 0.6 * smoothstep(edge - 0.13, edge, r));
    hot = smoothstep(0.1, 0.0, length(p - vec2(-0.1, 0.45))) + smoothstep(edge - 0.06, edge - 0.02, r) * smoothstep(edge + 0.01, edge - 0.02, r) * 0.6;
    for (int i = 0; i < 4; i++) {
      float k = fract(t * 0.35 + float(i) * 0.25);
      float d = length(p - vec2(sin(float(i) * 2.4 + t * 0.6) * 0.24, 0.5 + k * 0.85));
      float dr = smoothstep(0.055, 0.03, d) * sin(k * 3.14159);
      body = max(body, dr); hot = max(hot, dr * 0.6);
    }
  } else if (uKind < 2.5) {
    // light standing up out of a geode, with chips turning in it
    float h = clamp((p.y + 0.05) / 1.4, 0.0, 1.0);
    float ray = pow(0.5 + 0.5 * sin(p.x / (0.16 + h * 0.4) * 5.0 + sin(t * 0.4) * 1.5), 3.0);
    body = smoothstep(0.42 + h * 0.2, 0.0, abs(p.x)) * (1.0 - h) * (1.0 - h) * smoothstep(-0.1, 0.05, p.y) * (0.35 + 0.55 * ray);
    hot = exp(-dot(p, p) * 26.0);
    for (int i = 0; i < 6; i++) {
      float f = float(i); float a = t * (0.5 + f * 0.07) + f * 1.05;
      vec2 q = p - vec2(sin(a) * 0.42, 0.3 + f * 0.13 + 0.05 * sin(t + f));
      float c = smoothstep(0.05, 0.035, abs(q.x) + abs(q.y) * 0.7) * (0.6 + 0.4 * cos(a));
      body = max(body, c); hot = max(hot, c * 0.5);
    }
  } else {
    // bands of bright air winding upward
    float h = clamp((p.y + 0.1) / 1.45, 0.0, 1.0);
    float w = 0.16 + 0.34 * h;
    for (int i = 0; i < 3; i++) {
      float a = t * 2.6 + float(i) * 2.0944 - h * 8.5;
      float x = sin(a) * w; float front = 0.5 + 0.5 * cos(a);
      float band = smoothstep(0.075 + 0.03 * front, 0.01, abs(p.x - x)) * (0.3 + 0.7 * front);
      body = max(body, band * smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.55, h));
    }
    hot = body * 0.55 + exp(-dot(p - vec2(0.0, 0.1), p - vec2(0.0, 0.1)) * 30.0);
  }
  // nothing may show where the picture ends
  float edge = smoothstep(0.8, 0.55, abs(p.x)) * smoothstep(-0.55, -0.3, p.y) * smoothstep(1.5, 1.2, p.y);
  body *= edge; hot *= edge; halo *= edge;
  float flick = 0.92 + 0.08 * sin(t * 9.0) * sin(t * 5.3);
  vec3 lit = (uColor * (body * 1.25 + halo) + uCore * hot * 0.9) * flick;
  float cover = clamp(body * 0.55 + hot * 0.4, 0.0, 0.85);
  if (max(lit.r, max(lit.g, lit.b)) < 0.004) discard;
  gl_FragColor = vec4(lit, cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// ---- all of them ----------------------------------------------------------------------------------------------------

export type FortMaterial = MaterialKind | 'cloth' | 'crest' | 'light'

export interface FortMaterials {
  readonly all: Readonly<Record<FortMaterial, MeshStandardMaterial | ShaderMaterial>>
  readonly time: { value: number }
  /** Repaints whatever the new look changes. */
  wear(style: WallStyle): void
  dispose(): void
}

const SCANT = (): Settle => ({ color: new Color(0xffffff), amount: new Vector4(0, 0, 1, 0) })

/** `size` is how many pixels across each painted picture is. */
export function createFortMaterials(style: WallStyle, size: number): FortMaterials {
  const time = { value: 0 }
  const settle = { stone: SCANT(), roof: SCANT(), wood: SCANT() }
  const stone = solid(settle.stone), roof = solid(settle.roof), wood = solid(settle.wood)
  const metal = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.72 })
  const gem = new MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0, flatShading: true })
  // lit from within, in each piece's own colour
  gem.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor * 0.3;')
  }
  gem.customProgramCacheKey = () => 'ebwc-gem'

  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
  const badge = typeof document === 'undefined' ? null : document.createElement('canvas')
  const picture = (c: HTMLCanvasElement | null): Texture | null => {
    if (!c) return null
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
  }
  let clothMap: Texture | null = null, crestMap: Texture | null = null
  const cloth = new MeshStandardMaterial({ roughness: 0.92, side: DoubleSide, alphaTest: 0.5 })
  cloth.onBeforeCompile = (s) => {
    s.uniforms.uTime = time
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  objectNormal = normalize(objectNormal + vec3(-0.2 * cos(uv.x * 4.0 + uTime * 1.3), 0.28 * cos(uv.y * 5.5 + uTime * 2.1), 0.0) * (1.0 - uv.y));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${VERT_WIND}`)
  }
  cloth.customProgramCacheKey = () => 'ebwc-cloth'
  const crest = new MeshStandardMaterial({ roughness: 0.4, metalness: 0.6, alphaTest: 0.5 })
  const light = new ShaderMaterial({
    vertexShader: LIGHT_VERT, fragmentShader: LIGHT_FRAG, transparent: true, depthWrite: false, side: DoubleSide,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: { uTime: time, uKind: { value: LIGHT_KIND[style.faction] }, uColor: { value: new Color() }, uCore: { value: new Color() } },
  })

  const lay = (mat: MeshStandardMaterial, spec: SurfaceSpec): void => {
    const p = borrow(spec, size)
    mat.map = p.color
    mat.normalMap = p.normal
  }
  lay(roof, ROOF_SURFACE)
  lay(wood, WOOD_SURFACE)
  let worn: WallStyle | null = null
  let laid: SurfaceSpec | null = null

  function wear(next: WallStyle): void {
    const m = masonryOf(next)
    if (laid !== m) {
      lay(stone, m)
      if (laid) giveBack(laid, size)
      laid = m
      settle.stone.color.set(m.settle.color)
      settle.stone.amount.set(m.settle.top, m.settle.foot, 2.6, 0)
      // the same weather lies on the roofs, thinner
      settle.roof.color.set(m.settle.color)
      settle.roof.amount.set(m.settle.top * 0.42, 0, 1, 0)
    }
    const changed = (...fields: (keyof WallStyle)[]): boolean => !worn || fields.some((f) => next[f] !== worn?.[f])
    if (changed('cloth', 'thread', 'crest', 'cut') && canvas && badge) {
      const width = size >= 512 ? 384 : 192
      drawBanner(canvas, next, width)
      const s = (badge.width = badge.height = width / 2)
      crestInto(badge.getContext('2d') as CanvasRenderingContext2D, next, s / 2, s / 2, s * 0.94)
      // the canvas may have been cut to a new size: a texture cannot change its own
      clothMap?.dispose()
      crestMap?.dispose()
      cloth.map = clothMap = picture(canvas)
      crest.map = crestMap = picture(badge)
    }
    const glow = glowOf(next)
    ;(light.uniforms.uColor.value as Color).set(glow.color)
    ;(light.uniforms.uCore.value as Color).set(glow.core)
    worn = next
  }
  wear(style)

  const all = { stone, roof, wood, metal, gem, cloth, crest, light }
  return {
    all,
    time,
    wear,
    dispose() {
      for (const mat of Object.values(all)) mat.dispose()
      clothMap?.dispose()
      crestMap?.dispose()
      giveBack(ROOF_SURFACE, size)
      giveBack(WOOD_SURFACE, size)
      if (laid) giveBack(laid, size)
      laid = null
    },
  }
}

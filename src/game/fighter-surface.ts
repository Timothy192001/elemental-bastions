// What a fighter's skin, cloth, leather, metal and lacquer are like from close by and under light: character-forge's own
// realistic look (its runtime/src/realism.ts), as one more layer in the game's chain of shader layers (captain.ts). The
// files, meshes and pictures stay as they are; colours always come from them. A material is known by its name, and one
// whose name says nothing is left alone.
//
// Everything is worked out in the body's bind pose from three sides, so a thread is as wide on a sleeve as on a hem, has
// no seams, and moves with the cloth. The grain is only read near the camera (`NEAR`); what is left further off is the
// slow change of colour and shine over the surface, one picture read. Uniforms only: a tier never compiles anything.
import * as THREE from 'three'
import { FIGHTER_LIGHT_FRAG, FIGHTER_LIGHT_HEAD, fighterLightUniforms } from './fighter-light.ts'
import { FLOW_NORMAL, FLOW_VERTEX_HEAD } from './cloth-flow.ts'

export type Surface = 'skin' | 'eyes' | 'hair' | 'cloth' | 'leather' | 'trim' | 'metal' | 'lacquer'

/** Which kind of surface a material is, by the names character-forge, the samurai captains and gear.ts give theirs. */
export function surfaceOf(name: string): Surface | null {
  const n = name.toLowerCase()
  if (/nail|emblem/.test(n)) return null
  if (/hair|brow|lash/.test(n)) return 'hair'
  if (/eye/.test(n)) return 'eyes'
  if (/skin/.test(n)) return 'skin'
  if (/lacquer|gear_plate/.test(n)) return 'lacquer'
  if (/leather|sole/.test(n)) return 'leather'
  if (/trim/.test(n)) return 'trim'
  if (/metal|gold|armour|guard/.test(n)) return 'metal'
  if (/cloth|fabric|coat|under|wrap/.test(n)) return 'cloth'
  return null
}

export interface Grain {
  picture: 'pores' | 'weave' | 'hammered'
  /** metres of surface under one tile of the grain */
  tile: number
  /** how steep it is (1 = as the picture has it) */
  relief: number
  /** how much the roughness goes up and down with the grain, and over larger patches */
  rough: number
  patches: number
  /** darker down in the grain, and how much the colour itself wanders over larger patches (dye, wear, tarnish) */
  depth: number
  tone: number
  /** never shinier than this */
  least: number
}
export const GRAIN: Partial<Record<Surface, Grain>> = {
  skin: { picture: 'pores', tile: 0.03, relief: 0.16, rough: 0.1, patches: 0.14, depth: 0.05, tone: 0.05, least: 0.42 },
  cloth: { picture: 'weave', tile: 0.036, relief: 0.34, rough: 0.1, patches: 0.1, depth: 0.3, tone: 0.09, least: 0.74 },
  leather: { picture: 'pores', tile: 0.07, relief: 0.24, rough: 0.2, patches: 0.24, depth: 0.14, tone: 0.1, least: 0.34 },
  trim: { picture: 'weave', tile: 0.045, relief: 0.2, rough: 0.12, patches: 0.12, depth: 0.12, tone: 0.05, least: 0.3 },
  metal: { picture: 'hammered', tile: 0.15, relief: 0.2, rough: 0.24, patches: 0.26, depth: 0.07, tone: 0.1, least: 0.16 },
  lacquer: { picture: 'hammered', tile: 0.19, relief: 0.07, rough: 0.12, patches: 0.16, depth: 0.03, tone: 0.06, least: 0.1 },
}
/** the grain fades out between these distances from the camera (m) */
export const NEAR = { from: 4.5, to: 9 }

// ---- the grain's pictures: made once, always the same, tiling. R, G: slope; B: height; A: soft patches ----
const SIZE = 256

function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Smooth noise that comes round again after SIZE; nx, ny: bumps along each side. */
function noise(nx: number, ny: number, seed: number): (x: number, y: number) => number {
  const r = random(seed)
  const v = Float32Array.from({ length: nx * ny }, r)
  const ease = (t: number): number => t * t * (3 - 2 * t)
  return (x, y) => {
    const u = (x / SIZE) * nx
    const w = (y / SIZE) * ny
    const i = Math.floor(u)
    const j = Math.floor(w)
    const a = ease(u - i)
    const b = ease(w - j)
    const at = (p: number, q: number): number => v[(((q % ny) + ny) % ny) * nx + (((p % nx) + nx) % nx)]
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  }
}

/** The nearest and the next nearest of `cells` x `cells` scattered points, in cells. */
function scattered(cells: number, seed: number): (x: number, y: number) => [number, number] {
  const px = Float32Array.from({ length: cells * cells * 2 }, random(seed))
  return (x, y) => {
    const u = (x / SIZE) * cells
    const w = (y / SIZE) * cells
    const i = Math.floor(u)
    const j = Math.floor(w)
    let near = 9
    let next = 9
    for (let q = j - 1; q <= j + 1; q++)
      for (let p = i - 1; p <= i + 1; p++) {
        const k = (((q + cells) % cells) * cells + ((p + cells) % cells)) * 2
        const d = Math.hypot(p + px[k] - u, q + px[k + 1] - w)
        if (d < near) {
          next = near
          near = d
        } else if (d < next) next = d
      }
    return [near, next]
  }
}

const HEIGHT: Record<Grain['picture'], () => (x: number, y: number) => number> = {
  // a net of fine lines round small raised cells, a pore where they meet: skin, and coarser, leather
  pores: () => {
    const cell = scattered(26, 7)
    return (x, y) => {
      const [near, next] = cell(x, y)
      return Math.min(1, (next - near) * 2.2)
    }
  },
  // threads over and under each other, none quite as thick as the next, with a slub here and there
  weave: () => {
    const threads = 32
    const warp = noise(threads, 9, 31)
    const weft = noise(9, threads, 32)
    const fuzz = noise(120, 120, 33)
    return (x, y) => {
      const u = (x / SIZE) * threads
      const w = (y / SIZE) * threads
      const i = Math.floor(u)
      const j = Math.floor(w)
      const across = (t: number): number => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2 * 0.95))
      const along = (t: number): number => Math.cos((t - 0.5) * Math.PI)
      const over = (i + j) % 2 === 0
      const a = across(u - i) * (0.55 + 0.45 * (over ? along(w - j) : -along(w - j))) * (0.72 + 0.5 * warp(x, y))
      const b = across(w - j) * (0.55 + 0.45 * (over ? -along(u - i) : along(u - i))) * (0.72 + 0.5 * weft(x, y))
      return Math.max(0, Math.min(1, Math.max(a, b) * 0.82 + (fuzz(x, y) - 0.5) * 0.16))
    }
  },
  // the dents of a small hammer, ground over along one way
  hammered: () => {
    const dent = scattered(11, 5)
    const a = noise(5, 128, 41)
    const b = noise(11, 200, 42)
    return (x, y) => {
      const [near, next] = dent(x, y)
      const bowl = Math.min(1, near * near * 1.15) * (1 - 0.25 * Math.exp(-((next - near) * 7)))
      return Math.max(0, Math.min(1, bowl * 0.62 + (a(x, y) - 0.5) * 0.2 + (b(x, y) - 0.5) * 0.12 + 0.2))
    }
  },
}

/** One picture's bytes (RGBA, SIZE x SIZE). */
export function grainBytes(kind: Grain['picture']): Uint8Array<ArrayBuffer> {
  const f = HEIGHT[kind]()
  const h = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) h[y * SIZE + x] = f(x, y)
  const wide = noise(5, 5, 3)
  const fine = noise(13, 13, 4)
  const data = new Uint8Array(SIZE * SIZE * 4)
  const at = (x: number, y: number): number => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]
  const byte = (v: number): number => Math.round(255 * Math.max(0, Math.min(1, v)))
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const k = (y * SIZE + x) * 4
      data[k] = byte(0.5 + at(x + 1, y) - at(x - 1, y))
      data[k + 1] = byte(0.5 + at(x, y + 1) - at(x, y - 1))
      data[k + 2] = byte(at(x, y))
      data[k + 3] = byte(wide(x, y) * 0.65 + fine(x, y) * 0.35)
    }
  return data
}

const pictures = new Map<string, THREE.DataTexture>()
function grainPicture(kind: Grain['picture']): THREE.DataTexture {
  let t = pictures.get(kind)
  if (t) return t
  t = new THREE.DataTexture(grainBytes(kind), SIZE, SIZE)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter // (from further off it evens out instead of glittering)
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  pictures.set(kind, t)
  return t
}

// ---- the shader ----

const VERTEX_HEAD = /* glsl */ `
varying vec3 vFsAt;
varying vec3 vFsFacing;
${FLOW_VERTEX_HEAD}
`
const VERTEX_NORMAL = /* glsl */ `
vFsAt = position;
vFsFacing = objectNormal;
${FLOW_NORMAL}
`
const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vFsAt;
varying vec3 vFsFacing;
uniform sampler2D uFsGrain;
uniform vec4 uFsA; // tile, relief, rough, patches
uniform vec3 uFsB; // depth, tone, least roughness
vec2 fsBump; // how the height goes up along the screen's x and y (m a pixel)
float fsHeight, fsPatch;
void fsLook() {
	fsPatch = texture2D( uFsGrain, vFsAt.xy * 1.9 + vFsAt.z * vec2( 1.3, 0.9 ) ).a * 2.0 - 1.0;
	fsBump = vec2( 0.0 );
	fsHeight = 0.62;
	vec3 p = vFsAt / uFsA.x;
	vec3 px = dFdx( p ), py = dFdy( p );
	float near = 1.0 - smoothstep( ${NEAR.from.toFixed(1)}, ${NEAR.to.toFixed(1)}, vViewPosition.z );
	if ( near > 0.0 ) {
		vec3 w = pow( abs( normalize( vFsFacing ) ), vec3( 4.0 ) );
		w /= w.x + w.y + w.z;
		vec4 a = textureGrad( uFsGrain, p.zy, px.zy, py.zy );
		vec4 b = textureGrad( uFsGrain, p.xz, px.xz, py.xz );
		vec4 c = textureGrad( uFsGrain, p.xy, px.xy, py.xy );
		vec2 sa = a.xy * 2.0 - 1.0, sb = b.xy * 2.0 - 1.0, sc = c.xy * 2.0 - 1.0;
		vec3 slope = vec3( 0.0, sa.y, sa.x ) * w.x + vec3( sb.x, 0.0, sb.y ) * w.y + vec3( sc.xy, 0.0 ) * w.z;
		fsBump = vec2( dot( slope, px ), dot( slope, py ) ) * uFsA.x * uFsA.y * near;
		fsHeight = mix( fsHeight, a.z * w.x + b.z * w.y + c.z * w.z, near );
	}
}
`
const FRAGMENT_ROUGH = /* glsl */ `
fsLook();
roughnessFactor = clamp( roughnessFactor * ( 1.0 + uFsA.z * ( 1.0 - 2.0 * fsHeight ) + uFsA.w * fsPatch ), uFsB.z, 1.0 );
diffuseColor.rgb *= ( 1.0 - uFsB.x * ( 1.0 - fsHeight ) ) * ( 1.0 + uFsB.y * fsPatch );
`
/** (as three.js's bump map does it, but the slope is known, so nothing is read twice) */
const FRAGMENT_NORMAL = /* glsl */ `
{
	vec3 fsX = dFdx( - vViewPosition ), fsY = dFdy( - vViewPosition );
	vec3 fsU = cross( fsY, normal ), fsV = cross( normal, fsX );
	float fsDet = dot( fsX, fsU );
	vec3 fsSlope = ( fsBump.x * fsU + fsBump.y * fsV ) * ( fsDet < 0.0 ? -1.0 : 1.0 );
	// (seen edge on, and where two faces share a pixel, the slope is not to be trusted: it goes flat there)
	float fsTrue = abs( fsDet ), fsSteep = length( fsSlope );
	fsSlope *= min( 1.0, 0.6 * fsTrue / max( fsSteep, 1e-20 ) ) * smoothstep( 0.12, 0.4, abs( dot( normal, normalize( vViewPosition ) ) ) );
	if ( fsTrue > 1e-14 ) normal = normalize( fsTrue * normal - fsSlope );
}
`
// Skin: light goes in, wanders and comes out reddish a little further on. So the edge between light and shade is wide and
// warm, broad forms count for more in the soft light than pores do, and the shine has two layers (dry skin, a film of oil).
const SKIN_HEAD = /* glsl */ `
#define EB_SKIN
vec3 fsSoft;
void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	const vec3 bleed = vec3( 0.18, 0.075, 0.04 );
	float sharp = dot( geometryNormal, directLight.direction );
	vec3 bent = mix( vec3( sharp ), vec3( dot( fsSoft, directLight.direction ) ), vec3( 0.75, 0.4, 0.25 ) );
	vec3 lit = pow( saturate( ( bent + bleed ) / ( 1.0 + bleed ) ), 1.0 + bleed );
	vec3 irradiance = saturate( sharp ) * directLight.color;
	#ifdef USE_SHEEN
		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
	#endif
	irradiance *= mix( 0.25, 1.0, smoothstep( -0.7, 0.3, dot( directLight.direction, geometryViewDir ) ) ); // light from behind draws a line on skin, not a white patch
	PhysicalMaterial oil = material;
	oil.roughness = max( material.roughness * 0.62, 0.2 );
	reflectedLight.directSpecular += irradiance * mix( BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material ), BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, oil ), 0.12 );
	reflectedLight.directDiffuse += lit * directLight.color * BRDF_Lambert( material.diffuseColor );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
`
// the shade in folds of skin is red, not grey; no shine deep in the mouth or between the lids
const SKIN_SHADE = /* glsl */ `
#ifdef USE_AOMAP
	reflectedLight.indirectDiffuse *= pow( vec3( max( ambientOcclusion, 0.05 ) ), vec3( -0.22, -0.08, 0.0 ) );
	reflectedLight.directSpecular *= smoothstep( 0.15, 0.75, ambientOcclusion );
#endif
`
/** An eyeball sits in its socket: the upper lid and the lashes shade the top of it, the lower lid a little of the rest. */
const EYE_SHADE = /* glsl */ `
{
	float fsUp = ( vFsAt.y - uFsEye.x ) / uFsEye.y;
	diffuseColor.rgb *= mix( vec3( 0.34, 0.29, 0.28 ), vec3( 1.0 ), 1.0 - smoothstep( 0.1, 0.62, fsUp ) );
	diffuseColor.rgb *= mix( vec3( 0.72, 0.62, 0.6 ), vec3( 1.0 ), smoothstep( -0.75, -0.3, fsUp ) );
}
`

const after = (code: string, chunk: string, more: string): string => {
  const line = `#include <${chunk}>`
  if (!code.includes(line)) throw new Error(`three.js has no ${chunk} any more: fighter-surface.ts has to be adapted`)
  return code.replace(line, `${line}\n${more}`)
}

/** What a body's materials share: the flow of its loose cloth, and where its eyeballs are (middle height, radius; m). */
export interface BodySurface {
  flow?: { value: THREE.Vector2 }
  eye?: readonly [number, number]
}

/** The numbers a surface changes on the material itself. */
function settle(m: THREE.MeshPhysicalMaterial, kind: Surface): void {
  if (kind === 'eyes') {
    // wet and clear: a smooth cornea over a dull eyeball; the painted white is darker than a real one
    m.clearcoat = 1
    m.clearcoatRoughness = 0.03
    m.roughness = Math.max(m.roughness, 0.5)
    m.color.multiplyScalar(1.15)
  }
  // (a pale film of sky over dark hair and brows is what washes a face out)
  if (kind === 'hair') m.envMapIntensity *= 0.6
  if (kind === 'cloth') {
    // the fuzz of the threads catches light along the edges, in a paler tone of the cloth's own colour
    const pale = m.color.clone()
    pale.multiplyScalar(1 / Math.max(pale.r, pale.g, pale.b, 1e-3)).lerp(new THREE.Color(1, 1, 1), 0.25)
    m.sheen = 1
    m.sheenColor.lerp(pale.multiplyScalar(0.17), 0.7)
    m.sheenRoughness = 0.45
    // (threads scatter; it is film that mirrors)
    m.specularIntensity = Math.min(m.specularIntensity, 0.7)
    if (!/^under/.test(m.name)) m.normalScale.multiplyScalar(1.3) // (what is under armour is quilted deeply already)
  }
  if (kind === 'leather') {
    // waxed: a weak, broad second shine over the grain
    if (!m.clearcoat) {
      m.clearcoat = 0.16
      m.clearcoatRoughness = 0.42
    }
    m.normalScale.multiplyScalar(1.25)
  }
  if (kind === 'metal') {
    m.normalScale.multiplyScalar(1.15)
    m.envMapIntensity *= 1.12
  }
}

/**
 * Puts the layer on a material, once; before the marks and the rim, which chain on after it. `own`: it is one of the
 * samurai captains' materials, which have their sheen, coat and skin from captain.ts: only the grain and the light.
 */
export function addSurface(mat: THREE.MeshStandardMaterial, body: BodySurface = {}, own = false): boolean {
  const kind = surfaceOf(mat.name ?? '')
  if (!kind || !mat.isMeshStandardMaterial || mat.userData.surface) return false
  mat.userData.surface = kind
  const physical = (mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial
  if (!own && physical) settle(mat as THREE.MeshPhysicalMaterial, kind)
  // (its edges melt into the background where the picture has more than one sample a pixel; elsewhere nothing changes)
  if (kind === 'hair' && mat.alphaTest > 0) mat.alphaToCoverage = true
  const grain = GRAIN[kind]
  const skin = kind === 'skin' && physical && !own
  const eye = kind === 'eyes' && !own ? body.eye : undefined
  const uniforms: Record<string, THREE.IUniform> = { ...fighterLightUniforms(), uClothFlow: body.flow ?? STILL }
  if (grain) {
    uniforms.uFsGrain = { value: grainPicture(grain.picture) }
    uniforms.uFsA = { value: new THREE.Vector4(grain.tile, grain.relief, grain.rough, grain.patches) }
    uniforms.uFsB = { value: new THREE.Vector3(grain.depth, grain.tone, own ? 0.05 : grain.least) }
  }
  if (eye) uniforms.uFsEye = { value: new THREE.Vector2(eye[0], eye[1]) }
  const prev = mat.onBeforeCompile
  const prevKey = mat.customProgramCacheKey()
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r)
    Object.assign(sh.uniforms, uniforms)
    let v = VERTEX_HEAD + sh.vertexShader
    v = after(v, 'beginnormal_vertex', VERTEX_NORMAL)
    v = after(v, 'begin_vertex', 'transformed += flowMoved;')
    let f = after(sh.fragmentShader, 'common', FIGHTER_LIGHT_HEAD + (eye ? 'varying vec3 vFsAt;\nuniform vec2 uFsEye;\n' : ''))
    if (grain) {
      // (after three's own varyings: it reads vViewPosition)
      f = after(f, 'clipping_planes_pars_fragment', FRAGMENT_HEAD)
      f = after(f, 'roughnessmap_fragment', FRAGMENT_ROUGH)
      f = after(f, 'normal_fragment_maps', FRAGMENT_NORMAL + (skin ? 'fsSoft = nonPerturbedNormal;' : ''))
    }
    if (skin) {
      f = after(f, 'lights_physical_pars_fragment', SKIN_HEAD)
      f = after(f, 'aomap_fragment', SKIN_SHADE)
    }
    if (eye) f = after(f, 'color_fragment', EYE_SHADE)
    f = after(f, 'lights_fragment_end', FIGHTER_LIGHT_FRAG)
    sh.vertexShader = v
    sh.fragmentShader = f
  }
  mat.customProgramCacheKey = () => `${prevKey}|eb-surface-${skin ? 'skin' : grain ? 'grain' : eye ? 'eye' : 'plain'}`
  mat.needsUpdate = true
  return true
}
const STILL = { value: new THREE.Vector2(0, 0) }

/** Where a body's eyeballs are in the pose it was bound in: [middle height, radius], or undefined when it has none. */
export function eyesOf(root: THREE.Object3D): readonly [number, number] | undefined {
  let lo = Infinity
  let hi = -Infinity
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || Array.isArray(m.material) || surfaceOf(m.material.name ?? '') !== 'eyes') return
    const pos = m.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      lo = Math.min(lo, pos.getY(i))
      hi = Math.max(hi, pos.getY(i))
    }
  })
  return hi > lo ? [(lo + hi) / 2, (hi - lo) / 2] : undefined
}

/** The layer on everything a body wears (each material once). */
export function surfaceBody(root: THREE.Object3D, mats: Iterable<THREE.MeshStandardMaterial>, own = false): void {
  const flow = (root.userData.flowU ??= { value: new THREE.Vector2(0, 0) }) as { value: THREE.Vector2 }
  const eye = own ? undefined : eyesOf(root)
  for (const mat of mats) addSurface(mat, { flow, eye }, own)
}

// The drawn ground of a procedural arena: the heightfield as chunked meshes (every metre where the fight is, coarser
// further out), under one PBR material that blends up to four scanned surfaces by the height of their own stones, adds
// crisp paving, damp hollows, contact shading at the foot of what stands on it, and glowing fissures. All unlit by
// extra lights: the glow is the material's own.
import * as THREE from 'three'
import { smoothstep } from '../forge/assets/core/noise.ts'
import type { Heightfield } from '../forge/runtime/heightfield.ts'
import { SCANS, type ProceduralArena, type ProceduralHeightmap } from '../format.ts'
import type { Circle } from '../layout.ts'
import { emberAt, layerWeights, pavingDistance } from '../recipe.ts'
import { scanArray, tintTo, type Scan } from './scans.ts'

/** Half size (m) of the square that has the fine mask, and its texels a side. */
export const FINE = { size: 512, past: 9 }
const SKIRT = 1.2

/** Cells skipped per drawn cell, `d` metres outside the arena. */
export const strideAt = (d: number): number => (d < 14 ? 1 : d < 42 ? 2 : 4)

/** Vertex columns of a chunk: from `a` to `b` in steps, always ending on `b`. */
export function chunkLines(a: number, b: number, stride: number): number[] {
  const out: number[] = []
  for (let i = a; i < b; i += stride) out.push(i)
  out.push(b)
  return out
}

export function terrainGeometries(field: Heightfield, reach: number, cells = 48): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = []
  const cuts = (n: number): number[] => {
    const parts = Math.max(1, Math.round(n / cells))
    return Array.from({ length: parts + 1 }, (_, i) => Math.round((n * i) / parts))
  }
  const xs = cuts(field.columns - 1)
  const zs = cuts(field.rows - 1)
  const normal = { x: 0, y: 1, z: 0 }
  for (let cz = 0; cz + 1 < zs.length; cz++) {
    for (let cx = 0; cx + 1 < xs.length; cx++) {
      const X = (i: number): number => field.minX + i * field.cellX
      const Z = (j: number): number => field.minZ + j * field.cellZ
      const near = (lo: number, hi: number): number => (lo > 0 ? lo : hi < 0 ? -hi : 0)
      const d = Math.max(near(X(xs[cx]), X(xs[cx + 1])), near(Z(zs[cz]), Z(zs[cz + 1]))) - reach
      const stride = strideAt(d)
      const I = chunkLines(xs[cx], xs[cx + 1], stride)
      const J = chunkLines(zs[cz], zs[cz + 1], stride)
      const pos: number[] = []
      const nor: number[] = []
      const idx: number[] = []
      const vertex = (i: number, j: number, down: number): void => {
        const [x, z] = [X(i), Z(j)]
        field.normalAt(x, z, normal, true)
        pos.push(x, field.heights[j * field.columns + i] - down, z)
        nor.push(normal.x, normal.y, normal.z)
      }
      for (const j of J) for (const i of I) vertex(i, j, 0)
      const w = I.length
      for (let j = 0; j + 1 < J.length; j++) {
        for (let i = 0; i + 1 < w; i++) {
          const a = j * w + i
          idx.push(a, a + w, a + 1, a + w, a + w + 1, a + 1)
        }
      }
      // a skirt all round hides the seams between fine and coarse chunks
      const edge: [number, number][] = []
      for (let i = 0; i < w; i++) edge.push([i, 0])
      for (let j = 1; j < J.length; j++) edge.push([w - 1, j])
      for (let i = w - 2; i >= 0; i--) edge.push([i, J.length - 1])
      for (let j = J.length - 2; j > 0; j--) edge.push([0, j])
      const base = pos.length / 3
      for (const [i, j] of edge) vertex(I[i], J[j], SKIRT)
      edge.forEach(([i, j], k) => {
        const n = (k + 1) % edge.length
        const a = j * w + i
        const b = edge[n][1] * w + edge[n][0]
        idx.push(a, b, base + n, a, base + n, base + k)
      })
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
      g.setIndex(idx)
      g.computeBoundingSphere()
      g.computeBoundingBox()
      out.push(g)
    }
  }
  return out
}

export interface GroundMasks {
  /** Share of each layer over the whole ground, a texel per height sample. */
  weights: Uint8Array
  /** Over the arena: paving edge, distance to a fissure, contact shade, damp. */
  fine: Uint8Array
  half: number
}

export function bakeMasks(arena: ProceduralArena, field: Heightfield, recipe: ProceduralHeightmap | null, seed: number, reach: number, solids: readonly Circle[]): GroundMasks {
  const { columns, rows } = field
  const weights = new Uint8Array(columns * rows * 4)
  const n = { x: 0, y: 1, z: 0 }
  const w = [1, 0, 0, 0]
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = field.minX + i * field.cellX
      const z = field.minZ + j * field.cellZ
      field.normalAt(x, z, n, true)
      layerWeights(arena.ground, x, z, field.heights[j * columns + i], (Math.acos(Math.min(1, n.y)) * 180) / Math.PI, seed, w)
      for (let k = 0; k < 4; k++) weights[(j * columns + i) * 4 + k] = Math.round(w[k] * 255)
    }
  }
  const size = FINE.size
  const half = reach + FINE.past
  const fine = new Uint8Array(size * size * 4)
  const step = (half * 2) / size
  const paving = arena.paving
  const glows = !!recipe && !!arena.embers && recipe.features.some((f) => f.type === 'channel' && f.ember)
  const wet = arena.wetness ?? 0
  const level = arena.water?.level
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = -half + (i + 0.5) * step
      const z = -half + (j + 0.5) * step
      const o = (j * size + i) * 4
      fine[o] = byte(paving ? 0.5 - pavingDistance(paving, x, z, seed) / 4 : 0)
      fine[o + 1] = byte(glows ? 0.75 - emberAt(recipe, x, z).d / 8 : 0)
      fine[o + 2] = 255
      const h = field.heightAt(x, z)
      const shore = level === undefined ? 0 : 1 - smoothstep(0.02, 0.45, h - level)
      fine[o + 3] = byte(Math.max(wet, shore))
    }
  }
  // where a stone meets the ground the ground darkens, softly: only the texels near each solid are touched
  for (const c of solids) {
    const far = c.r + 1.1 + c.r * 0.25
    const i0 = Math.max(0, Math.floor((c.x - far + half) / step))
    const i1 = Math.min(size - 1, Math.ceil((c.x + far + half) / step))
    const j0 = Math.max(0, Math.floor((c.z - far + half) / step))
    const j1 = Math.min(size - 1, Math.ceil((c.z + far + half) / step))
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(-half + (i + 0.5) * step - c.x, -half + (j + 0.5) * step - c.z)
        const shade = byte(0.36 + 0.64 * smoothstep(c.r * 0.55, far, d))
        const o = (j * size + i) * 4 + 2
        if (shade < fine[o]) fine[o] = shade
      }
    }
  }
  return { weights, fine, half }
}

const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)))

function mask(data: Uint8Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, w, h, THREE.RGBAFormat)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

export interface GroundMaterial {
  material: THREE.MeshStandardMaterial
  time: { value: number }
  dispose(): void
}

/** `lean`: a phone (no side projection on cliffs' small layers, no second scale of detail). */
export function groundMaterial(arena: ProceduralArena, field: Heightfield, masks: GroundMasks, scans: readonly Scan[], lean: boolean): GroundMaterial {
  const colors = scanArray(scans, 'color')
  const surfaces = scanArray(scans, 'surface')
  const weights = mask(masks.weights, field.columns, field.rows)
  const fine = mask(masks.fine, FINE.size, FINE.size)
  const layers = arena.ground
  const four = <T>(f: (i: number) => T): T[] => [0, 1, 2, 3].map((i) => f(Math.min(i, layers.length - 1)))
  const time = { value: 0 }
  const ember = new THREE.Color(arena.embers?.color ?? '#000000')
  const hot = new THREE.Color(arena.embers?.hot ?? '#000000')
  const uniforms = {
    uCol: { value: colors },
    uSur: { value: surfaces },
    uWeights: { value: weights },
    uFine: { value: fine },
    uWorld: { value: new THREE.Vector4(field.minX, field.minZ, field.maxX - field.minX, field.maxZ - field.minZ) },
    uGrid: { value: new THREE.Vector2(field.columns, field.rows) },
    uFineHalf: { value: masks.half },
    uTile: { value: four((i) => 1 / (layers[i].tile ?? SCANS[layers[i].material].tile)) },
    uBump: { value: four((i) => SCANS[layers[i].material].normal) },
    uShine: { value: four((i) => layers[i].roughness ?? 1) },
    uKeep: { value: four((i) => layers[i].variation ?? 1) },
    uTint: { value: four((i) => new THREE.Vector3(...tintTo(scans[i].mean, layers[i].color))) },
    uMean: { value: four((i) => new THREE.Vector3(...scans[i].mean)) },
    uTime: time,
    uEmber: { value: ember },
    uHot: { value: hot },
  }
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 })
  material.name = 'arena-ground'
  material.userData.solid = true // never the see-through hole
  const defines = [`#define LAYERS ${layers.length}`, lean ? '' : '#define FULL', arena.embers ? '#define EMBERS' : '', arena.paving ? '#define PAVED' : ''].join('\n')
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArenaP;\nvarying vec3 vArenaN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvArenaP = position;\nvArenaN = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${defines}\n${PARS}`)
      .replace('#include <map_fragment>', BLEND)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = arenaRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( arenaN, 0.0 ) ).xyz );')
      .replace('#include <emissivemap_fragment>', GLOW)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= arenaAO;\nreflectedLight.indirectSpecular *= arenaAO;\nreflectedLight.directDiffuse *= mix( 1.0, arenaAO, 0.4 );')
  }
  material.customProgramCacheKey = () => `eb-arena-ground|${defines}`
  return {
    material,
    time,
    dispose() {
      material.dispose()
      for (const t of [colors, surfaces, weights, fine]) t.dispose()
    },
  }
}

const PARS = /* glsl */ `
varying vec3 vArenaP;
varying vec3 vArenaN;
uniform highp sampler2DArray uCol;
uniform highp sampler2DArray uSur;
uniform sampler2D uWeights;
uniform sampler2D uFine;
uniform vec4 uWorld;
uniform vec2 uGrid;
uniform float uFineHalf;
uniform float uTile[4];
uniform float uBump[4];
uniform float uShine[4];
uniform float uKeep[4];
uniform vec3 uTint[4];
uniform vec3 uMean[4];
uniform float uTime;
uniform vec3 uEmber;
uniform vec3 uHot;
float arHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float arNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( arHash( i ), arHash( i + vec2( 1, 0 ) ), f.x ), mix( arHash( i + vec2( 0, 1 ) ), arHash( i + vec2( 1, 1 ) ), f.x ), f.y );
}
`

// Samples each layer that shows (from above; its steep parts from the side), lets the taller stones of one layer stand
// out of the next, and leaves albedo, normal, roughness and shade for the rest of three's standard shader.
const BLEND = /* glsl */ `
// (an edge-on triangle can hand over no number at all, which bloom would spread as a black block)
vec3 arenaN = dot( vArenaN, vArenaN ) > 0.01 ? normalize( vArenaN ) : vec3( 0.0, 1.0, 0.0 );
vec2 arP = vArenaP.xz;
vec2 arUv = ( ( arP - uWorld.xy ) / uWorld.zw * ( uGrid - 1.0 ) + 0.5 ) / uGrid;
vec4 arW = texture2D( uWeights, arUv );
vec4 arF = vec4( 0.0, 0.0, 1.0, 0.0 );
float arIn = step( max( abs( arP.x ), abs( arP.y ) ), uFineHalf );
if ( arIn > 0.5 ) arF = texture2D( uFine, arP / uFineHalf * 0.5 + 0.5 );
float arPave = 0.0;
#ifdef PAVED
  arPave = smoothstep( 0.44, 0.56, arF.r );
  arW = mix( arW, vec4( equal( ivec4( 0, 1, 2, 3 ), ivec4( LAYERS - 1 ) ) ), arPave );
#endif
float arSteep = smoothstep( 0.80, 0.58, arenaN.y );
vec2 arDx = dFdx( arP ), arDy = dFdy( arP );
bool arSideX = abs( arenaN.x ) > abs( arenaN.z );
vec2 arQ = arSideX ? vec2( vArenaP.z, - vArenaP.y ) : vec2( vArenaP.x, - vArenaP.y );
vec2 arQx = arSideX ? vec2( dFdx( vArenaP.z ), - dFdx( vArenaP.y ) ) : vec2( dFdx( vArenaP.x ), - dFdx( vArenaP.y ) );
vec2 arQy = arSideX ? vec2( dFdy( vArenaP.z ), - dFdy( vArenaP.y ) ) : vec2( dFdy( vArenaP.x ), - dFdy( vArenaP.y ) );
vec4 arC[ LAYERS ];
vec4 arS[ LAYERS ];
vec3 arB[ LAYERS ];
float arA[ LAYERS ];
float arTop = 0.0;
for ( int i = 0; i < LAYERS; i ++ ) {
  arA[ i ] = 0.0;
  if ( arW[ i ] < 0.01 ) continue;
  float t = uTile[ i ];
  vec4 c = textureGrad( uCol, vec3( arP * t, float( i ) ), arDx * t, arDy * t );
  vec4 s = textureGrad( uSur, vec3( arP * t, float( i ) ), arDx * t, arDy * t );
  vec2 b = ( s.xy * 2.0 - 1.0 ) * uBump[ i ];
  vec3 bump = vec3( b.x, 0.0, - b.y );
  #ifdef FULL
    // a second, turned and larger copy breaks up the repeat
    vec2 q = mat2( 0.857, 0.515, - 0.515, 0.857 ) * arP * t * 0.31;
    vec4 c2 = textureGrad( uCol, vec3( q, float( i ) ), arDx * t * 0.31, arDy * t * 0.31 );
    c.rgb = mix( c.rgb, c2.rgb, 0.36 );
  #endif
  if ( arSteep > 0.01 ) {
    vec4 cs = textureGrad( uCol, vec3( arQ * t, float( i ) ), arQx * t, arQy * t );
    vec4 ss = textureGrad( uSur, vec3( arQ * t, float( i ) ), arQx * t, arQy * t );
    vec2 bs = ( ss.xy * 2.0 - 1.0 ) * uBump[ i ];
    c = mix( c, cs, arSteep );
    s = mix( s, ss, arSteep );
    bump = mix( bump, arSideX ? vec3( 0.0, bs.y, bs.x ) : vec3( bs.x, bs.y, 0.0 ), arSteep );
  }
  c.rgb = mix( uMean[ i ], c.rgb, uKeep[ i ] ) * uTint[ i ];
  arC[ i ] = c;
  arS[ i ] = s;
  arB[ i ] = bump;
  arA[ i ] = arW[ i ] * ( 0.35 + c.a ) + arW[ i ] * 0.5;
  arTop = max( arTop, arA[ i ] );
}
vec3 arAlbedo = vec3( 0.0 );
vec3 arBump = vec3( 0.0 );
float arenaRough = 0.0;
float arHeight = 0.0;
float arCav = 0.0;
float arSum = 0.0;
for ( int i = 0; i < LAYERS; i ++ ) {
  float k = max( 0.0, arA[ i ] - arTop + 0.16 );
  if ( arA[ i ] <= 0.0 || k <= 0.0 ) continue;
  arAlbedo += arC[ i ].rgb * k;
  arBump += arB[ i ] * k;
  arenaRough += clamp( arS[ i ].z * uShine[ i ], 0.05, 1.0 ) * k;
  arHeight += arC[ i ].a * k;
  arCav += arS[ i ].w * k;
  arSum += k;
}
arAlbedo /= arSum; arBump /= arSum; arenaRough /= arSum; arHeight /= arSum; arCav /= arSum;
// light and dark drifts tens of metres across, or a plain of one stone reads as wallpaper
float arDrift = arNoise( arP * 0.061 ) * 0.6 + arNoise( arP * 0.19 + 7.3 ) * 0.4;
arAlbedo *= 0.78 + 0.44 * arDrift;
#ifdef PAVED
  // grit in the joint where paving meets earth
  arAlbedo *= 1.0 - 0.4 * smoothstep( 0.16, 0.0, abs( arF.r - 0.5 ) ) * ( 1.0 - arHeight );
#endif
// damp: darker, smoother; water stands in the hollows
float arDamp = arF.a * smoothstep( 0.42, 0.7, arNoise( arP * 0.23 + 3.1 ) * 0.75 + arF.a * 0.45 );
float arFilm = arDamp * smoothstep( 0.62, 0.34, arHeight + arNoise( arP * 0.9 ) * 0.22 ) * smoothstep( 0.965, 0.99, arenaN.y );
arAlbedo *= 1.0 - 0.42 * arDamp - 0.12 * arFilm;
arenaRough = mix( mix( arenaRough, arenaRough * 0.62, arDamp ), 0.05, arFilm );
arenaN = normalize( arenaN + arBump * ( 1.0 - 0.94 * arFilm ) );
float arenaAO = arF.b * mix( 1.0, arCav, 0.7 * ( 1.0 - arFilm ) );
diffuseColor.rgb *= arAlbedo;
`

const GLOW = /* glsl */ `
#ifdef EMBERS
{
  float d = ( 0.75 - arF.g ) * 8.0; // metres from the fissure's lips, negative inside
  if ( arIn > 0.5 && d < 5.5 ) {
    // a crust of cooling plates over the melt, cracked by its own movement
    vec2 p = arP * 1.55 + vec2( arNoise( arP * 0.8 + uTime * 0.03 ), arNoise( arP * 0.8 - uTime * 0.025 ) ) * 0.9;
    float crust = arNoise( p ) * 0.6 + arNoise( p * 2.7 + 4.0 ) * 0.4;
    float crack = 1.0 - smoothstep( 0.0, 0.13, abs( crust - 0.5 ) );
    float beat = 0.86 + 0.14 * sin( uTime * 0.7 + arNoise( arP * 0.25 ) * 9.0 );
    float inside = smoothstep( 0.12, - 0.42, d + ( arHeight - 0.5 ) * 0.36 );
    float heat = inside * mix( 0.2, 1.0, max( crack, smoothstep( - 0.35, - 1.0, d ) * 0.55 ) ) * beat;
    diffuseColor.rgb *= 1.0 - inside * 0.85;
    totalEmissiveRadiance += mix( uEmber, uHot, heat * heat ) * heat * 5.2;
    // its light on the rock beside it, strongest on what faces it
    float spill = exp( - max( d, 0.0 ) * 0.85 ) * ( 1.0 - inside );
    totalEmissiveRadiance += uEmber * spill * beat * ( 0.04 + arAlbedo * 3.4 );
  }
}
#endif
`

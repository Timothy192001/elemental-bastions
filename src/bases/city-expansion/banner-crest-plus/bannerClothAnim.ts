// How the banners move: one sum, written once for the processor (tests) and once for the graphics card.
//
// The wind crosses the city one way in slow gusts, so neighbours stir one after another. The clock goes round every
// `LOOP` seconds and every speed is a whole number of turns a loop: nothing jumps, however long the city stays open.
import * as THREE from 'three'
import { CLOTHS, isFlag, type ClothId } from './cloths.ts'

export const LOOP = 120
const TAU = Math.PI * 2
const speed = (turns: number): number => (turns * TAU) / LOOP

/** Which way the wind blows over the ground (x, z), as over the game's own fields. */
export const WIND_WAY = { x: 0.8, z: 0.6 } as const
/** The yaw that streams a flag (its fly along local +x) down the wind. */
export const FLAG_YAW = Math.atan2(-WIND_WAY.z, WIND_WAY.x)

export const SWAY = {
  gust: { turns: 15, span: 30, low: 0.62, swing: 0.38 },
  hang: {
    /** Folds it hangs in without any wind: how many, and how deep as a share of its length. */
    folds: 3, fold: 0.008,
    /** How far a full wind carries the free end out from the wall, as a share of its length; the ripples stay under it. */
    lean: 0.062,
    /** turns down the cloth and across it (radians), turns a loop, size */
    waves: [[5.4, 1.2, 38, 0.026], [9.5, -2.2, 71, 0.012], [2.4, 3.3, 23, 0.018]],
  },
  flag: {
    droop: 0.34, slack: 0.24,
    waves: [[6.4, 1.1, 74, 0.062], [11.5, -1.8, 131, 0.024], [3.1, 2.2, 43, 0.034]],
  },
} as const

/** The clock, one tick on; a tick is never longer than a tenth of a second, nor backwards. */
export const stepClock = (time: number, dt: number): number => (time + (dt > 0 ? Math.min(dt, 0.1) : 0)) % LOOP

export interface SwayAt {
  /** 0..1 across, or out from the pole; 0..1 down. */
  u: number
  d: number
  time: number
  /** 0 still, 1 a breeze, up to 2 a storm. */
  wind: number
  phase: number
  /** Where it hangs, along the wind (m). */
  along: number
}

/** How far a point of cloth has moved from flat (m): x across, y up, z out from the wall. */
export function swayAt(cloth: ClothId, s: SwayAt): { x: number; y: number; z: number } {
  const { width, height } = CLOTHS[cloth]
  const g = SWAY.gust
  const gust = g.low + g.swing * Math.sin(speed(g.turns) * s.time - (s.along * TAU) / g.span)
  const flag = isFlag(cloth)
  const at = flag ? s.u : s.d
  const other = flag ? s.d : s.u
  let wave = 0
  for (const [down, across, turns, size] of (flag ? SWAY.flag : SWAY.hang).waves) wave += size * Math.sin(down * at + across * other - speed(turns) * s.time + s.phase)
  if (flag) {
    const blow = Math.min(1, s.wind) * (0.75 + 0.25 * gust)
    return {
      x: -width * SWAY.flag.slack * (1 - blow) * at * at,
      y: -width * SWAY.flag.droop * (1.15 - blow) * at * at,
      z: width * Math.pow(at, 0.9) * wave * blow * (0.7 + 0.3 * s.wind),
    }
  }
  const free = Math.pow(at, 1.3)
  const lean = SWAY.hang.lean * gust * s.wind
  const out = height * (free * (lean + wave * gust * s.wind) + SWAY.hang.fold * at * (1 + Math.cos(s.u * TAU * SWAY.hang.folds + s.phase)))
  return { x: 0, y: height * 0.6 * lean * lean * free * free, z: out }
}

const n = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`)
const sum = (waves: readonly (readonly number[])[]): string =>
  waves.map(([a, b, t, size]) => `${n(size)} * sin(${n(a)} * at + ${n(b)} * other - ${n(speed(t))} * uTime + aPhase)`).join('\n    + ')

/** `swayAt` on the graphics card. `aCloth`: u, d. `aPhase` one per banner. */
const SWAY_GLSL = /* glsl */ `
attribute vec2 aCloth;
attribute float aPhase;
uniform float uTime;
uniform float uWind;
uniform vec2 uSize;
vec3 ebSway(vec2 c) {
  c = max(c, 0.0);
  float along = dot((modelMatrix * instanceMatrix)[3].xz, vec2(${n(WIND_WAY.x)}, ${n(WIND_WAY.z)}));
  float gust = ${n(SWAY.gust.low)} + ${n(SWAY.gust.swing)} * sin(${n(speed(SWAY.gust.turns))} * uTime - along * ${n(TAU / SWAY.gust.span)});
#ifdef EB_FLAG
  float at = c.x;
  float other = c.y;
  float wave = ${sum(SWAY.flag.waves)};
  float blow = min(1.0, uWind) * (0.75 + 0.25 * gust);
  return uSize.x * vec3(
    -${n(SWAY.flag.slack)} * (1.0 - blow) * at * at,
    -${n(SWAY.flag.droop)} * (1.15 - blow) * at * at,
    pow(at, 0.9) * wave * blow * (0.7 + 0.3 * uWind));
#else
  float at = c.y;
  float other = c.x;
  float wave = ${sum(SWAY.hang.waves)};
  float away = pow(at, 1.3);
  float lean = ${n(SWAY.hang.lean)} * gust * uWind;
  return uSize.y * vec3(0.0, 0.6 * lean * lean * away * away,
    away * (lean + wave * gust * uWind) + ${n(SWAY.hang.fold)} * at * (1.0 + cos(c.x * ${n(TAU * SWAY.hang.folds)} + aPhase)));
#endif
}
`

export interface ClothClock {
  readonly uTime: { value: number }
  readonly uWind: { value: number }
}

export interface ClothMaterials {
  readonly cloth: THREE.MeshStandardMaterial
  /** For `customDepthMaterial`, so the shadow moves with the cloth. */
  readonly depth: THREE.MeshDepthMaterial
}

/** The two materials of one cloth. They need an InstancedMesh with `aCloth` and `aPhase`, as `cityBanners.ts` builds. */
export function clothMaterials(cloth: ClothId, clock: ClothClock, maps: { map: THREE.Texture; normalMap: THREE.Texture }): ClothMaterials {
  const { width, height } = CLOTHS[cloth]
  const flag = isFlag(cloth)
  const move = (s: THREE.WebGLProgramParametersWithUniforms, lit: boolean): void => {
    Object.assign(s.uniforms, { uTime: clock.uTime, uWind: clock.uWind, uSize: { value: new THREE.Vector2(width, height) } })
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${flag ? '#define EB_FLAG\n' : ''}${SWAY_GLSL}`)
    if (lit) {
      s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `
  vec3 ebHere = ebSway(aCloth);
  vec3 ebAcross = vec3(0.02 * uSize.x, 0.0, 0.0) + ebSway(aCloth + vec2(0.02, 0.0)) - ebHere;
  vec3 ebDown = vec3(0.0, -0.02 * uSize.y, 0.0) + ebSway(aCloth + vec2(0.0, 0.02)) - ebHere;
  vec3 objectNormal = normalize(cross(ebDown, ebAcross));`)
    }
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed += ${lit ? 'ebHere' : 'ebSway(aCloth)'};`)
  }
  const lit = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, side: THREE.DoubleSide, roughness: 0.88, metalness: 0 })
  lit.name = `banner-cloth-${cloth}`
  lit.onBeforeCompile = (s) => {
    move(s, true)
    s.uniforms.uMetres = { value: new THREE.Vector2(width, height) }
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uMetres;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  // the weave, gone before it is finer than a pixel
  vec2 ebT = vMapUv * uMetres * 95.0;
  float ebNear = 1.0 - smoothstep(0.25, 0.6, max(fwidth(ebT.x), fwidth(ebT.y)));
  if (ebNear > 0.0) diffuseColor.rgb *= 1.0 + 0.13 * ebNear * sin(ebT.x * 6.2831853) * sin(ebT.y * 6.2831853);`)
      // sun through thin cloth
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.05;')
  }
  lit.customProgramCacheKey = () => `eb-banner-plus-${flag ? 'flag' : 'hang'}`
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  depth.onBeforeCompile = (s) => move(s, false)
  depth.customProgramCacheKey = () => `eb-banner-plus-depth-${flag ? 'flag' : 'hang'}`
  return { cloth: lit, depth }
}

// The city's PBR materials. Textures are painted once per look and shared by every city that wears it; materials are
// one set per city, so each has its own clock. Shader changes are added to three's own standard material, which
// keeps lights, shadows, reflections and the game's fog working.
import * as THREE from 'three'
import type { FlameTheme } from './theme.ts'
import { paintPuff, paintSurface, type SurfaceName } from './textures.ts'

interface SharedTextures {
  map: THREE.DataTexture
  normalMap: THREE.DataTexture
  orm: THREE.DataTexture
}

const shelf = new Map<string, { textures: SharedTextures; users: number }>()

/** How many painted surfaces are in memory now (for tests). */
export const paintedSurfaces = (): number => shelf.size

function texture(data: Uint8Array<ArrayBuffer>, width: number, height: number, colour: boolean, repeat = true): THREE.DataTexture {
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

function borrow(key: string, name: SurfaceName, theme: FlameTheme, seed: number, size: number): SharedTextures {
  let kept = shelf.get(key)
  if (!kept) {
    const m = paintSurface(name, theme, seed, size)
    const repeat = name !== 'banner'
    kept = {
      users: 0,
      textures: {
        map: texture(m.albedo, m.width, m.height, true, repeat),
        normalMap: texture(m.normal, m.width, m.height, false, repeat),
        orm: texture(m.orm, m.width, m.height, false, repeat),
      },
    }
    shelf.set(key, kept)
  }
  kept.users++
  return kept.textures
}

function giveBack(key: string): void {
  const kept = shelf.get(key)
  if (!kept || --kept.users > 0) return
  for (const t of Object.values(kept.textures) as THREE.DataTexture[]) t.dispose()
  shelf.delete(key)
}

/** What moves: one set per city, stepped by its `update`. */
export interface FlameClock {
  uTime: { value: number }
  uEmber: { value: THREE.Color }
  uCore: { value: THREE.Color }
  uGlow: { value: number }
}

export const FLOW_SPEED = 0.022

const HEAT = /* glsl */ `
uniform float uTime;
uniform vec3 uEmber;
uniform vec3 uCore;
uniform float uGlow;
varying float vHeat;
varying vec3 vPlace;
vec3 ebHot( float h ) { return uEmber * h * h * 1.55 + uCore * pow( h, 6.0 ) * 1.1; }
// Slow, uneven patches across the whole city, so nothing shows where a texture repeats.
float ebPatch( float s ) {
  vec3 p = vPlace * s;
  return 0.5 + 0.25 * ( sin( p.x + 1.7 * sin( p.y * 0.8 + p.z * 0.6 ) ) + sin( p.z * 1.3 - p.y * 1.1 + 1.4 * sin( p.x * 0.7 ) ) );
}
float ebPulse() {
  return 0.86 + 0.2 * sin( uTime * 1.15 + vPlace.x * 0.23 + vPlace.z * 0.31 ) + 0.08 * sin( uTime * 3.1 + vPlace.y * 0.9 + vPlace.x * 0.7 );
}
`

interface Finish {
  /** 'flows' moves the whole surface along its length and melts one layer into another. */
  flows?: boolean
  /** Each instance takes its own part of the texture. */
  scatter?: boolean
  /** Light from the moat climbs this from the ground. */
  footlit?: boolean
  /** Hangs from its top edge and moves in the wind. */
  hangs?: boolean
  /** Light through thin edges. */
  rim?: number
}

function finish(mat: THREE.MeshStandardMaterial, clock: FlameClock, f: Finish): void {
  mat.customProgramCacheKey = () => `eb-flame-city|${f.flows ? 'f' : ''}${f.scatter ? 's' : ''}${f.footlit ? 'l' : ''}${f.hangs ? 'h' : ''}${f.rim ?? 0}`
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clock)
    const slide = (by: string): string => `vMapUv += ${by}; vNormalMapUv += ${by}; vRoughnessMapUv += ${by}; vMetalnessMapUv += ${by}; vAoMapUv += ${by};`
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nattribute float aHeat;\nvarying float vHeat;\nvarying vec3 vPlace;`)
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        ${f.flows ? `{ vec2 ebBy = vec2( 0.0, -fract( uTime * ${FLOW_SPEED.toFixed(4)} ) ); ${slide('ebBy')} }` : ''}
        ${f.scatter ? `#ifdef USE_INSTANCING\n{ vec2 ebBy = fract( vec2( dot( instanceMatrix[ 3 ].xz, vec2( 0.371, 0.733 ) ), dot( instanceMatrix[ 3 ].xyz, vec3( 0.517, 0.283, 0.619 ) ) ) ); ${slide('ebBy')} }\n#endif` : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${f.hangs ? '#ifdef USE_INSTANCING\ntransformed.z += ebWave.x;\n#endif' : ''}
        #ifdef USE_INSTANCING
          vPlace = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
        #else
          vPlace = transformed;
        #endif
        vHeat = ${f.footlit ? 'exp( -max( vPlace.y, 0.0 ) * 0.95 ) * 0.8' : 'aHeat'};`,
      )
    if (f.hangs) {
      // x: how far the cloth stands out here; y, z: how that changes along its width and its fall.
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec3 ebWave = vec3( 0.0 );
        #ifdef USE_INSTANCING
        {
          float ph = instanceMatrix[ 3 ].x * 0.31 + instanceMatrix[ 3 ].z * 0.27;
          float gust = 0.65 + 0.35 * sin( uTime * 0.43 + ph );
          float k = 1.0 - uv.y;
          float a = uTime * 2.1 + ph + position.y * 1.7;
          float b = uTime * 3.3 + ph * 1.7 + position.x * 2.6 + position.y * 0.9;
          float amp = k * k * 0.2 * gust;
          ebWave = vec3(
            amp * ( sin( a ) + 0.55 * sin( b ) ) + k * 0.12 * gust,
            amp * 0.55 * 2.6 * cos( b ),
            amp * ( 1.7 * cos( a ) + 0.5 * cos( b ) ) );
          objectNormal = normalize( objectNormal - vec3( ebWave.yz, 0.0 ) * sign( objectNormal.z ) );
        }
        #endif`,
      )
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAT}`)
      .replace(
        '#include <map_fragment>',
        `float ebHeat = 0.0;
        #include <map_fragment>
        #ifdef USE_MAP
          // The picture's alpha is heat, not see-through.
          ebHeat = sampledDiffuseColor.a;
          diffuseColor.a = opacity;
          ${f.flows || f.hangs ? '' : 'ebHeat *= smoothstep( 0.56, 0.86, ebPatch( 0.62 ) );\n          diffuseColor.rgb *= 0.72 + 0.56 * ebPatch( 0.41 );'}
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        ${f.flows ? `{
          // A second crust, slower and larger, opens and closes over the first.
          float under = texture2D( map, vMapUv * 0.61 + vec2( 0.37, uTime * 0.006 ) ).a;
          ebHeat = clamp( ebHeat * ( 0.42 + under * 0.6 ) + under * 0.2 + 0.1, 0.0, 1.0 );
          ebHeat = max( ebHeat, vHeat );
          roughnessFactor = mix( roughnessFactor, 0.35, ebHeat );
        }` : ''}
        totalEmissiveRadiance += ebHot( ebHeat ) * uGlow * ebPulse();
        ${f.flows ? '' : 'totalEmissiveRadiance += ( diffuseColor.rgb * 2.4 + 0.012 ) * uEmber * vHeat * uGlow * ebPulse();'}
        ${f.rim ? `totalEmissiveRadiance += uEmber * uGlow * ${f.rim.toFixed(3)} * pow( 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), 3.0 );` : ''}`,
      )
  }
}

/** The names the city theme kits use for surfaces: a module tagged with one of these can be dressed in Flame's. */
export type OverrideId = 'masonry' | 'basalt' | 'paver' | 'metal' | 'cloth'

export type FlameMaterialOverrides = Readonly<Record<OverrideId, THREE.MeshStandardMaterial>>

export interface FlameMaterials {
  clock: FlameClock
  masonry: THREE.MeshStandardMaterial
  basalt: THREE.MeshStandardMaterial
  obsidian: THREE.MeshStandardMaterial
  iron: THREE.MeshStandardMaterial
  banner: THREE.MeshStandardMaterial
  paver: THREE.MeshStandardMaterial
  lava: THREE.MeshStandardMaterial
  flame: THREE.ShaderMaterial
  smoke: THREE.ShaderMaterial
  cinder: THREE.ShaderMaterial
  halo: THREE.ShaderMaterial
  overrides: FlameMaterialOverrides
  dispose(): void
}

const BILLBOARD = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
varying vec2 vUv2;
varying vec4 vMix;
`

export function makeFlameMaterials(theme: FlameTheme, seed: number, size: number): FlameMaterials {
  const clock: FlameClock = {
    uTime: { value: 0 },
    uEmber: { value: new THREE.Color(theme.ember) },
    uCore: { value: new THREE.Color(theme.emberCore) },
    uGlow: { value: theme.glow },
  }
  const look = JSON.stringify(theme)
  const keys: string[] = []
  const made: THREE.Material[] = []

  const pbr = (name: SurfaceName, f: Finish, more: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => {
    const px = name === 'silk' || name === 'banner' ? Math.max(64, size / 2) : size
    const key = `${name}|${seed}|${px}|${look}`
    const t = borrow(key, name, theme, seed, px)
    keys.push(key)
    const mat = new THREE.MeshStandardMaterial({
      map: t.map, normalMap: t.normalMap, aoMap: t.orm, roughnessMap: t.orm, metalnessMap: t.orm,
      roughness: 1, metalness: 1, ...more,
    })
    mat.name = `flame-${name}`
    finish(mat, clock, f)
    made.push(mat)
    return mat
  }
  const shader = (name: string, params: THREE.ShaderMaterialParameters): THREE.ShaderMaterial => {
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...params })
    mat.name = `flame-${name}`
    made.push(mat)
    return mat
  }
  const END = '#include <tonemapping_fragment>\n#include <colorspace_fragment>'
  const puff = texture(paintPuff(seed, 64), 64, 64, false)

  const flame = shader('fire', {
    side: THREE.DoubleSide,
    // Glows, and covers a little of what is behind it, so it reads against a bright sky too.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...clock, uPuff: { value: puff } },
    vertexShader: `${BILLBOARD}
      void main() {
        vUv2 = position.xy + vec2( 0.5, 0.0 );
        vMix = aSeed;
        vec4 c = modelViewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
        vec3 up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
        vec3 side = normalize( cross( up, -c.xyz ) );
        float s = length( ( modelMatrix * instanceMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
        c.xyz += ( side * position.x + up * position.y ) * s;
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: `uniform sampler2D uPuff; uniform float uTime; uniform vec3 uEmber; uniform vec3 uCore; uniform float uGlow; varying vec2 vUv2; varying vec4 vMix;
      void main() {
        float y = vUv2.y;
        float t = uTime * ( 0.9 + vMix.y * 0.3 ) + vMix.x * 7.0;
        float n = texture2D( uPuff, vec2( vUv2.x * 0.55 + vMix.x, y * 0.4 - t * 0.62 ) ).r;
        float m = texture2D( uPuff, vec2( vUv2.x * 1.1 - vMix.x, y * 0.85 - t * 1.15 ) ).r;
        float x = ( vUv2.x - 0.5 ) * 2.0 + ( n - 0.5 ) * 1.1 * y + ( m - 0.5 ) * 0.5 * y;
        float wide = 0.62 * pow( max( y + 0.04, 0.0 ), 0.3 ) * pow( max( 1.0 - y, 0.0 ), 0.75 );
        float body = 1.0 - smoothstep( wide * 0.35, wide + 0.02, abs( x ) );
        float lick = smoothstep( 0.3, 0.78, n * 0.75 + m * 0.6 + ( 0.45 - y ) * 0.55 );
        body *= smoothstep( 0.0, 0.1, y ) * lick;
        float core = clamp( body * 1.5 - 0.35 - y * 0.95 - abs( x ) * 0.6, 0.0, 1.0 );
        vec3 col = uEmber * body * 0.95 + uCore * core * 1.1;
        gl_FragColor = vec4( col * uGlow, body * 0.75 );
        ${END}
      }`,
  })

  const cinder = shader('cinder', {
    blending: THREE.AdditiveBlending,
    uniforms: { ...clock, uHeight: { value: 800 } },
    vertexShader: `${BILLBOARD}
      uniform float uHeight;
      void main() {
        vUv2 = vec2( 0.0 );
        float life = 5.0 + aSeed.y * 5.0;
        float k = fract( uTime / life + aSeed.x );
        float turn = aSeed.z * 6.283 + uTime * ( 0.5 + aSeed.w );
        vec3 p = position;
        p.y += k * ( 3.5 + aSeed.w * 8.0 );
        p.xz += vec2( 0.8, 0.6 ) * k * k * ( 2.0 + aSeed.z * 5.0 ) + vec2( cos( turn ), sin( turn * 1.3 ) ) * ( 0.15 + k * 0.7 );
        float flick = 0.55 + 0.45 * sin( uTime * ( 9.0 + aSeed.y * 9.0 ) + aSeed.x * 40.0 );
        vMix = vec4( smoothstep( 0.0, 0.06, k ) * ( 1.0 - k ) * flick, k, 0.0, 0.0 );
        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mv;
        float px = ( 0.035 + aSeed.w * 0.045 ) * projectionMatrix[ 1 ][ 1 ] * uHeight * 0.5 / max( -mv.z, 0.1 );
        // Too small to draw: keep a pixel and a half, and dim it instead.
        vMix.x *= min( 1.0, px / 1.5 );
        gl_PointSize = clamp( px, 1.5, 14.0 );
      }`,
    fragmentShader: `uniform vec3 uEmber; uniform vec3 uCore; uniform float uGlow; varying vec4 vMix;
      void main() {
        float d = length( gl_PointCoord - 0.5 ) * 2.0;
        gl_FragColor = vec4( mix( uCore, uEmber, vMix.y ) * ( 1.0 - smoothstep( 0.25, 1.0, d ) ) * vMix.x * 3.0 * uGlow, 1.0 );
        ${END}
      }`,
  })

  const smoke = shader('smoke', {
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...clock, uPuff: { value: puff }, uTint: { value: new THREE.Color(theme.smoke) } },
    vertexShader: `${BILLBOARD}
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vUv2 = position.xy + 0.5;
        float k = fract( uTime * 0.045 + aSeed.x );
        vec3 at = instanceMatrix[ 3 ].xyz;
        at.y += k * 17.0;
        at.xz += vec2( 0.8, 0.6 ) * ( k * 3.0 + k * k * 15.0 ) + ( aSeed.zw - 0.5 ) * k * 4.0;
        float s = mix( 2.6, 10.5, sqrt( k ) ) * ( 0.8 + aSeed.y * 0.4 );
        float r = aSeed.z * 6.283 + uTime * ( aSeed.w - 0.5 ) * 0.14;
        vec2 q = mat2( cos( r ), sin( r ), -sin( r ), cos( r ) ) * position.xy * s;
        vec4 mvPosition = modelViewMatrix * vec4( at, 1.0 );
        mvPosition.xy += q;
        gl_Position = projectionMatrix * mvPosition;
        // Lit red from below as it leaves the stack, and by the sky from above.
        vMix = vec4( smoothstep( 0.0, 0.05, k ) * pow( 1.0 - k, 1.3 ), 1.0 - smoothstep( 0.0, 0.2, k ), 0.5 + q.y / s, 0.0 );
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D uPuff; uniform vec3 uTint; uniform vec3 uEmber; uniform float uGlow; varying vec2 vUv2; varying vec4 vMix;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec4 p = texture2D( uPuff, vUv2 );
        vec3 col = uTint * ( 0.55 + p.r * 0.7 + vMix.z * 0.8 ) + uEmber * vMix.y * ( 1.0 - vMix.z ) * 0.55 * uGlow;
        gl_FragColor = vec4( col, p.g * vMix.x * 0.62 );
        ${END}
        #include <fog_fragment>
      }`,
  })

  const halo = shader('halo', {
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: { ...clock },
    vertexShader: `uniform float uTime; varying vec2 vUv2; varying float vK;
      void main() {
        vUv2 = position.xz * 2.0;
        vec4 c = instanceMatrix[ 3 ];
        float k = 1.0;
        #ifdef USE_INSTANCING_COLOR
          k = instanceColor.r;
        #endif
        vK = k * ( 0.86 + 0.14 * sin( uTime * 2.3 + c.x + c.z * 1.7 ) );
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: `uniform vec3 uEmber; uniform vec3 uCore; uniform float uGlow; varying vec2 vUv2; varying float vK;
      void main() {
        float d = max( 0.0, 1.0 - length( vUv2 ) );
        gl_FragColor = vec4( mix( uEmber, uCore, 0.25 ) * d * d * vK * 0.17 * uGlow, 1.0 );
        ${END}
      }`,
  })

  return {
    clock,
    masonry: pbr('masonry', {}),
    basalt: pbr('basalt', { scatter: true, footlit: true }),
    obsidian: pbr('obsidian', { scatter: true, footlit: true, rim: 0.16 }, { envMapIntensity: 1.8 }),
    iron: pbr('iron', { scatter: true }),
    banner: pbr('banner', { hangs: true }, { side: THREE.DoubleSide }),
    paver: pbr('paver', {}, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    lava: pbr('lava', { flows: true }),
    flame,
    smoke,
    cinder,
    halo,
    overrides: {
      masonry: pbr('masonry', {}),
      basalt: pbr('basalt', {}),
      paver: pbr('paver', {}),
      metal: pbr('iron', {}),
      cloth: pbr('silk', {}, { side: THREE.DoubleSide }),
    },
    dispose() {
      for (const m of made) m.dispose()
      for (const k of keys.splice(0)) giveBack(k)
      puff.dispose()
    },
  }
}

/**
 * Dresses parts made by other modules in Flame's surfaces. A mesh says what it is made of in `userData.citySurface`,
 * as the city theme kits do, or `surfaceOf` says it. Returns a function that puts the old materials back: call it
 * before the city's `dispose()`, which takes these materials away.
 */
export function applyFlameOverrides(
  group: THREE.Object3D,
  overrides: FlameMaterialOverrides,
  surfaceOf: (mesh: THREE.Mesh) => unknown = (mesh) => mesh.userData.citySurface,
): () => void {
  const before: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const id = surfaceOf(o)
    if (typeof id !== 'string' || !Object.hasOwn(overrides, id)) return
    before.push([o, o.material])
    o.material = overrides[id as OverrideId]
  })
  return () => {
    for (const [mesh, material] of before.splice(0)) mesh.material = material
  }
}

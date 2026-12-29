// What the weapons are made of, on one material for all of them: colour, roughness and metal travel with each corner, the grain is
// read from one small picture, and a shield wears the emblem of the side whose colour it is given.
import * as THREE from 'three'
import { FACTION_COLORS, FACTION_IDS } from '../../bases/core/index.ts'
import { DITHER_GLSL } from '../../game/lod.ts'
import { emblemPixels, grainPixels } from './rules.ts'

/** Where on a shield the emblem is painted, and half its size (m from the grip); how far a half metre of grain is stretched. */
export const EMBLEM = { y: 0.1, half: 0.185 } as const

function picture(data: Uint8Array<ArrayBuffer>, w: number, h: number, format: THREE.PixelFormat, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, format)
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

export interface Finish { mat: THREE.MeshStandardMaterial; pictures: THREE.Texture[]; dispose(): void }

export function finish(): Finish {
  const grain = picture(grainPixels(256), 256, 256, THREE.RGBAFormat, true)
  const emblems = picture(emblemPixels(128), 128 * FACTION_IDS.length, 128, THREE.RedFormat, false)
  const uniforms = {
    tArmGrain: { value: grain },
    tArmEmblem: { value: emblems },
    // (the colours the soldiers' arms are given: which one it is tells the emblem)
    uArmDyes: { value: FACTION_IDS.map((f) => new THREE.Color(FACTION_COLORS[f].main)) },
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true })
  mat.name = 'siege-forged-arms'
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = `attribute vec3 aSurf;
attribute vec4 aGrain;
attribute float aFade;
varying float vArmFade;
uniform vec3 uArmDyes[ 4 ];
varying vec4 vArmGrain;
varying vec3 vArmSurf;
varying vec3 vArmAt;
${s.vertexShader}`.replace('#include <color_vertex>', `
  vArmGrain = aGrain;
  vArmFade = aFade;
  vArmSurf = aSurf;
  vec3 dye = vec3( 1.0 );
  float cell = 0.0;
  #ifdef USE_INSTANCING_COLOR
    dye = instanceColor;
    float best = 9.0;
    for ( int i = 0; i < 4; i ++ ) {
      vec3 off = instanceColor - uArmDyes[ i ];
      float d = dot( off, off );
      if ( d < best ) { best = d; cell = float( i ); }
    }
  #endif
  vArmAt = vec3( uv, cell );
  vColor = color * mix( vec3( 1.0 ), dye, aSurf.x );`)
    s.fragmentShader = `uniform sampler2D tArmGrain;
uniform sampler2D tArmEmblem;
varying vec4 vArmGrain;
varying vec3 vArmSurf;
varying vec3 vArmAt;
varying float vArmFade;
float armWorn;
${DITHER_GLSL}
${s.fragmentShader}`
      // (a soldier who is seen through takes along what they carry: the same rule as in crowd.ts)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vArmFade > 0.0 && ebDither() < vArmFade) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 g = texture2D( tArmGrain, vArmAt.xy * 2.0 ).rgb - 0.5;
    armWorn = dot( g, vArmGrain.xyz );
    diffuseColor.rgb *= max( 0.25, 1.0 + armWorn * 1.3 );
    // the emblem, and the paint rubbed off the boards, most of it towards the rim
    vec2 q = ( vArmAt.xy - vec2( 0.0, ${EMBLEM.y.toFixed(3)} ) ) / ${EMBLEM.half.toFixed(3)};
    vec2 c = clamp( q * 0.5 + 0.5, 0.0, 1.0 );
    float sign = texture2D( tArmEmblem, vec2( ( vArmAt.z + clamp( c.x, 0.02, 0.98 ) ) / 4.0, c.y ) ).r * vArmGrain.w;
    vec3 ink = mix( vec3( 0.74, 0.62, 0.4 ), vec3( 0.05, 0.065, 0.09 ), step( 0.3, dot( vColor, vec3( 0.2126, 0.7152, 0.0722 ) ) ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, ink * ( 1.0 + armWorn ), sign );
    float rim = smoothstep( 0.16, 0.29, abs( vArmAt.x ) ) * 0.14 + smoothstep( 0.0, -0.5, vArmAt.y ) * 0.1;
    // (read at another size, so that the bare places do not come back every half metre)
    float bare = smoothstep( 0.19, 0.25, ( texture2D( tArmGrain, vArmAt.xy * vec2( 1.37, 0.83 ) + 0.31 ).b - 0.5 ) * 0.8 + g.r * 0.4 + rim ) * vArmGrain.w;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.1, 0.058, 0.03 ) * ( 1.0 + g.r * 1.6 ), bare * 0.85 );
    // the boards show through as they are joined, and dirt lies along the rim
    float plank = abs( fract( vArmAt.x * 10.5 + 0.5 ) - 0.5 );
    diffuseColor.rgb *= 1.0 - ( 0.32 * ( 1.0 - smoothstep( 0.0, 0.05, plank ) ) + rim * 1.5 ) * vArmGrain.w;
  }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( vArmSurf.y - armWorn * 0.35, 0.2, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vArmSurf.z;')
  }
  mat.customProgramCacheKey = () => 'eb-siege-forged-arms'
  return {
    mat,
    pictures: [grain, emblems],
    dispose: () => {
      mat.dispose()
      grain.dispose()
      emblems.dispose()
    },
  }
}

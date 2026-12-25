// Atmosphere (MASTER_PLAN 3.2): height fog that pools in the valleys and distance haze that turns
// far hills blue-grey. It replaces three.js's fog shader code for every material that has fog, so
// it must be imported before the first material compiles (game.ts imports it at the top).
//
// The fog colour, start and end still come from scene.fog (set per time of day in sky.ts); the
// shape of the height fog and the haze colour are fixed here (ATMOSPHERE) and work for every look.
import * as THREE from 'three'

export const ATMOSPHERE = {
  // Height fog: thickest at valleyY (world height, m) and thinning by e every falloff metres above
  // it. density is fog per metre of view at valleyY.
  valleyY: -2.5,
  falloff: 2.0,
  // halved on 10 Dec (Tim: "the map is too foggy"; was 0.012), with the distance fog in sky.ts pushed back
  density: 0.006,
  // How white the valley mist is compared with the fog colour (0 = same, 1 = white).
  mistWhite: 0.15,
  // Far haze: beyond the fog start the colour drifts toward this blue-grey (display values, 0..1),
  // up to hazeShare of the way at the fog end.
  haze: [0.6, 0.68, 0.78] as [number, number, number],
  hazeShare: 0.62,
  // Look plan Step 12.1: the far fog takes the sun's colour looking toward the sun (this much at most) and
  // leans further to the blue-grey haze looking away from it (this much more). Lit materials only: they
  // already carry the sun (directional light 0), so no new uniform and no new shader key.
  sunWarm: 0.56,
  sunPower: 3,
  awayCool: 0.25,
  // Step 12.3: no fog at all on anything this close, whatever the weather (distance fog starts further out)
  clearNear: 40,
  // realism pass: a dark night fog (`SkyLook.fogClose`) may start this close
  closeNear: 6,
}

const lin = (v: number) => Math.pow(v, 2.2)
const A = ATMOSPHERE
const f = (n: number) => n.toFixed(5)

THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif
`

// world position from the view-space position: the view matrix is a rotation and a move, so its
// inverse is the transposed rotation (works for every kind of mesh: instanced, skinned, plain)
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );
#endif
`

THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`

THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    // A clear foreground and denser low air between the city and the ridges.
    // Use radial distance so the horizon stays put as the camera pans.
    float bank = exp(-0.095 * max(0.0, vFogWorld.y + cameraPosition.y));
    float optical = fogDensity * max(0.0, distance(vFogWorld, cameraPosition) - 9.0) * (0.8 + 0.48 * bank);
    float fogFactor = 1.0 - exp(-optical * optical);
    // Keep the roofs legible above the denser air at street level.
    vec3 airTint = mix(vec3(0.83,0.96,1.12), vec3(1.05,0.99,0.92), bank);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * airTint, fogFactor);
  #else
    vec3 fogRel = vFogWorld - cameraPosition;
    float fogDist = length( fogRel );
    // distance fog, as before, but its colour drifts from the warm fog colour to a blue-grey haze
    float fogFar01 = smoothstep( fogNear, fogFar, fogDist );
    vec3 hazeCol = vec3( ${f(lin(A.haze[0]))}, ${f(lin(A.haze[1]))}, ${f(lin(A.haze[2]))} );
    hazeCol *= dot( fogColor, vec3( 0.3, 0.59, 0.11 ) ) / max( 1e-4, dot( hazeCol, vec3( 0.3, 0.59, 0.11 ) ) );
    vec3 distCol = mix( fogColor, hazeCol, ${f(A.hazeShare)} * smoothstep( fogNear, fogFar * 1.1, fogDist ) );
    #if ( defined( STANDARD ) || defined( PHONG ) || defined( LAMBERT ) || defined( TOON ) ) && NUM_DIR_LIGHTS > 0
      // warm toward the sun, cool away from it (the sun is directional light 0; its direction is in view space)
      float fogSunCos = dot( normalize( mat3( viewMatrix ) * fogRel ), directionalLights[ 0 ].direction );
      vec3 fogSunCol = directionalLights[ 0 ].color;
      fogSunCol /= max( 1e-4, dot( fogSunCol, vec3( 0.3, 0.59, 0.11 ) ) );
      distCol = mix( distCol, distCol * fogSunCol, pow( max( fogSunCos, 0.0 ), ${f(A.sunPower)} ) * ${f(A.sunWarm)} );
      distCol = mix( distCol, hazeCol, max( - fogSunCos, 0.0 ) * ${f(A.awayCool)} );
    #endif
    // height fog: fog density falls off with height, summed along the view ray (exact for this shape)
    float fogY0 = cameraPosition.y - ${f(A.valleyY)};
    float fogDy = fogRel.y;
    // written as the difference of the fog at the camera's and the point's heights, so nothing overflows
    // (exp(-y0) * (1 - exp(-dy)) made 0 * inf = NaN, a black screen, from a camera ~180 m up looking down)
    float fogE0 = exp( - min( fogY0, 80.0 ) / ${f(A.falloff)} );
    float fogE1 = exp( - clamp( fogY0 + fogDy, -40.0, 80.0 ) / ${f(A.falloff)} );
    float fogAmt = ${f(A.density)} * fogDist * ( abs( fogDy ) > 0.01
      ? ${f(A.falloff)} * ( fogE0 - fogE1 ) / fogDy
      : fogE0 );
    float fogLow = 1.0 - exp( - max( 0.0, fogAmt ) );
    // (the whitening fades with a dark fog colour, so a night valley does not glow grey; daylight is unchanged)
    vec3 mistCol = mix( fogColor, vec3( 1.0 ), ${f(A.mistWhite)} * clamp( dot( fogColor, vec3( 0.3, 0.59, 0.11 ) ) * 4.0, 0.0, 1.0 ) );
    // both together: first the valley mist, then the distance haze over it
    gl_FragColor.rgb = mix( gl_FragColor.rgb, mistCol, fogLow );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, distCol, fogFar01 );
  #endif
#endif
`

/** Fog amount (0..1) of the height fog along a view ray, the same sum as the shader (for tests and tools). */
export function heightFog(camY: number, dy: number, dist: number): number {
  const y0 = camY - A.valleyY
  const e0 = Math.exp(-Math.min(y0, 80) / A.falloff)
  const e1 = Math.exp(-Math.max(-40, Math.min(80, y0 + dy)) / A.falloff)
  const amt = A.density * dist * (Math.abs(dy) > 0.01 ? (A.falloff * (e0 - e1)) / dy : e0)
  return 1 - Math.exp(-Math.max(0, amt))
}

// ---- Sun shafts (Medium and High): light streaming from the sun past trees and hills ----
// A screen-space pass: bright sky pixels are smeared along the line toward the sun, so whatever
// blocks the sky (trunks, canopies, hills) cuts dark gaps into the beams. Runs on the linear image
// before tone mapping.
export const SHAFTS = {
  samples: 24,
  // how far toward the sun each pixel looks (fraction of the way), and how each step fades
  reach: 0.55,
  decay: 0.955,
  // only light brighter than this counts as open sky / sun
  threshold: 1.0,
  strength: 0.9,
}

export const SunShaftShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSun: { value: new THREE.Vector2(0.5, 0.5) },
    // 0 when the sun is behind the camera or far off screen, so the pass does nothing
    uOn: { value: 0 },
    uTint: { value: new THREE.Vector3(1, 0.8, 0.55) },
    uAspect: { value: 1 },
  },
  defines: { SAMPLES: SHAFTS.samples },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSun;
    uniform float uOn;
    uniform vec3 uTint;
    uniform float uAspect;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uOn <= 0.001) { gl_FragColor = base; return; }
      vec2 step = (uSun - vUv) * ${f(SHAFTS.reach)} / float(SAMPLES);
      // start each pixel a random fraction of a step along, so the steps do not show as bands
      float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      vec2 p = vUv + step * (jit - 1.0);
      float w = 1.0;
      float acc = 0.0;
      for (int i = 0; i < SAMPLES; i++) {
        p += step;
        vec3 s = texture2D(tDiffuse, p).rgb;
        float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
        // capped, so one tiny glint (a lit edge, a spark) cannot smear a streak across the screen
        acc += min(max(0.0, l - ${f(SHAFTS.threshold)}), 0.6) * w;
        w *= ${f(SHAFTS.decay)};
      }
      acc /= float(SAMPLES);
      // strongest near the sun, fading out across the screen
      vec2 d = (vUv - uSun) * vec2(uAspect, 1.0);
      float near = exp(-dot(d, d) * 0.9);
      base.rgb += uTint * acc * ${f(SHAFTS.strength)} * near * uOn * 4.0;
      gl_FragColor = base;
    }`,
}

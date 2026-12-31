// Rolling ground fog, the shader side: a bank of low air laid over three.js's mesh templates, in front of the scene fog.
//
// World position: the game's atmosphere (src/game/atmosphere.ts) already carries `vFogWorld` to every fogged mesh. When
// it is there the layer reads it and adds nothing to the vertex stage. When it is not (a lab, a test page, a stock three
// build) the layer carries its own `vLowAirWorld`, worked out the same way from the view-space position, so the layer
// never depends on another module having run first.
//
// Sun: lit materials already hold the sun as directional light 0 (the game's atmosphere and the golden-hour light both
// read it there). Looking toward it, the banks glow in its colour; at a low gold sun they turn amber, at night they stay
// dark. Nothing is looked up in the scene, so a scene without a sun simply gets an unlit, fog-coloured bank.
import { ShaderChunk, ShaderLib } from 'three'
import { LOW_AIR as A } from './rules.ts'

const PARS = '#include <fog_pars_fragment>'
const FOG = '#include <fog_fragment>'
const PARS_V = '#include <fog_pars_vertex>'
const FOG_V = '#include <fog_vertex>'

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(+n.toFixed(5)))
const TOP = A.ceilingM + A.billowM

const vertexPars = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vLowAirWorld;
#endif
`

// the view matrix is a rotation and a move, so its inverse is the transposed rotation (plain, instanced and skinned alike)
const vertexMain = /* glsl */ `
#ifdef USE_FOG
  vLowAirWorld = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );
#endif
`

function declarations(own: boolean): string {
  return /* glsl */ `
#ifdef USE_FOG
  // elapsed seconds, detail (0 one sample, 1 two and a curl), signed strength (+ field, - city), floor height
  uniform vec4 uLowAir;
${own ? '  varying vec3 vLowAirWorld;\n' : ''}
  // Value noise: interpolate all four corners together. No sampler, no screen-space jitter.
  float lowAirNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 t = fract(p);
    t = t * t * (3.0 - 2.0 * t);
    vec4 x = fract((cell.x + vec4(0., 1., 0., 1.)) * 0.1031);
    vec4 z = fract((cell.y + vec4(0., 0., 1., 1.)) * 0.1137);
    vec4 n = fract((x + z + 0.37) * (x * z * 43.17 + 19.19));
    vec2 row = mix(n.xz, n.yw, t.x);
    return mix(row.x, row.y, t.y);
  }

  // Where the banks are thick (1) and where the air between them is thin (0).
  float lowAirBillow(vec2 xz, vec2 wind) {
    vec2 q = (xz - wind) * vec2(${f(A.scaleX)}, ${f(A.scaleZ)});
    float roll = lowAirNoise(q);
    if (uLowAir.y > 0.0) {
      // A smaller, faster curl breaks up the broad banks as they drift.
      vec2 curl = mat2(1.56, 2.08, -2.08, 1.56) * q + roll * 1.3 - wind * 0.09;
      roll += (lowAirNoise(curl) - 0.5) * (0.45 * uLowAir.y);
    }
    return smoothstep(0.14, 0.86, roll);
  }

  // Density (1 - h / top)^2 above the floor, 1 below it, and its integral: the mean along a ray is exact.
  float lowAirProfile(float h, float top) {
    float u = 1.0 - clamp(h / top, 0.0, 1.0);
    return u * u;
  }
  float lowAirRise(float h, float top) {
    float u = 1.0 - clamp(h / top, 0.0, 1.0);
    return h <= 0.0 ? h : top * (1.0 - u * u * u) / 3.0;
  }
#endif
`
}

function layer(world: string): string {
  return /* glsl */ `
#ifdef USE_FOG
  {
    #ifdef FOG_EXP2
      float lowAirPower = -uLowAir.z;
    #else
      float lowAirPower = uLowAir.z;
    #endif
    vec3 lowAirAt = ${world};
    vec3 lowAirRay = lowAirAt - cameraPosition;
    float lowAirRange = length(lowAirRay);
    // Both fighters and their contact shadows stay in clear air; nothing is worked out above the highest bank.
    if (lowAirPower > 0.0 && lowAirRange > ${f(A.clearM)} && min(lowAirAt.y, cameraPosition.y) < uLowAir.w + ${f(TOP)}) {
      float lowAirPath = lowAirRange - ${f(A.clearM)};
      vec3 lowAirFrom = cameraPosition + lowAirRay * (${f(A.clearM)} / lowAirRange);
      vec2 lowAirWind = uLowAir.x * vec2(${f(A.windX)}, ${f(A.windZ)});
      // One sample near the surface, where a grazing ray meets most of its bank; a second nearer the camera off phones.
      float lowAirThick = lowAirBillow(mix(lowAirFrom, lowAirAt, 0.78).xz, lowAirWind);
      if (uLowAir.y > 0.0) {
        lowAirThick = mix(lowAirThick, lowAirBillow(mix(lowAirFrom, lowAirAt, 0.3).xz, lowAirWind), 0.42 * uLowAir.y);
      }
      float lowAirTop = ${f(A.ceilingM)} + ${f(A.billowM)} * lowAirThick;
      float lowAirY0 = lowAirFrom.y - uLowAir.w;
      float lowAirY1 = lowAirAt.y - uLowAir.w;
      float lowAirDy = lowAirY1 - lowAirY0;
      float lowAirMean = abs(lowAirDy) > 0.01
        ? (lowAirRise(lowAirY1, lowAirTop) - lowAirRise(lowAirY0, lowAirTop)) / lowAirDy
        : lowAirProfile(lowAirY0, lowAirTop);
      float lowAirAlong = lowAirMean * (${f(A.thin)} + ${f(A.thick - A.thin)} * lowAirThick);
      float lowAirDepth = min(${f(A.reachM)}, lowAirPath) * smoothstep(0.0, ${f(A.rampM)}, lowAirPath);
      float lowAirVeil = lowAirPower * (1.0 - exp(-${f(A.thickness)} * lowAirDepth * lowAirAlong));
      // Colour in the same space as the scene fog. Multiply so night stays dark: thin air a little cooler, banks warmer.
      vec3 lowAirTint = fogColor * mix(vec3(0.82, 0.92, 1.0), vec3(1.06, 1.02, 0.96), smoothstep(0.1, 1.0, lowAirAlong));
      #if ( defined( STANDARD ) || defined( PHONG ) || defined( LAMBERT ) || defined( TOON ) ) && NUM_DIR_LIGHTS > 0
        // Forward scatter toward the sun (directional light 0, in view space), scaled by how bright it is.
        vec3 lowAirSun = directionalLights[ 0 ].color;
        float lowAirLum = dot(lowAirSun, vec3(0.3, 0.59, 0.11));
        float lowAirCos = max(dot(normalize(mat3(viewMatrix) * lowAirRay), directionalLights[ 0 ].direction), 0.0);
        float lowAirLobe = pow(lowAirCos, ${f(A.sunLobe)}) * clamp(lowAirLum, 0.0, 1.0);
        lowAirTint = mix(lowAirTint, lowAirTint * lowAirSun / max(1e-4, lowAirLum), ${f(A.sunTint)} * lowAirLobe);
        lowAirTint *= 1.0 + ${f(A.sunGlow)} * lowAirLobe;
      #endif
      gl_FragColor.rgb = mix(gl_FragColor.rgb, lowAirTint, lowAirVeil);
    }
  }
#endif
`
}

/** The mesh templates the layer goes into. Points, sprites, sky, depth and shadow passes are left alone. */
export const TEMPLATES = ['standard', 'physical', 'lambert', 'phong', 'basic', 'toon', 'matcap'] as const

/** Whether the game's atmosphere already carries a world position to the fragment stage. */
export function sharesWorld(): boolean {
  return ShaderChunk.fog_pars_fragment.includes('vFogWorld') && ShaderChunk.fog_vertex.includes('vFogWorld =')
}

// The game mounts features before compileAsync. Patch the common mesh templates once there, so new terrain cells,
// instanced crowds and both renderers pick up the same layer without walking the scene or replacing material callbacks.
// Three's UniformsUtils.clone keeps typed arrays shared, so every program variant reads this one Float32Array.
export function installLayer(values: Float32Array): () => void {
  const own = !sharesWorld()
  const pars = declarations(own)
  const body = layer(own ? 'vLowAirWorld' : 'vFogWorld')
  const uniform = { value: values }
  const undo: (() => void)[] = []
  for (const name of TEMPLATES) {
    const shader = ShaderLib[name]
    const frag = shader.fragmentShader
    const vert = shader.vertexShader
    if (!frag.includes(PARS) || !frag.includes(FOG) || shader.uniforms.uLowAir) continue
    if (own && (!vert.includes(PARS_V) || !vert.includes(FOG_V))) continue
    shader.uniforms.uLowAir = uniform
    shader.fragmentShader = frag.replace(PARS, PARS + pars).replace(FOG, body + FOG)
    if (own) shader.vertexShader = vert.replace(PARS_V, PARS_V + vertexPars).replace(FOG_V, FOG_V + vertexMain)
    undo.push(() => {
      if (shader.uniforms.uLowAir !== uniform) return
      delete shader.uniforms.uLowAir
      shader.fragmentShader = shader.fragmentShader.replace(pars, '').replace(body, '')
      if (own) shader.vertexShader = shader.vertexShader.replace(vertexPars, '').replace(vertexMain, '')
    })
  }
  return () => {
    values.fill(0) // also silences programs either renderer already holds
    for (let i = 0; i < undo.length; i++) undo[i]()
  }
}

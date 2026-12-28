import { ShaderChunk, ShaderLib } from 'three'

// The field and the city already reconstruct world position for every fogged mesh.
// Keep the original include intact. The far land rewrites it at compile time and
// the city's skyline supplies its own distance and sun response inside it.
const PARS = '#include <fog_pars_fragment>'
const FOG = '#include <fog_fragment>'

const declarations = /* glsl */ `
#ifdef USE_FOG
  // elapsed seconds, detail, signed strength (+ field, - city), ground level
  uniform vec4 uLowAir;

  // Interpolate all four corners together. No sampler or screen-space jitter.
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

  float lowAirBank(vec3 p, vec2 wind) {
    vec2 q = (p.xz - wind) * vec2(0.093, 0.145);
    float roll = lowAirNoise(q);
    if (uLowAir.y > 0.0) {
      // A smaller, faster curl breaks up the broad banks as they drift.
      vec2 curl = mat2(1.56, 2.08, -2.08, 1.56) * q + roll * 1.3 - wind * 0.09;
      roll += (lowAirNoise(curl) - 0.5) * (0.45 * uLowAir.y);
    }
    float billow = smoothstep(0.14, 0.86, roll);
    float top = 2.3 + 2.5 * billow;
    return (0.35 + 1.24 * billow) * (1.0 - smoothstep(0.0, top, p.y - uLowAir.w));
  }
#endif
`

const layer = /* glsl */ `
#ifdef USE_FOG
  {
    #ifdef FOG_EXP2
      float power = -uLowAir.z;
    #else
      float power = uLowAir.z;
    #endif
    vec3 ray = vFogWorld - cameraPosition;
    float rangeM = length(ray);
    // Leave both fighters and their contact shadows in clear air. Skip the
    // noise entirely above the layer and on the near side of the arena.
    if (power > 0.0 && rangeM > 12.0 && min(vFogWorld.y, cameraPosition.y) < uLowAir.w + 4.8) {
      float pathM = rangeM - 12.0;
      vec3 span = ray * (pathM / rangeM);
      vec2 wind = uLowAir.x * vec2(0.64, 0.21);
      // Integrate only the part of the ray in front of the visible surface.
      // Bias the single phone sample toward the floor on a descending ray.
      float density = lowAirBank(vFogWorld - span * 0.22, wind);
      if (uLowAir.y > 0.0) {
        float closer = lowAirBank(vFogWorld - span * 0.76, wind);
        density = mix(density, closer, 0.42 * uLowAir.y);
      }
      float depthM = min(115.0, pathM) * smoothstep(0.0, 16.0, pathM);
      float veil = power * (1.0 - exp(-0.024 * depthM * density));
      // Colour in the same space as the scene fog. Multiply so night stays dark.
      vec3 scatter = fogColor * mix(vec3(0.82, 0.92, 1.0), vec3(1.06, 1.02, 0.96),
                                    smoothstep(0.1, 1.4, density));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, scatter, veil);
    }
  }
#endif
`

// The game mounts features before compileAsync. Patch the common mesh templates
// once there, so new terrain cells, instanced crowds and both renderers pick up
// the same layer without walking the scene or replacing material callbacks.
// Three's UniformsUtils.clone shares typed arrays, even across program variants.
export function installLayer(values: Float32Array): () => void {
  if (!ShaderChunk.fog_pars_fragment.includes('vFogWorld')) throw new Error('Missing world position for low air')
  const uniform = { value: values }
  const undo: (() => void)[] = []
  for (const name of ['standard', 'physical', 'lambert', 'phong', 'basic', 'toon', 'matcap']) {
    const shader = ShaderLib[name]
    const source = shader.fragmentShader
    if (!source.includes(PARS) || !source.includes(FOG) || shader.uniforms.uLowAir) continue
    shader.uniforms.uLowAir = uniform
    shader.fragmentShader = source.replace(PARS, PARS + declarations).replace(FOG, layer + FOG)
    undo.push(() => {
      if (shader.uniforms.uLowAir !== uniform) return
      delete shader.uniforms.uLowAir
      shader.fragmentShader = shader.fragmentShader.replace(declarations, '').replace(layer, '')
    })
  }
  return () => {
    values.fill(0) // also silence programs already held by either renderer
    for (const restore of undo) restore()
  }
}

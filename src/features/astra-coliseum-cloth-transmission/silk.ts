import { Color, type IUniform, type WebGLProgramParametersWithUniforms } from 'three'
import { CLOTH, SIDES } from '../arena-crowd-atmosphere/rules.ts'

// Green separates the yarn from the embroidery on all four dyed grounds,
// including Gale where the difference runs the other way. Work in linear RGB.
const dyes = SIDES.map(f => {
  const c = CLOTH[f]
  const dye = new Color(c.main)
  const thread = new Color(f === 'gale' ? c.dark : c.accent)
  return `vec4(${[dye.r, dye.g, dye.b, 1 / (thread.g - dye.g)].map(v => v.toFixed(5)).join(', ')})`
}).join(', ')

const varyings = /* glsl */ `
varying vec4 vClothDye; // ground colour and signed scale for embroidery coverage
varying vec3 vWeft; // column, long cut and fold depth
`

const cloth = /* glsl */ `
#include <defaultnormal_vertex>
const vec4 clothDyes[4] = vec4[4](${dyes});
vClothDye = clothDyes[int(aHang.y)];
// Depth of the same travelling fold that displaces the vertices, zero at the rail.
vWeft = vec3(aHang.yz, sin(ePh) * eAmp);
`

// The two rows meet 80 texels from the bottom. Level four is the last
// mip where every cell edge is still on a texel boundary. Keep both taps
// of the coarser bilinear footprint inside the cell, even seen edge on.
const atlas = /* glsl */ `
vec2 clothSize = vec2(textureSize(map, 0));
vec2 clothPixel = vMapUv * clothSize;
vec2 clothDx = dFdx(clothPixel), clothDy = dFdy(clothPixel);
float clothLod = clamp(0.5 * log2(max(1.0, max(dot(clothDx, clothDx), dot(clothDy, clothDy)))), 0.0, 4.0);
float clothPad = 0.501 * exp2(ceil(clothLod));
vec2 clothStart = vec2(256.0 * vWeft.x, 80.0 * vWeft.y);
vec2 clothSpan = vec2(256.0, mix(80.0, 560.0, vWeft.y));
vec2 clothAt = clothPixel - clothStart;
vec2 clothUV = (clothStart + clamp(clothAt, vec2(clothPad), clothSpan - clothPad)) / clothSize;
vec4 sampledDiffuseColor = textureLod(map, clothUV, clothLod);
diffuseColor *= sampledDiffuseColor;
`

const light = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
  // Three has already turned the moving normal to the visible face. Its
  // first directional light is the field sun, also in view space.
  vec3 clothSun = directionalLights[0].direction;
  vec3 clothKey = directionalLights[0].color;
  float elevation = dot(clothSun, viewMatrix[1].xyz);
  float behind = max(0.0, -dot(normal, clothSun));
  // The cool moon uses the same light. Fade it out along with dim weather.
  float day = smoothstep(0.25, 1.6, clothKey.r) * smoothstep(-0.32, 0.0, clothKey.r - clothKey.b);
  float lowSun = smoothstep(0.0, 0.12, elevation) * (1.0 - smoothstep(0.32, 0.96, elevation));

  vec2 edge = min(clothAt, clothSpan - clothAt);
  float sides = smoothstep(10.0, 19.0, edge.x);
  float binding = smoothstep(6.0, 13.0, edge.y);
  // The long cut has a 46 px sleeve, two cross seams and a reinforced tail.
  float panel = smoothstep(120.0, 144.0, clothAt.y) * smoothstep(46.0, 70.0, clothSpan.y - clothAt.y);
  float thin = sides * mix(binding, binding * (0.12 + 0.88 * panel), vWeft.y);
  float stitch = smoothstep(0.02, 0.55, (sampledDiffuseColor.g - vClothDye.g) * vClothDye.w);

  // A fold tucked behind its neighbours collects less sky. Keep the
  // variation attached to the cloth and soften it with the crowd motion.
  float fold = 1.0 + uClothRelief * clamp(2.6 * vWeft.z * faceDirection, -0.45, 0.35);
  float through = day * behind * behind * (0.065 + 0.565 * lowSun * lowSun) * fold;
  // A mip texel can contain both thread and dye. Never pick up the bright
  // thread colour in the transmitted light along a crest's outline.
  vec3 filtered = mix(vec3(clothKey.r), clothKey, 0.68) * min(diffuseColor.rgb, vClothDye.rgb);
  reflectedLight.directDiffuse += filtered * through * thin * (1.0 - stitch);
#endif
`

export function transmit(shader: WebGLProgramParametersWithUniforms, relief: IUniform<number>): void {
  const v = shader.vertexShader
  const f = shader.fragmentShader
  if (!v.includes('float eAmp') || !v.includes('#include <defaultnormal_vertex>')
    || !f.includes('#include <map_fragment>') || !f.includes('#include <lights_fragment_end>')) return
  shader.uniforms.uClothRelief = relief
  shader.vertexShader = varyings + v.replace('#include <defaultnormal_vertex>', cloth)
  shader.fragmentShader = varyings + 'uniform float uClothRelief;\n' + f
    .replace('#include <map_fragment>', atlas)
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + light)
}

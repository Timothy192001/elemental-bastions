import type { WebGLProgramParametersWithUniforms as Shader } from 'three'

// The authored iris atlas already has radial fibres, two sky reflections
// and a faction pigment. Cut a darker pupil well inside the warm inner rim.
// Light through the corneal dome reaches the lower iris under the upper lid.
export const iris = /* glsl */ `
  vec2 lens = (vMapUv - 0.5) * 4.74;
  float radius = length(lens);
  float aa = clamp(0.45*fwidth(radius), 0.02, 0.32);
  float visibleIris = 1.0 - smoothstep(0.99-aa,1.06+aa,radius);
  float limbus = smoothstep(0.76-aa,0.98,radius) * visibleIris;
  float pupil = 1.0 - smoothstep(0.36-aa,0.44+aa,radius);
  float rim = 1.0 - smoothstep(0.02,0.15+aa,abs(radius-0.51));
  float windowLight = smoothstep(0.22,0.65,diffuseColor.g) * (1.0-smoothstep(0.55,0.8,radius));
  float lidShadow = smoothstep(-0.68,0.28,lens.y);
  vec3 sclera = vec3(0.71,0.66,0.64) * (0.78+0.22*lidShadow)
    * (1.0-0.26*smoothstep(1.2,2.0,abs(lens.x)));
  vec3 pigment = (1.04+0.48*lidShadow) * (1.0-0.65*pupil) * vec3(1.0);
  pigment += vec3(0.46,0.27,0.08)*rim;
  pigment *= (1.0-0.56*limbus) * (0.56+0.44*lidShadow);
  diffuseColor.rgb *= mix(sclera, mix(pigment,vec3(1.0),windowLight), visibleIris);
  // Lift only the atlas reflections in shade, fading them at a distance.
  totalEmissiveRadiance += vec3(0.18,0.21,0.24)*windowLight*(1.0-smoothstep(0.08,0.32,aa));
  roughnessFactor = mix(0.34,0.15,visibleIris);
`

// Work in millimetres, on the bind mesh. The hands share the atlas.
const masks = /* glsl */ `
uniform vec3 uFaceOrigin;
varying vec3 vComplexion;
float softArea(vec2 d, vec2 size) {
  d /= size;
  float k = max(0.0, 1.0-dot(d,d));
  return k*k;
}
`
const vertex = /* glsl */ `
  vComplexion = vec3(0.0);
  {
    vec3 p = position*1000.0;
    vec2 f = vec2(abs(p.x),p.y-uFaceOrigin.y);
    if (f.x < 108.0 && abs(f.y) < 132.0) {
      float front = smoothstep(16.0,64.0,p.z);
      vec2 eye = f-vec2(uFaceOrigin.x,0.0);
      vec2 mouth = f+vec2(0.0,uFaceOrigin.z);
      float flush = front*(softArea(f-vec2(44.0,-27.0),vec2(32.0,27.0))
                            +softArea(f-vec2(0.0,-36.0),vec2(18.0,30.0)))
                  + softArea(f-vec2(79.0,-19.0),vec2(17.0,46.0));
      float relief = 0.10*softArea(eye-vec2(0.0,17.0),vec2(30.0,10.0))
                   - 0.21*softArea(eye-vec2(0.0,3.0),vec2(27.0,15.0))
                   - 0.14*softArea(mouth+vec2(0.0,13.0),vec2(21.0,8.0))
                   - 0.12*softArea(mouth-vec2(48.0,-14.0),vec2(33.0,29.0));
      float lip = softArea(mouth,vec2(27.0,10.0));
      vComplexion = vec3(flush,front*relief,front*lip);
    }
  }
`

export function complexion(sh: Shader, fine: boolean): void {
  sh.vertexShader = masks + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vertex)
  // Only the 512 tile stores slope in RG and signed dimple height in B.
  if (fine) sh.fragmentShader = sh.fragmentShader.replace('vec4 pore = texture2D(uPores, vMapUv * 12.0);', `
      vec4 pore = texture2D(uPores, vMapUv * 5.0);
      float grainHeight = pore.b - 0.5;
      pore = vec4(0.5+(pore.rg-0.5)*0.38,0.58-0.29*grainHeight,0.878+0.24*grainHeight);`)
  sh.fragmentShader = 'varying vec3 vComplexion;\n' + sh.fragmentShader
    .replace('#include <lights_physical_fragment>', `
      {
        float flush = vComplexion.x;
        float lip = vComplexion.z;
        diffuseColor.rgb *= (1.0+vComplexion.y) * (vec3(1.0)
          + vec3(0.066,-0.044,-0.036)*flush + vec3(0.13,-0.12,-0.08)*lip);
        roughnessFactor = clamp(roughnessFactor + 0.025*flush - 0.09*lip,0.38,0.78);
      }
      #include <lights_physical_fragment>`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= 1.0+vec3(0.12,0.025,0.012)*vComplexion.x;`)
}

// The hair, brows and lashes share one card atlas. Recover the along-strand
// axis from its UVs, including mirrored cards. Fade fine bands below a pixel.
export const strands = /* glsl */ `
  {
    vec2 uv = vMapUv;
    vec3 axis = dFdx(vViewPosition)*dFdy(uv.x) - dFdy(vViewPosition)*dFdx(uv.x);
    axis *= inversesqrt(max(dot(axis,axis),1e-20));
    float phase = 1450.0*uv.x + 1.7*sin(39.0*uv.y);
    float fibres = sin(phase)*(1.0-smoothstep(0.5,3.1,fwidth(phase)));
    diffuseColor.rgb *= 0.91+0.14*fibres;
    roughnessFactor = clamp(roughnessFactor - 0.06*fibres,0.39,0.78);
    #if NUM_DIR_LIGHTS > 0
      vec3 L = directionalLights[0].direction;
      vec3 H = normalize(normalize(vViewPosition)+L);
      float along = dot(axis,H);
      float gloss = max(0.0,1.0-along*along);
      gloss *= gloss;
      gloss *= gloss;
      gloss *= gloss;
      float light = max(0.0,dot(normal,L));
      reflectedLight.directSpecular += directionalLights[0].color * light * gloss
        * (0.77+0.23*fibres) * (vec3(0.009,0.007,0.006)+0.18*diffuseColor.rgb);
    #endif
  }
`

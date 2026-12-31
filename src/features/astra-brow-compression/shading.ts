import type { IUniform, WebGLProgramParametersWithUniforms as Shader } from 'three'

const begin = '#include <begin_vertex>'
const physical = '#include <lights_physical_fragment>'
const varying = 'varying vec4 vBrowFold;\n'

// Millimetres on the posed skin, before skeletal transforms. A mesh with
// no fitted face has no record and therefore no valid brow height.
const vertex = /* glsl */ `
  vBrowFold = vec4(position * 1000.0, 0.0);
  vBrowFold.y -= astraBrow.x;
  if (astraBrow.x > 1000.0) vBrowFold.w = astraBrow.y * uBrowDetail;
`

// Analytic slopes of a narrow depression with a much broader raised
// shoulder. The two sides fan out slightly and taper at different heights.
const slopes = /* glsl */ `
vec2 browSlope(vec2 p, float side, float span, float rise) {
  float y = p.y - rise;
  float t = y / span;
  float fade = max(0.0, 1.0 - t*t);
  float offset = 3.7 + 0.12*y + 0.006*y*y;
  float x = side*p.x - offset;
  float core = exp(-0.52*x*x);
  float bank = exp(-0.074*x*x);
  float height = 0.29*bank - 0.67*core;
  float slope = x*(0.6968*core - 0.04292*bank);
  return vec2(side*slope, -slope*(0.12 + 0.012*y))*fade*fade
       - vec2(0.0, 4.0*height*fade*t/span);
}
`

// Take derivatives outside divergent branches. Project the height gradient
// into the lit surface in view space, retaining the existing map and pores.
const fragment = /* glsl */ `
{
  vec2 p = vBrowFold.xy;
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec3 sx = -dFdx(vViewPosition) * 1000.0;
  vec3 sy = -dFdy(vViewPosition) * 1000.0;
  float pixel = max(length(dx), length(dy));
  float load = vBrowFold.w * (1.0 - smoothstep(0.85, 2.8, pixel));
  if (load > 0.0 && vBrowFold.z > 45.0 && abs(p.x) < 18.0 && abs(p.y) < 18.0) {
    vec2 slope = browSlope(p, 1.0, 14.0, 1.2) + 0.74*browSlope(p, -1.0, 11.6, -0.5);
    vec3 u = cross(sy, normal), v = cross(normal, sx);
    float area = dot(sx, u);
    vec3 gradient = dot(slope, dx)*u + dot(slope, dy)*v;
    normal = normalize(normal - load*sign(area)*gradient/max(abs(area), 1e-8));
  }
}
`

export function shade(sh: Shader, detail: IUniform<number>): void {
  if (!sh.vertexShader.includes(begin) || !sh.fragmentShader.includes(physical)) return
  sh.uniforms.uBrowDetail = detail
  sh.vertexShader = 'attribute vec2 astraBrow;\nuniform float uBrowDetail;\n' + varying
    + sh.vertexShader.replace(begin, begin + vertex)
  sh.fragmentShader = varying + slopes + sh.fragmentShader.replace(physical, fragment + physical)
}

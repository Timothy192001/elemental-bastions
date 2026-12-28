import { ShaderChunk, type IUniform, type WebGLProgramParametersWithUniforms as Shader } from 'three'

// Measure in millimetres before morphs and skinning. One interpolator carries
// the masks even when the rig swaps geometry for a coarser level.
const vertex = /* glsl */ `
uniform float uDermisEye;
varying vec4 vDermis;
float dermisSpot(vec2 d, vec2 radius) {
  d /= radius;
  float w = max(0.0, 1.0 - dot(d,d));
  return w*w;
}
`
const zones = /* glsl */ `
{
  vec3 p = position * 1000.0;
  vec2 f = vec2(abs(p.x), p.y - uDermisEye);
  vDermis = vec4(0.0);
  if (f.x < 110.0 && abs(f.y) < 115.0) {
    float front = smoothstep(18.0, 62.0, p.z);
    float cheek = front * dermisSpot(f-vec2(43.0,-29.0),vec2(38.0,29.0));
    float bridge = front * dermisSpot(f-vec2(0.0,-18.0),vec2(19.0,44.0));
    float tip = front * dermisSpot(f-vec2(0.0,-37.0),vec2(21.0,16.0));
    float wing = front * dermisSpot(f-vec2(12.0,-42.0),vec2(11.0,10.0));
    float forehead = front * dermisSpot(f-vec2(0.0,32.0),vec2(61.0,36.0));
    float ear = smoothstep(64.0,79.0,f.x) * (1.0-smoothstep(14.0,49.0,abs(f.y+19.0)))
              * smoothstep(-62.0,-28.0,p.z) * (1.0-smoothstep(9.0,46.0,p.z));
    vDermis = vec4(cheek, max(0.79*forehead,max(bridge,tip)),
                   max(ear,0.31*tip+0.44*wing), max(cheek,0.76*bridge+0.24*tip));
  } else if (f.x > 700.0) {
    // The little finger starts nearer the wrist. The thumb leaves
    // the palm earlier and points down in the outstretched pose.
    float row = clamp((-p.z-25.0)/25.5,0.0,3.0);
    float digits = smoothstep(801.0,865.0,f.x + 2.1*row*row);
    float thumb = smoothstep(743.0,804.0,f.x) * smoothstep(-34.0,2.0,p.z)
                * (1.0-smoothstep(1416.0,1450.0,p.y));
    vDermis.z = 0.83*max(digits,thumb);
  }
}
`

// The existing pore sample carries the height signal in alpha on both
// atlas variants. Keep the normal map and correlate pigment with its pits.
// One displaced spot per occupied cell, faded before it becomes subpixel.
const pigment = /* glsl */ `
if (uDermisDetail >= 0.0) {
  float cheek = vDermis.x;
  float oil = vDermis.y;
  float thin = vDermis.z;
  float flush = cheek + 0.66*thin;
  diffuseColor.rgb *= vec3(1.0) + vec3(0.026,-0.032,-0.022)*flush;
  roughnessFactor = mix(roughnessFactor,0.435,0.76*oil);
  roughnessFactor = mix(roughnessFactor,0.67,0.62*cheek);
  if (uDermisDetail > 0.0) {
    vec2 grid = vMapUv*79.0 + fract(uDermisEye*vec2(0.071,0.153));
    vec2 footprint = fwidth(grid);
    float resolve = 1.0-smoothstep(0.13,0.52,max(footprint.x,footprint.y));
    if (resolve*vDermis.w > 0.001) {
      vec3 h = fract(floor(grid).xyx * vec3(0.1031,0.11369,0.13787));
      h += dot(h,h.yzx+19.19);
      vec3 pick = fract((h.xxy+h.yzz)*h.zyx);
      vec2 delta = fract(grid)-0.5-(pick.xy-0.5)*0.57;
      float r = 0.09 + 0.12*pick.x;
      float fleck = (1.0-smoothstep(0.04*r*r,r*r,dot(delta,delta)))
                  * smoothstep(0.59,0.94,pick.z) * resolve * vDermis.w;
      diffuseColor.rgb *= vec3(1.0)-vec3(0.28,0.39,0.44)*fleck;
    }
    float depth = clamp(0.878-pore.a,-0.06,0.16);
    diffuseColor.rgb *= 1.0-depth*(0.22+0.32*oil);
    roughnessFactor += depth*0.18;
  }
}
`

// Only the first directional light is the sun. The city adds a second
// directional rim, so directLight at the end of the loop is not reliable.
// Use the already shadowed radiance and leave specular, sky and rim intact.
const scatter = /* glsl */ `
#if UNROLLED_LOOP_INDEX == 0
if (uDermisDetail >= 0.0) {
  float nl = dot(geometryNormal,directLight.direction);
  float thin = vDermis.z;
  float back = max(0.0,-dot(geometryViewDir,directLight.direction));
  float edge = 1.0-clamp(dot(geometryNormal,geometryViewDir),0.0,1.0);
  float transmit = thin * back * back * (0.06+0.30*edge) * max(0.0,1.0-nl);
  // Soften the terminator over a wider angle in red than in green.
  vec3 wrap = max(vec3(0.0),vec3(0.44,0.24,0.13)-abs(nl));
  vec3 scatter = wrap*wrap*vec3(0.65,0.76,0.81) * (0.65+0.18*vDermis.x);
  scatter += vec3(1.0,0.24,0.095)*transmit;
  reflectedLight.directDiffuse += directLight.color * RECIPROCAL_PI * material.diffuseColor * scatter;
}
#endif
`

const begin = '#include <begin_vertex>'
const physical = '#include <lights_physical_fragment>'
const lighting = '#include <lights_fragment_begin>'
// Expand only this shader's light loop. Keep Three's unrolling, shadow
// filtering and light counts, including the case of no directional light.
const lights = ShaderChunk.lights_fragment_begin.replace(
  /(getDirectionalLightInfo\([\s\S]*?)(RE_Direct\()/, '$1' + scatter + '$2')

export function shade(sh: Shader, eye: number, detail: IUniform<number>): void {
  if (!sh.vertexShader.includes(begin) || !sh.fragmentShader.includes(physical)
      || !sh.fragmentShader.includes(lighting) || !sh.uniforms.uPores) return
  sh.uniforms.uDermisEye = { value: eye }
  sh.uniforms.uDermisDetail = detail
  sh.vertexShader = vertex + sh.vertexShader.replace(begin, begin + zones)
  sh.fragmentShader = 'uniform float uDermisEye, uDermisDetail;\nvarying vec4 vDermis;\n'
    + sh.fragmentShader.replace(physical, pigment + physical).replace(lighting, lights)
}

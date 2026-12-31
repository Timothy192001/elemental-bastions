// How the ribbon behind a thrown move is painted (the ribbon itself is combat-trails-sparks'): Flame as it was, Tide torn spray,
// Stone dust, Gale wisps. What it is made of stays where it was left, and thins out there: `birth` is one number for one spot.
import { FLOW_GLSL } from '../../game/element-glsl.ts'
import { FLYING } from '../combat-trails-sparks/ribbons.ts'

export const WAKE_FRAGMENT = /* glsl */ `
uniform float uLit;
uniform float uTime;
varying vec4 vLook; // age 0-1, across -1..1, alpha, faction
${FLOW_GLSL}
void main() {
  float u = clamp(vLook.x, 0.0, 1.0), v = clamp(vLook.y, -1.0, 1.0), off = abs(v), f = vLook.w;
  float birth = uTime - u * ${FLYING.life.toFixed(2)};
  float a, cover;
  vec3 c;
  if (f < 0.5) {
    // Flame: tongues that burn away from the edges, white-hot only close behind the fire itself
    float n = ebNoise(vec2(u * 0.55 - uTime * 0.9, v * 0.15)).r;
    float body = smoothstep(0.0, 0.16, n + 0.52 - u * 0.95 - off * 0.5);
    float core = (1.0 - smoothstep(0.05, 0.42, off)) * (1.0 - u) * (1.0 - u);
    c = ebFire(clamp(0.78 - u * 0.55 - off * 0.24 + core * 0.35, 0.0, 1.0));
    a = max(body * 0.9 * (1.0 - u * u), core);
    cover = 0.5;
  } else if (f < 1.5) {
    // Tide: spray torn into drops, more holes than water the older it is
    float n = ebNoise(vec2(birth * 1.9, v * 0.16 + 0.31)).r;
    float drop = ebNoise(vec2(birth * 6.1, v * 0.5 + 0.77)).g;
    float torn = smoothstep(0.42 + u * 0.3, 0.6 + u * 0.3, n * 0.55 + drop * 0.45 + 0.12);
    float foam = smoothstep(0.55, 0.75, drop);
    c = mix(vec3(0.16, 0.44, 0.52), vec3(0.8, 0.94, 0.97), foam) * uLit;
    a = torn * (1.0 - smoothstep(0.35, 1.0, off)) * mix(0.34, 0.6, foam) * (1.0 - u);
    cover = 0.9;
  } else if (f < 2.5) {
    // Stone: dust and grit shaken off the rock. It shines by nothing but the day
    float n = ebNoise(vec2(birth * 3.6, v * 0.19 + 0.53)).r;
    float fine = ebNoise(vec2(birth * 9.0, v * 0.46 + 0.19)).g;
    float puff = smoothstep(0.3 + u * 0.24, 0.66 + u * 0.24, n * 0.6 + fine * 0.4 + 0.24 - off * off * 0.4);
    float grit = smoothstep(0.7, 0.78, ebNoise(vec2(birth * 23.0, v * 0.9 + 0.4)).b) * (1.0 - smoothstep(0.3, 0.8, off));
    c = mix(mix(vec3(0.17, 0.13, 0.085), vec3(0.5, 0.41, 0.29), n * 0.5 + fine * 0.5), vec3(0.07, 0.055, 0.04), grit * 0.85) * uLit;
    a = max(puff * 0.85, grit * 0.8) * (1.0 - smoothstep(0.5, 1.0, off)) * (1.0 - u) * smoothstep(0.0, 0.06, u);
    cover = 1.0;
  } else {
    // Gale: soft strands of air drawn out along the way it went
    vec2 wind = ebStreak(vec2(birth * 0.62, 0.0), vec2(v * 0.34, 0.1));
    c = mix(vec3(0.5, 0.66, 0.72), vec3(1.0, 1.1, 1.12), wind.y) * uLit;
    a = (wind.x * 0.3 + wind.y * 0.34) * (1.0 - smoothstep(0.25, 1.0, off)) * (1.0 - u) * smoothstep(0.0, 0.1, u);
    cover = 0.6;
  }
  a *= clamp(vLook.z, 0.0, 1.0);
  if (a < 0.004) discard;
  // (held within its bounds: one pixel far too bright whitens the bloom round it)
  gl_FragColor = vec4(clamp(c, 0.0, 4.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`

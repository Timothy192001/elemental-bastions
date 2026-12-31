// The two programs of the battlefield atmosphere. Every card moves by itself from the clock and its own numbers, so a frame
// writes uniforms only (and the few soldiers' dust and far impacts of the ring). Colours are premultiplied: a fire's glow
// is added (alpha 0), smoke and dust lie over what is behind them, in one draw.
import { KIND, KINDS } from './rules.ts'

const KINDS_GLSL = /* glsl */ `
#define K_SMOKE ${KIND.smoke}.0
#define K_FIRE ${KIND.fire}.0
#define K_EMBER ${KIND.ember}.0
#define K_HAZE ${KIND.haze}.0
#define K_DUST ${KIND.dust}.0
#define K_ASH ${KIND.ash}.0
#define K_BIRD ${KIND.bird}.0
#define K_KICK ${KIND.kick}.0
#define K_FLASH ${KIND.flash}.0
#define K_BURST ${KIND.burst}.0
#define KINDS ${KINDS}
`

/** Fog of the scene (Fog or FogExp2), the clock, the sun and the air. */
const COMMON = /* glsl */ `
${KINDS_GLSL}
uniform float uTime;
uniform vec2 uWind;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbCol;
uniform vec3 uFire;
uniform float uFlap;
uniform sampler2D uNoise;
#ifdef USE_FOG
  uniform vec3 fogColor;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
float ebHash(float n) { return fract(sin(n) * 43758.5453123); }
`

export const cardVertex = /* glsl */ `
${COMMON}
attribute vec4 aPos;
attribute vec4 aA;
attribute vec4 aB;
uniform float uKeep[KINDS];
uniform vec3 uAshBox;
varying vec2 vUv;
varying vec4 vInfo;   // kind, age 0-1, strength, seed
varying vec4 vLook;   // kind's own: darkness, fire light, flap, warmth
varying vec3 vSunV;
varying float vDist;

void main() {
  float kind = aPos.w;
  float seed = aA.x, size = aA.y, life = aA.z, phase = aA.w;
  vec3 p = aPos.xyz;
  vUv = position.xy * 2.0;
  vec2 corner = vUv;
  float age = 0.0, strength = 1.0, spin = seed * 6.2832;
  vec2 scale = vec2(size);
  vec4 look = vec4(0.0);
  bool axial = false;
  bool hide = seed >= uKeep[int(kind + 0.5)];
  float nearA = 0.0, nearB = 0.0;

  if (kind == K_SMOKE || kind == K_DUST) {
    // a loop: rises, slows, widens and leans downwind, then is let go again with new jitter
    float cyc = uTime / life + phase;
    age = fract(cyc);
    float n = floor(cyc);
    float j1 = ebHash(seed * 91.7 + n * 7.31), j2 = ebHash(seed * 37.3 + n * 3.17), j3 = ebHash(seed * 13.9 + n * 5.71);
    float height = aB.x, lean = aB.y;
    float up = age * (1.3 - 0.3 * age);
    p.y += height * up;
    float carried = life * age * (0.35 + 0.65 * age) * lean;
    p.xz += uWind * carried + (vec2(j1, j2) - 0.5) * size * (0.5 + 1.6 * age);
    float grow = kind == K_SMOKE ? 0.4 + 2.1 * age : 0.55 + 1.3 * age;
    scale = vec2(size * grow * (0.8 + 0.4 * j3));
    strength = aB.w * smoothstep(0.0, kind == K_SMOKE ? 0.07 : 0.18, age) * (1.0 - age) * (1.0 - 0.45 * age);
    spin += (j1 - 0.5) * 2.0 * age + j3 * 6.2832;
    look.x = aB.z;
    // the fire under a column lights its foot
    look.y = kind == K_SMOKE ? (1.0 - smoothstep(0.0, 0.22, age)) : 0.0;
    nearA = kind == K_SMOKE ? 7.0 : 3.5;
    nearB = kind == K_SMOKE ? 22.0 : 10.0;
  } else if (kind == K_FIRE) {
    // the glow of a fire: wide and low, flickering
    float f = 0.72 + 0.18 * sin(uTime * 7.3 + seed * 40.0) * sin(uTime * 2.9 + seed * 9.0) + 0.1 * sin(uTime * 17.0 + seed * 3.0);
    scale = vec2(size * aB.y, aB.z);
    p.y += aB.z * 0.3;
    strength = aB.x * f;
    nearA = 4.0;
    nearB = 9.0;
  } else if (kind == K_EMBER) {
    float cyc = uTime / life + phase;
    age = fract(cyc);
    float n = floor(cyc);
    float j1 = ebHash(seed * 51.3 + n * 9.1), j2 = ebHash(seed * 17.7 + n * 4.3);
    float a = j1 * 6.2832 + age * 3.0;
    p.xz += vec2(cos(a), sin(a)) * aB.x * (0.3 + 0.7 * j2) + uWind * life * age * 0.8;
    p.y += aB.y * age * (0.6 + 0.4 * j2) + 1.0;
    scale = vec2(size * (1.0 - 0.6 * age));
    strength = aB.w * smoothstep(0.0, 0.08, age) * (1.0 - age) * (0.6 + 0.4 * sin(uTime * 13.0 + seed * 50.0));
    nearA = 1.5;
    nearB = 4.0;
  } else if (kind == K_HAZE) {
    // a low bank, upright and turned to the eye about its own axis; its foot is in the ground
    axial = true;
    scale = vec2(size, life * aB.x);
    strength = aB.y;
    corner.y = corner.y * 0.5 + 0.5;
    look.w = phase;
    nearA = 40.0;
    nearB = 105.0;
  } else if (kind == K_ASH) {
    // flakes in a box that goes with the eye, drifting down the wind
    vec3 box = uAshBox;
    vec3 drift = vec3(uWind.x * 0.7, -0.42, uWind.y * 0.7) * uTime;
    drift.x += sin(uTime * 0.7 + seed * 20.0) * 0.6;
    vec3 at = mod(aB.xyz + drift - cameraPosition + box * 0.5, box);
    p = cameraPosition + at - box * 0.5;
    vec3 edge = min(at, box - at) / box;
    strength = smoothstep(0.0, 0.12, min(min(edge.x, edge.y), edge.z));
    spin = seed * 6.2832 + uTime * (1.5 + 2.0 * seed);
    scale = vec2(size, size * (0.45 + 0.55 * abs(sin(uTime * 2.3 + seed * 30.0))));
    look.x = aB.w;
    nearA = 1.2;
    nearB = 3.0;
  } else if (kind == K_BIRD) {
    // a flock wheels over the field; each bird keeps a loose place in it
    float r = aB.x;
    float a = phase * 6.2832 + uTime * life / r;
    p.xz += vec2(cos(a), sin(a)) * r + vec2(aB.y, aB.z);
    p.y += sin(uTime * 0.23 + seed * 6.0) * 3.0 + aB.z;
    float beat = sin(uTime * 8.5 + seed * 40.0);
    look.z = mix(0.15, beat, uFlap * step(0.35, fract(uTime * 0.11 + seed)));
    spin = 0.0;
    scale = vec2(size, size * 0.5);
    nearA = 3.0;
    nearB = 8.0;
  } else {
    // the ring: soldiers' dust and far impacts, from their birth
    age = (uTime - phase) / life;
    hide = hide || age < 0.0 || age > 1.0;
    if (kind == K_KICK) {
      p.y += 0.25 + 1.2 * sqrt(max(age, 0.0)) * size;
      p.xz += aB.xy * life * age * (1.0 - 0.5 * age) + uWind * life * age * 0.4;
      scale = vec2(size * (0.5 + 1.5 * age));
      strength = aB.w * smoothstep(0.0, 0.12, age) * (1.0 - age) * (1.0 - age);
      look.x = aB.z;
      nearA = 2.0;
      nearB = 5.5;
    } else if (kind == K_FLASH) {
      scale = vec2(size * (0.55 + 0.6 * age));
      p.y += size * 0.25;
      strength = (1.0 - age) * (1.0 - age);
      nearA = 10.0;
      nearB = 20.0;
    } else {
      // K_BURST: a fountain of earth that falls back (b3 < 0.5), or smoke that climbs and spreads
      float t = age * life;
      if (aB.w < 0.5) {
        p += vec3(aB.x, aB.y, aB.z) * t;
        p.y -= 4.9 * t * t;
        p.y = max(p.y, aPos.y + size * 0.3);
        scale = vec2(size * (0.6 + 1.1 * age));
        strength = smoothstep(0.0, 0.05, age) * (1.0 - age) * 0.9;
        look.x = 0.6;
      } else {
        float up = age * (1.6 - 0.6 * age);
        p.xz += vec2(aB.x, aB.z) * t * 0.6 + uWind * t * 0.7;
        p.y += aB.y * life * 0.42 * up;
        scale = vec2(size * (0.5 + 2.2 * age));
        strength = smoothstep(0.0, 0.06, age) * (1.0 - age) * 0.8;
        look.x = 0.25;
        look.y = 1.0 - smoothstep(0.0, 0.15, age);
      }
      nearA = 6.0;
      nearB = 15.0;
    }
  }

  // (from the card's middle: its four corners agree on whether it is drawn)
  float middle = length((viewMatrix * vec4(p, 1.0)).xyz);
  strength *= smoothstep(nearA, nearB, middle);
  hide = hide || strength < 0.002;
  vec4 mv;
  if (axial) {
    vec2 to = p.xz - cameraPosition.xz;
    vec2 side = normalize(vec2(-to.y, to.x) + 1e-5);
    vec3 w = p + vec3(side.x * corner.x * scale.x * 0.5, corner.y * scale.y, side.y * corner.x * scale.x * 0.5);
    mv = viewMatrix * vec4(w, 1.0);
  } else {
    mv = viewMatrix * vec4(p, 1.0);
    float c = cos(spin), s = sin(spin);
    vec2 q = vec2(corner.x * c - corner.y * s, corner.x * s + corner.y * c);
    mv.xy += q * scale * 0.5;
  }
  vDist = length(mv.xyz);
  vInfo = vec4(kind, age, strength, seed);
  vLook = look;
  vSunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
  gl_Position = projectionMatrix * mv;
  if (hide) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`

export const cardFragment = /* glsl */ `
${COMMON}
uniform vec3 uDust;
varying vec2 vUv;
varying vec4 vInfo;
varying vec4 vLook;
varying vec3 vSunV;
varying float vDist;

vec3 airColor() {
  #ifdef USE_FOG
    return fogColor;
  #else
    return uAmbCol;
  #endif
}

float fogShare() {
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float k = fogDensity * vDist;
      return 1.0 - exp(-k * k);
    #else
      return smoothstep(fogNear, fogFar, vDist);
    #endif
  #else
    return 0.0;
  #endif
}

void main() {
  float kind = vInfo.x, age = vInfo.y, strength = vInfo.z, seed = vInfo.w;
  float r = length(vUv);
  vec3 col = vec3(0.0);
  float a = 0.0;
  bool glow = false;
  vec3 airCol = airColor();
  if (kind == K_FIRE || kind == K_FLASH || kind == K_EMBER) {
    glow = true;
    if (kind == K_FIRE) {
      vec2 q = vec2(vUv.x, vUv.y * 1.6 + 0.55);
      float n = texture2D(uNoise, vec2(vUv.x * 0.6 + seed * 7.0, vUv.y * 0.4 - uTime * 0.21)).r;
      float g = exp(-dot(q, q) * 2.4) * (0.75 + 0.5 * n);
      col = mix(uFire * vec3(1.0, 0.45, 0.16), uFire * vec3(1.0, 0.82, 0.5), g) * g * 2.2;
    } else if (kind == K_EMBER) {
      float g = exp(-r * r * 9.0);
      col = uFire * vec3(1.0, 0.62, 0.25) * g * 3.0;
    } else {
      float g = exp(-r * r * 3.2);
      col = mix(vec3(1.0, 0.48, 0.16), vec3(1.0, 0.92, 0.74), g) * g * 5.0;
    }
    col *= strength;
  } else if (kind == K_HAZE) {
    float u = vUv.x * 0.5 + 0.5, v = vUv.y * 0.5 + 0.5;
    float n = texture2D(uNoise, vec2(u * 2.3 + vLook.w * 5.0 + uTime * 0.003, v * 0.55 + vLook.w)).g;
    a = pow(1.0 - v, 1.6) * smoothstep(0.0, 0.3, u) * smoothstep(1.0, 0.7, u) * (0.55 + 0.75 * n) * strength;
    // toward the sun the haze takes its warmth, away from it the sky's blue-grey
    col = airCol * (1.0 + 0.25 * max(0.0, vSunV.z * -1.0)) + uSunCol * 0.08;
  } else if (kind == K_BIRD) {
    vec2 q = vec2(abs(vUv.x), vUv.y * 2.0);
    vec2 tip = vec2(0.96, 0.85 * vLook.z + 0.1);
    vec2 h = tip * clamp(dot(q, tip) / dot(tip, tip), 0.0, 1.0);
    float d = length(q - h);
    float w = mix(0.2, 0.05, clamp(q.x, 0.0, 1.0));
    a = (1.0 - smoothstep(w, w + 0.1, d)) + (1.0 - smoothstep(0.1, 0.2, length(q - vec2(0.0, 0.05))));
    a = clamp(a, 0.0, 1.0) * strength;
    col = uAmbCol * 0.12;
  } else if (kind == K_ASH) {
    float n = texture2D(uNoise, vUv * 0.3 + seed * 11.0).r;
    a = (1.0 - smoothstep(0.35, 0.85, r + (n - 0.5) * 0.6)) * strength * 0.85;
    if (vLook.x < 0.09) {
      // a few still glow
      glow = true;
      col = uFire * vec3(1.0, 0.5, 0.18) * a * 2.4 * (0.5 + 0.5 * sin(uTime * 5.0 + seed * 70.0));
    } else col = mix(uAmbCol, uSunCol, 0.25) * 0.22;
  } else {
    // smoke and dust: a soft billow, lit on the sun's side, darker where it is thick
    float drift = uTime * 0.02;
    vec4 n1 = texture2D(uNoise, vUv * 0.32 + vec2(seed * 7.1, seed * 3.7 + drift));
    vec4 n2 = texture2D(uNoise, vUv * 0.9 + vec2(seed * 2.3 - drift, seed * 5.9) + n1.rg * 0.2);
    float edge = r + (n1.r - 0.5) * 0.62 + (n2.g - 0.5) * 0.3;
    float body = 1.0 - smoothstep(0.32, 1.0, edge);
    a = body * strength;
    vec3 nrm = normalize(vec3(vUv * 0.85 + (n1.rg - 0.5) * 0.7, 0.55));
    float lit = clamp(dot(nrm, vSunV) * 0.62 + 0.42, 0.0, 1.0);
    // light through the thin rim when the eye looks toward the sun
    float through = pow(max(0.0, -vSunV.z), 6.0) * (1.0 - body) * 0.8;
    float dark = vLook.x;
    vec3 albedo;
    if (kind == K_SMOKE) albedo = mix(vec3(dark), vec3(dark * 1.9 + 0.12, dark * 1.8 + 0.1, dark * 1.7 + 0.09), age);
    else if (kind == K_BURST && dark > 0.5) albedo = uDust * 0.62;
    else if (kind == K_BURST) albedo = vec3(0.24, 0.22, 0.21);
    else albedo = uDust;
    float shade = 0.72 + 0.28 * n2.b;
    col = albedo * (uAmbCol * shade + uSunCol * (lit + through));
    col += uFire * vec3(1.0, 0.42, 0.12) * vLook.y * 1.6 * (1.0 - r);
  }
  float f = fogShare();
  if (glow) {
    col *= 1.0 - 0.8 * f;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb, 0.0);
    return;
  }
  col = mix(col, airCol, f * 0.85);
  if (a < 0.003) discard;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`

/** The cloud banks low round the sky: drawn at the far plane, after the sky and before the far hills. */
export const bandVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 at = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  at.z = at.w * 0.99999;
  gl_Position = at;
}`

export const bandFragment = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uSun, uHorizon, uMid, uGlow, uCloudLit, uCloudShade;
uniform vec3 uSmoke;
uniform float uLight, uTime, uDetail, uPall;
varying vec3 vDir;
vec3 lin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float u = atan(d.z, d.x) / 6.2831853 + 0.5;
  vec2 sunXZ = normalize(uSun.xz + 1e-5);
  float toward = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), sunXZ);
  float sd = clamp(dot(d, uSun), 0.0, 1.0);
  float drift = uTime * 0.0009;

  // towering banks: their tops rise and fall round the sky, their feet lie flat on a haze line
  float t1 = texture2D(uNoise, vec2(u * 5.0 + drift, 0.17)).r;
  float t2 = texture2D(uNoise, vec2(u * 17.0 - drift * 2.0, 0.61)).g;
  float top = 0.035 + 0.16 * t1 * t1 + 0.05 * t2;
  float foot = 0.012 + 0.012 * t2;
  vec4 b1 = texture2D(uNoise, vec2(u * 23.0 + drift * 3.0, h * 7.0));
  vec4 b2 = uDetail > 0.5 ? texture2D(uNoise, vec2(u * 61.0 - drift * 4.0, h * 19.0) + b1.rg * 0.12) : vec4(0.5);
  float billow = (b1.r - 0.5) * 0.06 + (b2.g - 0.5) * 0.03;
  float inBank = smoothstep(foot - 0.01, foot + 0.02, h) * (1.0 - smoothstep(top - 0.025, top + 0.004, h + billow));
  float mass = inBank * smoothstep(0.18, 0.42, t1 + 0.25 * b1.b);
  // light: tops and the sun's side gold, feet and the far side in the cool shade, a bright lip near the sun
  float up = clamp((h - foot) / max(0.02, top - foot), 0.0, 1.0);
  float light = clamp(0.18 + 0.55 * up * (0.45 + 0.55 * toward) + 0.35 * pow(sd, 6.0) + 0.12 * b1.a, 0.0, 1.0);
  vec3 cloud = mix(uCloudShade * 0.86, uCloudLit, light);
  float lip = (1.0 - smoothstep(0.0, 0.035, abs(h + billow - top))) * pow(toward, 3.0) * 0.35;
  cloud += uGlow * lip;

  // a pall of smoke from the burning country, low and brown-grey, thickest away from the sun
  float pall = texture2D(uNoise, vec2(u * 9.0 - drift * 1.5, h * 3.0 + 0.3)).b;
  float smoke = (1.0 - smoothstep(0.0, 0.07 + 0.05 * pall, h)) * smoothstep(-0.02, 0.006, h) * (0.35 + 0.65 * pall) * uPall;
  // streaks high up
  float s = texture2D(uNoise, vec2(u * 3.0 + drift * 0.5, h * 1.2)).r;
  float streak = smoothstep(0.62, 0.8, s) * smoothstep(0.2, 0.3, h) * (1.0 - smoothstep(0.38, 0.5, h)) * 0.45;
  vec3 streakCol = mix(uCloudShade, uCloudLit, 0.4 + 0.6 * toward);

  vec3 col = cloud;
  float a = mass * 0.92;
  col = mix(col, streakCol, streak * (1.0 - a));
  a = a + streak * (1.0 - a);
  vec3 smokeCol = mix(uSmoke * (0.55 + 0.45 * toward), uHorizon * 0.8, 0.35);
  col = mix(col, smokeCol, smoke * (1.0 - 0.5 * a));
  a = a + smoke * (1.0 - a);
  // far air: the feet of everything sink into the horizon's colour
  float far = 1.0 - smoothstep(0.0, 0.11, h);
  col = mix(col, mix(uHorizon, uMid, 0.3 * (1.0 - toward)), far * 0.55);
  a *= smoothstep(-0.03, 0.0, h);
  if (a < 0.004) discard;
  vec3 radiance = lin(col) * uLight;
  gl_FragColor = vec4(radiance, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`

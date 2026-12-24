// The loading scene's shaders (WebGL2). Colours are linear light; `COMPOSITE` brings them to the screen.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`

/** What every shader that draws into the scene shares. */
const COMMON = `
uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uCam;
uniform float uTime;
uniform vec3 uFireP; uniform vec3 uFireC;
uniform vec3 uTideP; uniform vec3 uTideC;
uniform vec3 uHitP; uniform vec3 uHitC;
uniform float uBolt;
uniform sampler2D uNoise;
const vec3 SUN = vec3(0.1, 0.2, -0.975);
const vec3 SUN_C = vec3(2.7, 1.15, 0.45);
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec3 bez(vec3 a, vec3 b, vec3 c, float s) { return mix(mix(a, b, s), mix(b, c, s), s); }
vec3 lamp(vec3 P, vec3 N, vec3 V, vec3 alb, vec3 at, vec3 col, float gloss) {
  vec3 d = at - P;
  float r2 = dot(d, d);
  vec3 L = d / sqrt(r2 + 1e-4);
  float fall = 1.0 / (1.0 + 0.42 * r2);
  float wrap = max(0.0, dot(N, L) * 0.75 + 0.25);
  float rim = pow(1.0 - max(0.0, dot(N, V)), 3.0) * max(0.0, dot(N, L) * 0.5 + 0.5);
  float spec = pow(max(0.0, dot(N, normalize(L + V))), 38.0) * gloss;
  return col * fall * (alb * wrap + rim * 0.1 + spec);
}
vec3 light(vec3 P, vec3 N, vec3 V, vec3 alb, float rimK, float gloss) {
  vec3 c = alb * mix(vec3(0.04, 0.026, 0.034), vec3(0.1, 0.12, 0.25), N.y * 0.5 + 0.5);
  float nv = max(0.0, dot(N, V));
  // the low sun stands behind them: it only catches what is turned away from us
  float edge = pow(1.0 - nv, 2.6) * smoothstep(-0.25, 0.55, dot(N, SUN) + N.y * 0.25);
  c += SUN_C * (alb * max(0.0, dot(N, SUN)) * 0.7 + edge * rimK);
  c += lamp(P, N, V, alb, uFireP, uFireC, gloss) + lamp(P, N, V, alb, uTideP, uTideC, gloss) + lamp(P, N, V, alb, uHitP, uHitC, gloss);
  c += uBolt * vec3(0.55, 0.65, 1.0) * (alb * (0.25 + max(0.0, N.y)) + pow(1.0 - nv, 3.0) * 0.25);
  return c;
}
`

export const SKY_VS = `${HEAD}
out vec2 vP;
void main() {
  vP = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(vP, 1.0, 1.0);
}`

export const SKY_FS = `${HEAD}${COMMON}
in vec2 vP;
uniform vec4 uLens; // half width and height of the view at distance 1, upward shift, bolt place
uniform mat3 uBasis;
out vec4 o;
void main() {
  vec3 d = uBasis * vec3(vP.x * uLens.x, (vP.y - uLens.z) * uLens.y, -1.0);
  float a = d.x / -d.z;
  float e = d.y / -d.z;
  float sa = (a - 0.1) * 0.8;
  float se = e - 0.13;
  float sun = exp(-(sa * sa * 9.0 + se * se * 46.0));
  vec3 c = mix(vec3(0.21, 0.075, 0.06), vec3(0.03, 0.026, 0.07), smoothstep(-0.02, 0.3, e));
  c = mix(c, vec3(0.006, 0.01, 0.032), smoothstep(0.12, 0.55, e));
  c += vec3(0.95, 0.34, 0.09) * sun + vec3(2.4, 1.5, 0.8) * exp(-(sa * sa * 120.0 + se * se * 260.0));
  // storm clouds, flat above us and streaming away towards the light
  vec2 q = vec2(a, 0.55) / (e + 0.3);
  q.x += uTime * 0.018;
  float n1 = texture(uNoise, q * 0.16).r;
  float n2 = texture(uNoise, q * 0.43 + vec2(uTime * 0.012, 0.3)).g;
  float n3 = texture(uNoise, q * 1.3 - vec2(uTime * 0.02, 0.0)).b;
  float n = n1 * 0.56 + n2 * 0.3 + n3 * 0.14;
  float lit = texture(uNoise, q * 0.16 + vec2(-sa, 0.35) * 0.055).r * 0.56 + n2 * 0.3 + n3 * 0.14;
  float cover = smoothstep(0.32, 0.55, n) * smoothstep(0.02, 0.16, e);
  float edge = clamp((n - lit) * 4.0 + 0.25, 0.0, 1.0) * (1.0 - smoothstep(0.55, 0.75, n) * 0.7);
  vec3 cloud = vec3(0.01, 0.011, 0.024) + mix(vec3(0.1, 0.09, 0.17), vec3(0.72, 0.23, 0.08), exp(-(sa * sa * 2.6 + se * se * 9.0))) * edge * (0.24 + 1.2 * exp(-(sa * sa * 3.0 + se * se * 7.0)));
  // lightning: it lights the clouds from within, then the stroke itself
  float ba = a - uLens.w;
  cloud += uBolt * vec3(0.5, 0.6, 1.1) * exp(-ba * ba * 14.0) * (0.25 + n3 * 1.1) * smoothstep(0.1, 0.5, e);
  c = mix(c, cloud, cover * 0.94);
  if (uBolt > 0.01) {
    float z = (texture(uNoise, vec2(e * 0.5, 0.17)).g - 0.5) * 0.2 + (texture(uNoise, vec2(e * 2.6, 0.63)).b - 0.5) * 0.09 + (texture(uNoise, vec2(e * 7.0, 0.31)).b - 0.5) * 0.035;
    float w = abs(ba - z);
    float w2 = abs(ba - z - (0.45 - e) * 0.42 * (0.7 + z));
    float s = 0.000011 / (w * w + 0.0000025) + step(e, 0.42) * 0.0000022 / (w2 * w2 + 0.0000014);
    c += uBolt * vec3(0.8, 0.88, 1.3) * min(s, 7.0) * smoothstep(0.0, 0.06, e);
  }
  // two ranges of mountains in the haze
  float m1 = 0.045 + (texture(uNoise, vec2(a * 0.32 + 0.1, 0.4)).r - 0.4) * 0.2 + (texture(uNoise, vec2(a * 1.7, 0.8)).b - 0.5) * 0.025;
  float m2 = 0.0 + (texture(uNoise, vec2(a * 0.5 + 0.6, 0.1)).g - 0.4) * 0.17 + (texture(uNoise, vec2(a * 2.3, 0.2)).b - 0.5) * 0.02;
  vec3 haze = vec3(0.27, 0.1, 0.07) * (0.4 + 1.3 * sun);
  c = mix(c, haze * 0.62 + vec3(0.02, 0.015, 0.05), smoothstep(0.004, -0.004, e - m1));
  c = mix(c, haze * 0.33 + vec3(0.012, 0.01, 0.03), smoothstep(0.004, -0.004, e - m2));
  c = mix(c, haze * 0.8, smoothstep(0.0, -0.16, e) * 0.8);
  o = vec4(c, 1.0);
}`

export const STONE_VS = `${HEAD}${COMMON}
layout(location = 0) in vec3 aP;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec4 aUv;
layout(location = 3) in vec2 aK;
out vec3 vP; out vec3 vN; out vec4 vUv; flat out vec2 vK;
void main() {
  vP = aP; vN = aN; vUv = aUv; vK = aK;
  gl_Position = uProj * uView * vec4(aP, 1.0);
}`

export const STONE_FS = `${HEAD}${COMMON}
in vec3 vP; in vec3 vN; in vec4 vUv; flat in vec2 vK;
out vec4 o;
void main() {
  vec3 V = normalize(uCam - vP);
  vec3 N = normalize(vN);
  if (vK.x < 0.5) {
    vec2 q = vUv.xy + vK.y * 7.0;
    vec4 n = texture(uNoise, q * 0.42);
    vec4 f = texture(uNoise, q * 1.9);
    // chipped edges: brighter where worn, dark in the joints
    vec2 m = min(vUv.xy, vUv.zw - vUv.xy);
    float rim = min(m.x, m.y) + (f.r - 0.5) * 0.05;
    float worn = smoothstep(0.075, 0.02, rim) * smoothstep(-0.01, 0.02, rim);
    float joint = smoothstep(0.018, 0.0, rim);
    float crack = smoothstep(0.035, 0.0, abs(n.g - 0.5)) * smoothstep(0.45, 0.7, n.r);
    vec3 alb = mix(vec3(0.15, 0.135, 0.13), vec3(0.3, 0.265, 0.235), n.r * 0.7 + f.b * 0.3) * (0.75 + vK.y * 0.4);
    alb *= 1.0 + worn * 0.6 - joint * 0.75 - crack * 0.6;
    N = normalize(N + (vec3(f.r, f.g, f.b) - 0.5) * 0.65 + (vec3(n.g, n.b, n.r) - 0.5) * 0.4);
    vec3 c = light(vP, N, V, alb, 0.16, 0.05 + 0.2 * smoothstep(0.6, 0.8, n.b));
    // the depths of the breach sink into the dark
    c *= mix(1.0, 0.25, smoothstep(-0.4, -5.0, vP.y));
    o = vec4(c, 1.0);
    return;
  }
  // the far city: dark against the sky, with a few lamps lit
  vec3 alb = vK.x > 1.5 ? vec3(0.05, 0.045, 0.06) : vec3(0.11, 0.09, 0.09);
  vec3 c = alb * (vec3(0.16, 0.15, 0.3) + uBolt * vec3(0.8, 0.95, 1.4) * (0.4 + max(0.0, N.z)));
  c += SUN_C * pow(1.0 - max(0.0, dot(N, V)), 3.0) * max(0.0, dot(N, SUN) + 0.25) * 0.22;
  if (vK.x < 1.5) {
    vec2 cell = vUv.xy / vec2(0.62, 1.05);
    vec2 f = fract(cell) - 0.5;
    float on = step(0.9, hash(dot(floor(cell), vec2(1.7, 9.1)) + floor(vK.y * 90.0)));
    c += on * vec3(2.2, 0.95, 0.3) * smoothstep(0.17, 0.1, abs(f.x)) * smoothstep(0.24, 0.17, abs(f.y));
  }
  float far = length(uCam - vP);
  float fog = 1.0 - exp(-max(0.0, far - 24.0) * 0.02);
  float low = smoothstep(6.0, -9.0, vP.y);
  float side = vP.x * 0.03;
  vec3 haze = vec3(0.3, 0.105, 0.065) * (0.22 + 0.7 * exp(-side * side * 4.0));
  o = vec4(mix(c, haze, clamp(fog * (0.36 + 0.9 * low), 0.0, 0.93)), 1.0);
}`

export const WARRIOR_VS = `${HEAD}${COMMON}
layout(location = 0) in vec4 aA; // part, along, around, blow
layout(location = 1) in vec4 aB; // half widths, folds, material
layout(location = 2) in vec4 aC; // the next ring: half widths, along; share of the way down the part
uniform vec4 uJ[48];
uniform vec3 uSide;
uniform float uSeed;
out vec3 vP; out vec3 vN; out vec3 vQ; flat out float vMat;
vec3 curve(int p, float v) {
  vec3 a = uJ[p].xyz, b = uJ[p + 1].xyz, c = uJ[p + 2].xyz;
  // limbs are drawn to their joint, cloth hangs in a soft bow
  float part = aA.x;
  float w = part >= 2.0 && part <= 3.0 ? 3.4 : part >= 6.0 && part <= 7.0 ? 3.0 : 1.0;
  float i = 1.0 - v;
  float wa = i * i, wb = 2.0 * i * v * w, wc = v * v;
  return (a * wa + b * wb + c * wc) / (wa + wb + wc);
}
vec3 at(float v, float ang, vec2 r, float blow, float fold) {
  int p = int(aA.x + 0.5) * 3;
  vec3 c = curve(p, v);
  vec3 T = normalize(curve(p, min(v + 0.03, 1.0)) - curve(p, max(v - 0.03, 0.0)) + vec3(0.0, 1e-5, 0.0));
  vec3 Z = normalize(uSide - T * dot(uSide, T));
  vec3 X = cross(T, Z);
  float s = uSeed * 6.3 + aA.x * 1.9;
  float t = uTime * 3.1;
  float f = sin(ang * 7.0 + s + v * 1.6) * 0.55 + sin(ang * 13.0 - s * 2.0 + v * 2.7 - t * 0.35) * 0.3 + sin(ang * 4.0 + s * 3.0 - t * 0.6 - v * 3.0) * 0.4;
  r *= 1.0 + fold * f;
  vec3 q = c + X * cos(ang) * r.x + Z * sin(ang) * r.y;
  // the storm runs down the cloth in waves
  float w = sin(v * 6.5 - t * 2.1 + s + ang * 0.8) + 0.45 * sin(v * 12.0 - t * 3.7 + s * 2.0 - ang * 1.6);
  return q + (X * 0.7 + Z * 0.45 * cos(t + s) + vec3(0.0, 0.35, 0.0)) * w * blow;
}
void main() {
  vec3 P = at(aA.y, aA.z, aB.xy, aA.w, aB.z);
  vec3 A = at(aC.z, aA.z, aC.xy, aA.w, aB.z) - P;
  vec3 B = at(aA.y, aA.z + 0.09, aB.xy, aA.w, aB.z) - P;
  vec3 N = cross(A, B);
  vN = N / max(length(N), 1e-7);
  vP = P;
  vQ = vec3(aA.z, aC.w, aA.x);
  vMat = aB.w;
  gl_Position = uProj * uView * vec4(P, 1.0);
}`

export const WARRIOR_FS = `${HEAD}${COMMON}
in vec3 vP; in vec3 vN; in vec3 vQ; flat in float vMat;
uniform vec3 uCloth; uniform vec3 uCloak; uniform vec3 uTrim;
uniform float uSeed;
out vec4 o;
void main() {
  vec3 V = normalize(uCam - vP);
  vec3 N = normalize(vN + 1e-5);
  if (dot(N, V) < 0.0) N = -N;
  vec4 n = texture(uNoise, vec2(vQ.x * 0.55, vQ.y * 0.5) + vQ.z * 0.21 + uSeed);
  vec4 f = texture(uNoise, vec2(vQ.x * 2.1, vQ.y * 1.3) + uSeed);
  vec3 alb = uCloth;
  float rim = 0.85, gloss = 0.0;
  if (vMat < 0.5 || vMat > 5.5) {
    alb = vMat > 5.5 ? uCloak : uCloth;
    // creases, weave, and a hem worked in the faction's own metal
    N = normalize(N + (n.rgb - 0.5) * 0.7 + (f.rgb - 0.5) * 0.28);
    alb *= 0.62 + 0.75 * n.g;
    float hem = smoothstep(0.9, 0.915, vQ.y) * smoothstep(0.985, 0.97, vQ.y);
    if (vQ.z > 10.5 && vQ.z < 11.5) hem = 0.0;
    float key = step(0.32, abs(fract(vQ.x * 5.0) - 0.5) + 0.12 * step(0.945, vQ.y));
    alb = mix(alb, uTrim, hem * (0.55 + 0.45 * key));
    gloss = hem * 0.35;
  } else if (vMat < 1.5) { alb = uCloth * 0.2 + 0.006; rim = 0.55; }
  else if (vMat < 2.5) { alb = vec3(0.075, 0.045, 0.03) * (0.7 + n.r * 0.7); gloss = 0.14; }
  else if (vMat < 3.5) { alb = mix(uCloak * 1.3, uTrim, smoothstep(0.86, 0.9, vQ.y)) * (0.55 + 0.4 * n.r); }
  else if (vMat < 4.5) { alb = vQ.z > 11.5 ? vec3(0.05, 0.026, 0.018) : vec3(0.27, 0.14, 0.09); rim = 0.3; gloss = 0.03; }
  else { o = vec4(0.004, 0.004, 0.007, 1.0); return; }
  o = vec4(light(vP, N, V, alb, rim, gloss), 1.0);
}`

export const SHARD_VS = `${HEAD}${COMMON}
layout(location = 0) in vec3 aP;
layout(location = 1) in vec4 iA;
layout(location = 2) in vec4 iB;
layout(location = 3) in vec4 iC;
uniform vec4 uGrow; // stone, ice, seconds since the burst, spiral
uniform vec3 uTa; uniform vec3 uTb; uniform vec3 uTc;
uniform float uIceHead;
out vec3 vP; out vec3 vL; flat out vec2 vK;
void main() {
  vec3 foot = iA.xyz;
  vec3 dir = normalize(iB.xyz);
  float len = iB.w, thick = iC.x, turn = iC.w;
  if (iC.y < 0.5) {
    float g = clamp(uGrow.x * 1.9 - iA.w * 1.4, 0.0, 1.0);
    // out in one blow, past the mark and back
    g = g * (1.0 + 0.5 * sin(g * 3.14159) * (1.0 - g));
    len *= g; thick *= 0.4 + 0.6 * g;
    if (g <= 0.0) len = 0.0;
  } else if (iC.y < 1.5) {
    float s = iA.x;
    foot = bez(uTa, uTb, uTc, s) + vec3(0.0, iA.y, iA.z) * 0.34;
    vec3 along = normalize(bez(uTa, uTb, uTc, s + 0.05) - bez(uTa, uTb, uTc, s));
    dir = normalize(along * 0.9 + vec3(0.0, iB.y, iB.z));
    float g = smoothstep(s, s + 0.1, uIceHead) * uGrow.y;
    len *= g; thick *= g;
  } else {
    float age = uGrow.z - iA.w * 0.12;
    float k = 1.0 - exp(-max(age, 0.0) * 1.5);
    foot += iB.xyz * k * 1.15 + vec3(-0.5 * uGrow.w, 0.0, 0.0) * age * iC.z - vec3(0.0, 0.42 * age * age, 0.0);
    turn += age * (1.0 + iC.z * 3.0);
    dir = normalize(vec3(sin(turn), cos(turn * 0.8), sin(turn * 0.6 + 1.0)));
    float g = age > 0.0 ? smoothstep(3.6, 2.6, age) : 0.0;
    thick *= g; len = iB.w * g;
  }
  vec3 X = normalize(cross(dir, abs(dir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 Z = cross(X, dir);
  float c = cos(turn), s = sin(turn);
  vec3 q = X * (aP.x * c - aP.z * s) + Z * (aP.x * s + aP.z * c);
  vP = foot + q * thick + dir * aP.y * len;
  vL = vec3(aP.xz * thick, aP.y * iB.w);
  vK = iC.yz;
  gl_Position = uProj * uView * vec4(vP, 1.0);
}`

export const SHARD_FS = `${HEAD}${COMMON}
in vec3 vP; in vec3 vL; flat in vec2 vK;
uniform vec4 uGrow;
out vec4 o;
void main() {
  vec3 V = normalize(uCam - vP);
  vec3 N = cross(dFdx(vP), dFdy(vP));
  N = N / max(length(N), 1e-9);
  if (dot(N, V) < 0.0) N = -N;
  vec4 n = texture(uNoise, vL.xz * 0.6 + vL.y * 0.35 + vK.y);
  if (vK.x > 0.5 && vK.x < 1.5) {
    float edge = pow(1.0 - max(0.0, dot(N, V)), 2.0);
    vec3 c = light(vP, normalize(N + (n.rgb - 0.5) * 0.25), V, vec3(0.2, 0.42, 0.55), 0.6, 1.3);
    o = vec4(c + vec3(0.1, 0.32, 0.46) * (0.3 + edge + n.r * 0.4), 1.0);
    return;
  }
  vec3 alb = mix(vec3(0.12, 0.105, 0.095), vec3(0.3, 0.25, 0.2), n.r);
  // beds of the rock, and the power still running in its cracks as it comes up
  alb *= 0.75 + 0.35 * step(0.5, fract(vL.z * 5.0 + n.g * 1.5));
  vec3 c = light(vP, normalize(N + (n.gbr - 0.5) * 0.5), V, alb, 0.4, 0.06);
  if (vK.x < 0.5) c += vec3(0.62, 0.95, 0.22) * smoothstep(0.045, 0.0, abs(n.b - 0.5)) * smoothstep(3.6, 0.0, vL.z) * (0.75 + 1.4 * uGrow.x * (1.0 - uGrow.x) * 4.0) * step(0.02, uGrow.x);
  c *= mix(1.25, 0.35, smoothstep(-0.4, -3.4, vP.y));
  o = vec4(c, 1.0);
}`

/** Streams of fire, water and wind: ribbons that face the camera and twine round one curve. */
export const FLOW_VS = `${HEAD}${COMMON}
layout(location = 0) in vec2 aP; // along 0..1, across -1..1
uniform vec3 uA; uniform vec3 uB; uniform vec3 uC;
uniform vec4 uFlow; // kind, head, power, width
out vec2 vS; out vec3 vP; flat out float vI;
vec3 path(float s, float i) {
  vec3 c = bez(uA, uB, uC, s);
  float t = uTime;
  if (uFlow.x > 1.5) {
    // the wind's spiral, tighter at its nose
    float r = mix(0.25, 1.25, pow(1.0 - s, 0.6)) * (0.75 + 0.35 * hash(i + 3.0)) * smoothstep(-0.03, 0.3, s);
    float a = s * (15.0 + 4.0 * hash(i)) - t * (6.0 + hash(i + 7.0) * 2.0) + i * 1.31;
    return c + vec3(0.12 * sin(a * 0.5), cos(a) * r, sin(a) * r);
  }
  float belly = sin(3.14159 * min(1.0, s * 0.94 + 0.03));
  float a = i * 2.4 + s * 7.5 - t * 5.0;
  float r = belly * (0.12 + 0.3 * hash(i + 1.0)) * (uFlow.w * 1.9);
  return c + vec3(0.0, cos(a), sin(a)) * r + vec3(0.0, 0.05 * sin(s * 17.0 - t * 11.0 + i), 0.0) * belly;
}
void main() {
  float i = float(gl_InstanceID);
  float s = aP.x;
  vec3 P = path(s, i);
  vec3 T = path(s + 0.012, i) - path(s - 0.012, i);
  vec3 S = normalize(cross(T, uCam - P) + vec3(0.0, 1e-5, 0.0));
  float w = uFlow.w * (0.55 + 0.75 * hash(i + 5.0));
  if (uFlow.x < 0.5) w *= mix(0.12, 1.0, smoothstep(0.0, 0.55, s)) * (0.8 + 0.4 * sin(s * 11.0 - uTime * 9.0 + i));
  else if (uFlow.x < 1.5) w *= mix(0.4, 1.0, sin(min(s, 0.8) * 1.9));
  P += S * aP.y * w;
  vP = P; vI = i; vS = vec2(s, aP.y);
  gl_Position = uProj * uView * vec4(P, 1.0);
}`

export const FLOW_FS = `${HEAD}${COMMON}
in vec2 vS; in vec3 vP; flat in float vI;
uniform vec4 uFlow;
out vec4 o;
void main() {
  float s = vS.x, y = vS.y, t = uTime;
  float n1 = texture(uNoise, vec2(s * 0.9 - t * 1.15, y * 0.24 + vI * 0.37)).r;
  float n2 = texture(uNoise, vec2(s * 2.3 - t * 1.9, y * 0.5 + vI * 0.61)).g;
  float body = 1.0 - y * y;
  if (uFlow.x < 0.5) {
    float reach = smoothstep(uFlow.y + 0.02, uFlow.y - 0.16, s + (n1 - 0.5) * 0.12);
    float heat = body * 0.95 - (1.0 - (n1 * 0.55 + n2 * 0.45)) * 2.1 + 0.58;
    heat = clamp(heat * 1.35, 0.0, 1.0) * reach * uFlow.z * smoothstep(0.0, 0.22, s + (n2 - 0.5) * 0.12);
    vec3 c = mix(vec3(0.55, 0.05, 0.01), vec3(1.35, 0.3, 0.03), smoothstep(0.05, 0.45, heat));
    c = mix(c, vec3(2.6, 1.25, 0.36), smoothstep(0.55, 1.0, heat));
    float a = smoothstep(0.0, 0.3, heat);
    o = vec4(c * a, a * 0.35);
  } else if (uFlow.x < 1.5) {
    float reach = smoothstep(uFlow.y + 0.02, uFlow.y - 0.05, s + (n1 - 0.5) * 0.1);
    float shape = smoothstep(0.0, 0.16, body - (1.0 - n1 * 0.5 - n2 * 0.5) * 0.95);
    // ridges running with the current, and their slope for the light
    float h = n1 * 0.55 + n2 * 0.45;
    float crest = smoothstep(0.56, 0.72, h);
    vec3 V = normalize(uCam - vP);
    vec3 N = normalize(vec3((n2 - 0.5) * 1.9, y * 0.95 + (n1 - 0.5) * 1.9, 0.75));
    float fres = pow(1.0 - abs(N.z), 1.6);
    vec3 c = mix(vec3(0.006, 0.05, 0.1), vec3(0.03, 0.26, 0.4), h);
    c += vec3(0.24, 0.5, 0.68) * fres * 0.7;
    c += lamp(vP, N, V, vec3(0.05, 0.12, 0.16), uHitP, uHitC, 1.2) + lamp(vP, N, V, vec3(0.05, 0.1, 0.12), uFireP, uFireC, 1.0);
    c += SUN_C * pow(max(0.0, dot(N, normalize(vec3(0.2, 0.75, 0.55)))), 40.0) * 0.8;
    float foam = max(crest * 0.75, smoothstep(0.42, 0.12, body - (1.0 - n2) * 0.25) * smoothstep(0.35, 0.6, n2));
    foam = max(foam, smoothstep(uFlow.y - 0.16, uFlow.y, s) * 0.7);
    c = mix(c, vec3(0.62, 0.82, 0.92), foam * 0.8);
    float a = shape * reach * uFlow.z * smoothstep(0.0, 0.1, s) * smoothstep(1.0, 0.86, s + (n2 - 0.5) * 0.1) * mix(0.72, 0.95, foam);
    o = vec4(c * a, a);
  } else {
    float tail = smoothstep(0.0, 0.14, s) * smoothstep(uFlow.y - 0.55, uFlow.y - 0.1, s) * smoothstep(uFlow.y + 0.02, uFlow.y - 0.05, s);
    float thin = step(0.6, hash(vI + 21.0));
    float streak = mix(pow(body, 1.5) * 0.34, pow(max(0.0, body - 0.55) * 2.2, 2.0), thin) * smoothstep(0.38, 0.72, n1 * 0.55 + n2 * 0.45);
    float a = tail * streak * uFlow.z;
    vec3 c = mix(vec3(0.42, 0.55, 0.56), vec3(0.95, 1.0, 0.96), n2) * 1.15;
    c += uBolt * vec3(0.5, 0.6, 0.9);
    o = vec4(c * a * 0.85, a * 0.4);
  }
}`

/** Everything small: sparks, embers, spray, flame puffs, dust and steam. Each knows its own way from its number. */
export const MOTE_VS = `${HEAD}${COMMON}
uniform vec3 uA; uniform vec3 uB; uniform vec3 uC;
uniform vec4 uMote; // kind, head, power, wind
out vec2 vQ; out vec4 vC; flat out float vSoft; flat out float vI;
vec4 place(float i, float t) {
  float k = uMote.x;
  vec3 r = vec3(hash(i + 0.3), hash(i + 17.7), hash(i + 41.1));
  vec3 d = r * 2.0 - 1.0;
  if (k < 0.5) {
    // embers on the storm
    float life = 5.0 + r.x * 4.0;
    float p = fract(t / life + r.y);
    vec3 q = vec3(d.x * 10.0 + 4.0, -2.4 + r.z * 3.0, d.z * 5.0) + vec3(-6.5 - uMote.w * 3.0, 5.5, 0.6) * p;
    q += vec3(sin(p * 13.0 + i), cos(p * 11.0 + i * 2.0), sin(p * 9.0 + i * 3.0)) * 0.3;
    return vec4(q, p);
  }
  if (k < 1.5) {
    float p = fract(t / (0.45 + r.x * 0.5) + r.y);
    float s = r.z * uMote.y;
    vec3 q = bez(uA, uB, uC, s) + d * 0.16 + (uC - uA) * 0.12 * p + vec3(0.0, 0.75 * p * p + 0.1 * p, 0.0) + d.zxy * 0.3 * p;
    return vec4(q, p);
  }
  if (k < 2.5) {
    float p = fract(t / (0.7 + r.x * 0.6) + r.y);
    float s = r.z * uMote.y;
    vec3 q = bez(uA, uB, uC, s) + (d * 1.1 + vec3(-0.7, 0.9, 0.0)) * p - vec3(0.0, 1.7, 0.0) * p * p;
    return vec4(q, p);
  }
  if (k < 3.5) {
    float p = fract(t / (0.5 + r.x * 0.7) + r.y);
    vec3 q = uC + normalize(d + vec3(0.0, 0.25, 0.0)) * (0.4 + 3.3 * r.z) * (1.0 - exp(-2.6 * p)) - vec3(0.0, 1.5, 0.0) * p * p;
    return vec4(q, p);
  }
  if (k < 4.5) {
    float life = 7.0 + r.x * 6.0;
    float p = fract(t / life + r.y);
    vec3 q = vec3(d.x * 8.5, -1.1 + 1.9 * r.z * p + r.z * 0.5, d.z * 2.6 - 0.3) + vec3(-1.6 - uMote.w * 2.0, 0.6, 0.0) * p;
    return vec4(q, p);
  }
  if (k < 5.5) {
    float p = fract(t / (0.9 + r.x * 0.9) + r.y);
    vec3 q = uC + d * vec3(0.2, 0.5, 0.35) + vec3(d.x * 0.35, 1.1, d.z * 0.4) * p;
    return vec4(q, p);
  }
  // ash close to the lens
  float p = fract(t / (3.5 + r.x * 3.0) + r.y);
  return vec4(uCam + vec3(d.x * 3.4 + 2.6 - 5.2 * p, d.y * 1.9 + p, -3.2 - r.z * 2.5), p);
}
void main() {
  float i = float(gl_InstanceID);
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec4 a = place(i, uTime);
  vec4 b = place(i, uTime - 0.02);
  float r = hash(i + 91.0), p = a.w, k = uMote.x;
  float size = 0.014, soft = 0.0, trail = 1.0;
  vec4 c;
  float fade = smoothstep(0.0, 0.12, p) * smoothstep(1.0, 0.6, p);
  if (k < 0.5) { size = 0.012 + r * r * 0.024; c = vec4(vec3(3.2, 1.15, 0.24) * (0.5 + 0.5 * sin(uTime * (5.0 + r * 9.0) + i)), 0.0) * fade; }
  else if (k < 1.5) {
    size = 0.13 + 0.38 * p * (0.6 + r); soft = 1.0; trail = 0.0;
    vec3 hot = mix(vec3(2.6, 1.15, 0.28), vec3(0.5, 0.09, 0.02), smoothstep(0.0, 0.6, p));
    float f = (1.0 - p) * (1.0 - p) * smoothstep(0.0, 0.15, p) * uMote.z;
    c = vec4(hot * f * 0.8, f * 0.3);
  }
  else if (k < 2.5) { size = 0.009 + r * r * 0.022; float f = fade * uMote.z; c = vec4(vec3(0.6, 0.95, 1.2) * f, f * 0.5); }
  else if (k < 3.5) { size = 0.008 + r * 0.012; trail = 1.8; c = vec4(mix(vec3(3.6, 1.7, 0.5), vec3(0.8, 1.9, 2.8), step(0.6, hash(i + 5.0))) * uMote.z * (1.0 - p), 0.0); }
  else if (k < 4.5) { size = 1.0 + 1.5 * r; soft = 1.0; trail = 0.0; float f = fade * 0.17; c = vec4(vec3(0.17, 0.11, 0.1) * f + uHitC * 0.0022 * f, f); }
  else if (k < 5.5) { size = 0.2 + 0.75 * p; soft = 1.0; trail = 0.0; float f = fade * 0.2 * min(1.0, uMote.z); c = vec4((vec3(0.36, 0.34, 0.36) + uHitC * 0.02) * f, f); }
  else { size = 0.018 + 0.04 * r; soft = 0.5; c = vec4(vec3(1.1, 0.36, 0.09) * 0.17 * fade, 0.0); }
  vec4 vp = uView * vec4(a.xyz, 1.0);
  vec2 d = vp.xy - (uView * vec4(b.xyz, 1.0)).xy;
  // (a particle that has just begun again would leave a streak across the picture)
  float l = b.w > a.w ? 0.0 : min(length(d), 0.35);
  vec2 ax = l > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
  if (soft > 0.9) { float w = r * 6.3 + p * 0.8; ax = vec2(cos(w), sin(w)); }
  vp.xy += ax * q.x * (size + l * trail) + vec2(-ax.y, ax.x) * q.y * size;
  vQ = q; vC = c; vSoft = soft; vI = i;
  gl_Position = uProj * vp;
}`

export const MOTE_FS = `${HEAD}${COMMON}
in vec2 vQ; in vec4 vC; flat in float vSoft; flat in float vI;
out vec4 o;
void main() {
  float r = dot(vQ, vQ);
  float a = max(0.0, 1.0 - r);
  if (vSoft > 0.9) a *= smoothstep(0.25, 0.75, texture(uNoise, vQ * 0.17 + vI * 0.137).r * 0.7 + a * 0.5);
  else a = vSoft > 0.4 ? smoothstep(0.0, 0.9, a) : a * a;
  o = vC * a;
}`

/** Quarter size: what shines, for the glow, and the light in the sky for the god-rays (in alpha). */
export const BRIGHT_FS = `${HEAD}
uniform sampler2D uTex;
in vec2 vP;
out vec4 o;
void main() {
  vec2 uv = vP * 0.5 + 0.5;
  vec2 px = 1.0 / vec2(textureSize(uTex, 0));
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) c += min(texture(uTex, uv + px * (vec2(i & 1, i >> 1) * 2.0 - 1.0)).rgb, vec3(9.0));
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(0.75, 1.9, l), smoothstep(0.22, 1.1, l));
}`

export const BLUR_FS = `${HEAD}
uniform sampler2D uTex;
uniform vec4 uDir; // step, then the sun's place on the picture
uniform float uRays;
in vec2 vP;
out vec4 o;
void main() {
  vec2 uv = vP * 0.5 + 0.5;
  vec3 c = texture(uTex, uv).rgb * 0.16;
  float w = 0.0;
  for (int i = 1; i <= 6; i++) {
    float f = float(i);
    float g = exp(-f * f * 0.075);
    vec2 d = uDir.xy * (f * 1.5 - 0.5);
    c += (texture(uTex, uv + d).rgb + texture(uTex, uv - d).rgb) * g * 0.16;
  }
  float ray = 0.0;
  if (uRays > 0.5) {
    vec2 d = (uDir.zw - uv) / 22.0;
    float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00583))));
    for (int i = 0; i < 20; i++) ray += texture(uTex, uv + d * (float(i) + j) * 0.9).a * (1.0 - float(i) / 24.0);
    ray /= 11.0;
  } else ray = texture(uTex, uv).a * 0.4 + (texture(uTex, uv + uDir.xy * 1.5).a + texture(uTex, uv - uDir.xy * 1.5).a) * 0.3;
  o = vec4(c * 0.3, ray);
}`

export const COMPOSITE_FS = `${HEAD}
uniform sampler2D uTex;
uniform sampler2D uGlow;
uniform vec4 uShock; // place, radius, strength
uniform vec4 uFlare; // place, strength, width over height
uniform vec4 uSunAt; // place, picture fade-in, seed for the grain
in vec2 vP;
out vec4 o;
void main() {
  vec2 uv = vP * 0.5 + 0.5;
  vec2 k = vec2(uFlare.w, 1.0);
  vec2 d = (uv - uShock.xy) * k;
  float r = length(d) + 1e-4;
  float ring = exp(-pow((r - uShock.z) * 19.0, 2.0)) * uShock.w;
  vec2 q = uv - d / r / k * ring * 0.022;
  // the shock pulls the colours apart
  vec3 c = vec3(texture(uTex, q - d * ring * 0.012).r, texture(uTex, q).g, texture(uTex, q + d * ring * 0.012).b);
  vec4 g = texture(uGlow, q);
  c += g.rgb;
  vec2 s = (uv - uSunAt.xy) * k;
  c += vec3(1.0, 0.5, 0.24) * g.a * 0.5 * exp(-dot(s, s) * 1.7);
  c += vec3(0.7, 0.62, 0.6) * ring * 0.16;
  vec2 f = (uv - uFlare.xy) * k;
  float fr = length(f);
  c += uFlare.z * (vec3(1.0, 0.8, 0.62) * exp(-fr * 13.0) * 1.6 + vec3(0.5, 0.65, 1.0) * exp(-abs(f.y) * 130.0 - abs(f.x) * 4.2) * 0.5);
  c *= 1.15;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = pow(c, vec3(1.0 / 2.2));
  // cool shadows, warm lights
  float l = dot(c, vec3(0.3, 0.6, 0.1));
  c = mix(c * vec3(0.94, 0.98, 1.08), c * vec3(1.04, 1.0, 0.95), smoothstep(0.1, 0.6, l));
  vec2 v = vP * vec2(0.62, 0.7);
  c *= 1.0 - 0.55 * dot(v, v) * dot(v, v) - 0.12 * dot(v, v);
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uSunAt.w) * 43758.5453) - 0.5) * 0.028;
  o = vec4(c * uSunAt.z, 1.0);
}`
